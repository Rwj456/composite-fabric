/**
 * 色号服务层：含色号卡导入（解析文本/CSV，幂等 upsert）。
 * 导入来源为「色号卡文件」解析后的结构化行；不在服务层处理文件上传细节。
 */
import { colorCodeRepository } from './colorCode.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';

export const colorCodeService = {
  async list(query) {
    const { list, total } = await colorCodeRepository.list(query);
    return { list, total, page: query.page, pageSize: query.pageSize };
  },

  options: () => colorCodeRepository.options(),
  categories: () => colorCodeRepository.categories(),

  async detail(id) {
    const row = await colorCodeRepository.findById(id);
    if (!row) throw new NotFoundError('色号不存在');
    return row;
  },

  async create(dto) {
    const dup = await colorCodeRepository.findByCode(dto.code);
    if (dup) throw new ConflictError(`色号 ${dto.code} 已存在`);
    const id = await colorCodeRepository.create(dto);
    return this.detail(id);
  },

  async update(id, dto) {
    await this.detail(id);
    if (dto.code) {
      const dup = await colorCodeRepository.findByCode(dto.code);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`色号 ${dto.code} 已被占用`);
    }
    await colorCodeRepository.update(id, dto);
    return this.detail(id);
  },

  async remove(id) {
    await this.detail(id);
    const used = await colorCodeRepository.countUnits(id);
    if (used > 0) throw new BusinessError(`该色号已被 ${used} 个生产单元引用，无法删除`, ErrorCode.VALIDATION);
    await colorCodeRepository.update(id, { status: 0 });
    return true;
  },

  /**
   * 色号卡导入
   * @param rows 已解析的 [{ code, name, category }]
   * @param sourceFile 来源文件名（留痕）
   * 已存在的色号更新名称/色系（不覆盖 code），不存在的插入。
   */
  async importRows(rows, sourceFile) {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const code = String(row.code ?? '').trim();
      if (!code) {
        skipped++;
        continue;
      }
      try {
        const exist = await colorCodeRepository.findByCode(code);
        if (exist) {
          await colorCodeRepository.update(exist.id, {
            name: row.name?.trim() || exist.name,
            category: row.category?.trim() || exist.category,
            sourceFile,
          });
          updated++;
        } else {
          await colorCodeRepository.create({
            code,
            name: row.name?.trim() || null,
            category: row.category?.trim() || null,
            sourceFile,
          });
          created++;
        }
      } catch (err) {
        errors.push({ row: i + 1, code, message: err.message });
      }
    }
    return { created, updated, skipped, failed: errors.length, errors };
  },
};

export default colorCodeService;
