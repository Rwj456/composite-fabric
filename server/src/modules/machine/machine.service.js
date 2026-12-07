/**
 * 机台服务层：承载业务规则，不依赖 HTTP 类型。
 * 业务规则：
 *  - 名称唯一（如"1#"）；重名 409
 *  - 被白胚批次引用时禁止删除（可停用）
 *  - 列表直接带批次统计，"未指定机台"批次单独一行（unassigned=true），选填不漏统
 */
import { machineRepository } from './machine.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';

export const machineService = {
  async list() {
    const list = await machineRepository.listWithStats();
    const unassigned = await machineRepository.unassignedStats();
    // "未指定机台"有批次时追加末行，保证选填口径不漏统
    if (unassigned && unassigned.batch_count > 0) {
      list.push({
        id: null,
        name: '未指定机台',
        sort: null,
        status: null,
        remark: '入库时未选择机台的历史/暂定批次',
        unassigned: true,
        batch_count: unassigned.batch_count,
        total_rolls: unassigned.total_rolls,
        total_weight: unassigned.total_weight,
        total_amount: unassigned.total_amount,
      });
    }
    return list;
  },

  async options() {
    return machineRepository.options();
  },

  async detail(id) {
    const row = await machineRepository.findById(id);
    if (!row) throw new NotFoundError('机台不存在');
    return row;
  },

  async create(dto) {
    const dup = await machineRepository.findByName(dto.name);
    if (dup) throw new ConflictError(`机台「${dto.name}」已存在`);
    const id = await machineRepository.create(dto);
    return this.detail(id);
  },

  async update(id, dto) {
    await this.detail(id);
    if (dto.name) {
      const dup = await machineRepository.findByName(dto.name);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`机台「${dto.name}」已被占用`);
    }
    await machineRepository.update(id, dto);
    return this.detail(id);
  },

  /** 停用：不出现在入库下拉，但保留统计与历史关联 */
  async disable(id) {
    await this.detail(id);
    await machineRepository.update(id, { status: 0 });
    return this.detail(id);
  },

  async remove(id) {
    const row = await this.detail(id);
    const used = await machineRepository.countBatches(id);
    if (used > 0) {
      throw new BusinessError(`该机台已被 ${used} 个采购批次引用，无法删除，请先停用`, ErrorCode.VALIDATION);
    }
    await machineRepository.remove(id);
    return true;
  },
};

export default machineService;
