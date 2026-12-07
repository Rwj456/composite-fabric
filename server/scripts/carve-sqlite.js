/**
 * SQLite record 级雕刻器（数据恢复用，只读，不修改源库）。
 *
 * 背景：2026-10-21 npm run reset 误清数据库。字符串扫描未发现用户数据残留，
 * 本脚本按 SQLite 磁盘页/cell/record 结构逐字节解析（而非字符串匹配），
 * 从主库全部页（含 freelist 空闲页）与 WAL 未覆盖帧中提取「可能的行」。
 *
 * 用法： node scripts/carve-sqlite.js [--out <dir>]
 * 输出：<out>/carve-report.md  人类可读清单（按来源分组）
 *       <out>/carve-rows.json 全部候选行（JSON，供程序比对）
 *
 * 原理：
 * - 页类型 0x0D（表叶子页）cell = varint payloadLen + varint rowid + payload
 * - payload = record header(varint hdrLen + serialTypes) + column data
 * - serial type: 0=NULL 1..6=int(1/2/3/4/6/8B) 7=f64 8=0 9=1
 *                12/14/…=blob(N-12)/2 字节；13/15/…=text(N-13)/2 字节
 * - WAL 帧 = 24B frame header + 4096B 页；每帧页完整可解析
 * - 空闲页/被覆盖页可能只剩部分 cell——逐偏移尝试解析（雕刻），
 *   要求 header 各列长度之和恰好等于 payload 长度才采纳（防误报）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'composite_fabric.db');
const WAL_PATH = path.join(DATA_DIR, 'composite_fabric.db-wal');

const PAGE_SIZE = 4096;
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT_DIR = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.join(__dirname, '..', 'backups', `carve-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`);

/* ---------- varint / serial type 解析 ---------- */
function readVarint(buf, off) {
  let v = 0n;
  for (let i = 0; i < 8; i++) {
    if (off + i >= buf.length) return null;
    const b = buf[off + i];
    v = (v << 7n) | BigInt(b & 0x7f);
    if (!(b & 0x80)) return { value: Number(v), size: i + 1 };
  }
  if (off + 8 >= buf.length) return null;
  const b = buf[off + 8];
  v = (v << 8n) | BigInt(b);
  return { value: Number(v), size: 9 };
}

function serialInfo(type) {
  if (type === 0) return { kind: 'null', size: 0 };
  if (type >= 1 && type <= 6) return { kind: 'int', size: [0, 1, 2, 3, 4, 6, 8][type] };
  if (type === 7) return { kind: 'float', size: 8 };
  if (type === 8 || type === 9) return { kind: 'const', size: 0 };
  if (type >= 12) {
    const size = (type - 12) / 2 | 0;
    return { kind: type % 2 === 0 ? 'blob' : 'text', size };
  }
  return null;
}

function decodeValue(buf, off, info) {
  if (info.kind === 'null') return null;
  if (info.kind === 'const') return info.size === 0 ? 0 : 1; // 8→0, 9→1
  if (info.kind === 'int') {
    let v = 0n;
    for (let i = 0; i < info.size; i++) v = (v << 8n) | BigInt(buf[off + i]);
    if (v & (1n << BigInt(info.size * 8 - 1))) v -= 1n << BigInt(info.size * 8);
    return Number(v);
  }
  if (info.kind === 'float') return buf.readDoubleBE(off);
  if (info.kind === 'text') return buf.toString('utf8', off, off + info.size);
  return `<blob:${info.size}B>`;
}

/**
 * 尝试在 buf[off] 处解析一个 record payload（payloadLen 已知）。
 * 返回列值数组，或 null（不合法）。
 */
function tryParseRecord(buf, off, payloadLen) {
  if (off + payloadLen > buf.length || payloadLen < 2) return null;
  const hdr = readVarint(buf, off);
  if (!hdr || hdr.value < 2 || hdr.value > payloadLen) return null;
  const hdrLen = hdr.value;
  const cols = [];
  let p = off + hdr.size;
  const hdrEnd = off + hdrLen;
  while (p < hdrEnd) {
    const st = readVarint(buf, p);
    if (!st) return null;
    p += st.size;
    const info = serialInfo(st.value);
    if (!info) return null;
    cols.push(info);
  }
  if (p !== hdrEnd) return null; // header 尺寸不闭合，拒绝
  let total = 0;
  for (const c of cols) total += c.size;
  if (total !== payloadLen - hdrLen) return null; // 列尺寸和不等于 payload，拒绝
  const vals = [];
  let q = hdrEnd;
  for (const c of cols) {
    vals.push(decodeValue(buf, q, c));
    q += c.size;
  }
  return vals;
}

/** 在一页/一段缓冲里逐偏移雕刻行候选 */
function carveBuffer(buf, sourceTag, out) {
  for (let off = 0; off < buf.length - 4; off++) {
    const pl = readVarint(buf, off);
    if (!pl) continue;
    const payloadLen = pl.value;
    if (payloadLen < 4 || payloadLen > 600) continue; // 业务行都不大；排除超大 blob 误报
    const rid = readVarint(buf, off + pl.size);
    if (!rid || rid.value <= 0 || rid.value > 1e9) continue;
    const recOff = off + pl.size + rid.size;
    const vals = tryParseRecord(buf, recOff, payloadLen);
    if (!vals || vals.length < 2 || vals.length > 24) continue;
    // 采纳条件：至少一列是 text/blob 且含可打印或中文字符（排除纯数字误报）
    const hasText = vals.some((v) => typeof v === 'string' && /[\u4e00-\u9fff\w]/.test(v));
    if (!hasText) continue;
    out.push({ source: sourceTag, off, rowid: rid.value, cols: vals });
  }
}

/* ---------- WAL 解析 ---------- */
function carveWAL(out) {
  if (!fs.existsSync(WAL_PATH)) return;
  const buf = fs.readFileSync(WAL_PATH);
  // WAL header: 32B；之后每帧 = 24B frame header + PAGE_SIZE 页
  const pageSize = buf.readUInt32BE(16) || PAGE_SIZE;
  const frameSize = 24 + pageSize;
  const frames = Math.floor((buf.length - 32) / frameSize);
  for (let f = 0; f < frames; f++) {
    const pageOff = 32 + f * frameSize + 24;
    const page = buf.subarray(pageOff, pageOff + pageSize);
    carveBuffer(page, `wal-frame-${f}`, out);
  }
  // 尾部残余（未满一帧的碎片也可能有 cell 片段）
  const tail = 32 + frames * frameSize;
  if (tail < buf.length) carveBuffer(buf.subarray(tail), 'wal-tail', out);
}

/* ---------- 主库全页解析 ---------- */
function carveDB(out) {
  const buf = fs.readFileSync(DB_PATH);
  const pageSize = buf.readUInt16BE(16) === 1 ? 65536 : buf.readUInt16BE(16) || PAGE_SIZE;
  const pages = Math.floor(buf.length / pageSize);
  for (let p = 0; p < pages; p++) {
    carveBuffer(buf.subarray(p * pageSize, (p + 1) * pageSize), `db-page-${p + 1}`, out);
  }
}

/* ---------- 主流程 ---------- */
const rows = [];
carveWAL(rows);
carveDB(rows);

// 去重（同内容行只留一条）
const seen = new Set();
const uniq = [];
for (const r of rows) {
  const key = JSON.stringify(r.cols);
  if (seen.has(key)) continue;
  seen.add(key);
  uniq.push(r);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'carve-rows.json'), JSON.stringify(uniq, null, 2));

// 报告：重点标注含中文/色号样式/业务关键词的行
const interesting = uniq.filter((r) =>
  r.cols.some((v) => typeof v === 'string' && /[\u4e00-\u9fff]|XL-|色|客户|布|纺|染|绒|胚|卷|米|kg|\.xlsx|\.csv/i.test(v)));

const md = [
  '# SQLite 雕刻恢复报告',
  '',
  `- 生成时间：${new Date().toISOString()}`,
  `- 源文件：${DB_PATH} / ${WAL_PATH}`,
  `- 雕刻候选行总数：${uniq.length}（去重后）`,
  `- 业务相关候选（含中文/关键词）：${interesting.length}`,
  '',
  '## 业务相关候选行',
  '',
  ...interesting.map((r) => `- [${r.source}]+${r.off} rowid=${r.rowid} → ${JSON.stringify(r.cols)}`),
  '',
  '## 全部候选行',
  '',
  ...uniq.map((r) => `- [${r.source}]+${r.off} rowid=${r.rowid} → ${JSON.stringify(r.cols)}`),
].join('\n');
fs.writeFileSync(path.join(OUT_DIR, 'carve-report.md'), md);

console.log(`候选行(去重): ${uniq.length}`);
console.log(`业务相关: ${interesting.length}`);
console.log(`报告: ${path.join(OUT_DIR, 'carve-report.md')}`);
