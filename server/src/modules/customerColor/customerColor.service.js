/**
 * 生产单元服务层。
 * 业务规则：
 *  - 唯一键 (customer_id, color_code_id)，重复挂接报错
 *  - 已被分配/印染/摇绒引用的单元不可删除
 *  - 状态：0待生产 → 1生产中 → 2已完成（由下游接口自动推进）
 */
import { customerColorRepository } from './customerColor.repository.js';
import { customerRepository } from '../customer/customer.repository.js';
import { colorCodeRepository } from '../colorCode/colorCode.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import config from '../../config/index.js';
import { toNum } from '../../utils/http.js';
import { lossLevel } from '../../utils/calc.js';

const STATUS_LABEL = { 0: '待生产', 1: '生产中', 2: '已完成' };

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'customer_id', 'color_code_id', 'status', 'grey_weight', 'grey_roll_count', 'brush_weight', 'loss_weight',
    'bottom_grey_weight', 'total_grey_weight', 'tiedye_input_weight', 'tiedye_output_weight']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  out.loss_rate = toNum(out.loss_rate);
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  out.loss_level = lossLevel(out.loss_rate, config.loss);
  return out;
}

export const customerColorService = {
  async list(query) {
    const { list, total } = await customerColorRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await customerColorRepository.findById(id);
    if (!row) throw new NotFoundError('生产单元不存在');
    return decorate(row);
  },

  async create({ customerId, colorCodeId, demandRemark, status }) {
    const customer = await customerRepository.findById(customerId);
    if (!customer) throw new NotFoundError('客户不存在');
    const color = await colorCodeRepository.findById(colorCodeId);
    if (!color) throw new NotFoundError('色号不存在');

    const dup = await customerColorRepository.findByPair(customerId, colorCodeId);
    if (dup) throw new ConflictError('该客户已挂接此色号（生产单元已存在）');

    const id = await customerColorRepository.create({
      customerId, colorCodeId, demandRemark, status: status ?? 0,
    });
    return this.detail(id);
  },

  /** 批量挂接：一个客户一次挂多个色号（前端矩阵勾选） */
  async batchCreate({ customerId, colorCodeIds, demandRemark }) {
    const customer = await customerRepository.findById(customerId);
    if (!customer) throw new NotFoundError('客户不存在');
    const created = [];
    const skipped = [];
    for (const cid of colorCodeIds) {
      const dup = await customerColorRepository.findByPair(customerId, cid);
      if (dup) { skipped.push({ colorCodeId: cid, reason: '已存在' }); continue; }
      const color = await colorCodeRepository.findById(cid);
      if (!color) { skipped.push({ colorCodeId: cid, reason: '色号不存在' }); continue; }
      const id = await customerColorRepository.create({ customerId, colorCodeId: cid, demandRemark });
      created.push(id);
    }
    return { createdCount: created.length, skippedCount: skipped.length, skipped };
  },

  async update(id, dto) {
    await this.detail(id);
    await customerColorRepository.update(id, dto);
    return this.detail(id);
  },

  /** 推进状态（供印染/摇绒服务内部调用） */
  async updateStatus(id, status) {
    await customerColorRepository.update(id, { status });
  },

  async remove(id) {
    await this.detail(id);
    const refs = await customerColorRepository.countReferences(id);
    if (refs.total > 0) {
      throw new BusinessError(
        `该生产单元已被引用（分配 ${refs.allocations} / 印染 ${refs.dyeing} / 摇绒 ${refs.brushing}），请先解除下游单据`,
        ErrorCode.VALIDATION
      );
    }
    await customerColorRepository.remove(id);
    return true;
  },

  async matrix() {
    const data = await customerColorRepository.matrix();
    return data;
  },

  /** 供下拉级联：客户 + 色号 + 单元 */
  async selector() {
    const list = await customerColorRepository.list({ offset: 0, limit: 1000 });
    return list.list.map((r) => ({
      id: toNum(r.id),
      label: `${r.customer_short_name || r.customer_name} · ${r.color_code}`,
      customerId: toNum(r.customer_id),
      customerName: r.customer_name,
      colorCodeId: toNum(r.color_code_id),
      colorCode: r.color_code,
      colorName: r.color_name,
      status: toNum(r.status),
      statusLabel: STATUS_LABEL[Number(r.status)] ?? '未知',
    }));
  },
};

export { decorate };
export default customerColorService;
