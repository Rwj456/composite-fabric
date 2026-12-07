/**
 * 供应商类型服务层：承载业务规则，不依赖 HTTP 类型。
 *
 * 设计：
 *  - 内置五种业务类型（code 固定，name 可改），code 是业务下拉过滤的稳定锚点
 *  - 自定义类型 code 自动生成（c_ 前缀），不会与业务环节绑定，仅作档案分类
 *  - 内置类型禁止删除，防止业务下拉过滤悬空；被供应商引用的类型也禁止删除
 */
import { supplierTypeRepository } from './supplierType.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';

/** 内置业务类型 code（业务环节下拉按此过滤） */
export const BUILT_IN_CODES = ['grey', 'dyeing', 'brushing', 'tiedye', 'composite'];

export const supplierTypeService = {
  async list() {
    return supplierTypeRepository.list();
  },

  async detail(id) {
    const row = await supplierTypeRepository.findById(id);
    if (!row) throw new NotFoundError('供应商类型不存在');
    return row;
  },

  async create(dto) {
    const dup = await supplierTypeRepository.findByName(dto.name);
    if (dup) throw new ConflictError(`类型名称「${dto.name}」已存在`);
    if (dto.code) {
      const dupCode = await supplierTypeRepository.findByCode(dto.code);
      if (dupCode) throw new ConflictError(`类型编码 ${dto.code} 已被占用`);
    }
    // 自定义类型：code 自动生成，保证唯一
    const code = dto.code || `c_${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;
    const id = await supplierTypeRepository.create({ ...dto, code });
    return this.detail(id);
  },

  async update(id, dto) {
    const current = await this.detail(id);
    if (dto.name) {
      const dup = await supplierTypeRepository.findByName(dto.name);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`类型名称「${dto.name}」已被占用`);
    }
    // code 不可修改（业务过滤锚点）
    await supplierTypeRepository.update(id, { ...dto, code: undefined });
    return this.detail(id);
  },

  async remove(id) {
    const current = await this.detail(id);
    if (BUILT_IN_CODES.includes(current.code)) {
      throw new BusinessError('内置业务类型不可删除（可修改名称或停用）', ErrorCode.VALIDATION);
    }
    const used = await supplierTypeRepository.countSuppliers(id);
    if (used > 0) {
      throw new BusinessError(`该类型下仍有 ${used} 家供应商，无法删除，请先调整供应商类型`, ErrorCode.VALIDATION);
    }
    await supplierTypeRepository.remove(id);
    return true;
  },
};

export default supplierTypeService;
