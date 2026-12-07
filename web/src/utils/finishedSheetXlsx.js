/**
 * 成品细码单 Excel 导入导出。
 *
 * 导出（exceljs，动态 import 懒加载）：
 *  - 汇总页：5 列品类汇总（按筛选范围）+ 「按客户小计」区块 + 「说明：」
 *  - 明细页：按「客户×栏段」分页（页名「客户简称-栏段名」），3 列不变
 *  - 样式与手工定稿版一致：深蓝表头 #2F5597、浅绿合计 #E2EFDA、作废行红字、
 *    隐藏网格线、冻结首行、作废注记与「备注：」行
 *  - 客户筛选：selectedCustomerIds=null 全部导出；数组则只导出选中客户的行
 *
 * 导入（SheetJS，沿用色号卡同款依赖）：
 *  - 跳过「汇总」页，其余页按「卷号」表头读明细（含作废行识别）
 * 粘贴解析 parsePaste：Tab/逗号/空格分隔，首行非数字跳过，米数非数字视为作废。
 *
 * 合计口径（与原工具一致）：有效行 = 非作废且米/公斤都已填。
 */

/* ============ 纯工具 ============ */

export const num = (v) => (v === '' || v === null || v === undefined) ? null : (isFinite(Number(v)) ? Number(v) : null);
export const r1 = (v) => Math.round((v + Number.EPSILON) * 10) / 10;

const validRoll = (r) => !r.isVoid && num(r.meters) !== null && num(r.kilograms) !== null;

/** 合计：有效行的卷数/米数/公斤（公斤保留 1 位累加） */
export function sumRolls(rolls) {
  const valid = rolls.filter(validRoll);
  return {
    n: valid.length,
    m: valid.reduce((a, r) => a + num(r.meters), 0),
    k: r1(valid.reduce((a, r) => a + num(r.kilograms), 0)),
  };
}

/** 行的收货客户标识：{ key, label, shortLabel }；未归组 = 未指定 */
function rollCustomer(roll, groupMap) {
  const g = roll.shipGroupId != null ? groupMap.get(String(roll.shipGroupId)) : null;
  if (!g || g.customerId == null) {
    return { key: '__none__', label: '未指定', shortLabel: '未指定' };
  }
  return {
    key: String(g.customerId),
    label: g.customerName || `客户${g.customerId}`,
    shortLabel: g.customerShortName || g.customerName || `客户${g.customerId}`,
  };
}

/** Excel 页名清洗：去非法字符、31 字截断（页名重名由调用方去重） */
export function safeSheetName(name) {
  return String(name).replace(/[\\\/\?\*\[\]:]/g, '').slice(0, 28) || '未命名';
}

/**
 * 导出数据准备（纯函数，exceljs 渲染前的单一事实来源）。
 * @param {{title, sheetDate, note, shipGroups, sections}} sheet API detail 结构
 * @param {{selectedCustomerIds?: string[]|null}} options null/缺省 = 整单导出；
 *        数组含 '__none__' 表示包含未指定客户的卷
 */
export function buildExportData(sheet, options = {}) {
  const selected = options.selectedCustomerIds ?? null;
  const groupMap = new Map((sheet.shipGroups ?? []).map((g) => [String(g.id), g]));
  const want = (c) => !selected || selected.includes(c.key);

  // ---- 明细页：按（客户 × 栏段）分组 ----
  const detailSheets = [];
  const customerTotals = new Map(); // key -> {label, shortLabel, rolls[]}
  const categoryTotals = new Map(); // sectionName -> rolls[]
  for (const sec of sheet.sections ?? []) {
    const buckets = new Map(); // customerKey -> rolls[]
    for (const roll of sec.rolls ?? []) {
      const c = rollCustomer(roll, groupMap);
      if (!want(c)) continue;
      if (!buckets.has(c.key)) buckets.set(c.key, []);
      buckets.get(c.key).push(roll);
      if (!customerTotals.has(c.key)) {
        customerTotals.set(c.key, { label: c.label, shortLabel: c.shortLabel, rolls: [] });
      }
      customerTotals.get(c.key).rolls.push(roll);
      if (!categoryTotals.has(sec.name)) categoryTotals.set(sec.name, []);
      categoryTotals.get(sec.name).push(roll);
    }
    for (const [key, rolls] of buckets) {
      const c = key === '__none__'
        ? { label: '未指定', shortLabel: '未指定' }
        : { label: customerTotals.get(key).label, shortLabel: customerTotals.get(key).shortLabel };
      detailSheets.push({
        customerKey: key,
        customerLabel: c.label,
        sheetName: safeSheetName(`${c.shortLabel}-${sec.name}`),
        sectionName: sec.name,
        rolls: rolls.map((r) => ({
          no: r.rollNo, m: num(r.meters), k: num(r.kilograms), void: !!r.isVoid,
        })),
        total: sumRolls(rolls),
        voidNos: rolls.filter((r) => r.isVoid && num(r.rollNo) !== null).map((r) => num(r.rollNo)),
      });
    }
  }

  // ---- 汇总页 ----
  const categoryRows = [...categoryTotals.entries()].map(([name, rolls], i) => ({
    seq: i + 1, name, ...sumRolls(rolls),
  }));
  const customerRows = [...customerTotals.entries()].map(([key, v], i) => ({
    seq: i + 1, name: v.label, ...sumRolls(v.rolls),
  }));
  let gn = 0, gm = 0, gk = 0;
  for (const t of categoryRows) { gn += t.n; gm += t.m; gk = r1(gk + t.k); }

  return {
    meta: { title: sheet.title, sheetDate: sheet.sheetDate, note: sheet.note ?? '' },
    categoryRows,
    customerRows,
    grand: { n: gn, m: gm, k: gk },
    detailSheets,
  };
}

/* ============ 粘贴解析 ============ */

/**
 * 批量粘贴文本 → 行数组。
 * 每行：卷号 米数 公斤（Tab/逗号/空格分隔）；首行非数字自动跳过；
 * 米数非数字视为作废行（原工具语义）。
 */
export function parsePaste(txt) {
  const out = [];
  String(txt ?? '').replace(/\r/g, '').split('\n').forEach((line) => {
    if (!line.trim()) return;
    const p = line.split(/\t|,|，|\s+/).map((s) => s.trim()).filter((s) => s !== '');
    if (p.length < 3) return;
    const no = num(p[0]), m = num(p[1]);
    if (no === null) return;             // 跳过表头
    const isVoid = m === null;
    out.push({
      rollNo: String(p[0]),
      meters: isVoid ? null : num(p[1]),
      kilograms: isVoid ? null : num(p[2]),
      isVoid,
    });
  });
  return out;
}

/* ============ 导出（exceljs 渲染） ============ */

/**
 * 生成定稿版 xlsx 并触发下载。
 * @param {object} sheet API detail 结构
 * @param {{selectedCustomerIds?: string[]|null, fileName?: string}} options
 */
export async function exportFinishedXlsx(sheet, options = {}) {
  const data = buildExportData(sheet, options);
  if (!data.detailSheets.length && !data.categoryRows.length) {
    throw new Error('当前筛选范围内没有可导出的明细');
  }
  const ExcelJS = (await import('exceljs')).default ?? (await import('exceljs'));
  const wb = new ExcelJS.Workbook();
  wb.creator = '成品细码单录入校核工具';
  wb.created = new Date();

  const FONT = '微软雅黑';
  const HDR_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
  const TOT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
  const thin = { style: 'thin', color: { argb: 'FF999999' } };
  const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
  const CENTER = { horizontal: 'center', vertical: 'middle' };

  /* ---------- 汇总页 ---------- */
  const ws = wb.addWorksheet('汇总', { views: [{ showGridLines: false, state: 'frozen', ySplit: 1 }] });
  ws.columns = [{ width: 6 }, { width: 24 }, { width: 8 }, { width: 14 }, { width: 14 }];
  const head = ['序号', '品类', '卷数', '米数合计(M)', '公斤合计(KG)'];
  const hr = ws.addRow(head);
  hr.height = 24;
  hr.eachCell((c) => {
    c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = HDR_FILL; c.alignment = CENTER; c.border = BORDER;
  });

  for (const row of data.categoryRows) {
    const r = ws.addRow([row.seq, row.name || '(未命名)', row.n, row.m, row.k]);
    r.eachCell((c, ci) => {
      c.font = { name: FONT, size: 10 };
      c.alignment = ci === 2 ? { horizontal: 'left', vertical: 'middle' } : CENTER;
      c.border = BORDER;
    });
  }

  const g = data.grand;
  const tr = ws.addRow([null, '合计', g.n, g.m, g.k]);
  tr.eachCell((c) => {
    c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FF1F3864' } };
    c.fill = TOT_FILL; c.alignment = CENTER; c.border = BORDER;
  });
  tr.getCell(2).alignment = { horizontal: 'left', vertical: 'middle' };

  // 按客户小计（列结构不变，仅追加区块）
  if (data.customerRows.length) {
    ws.addRow([]);
    const ch = ws.addRow([null, '按客户小计']);
    ch.getCell(2).font = { name: FONT, size: 10, bold: true, color: { argb: 'FF1F3864' } };
    for (const row of data.customerRows) {
      const r = ws.addRow([row.seq, row.name, row.n, row.m, row.k]);
      r.eachCell((c, ci) => {
        c.font = { name: FONT, size: 10 };
        c.alignment = ci === 2 ? { horizontal: 'left', vertical: 'middle' } : CENTER;
        c.border = BORDER;
      });
    }
  }

  ws.addRow([]);
  const noteRow = ws.addRow(['说明：']);
  noteRow.getCell(1).font = { name: FONT, size: 10, bold: true, color: { argb: 'FF1F3864' } };
  if (data.meta.note) {
    String(data.meta.note).split('\n').forEach((l) => {
      const r = ws.addRow([l]);
      r.getCell(1).font = { name: FONT, size: 9.5, color: { argb: 'FF555555' } };
    });
  }

  /* ---------- 明细页（客户×栏段） ---------- */
  const used = new Set(['汇总']);
  for (const ds of data.detailSheets) {
    let sn = ds.sheetName;
    const base = sn; let n = 2;
    while (used.has(sn)) { sn = base + n; n++; }
    used.add(sn);

    const w = wb.addWorksheet(sn, { views: [{ showGridLines: false, state: 'frozen', ySplit: 1 }] });
    w.columns = [{ width: 10 }, { width: 14 }, { width: 14 }];
    const h = w.addRow(['卷号', '米数(M)', '公斤(KG)']);
    h.height = 22;
    h.eachCell((c) => {
      c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = HDR_FILL; c.alignment = CENTER; c.border = BORDER;
    });

    for (const r of ds.rolls) {
      const no = num(r.no), m = r.m, k = r.k;
      if (no === null && m === null && k === null) continue;   // 跳过完全空行
      let row;
      if (r.void) {
        row = w.addRow([no, '（作废）', null]);
        row.eachCell((c) => {
          c.font = { name: FONT, size: 10, color: { argb: 'FFC00000' } };
          c.alignment = CENTER; c.border = BORDER;
        });
      } else {
        row = w.addRow([no, m, k]);
        row.eachCell((c) => {
          c.font = { name: FONT, size: 10 };
          c.alignment = CENTER; c.border = BORDER;
        });
      }
    }

    const t = ds.total;
    const tr2 = w.addRow([`${t.n} 卷`, t.m, t.k]);
    tr2.eachCell((c) => {
      c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FF1F3864' } };
      c.fill = TOT_FILL; c.alignment = CENTER; c.border = BORDER;
    });

    w.addRow([]);
    if (ds.voidNos.length) {
      const vr = w.addRow([`作废：卷号 ${ds.voidNos.join('、')}（原件整行划掉，不计入）`]);
      w.mergeCells(`A${vr.number}:C${vr.number}`);
      vr.getCell(1).font = { name: FONT, size: 9.5, color: { argb: 'FF555555' } };
      vr.getCell(1).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    }
    const nr = w.addRow(['备注：']);
    w.mergeCells(`A${nr.number}:C${nr.number}`);
    nr.getCell(1).font = { name: FONT, size: 10 };
  }

  /* ---------- 输出 ---------- */
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = options.fileName || `成品细码单_${data.meta.sheetDate || ''}_定稿版.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  return { sheets: data.detailSheets.length, categories: data.categoryRows.length };
}

/* ============ 导入（SheetJS） ============ */

/**
 * 读已有定稿版/明细 Excel → 栏段数组（跳过「汇总」页与合计/作废注记行）。
 * @param {File|Blob} file
 * @returns {Promise<Array<{name, rows: Array<{rollNo, meters, kilograms, isVoid}>}>>}
 */
export async function importFinishedXlsx(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const cats = [];
  for (const name of wb.SheetNames) {
    if (name === '汇总') continue;
    const ws = wb.Sheets[name];
    const rows = [];
    let started = false;
    for (const rowArr of XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null })) {
      const a = rowArr[0], b = rowArr[1], c = rowArr[2];
      if (!started) {
        if (String(a ?? '').trim() === '卷号') started = true;
        continue;
      }
      if (a === null || a === undefined || String(a).trim() === '') continue;
      const sa = String(a).trim();
      if (/卷$/.test(sa) || sa === '合计') continue;          // 合计行
      if (sa === '作废：' || sa.startsWith('作废')) continue;   // 作废注记行
      if (sa === '备注：') continue;
      const isVoid = (typeof b === 'string' && b.includes('作废'));
      rows.push({
        rollNo: sa,
        meters: isVoid ? null : num(b),
        kilograms: isVoid ? null : num(c),
        isVoid,
      });
    }
    if (rows.length) cats.push({ name, rows });
  }
  return cats;
}

export default { buildExportData, exportFinishedXlsx, importFinishedXlsx, parsePaste, sumRolls, safeSheetName };
