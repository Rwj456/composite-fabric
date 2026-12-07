/**
 * 客户服务层：承载业务规则，不依赖 HTTP 类型。
 */
import { customerRepository } from './customer.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';

export const customerService = {
  async list(query) {
    const { list, total } = await customerRepository.list(query);
    return { list, total, page: query.page, pageSize: query.pageSize };
  },

  async options() {
    return customerRepository.options();
  },

  async detail(id) {
    const row = await customerRepository.findById(id);
    if (!row) throw new NotFoundError('客户不存在');
    return row;
  },

  async create(dto) {
    const dup = await customerRepository.findByCode(dto.code);
    if (dup) throw new ConflictError(`客户编码 ${dto.code} 已存在`);
    const id = await customerRepository.create(dto);
    return this.detail(id);
  },

  async update(id, dto) {
    await this.detail(id);
    if (dto.code) {
      const dup = await customerRepository.findByCode(dto.code);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`客户编码 ${dto.code} 已被占用`);
    }
    await customerRepository.update(id, dto);
    return this.detail(id);
  },

  /** 停用：软删除优先，被引用时不允许物理删除 */
  async disable(id) {
    await this.detail(id);
    await customerRepository.update(id, { status: 0 });
    return this.detail(id);
  },

  async remove(id) {
    await this.detail(id);
    const used = await customerRepository.countUnits(id);
    if (used > 0) {
      throw new BusinessError(`该客户已被 ${used} 个生产单元引用，无法删除，请先停用`, ErrorCode.VALIDATION);
    }
    await customerRepository.remove(id);
    return true;
  },
};

export default customerService;
