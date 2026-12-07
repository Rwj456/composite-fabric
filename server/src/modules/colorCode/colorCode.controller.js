/**
 * 色号控制器：含色号卡导入解析（CSV / 粘贴文本 / JSON 行）。
 */
import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { colorCodeService } from './colorCode.service.js';
import { BusinessError, ErrorCode } from '../../utils/errors.js';

const createSchema = z.object({
  code: z.string().trim().min(1, '色号必填').max(64),
  name: z.string().trim().max(128).optional().nullable(),
  category: z.string().trim().max(64).optional().nullable(),
  sourceFile: z.string().trim().max(255).optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});
const updateSchema = createSchema.partial();

const importSchema = z.object({
  sourceFile: z.string().trim().max(255).optional(),
  // 方式一：直接给结构化行
  rows: z.array(z.object({
    code: z.string(),
    name: z.string().optional().nullable(),
    category: z.string().optional().nullable(),
  })).optional(),
  // 方式二：给 CSV/制表符文本，服务端解析
  content: z.string().optional(),
  // 表头列名（默认识别「色号/色名/色系」）
  columns: z.object({
    code: z.string().optional(),
    name: z.string().optional(),
    category: z.string().optional(),
  }).optional(),
});

/** 解析 CSV / TSV 文本为行对象数组（支持引号包裹） */
function parseDelimited(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(',') ? ',' : /\s{2,}/.test(lines[0]) ? null : ',';
  const split = (line) => {
    if (delim === null) return line.trim().split(/\s{2,}/);
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) {
        if (c === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false;
        } else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === delim) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const header = split(lines[0]).map((h) => h.replace(/[\s()（）]/g, ''));
  const idxOf = (names) => header.findIndex((h) => names.some((n) => h.includes(n)));
  const iCode = idxOf(['色号', 'code', '编号']);
  const iName = idxOf(['色名', '名称', 'name']);
  const iCat = idxOf(['色系', '分类', 'category']);
  if (iCode < 0) throw new BusinessError('未识别到「色号」列，请检查表头', ErrorCode.VALIDATION);

  const rows = [];
  for (let r = 1; r < lines.length; r++) {
    const cells = split(lines[r]);
    rows.push({
      code: cells[iCode] ?? '',
      name: iName >= 0 ? cells[iName] ?? null : null,
      category: iCat >= 0 ? cells[iCat] ?? null : null,
    });
  }
  return rows;
}

export const colorCodeController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await colorCodeService.list({
      keyword: req.query.keyword,
      category: req.query.category,
      status: req.query.status,
      customerId: req.query.customerId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  options: async (req, res) => ok(res, await colorCodeService.options()),
  categories: async (req, res) => ok(res, await colorCodeService.categories()),
  detail: async (req, res) => ok(res, await colorCodeService.detail(Number(req.params.id))),

  create: async (req, res) => ok(res, await colorCodeService.create(createSchema.parse(req.body))),

  update: async (req, res) =>
    ok(res, await colorCodeService.update(Number(req.params.id), updateSchema.parse(req.body))),

  remove: async (req, res) => {
    await colorCodeService.remove(Number(req.params.id));
    return ok(res, true);
  },

  import: async (req, res) => {
    const dto = importSchema.parse(req.body);
    let rows = dto.rows;
    if (!rows && dto.content) {
      // 尝试 JSON 文本，否则按分隔符解析
      const trimmed = dto.content.trim();
      if (trimmed.startsWith('[')) {
        try { rows = JSON.parse(trimmed); } catch { rows = null; }
      }
      if (!rows) rows = parseDelimited(dto.content);
    }
    if (!rows || !rows.length) {
      throw new BusinessError('没有可导入的数据，请提供 rows 或 content', ErrorCode.VALIDATION);
    }
    const result = await colorCodeService.importRows(rows, dto.sourceFile ?? null);
    return ok(res, result);
  },
};

export { createSchema, updateSchema, importSchema, parseDelimited };
export default colorCodeController;
