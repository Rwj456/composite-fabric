/**
 * 供应商服务层：承载业务规则，不依赖 HTTP 类型。
 */
import { supplierRepository } from './supplier.repository.js';
import { supplierTypeRepository } from '../supplierType/supplierType.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';

export const supplierService = {
  async list(query) {
    const { list, total } = await supplierRepository.list(query);
    return { list, total, page: query.page, pageSize: query.pageSize };
  },

  async options(code) {
    return supplierRepository.options(code);
  },

  /** 校验类型存在并回传 id（create/update 共用） */
  async resolveTypeId(supplierTypeId) {
    if (supplierTypeId === undefined || supplierTypeId === null || supplierTypeId === '') return null;
    const type = await supplierTypeRepository.findById(Number(supplierTypeId));
    if (!type) throw new BusinessError('所选供应商类型不存在', ErrorCode.VALIDATION);
    return Number(type.id);
  },

  /**
   * 供应商字典维护：业务表单 allow-create 新输入的供应商自动登记。
   * @param {string} name 供应商名
   * @param {string} [typeCode] 当前业务环节类型 code（grey/dyeing/brushing/tiedye/composite），
   *                            传入时新登记的供应商自动归类；类型不存在则登记为未分类
   */
  async registerSupplier(name, typeCode) {
    const n = (name ?? '').trim();
    if (!n) return;
    const exist = await supplierRepository.findByName(n);
    if (exist) return;
    let typeId = null;
    if (typeCode) {
      const type = await supplierTypeRepository.findByCode(typeCode);
      if (type) typeId = Number(type.id);
    }
    await supplierRepository.create({ name: n, supplierTypeId: typeId });
  },

  async detail(id) {
    const row = await supplierRepository.findById(id);
    if (!row) throw new NotFoundError('供应商不存在');
    return row;
  },

  async create(dto) {
    const dup = await supplierRepository.findByName(dto.name);
    if (dup) throw new ConflictError(`供应商 ${dto.name} 已存在`);
    const supplierTypeId = await this.resolveTypeId(dto.supplierTypeId);
    const id = await supplierRepository.create({ ...dto, supplierTypeId });
    return this.detail(id);
  },

  async update(id, dto) {
    await this.detail(id);
    if (dto.name) {
      const dup = await supplierRepository.findByName(dto.name);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`供应商 ${dto.name} 已被占用`);
    }
    if (dto.supplierTypeId !== undefined) {
      dto.supplierTypeId = await this.resolveTypeId(dto.supplierTypeId);
    }
    await supplierRepository.update(id, dto);
    return this.detail(id);
  },

  /** 停用：软删除优先，被坯布批次引用时不允许物理删除 */
  async disable(id) {
    await this.detail(id);
    await supplierRepository.update(id, { status: 0 });
    return this.detail(id);
  },

  async remove(id) {
    const row = await this.detail(id);
    const used = await supplierRepository.countBatches(row.name);
    if (used > 0) {
      throw new BusinessError(`该供应商已被 ${used} 个采购批次引用，无法删除，请先停用`, ErrorCode.VALIDATION);
    }
    await supplierRepository.remove(id);
    return true;
  },
};

export default supplierService;
