/**
 * 色号卡文件解析。
 * 支持三类输入并统一输出 [{ code, name, category }]：
 *   1) Excel (.xlsx/.xls) —— 二进制，必须用 SheetJS 解析
 *   2) CSV / TSV / 纯文本 —— 按分隔符解析
 *   3) 用户直接粘贴的文本 —— 同 2
 *
 * 表头识别容错：默认列名「色号 / 色名 / 色系」，同时兼容
 * code/name/category、编号/名称/分类 等常见变体。
 */
import * as XLSX from 'xlsx';

/** 表头候选词（顺序即优先级） */
const HEADER_ALIASES = {
  code: ['色号', '色号卡', '编号', 'code', 'colorcode', 'color'],
  name: ['色名', '颜色名称', '名称', '品名', 'name', 'colorname'],
  category: ['色系', '分类', '类别', '系列', 'category', 'series'],
};

const norm = (s) => String(s ?? '').replace(/[\s()（）:：*]/g, '').toLowerCase();

/** 在表头行中定位各列下标 */
function locateColumns(headerRow) {
  const heads = (headerRow || []).map(norm);
  const find = (keys) => heads.findIndex((h) => h && keys.some((k) => h.includes(norm(k))));
  return {
    code: find(HEADER_ALIASES.code),
    name: find(HEADER_ALIASES.name),
    category: find(HEADER_ALIASES.category),
  };
}

/**
 * 判断某行是否为可信表头。
 * 关键：色号卡首行常是大标题（如「2026 秋冬色号卡」），其中"色号卡"会误命中"色号"别名。
 * 因此要求表头行必须"像表头"：命中列数 ≥ 1，且不能是长句标题。
 */
function isLikelyHeader(row) {
  if (!row?.length) return false;
  const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
  if (!nonEmpty.length) return false;
  // 标题行特征：只有一个非空单元格，或任一单元格过长（>20 字）
  if (nonEmpty.length === 1) return false;
  if (nonEmpty.some((c) => String(c).trim().length > 20)) return false;

  const cols = locateColumns(row);
  if (cols.code < 0) return false;
  // 至少要有一个伴生列（色名/色系），否则更可能是数据行而非表头
  return cols.name >= 0 || cols.category >= 0;
}

/** 二维数组 → 行对象（自动跳过表头、过滤空行） */
function rowsFromMatrix(matrix) {
  if (!matrix?.length) return { rows: [], headerFound: false };

  // 表头不一定在第 1 行（色号卡常带标题行），向下探测前 8 行
  let headerIdx = -1;
  let cols = { code: -1, name: -1, category: -1 };
  const probeLimit = Math.min(8, matrix.length);
  for (let i = 0; i < probeLimit; i++) {
    if (isLikelyHeader(matrix[i])) {
      headerIdx = i;
      cols = locateColumns(matrix[i]);
      break;
    }
  }

  // 没找到可信表头：退化为「第一列是色号」
  if (headerIdx < 0) {
    cols = { code: 0, name: 1, category: 2 };
  }

  const rows = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const line = matrix[r] || [];
    const code = String(line[cols.code] ?? '').trim();
    if (!code) continue;                                   // 跳过空行
    if (isLikelyHeader(line)) continue;                    // 跳过重复表头
    rows.push({
      code,
      name: cols.name >= 0 ? (String(line[cols.name] ?? '').trim() || null) : null,
      category: cols.category >= 0 ? (String(line[cols.category] ?? '').trim() || null) : null,
    });
  }
  return { rows, headerFound: headerIdx >= 0 };
}

/**
 * 探测分隔符。
 * 不能只看首行——色号卡首行常是带空格的标题（如「2026 秋冬色号卡」），
 * 会被误判为空格分隔。改为取前若干行的候选分隔符"出现次数最多且最稳定"者。
 */
function detectDelimiter(lines) {
  const sample = lines.slice(0, 12);
  const candidates = [
    { ch: '\t', re: /\t/g },
    { ch: ';', re: /;/g },
    { ch: ',', re: /,/g },
    { ch: '\uFF0C', re: /\uFF0C/g },   // 全角逗号
  ];
  let best = null;
  for (const c of candidates) {
    // 统计「含该分隔符的行数」与「每行出现次数的众数」
    const counts = sample.map((l) => (l.match(c.re) || []).length).filter((n) => n > 0);
    if (counts.length < 2) continue;                 // 至少 2 行含该分隔符才可信
    const mode = counts.sort((a, b) => b - a)[0];
    const score = counts.length * 10 + mode;
    if (!best || score > best.score) best = { ch: c.ch, score };
  }
  return best ? best.ch : null;
}

/** 解析 CSV / TSV / 多空格分隔文本（支持引号包裹） */
export function parseDelimitedText(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { rows: [], headerFound: false };

  const delim = detectDelimiter(lines);

  const split = (line) => {
    if (delim === null) return line.trim().split(/\s{2,}|\s+/);
    // 全角逗号统一按分隔符处理
    const src = delim === ',' ? line.replace(/\uFF0C/g, ',') : line;
    const d = delim === '\uFF0C' ? '\uFF0C' : delim;
    const out = []; let cur = ''; let inQ = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (inQ) {
        if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === d) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };

  return rowsFromMatrix(lines.map(split));
}

/**
 * 解析任意 File / Blob。
 * 按扩展名与 MIME 分流：Excel 走 SheetJS，其余按文本解析。
 * @returns {Promise<{rows: Array, headerFound: boolean, sheetName?: string, source: string}>}
 */
export async function parseColorCardFile(file) {
  const name = (file?.name || '').toLowerCase();
  const isExcel = /\.(xlsx|xls|numbers)$/.test(name)
    || ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel'].includes(file?.type);

  if (isExcel) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    if (!wb.SheetNames.length) return { rows: [], headerFound: false, source: 'excel' };
    // 取第一个非空工作表
    let sheetName = wb.SheetNames[0];
    let matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, blankrows: false, defval: '' });
    for (const sn of wb.SheetNames) {
      const m = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, blankrows: false, defval: '' });
      if (m.length > matrix.length) { matrix = m; sheetName = sn; }
    }
    // 单元格可能为数值（如色号 230418），统一转字符串
    const normalized = matrix.map((row) => (row || []).map((c) => (c === null || c === undefined ? '' : String(c).trim())));
    const res = rowsFromMatrix(normalized);
    return { ...res, sheetName, source: 'excel' };
  }

  const text = await file.text();
  return { ...parseDelimitedText(text), source: 'text' };
}

/** 生成导入模板（供"下载模板"按钮） */
export function buildTemplateBlob() {
  const data = [
    ['色号', '色名', '色系'],
    ['23-0418', '米白', '浅色系'],
    ['23-0419', '雾蓝', '冷色系'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 16 }, { wch: 16 }, { wch: 14 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '色号卡');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
