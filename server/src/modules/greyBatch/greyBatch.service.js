/**
 * 白胚批次服务层。
 * 业务规则：
 *  - 总价 = 单价 × 总重量（未传则自动计算）
 *  - 状态：0已采购 → 1部分分配 → 2已分配完（由分配服务推进）
 *  - 已有分配记录时，不允许减少匹数/重量至低于已分配量
 */
import { greyBatchRepository } from './greyBatch.repository.js';
import { supplierService } from '../supplier/supplier.service.js';
import { machineRepository } from '../machine/machine.repository.js';
import { ConflictError, NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { calcTotalAmount } from '../../utils/calc.js';
import { toNum, toNum0, round } from '../../utils/http.js';

const STATUS_LABEL = { 0: '已采购', 1: '部分分配', 2: '已分配完' };

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  const numFields = [
    'id', 'unit_price', 'width', 'gram_weight', 'roll_count', 'total_weight', 'total_amount',
    'status', 'allocated_roll_count', 'allocated_weight', 'remain_roll_count', 'remain_weight',
    'allocation_count',
  ];
  for (const f of numFields) if (out[f] !== undefined) out[f] = toNum(out[f]);
  out.unit_weight = out.roll_count ? round(toNum0(out.total_weight) / toNum0(out.roll_count), 4) : 0;
  // 底部批次不记单匹重量
  if (out.component === 'bottom') out.unit_weight = null;
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  return out;
}

export const greyBatchService = {
  async list(query) {
    const { list, total } = await greyBatchRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await greyBatchRepository.findById(id);
    if (!row) throw new NotFoundError('白胚批次不存在');
    return decorate(row);
  },

  async suppliers() {
    const rows = await greyBatchRepository.suppliers();
    return rows.map((r) => r.supplier);
  },

  async inventory(filters = {}) {
    const row = await greyBatchRepository.inventory(filters);
    return {
      batchCount: toNum0(row.batch_count),
      totalRolls: toNum0(row.total_rolls),
      totalWeight: round(row.total_weight, 3),
      totalAmount: round(row.total_amount, 2),
      allocatedRolls: toNum0(row.allocated_rolls),
      allocatedWeight: round(row.allocated_weight, 3),
      remainRolls: toNum0(row.total_rolls) - toNum0(row.allocated_rolls),
      remainWeight: round(toNum0(row.total_weight) - toNum0(row.allocated_weight), 3),
    };
  },

  /** 供应商字典维护：批次表单中新输入的供应商自动登记为「白胚厂」（存在即忽略） */
  async registerSupplier(name) {
    await supplierService.registerSupplier(name, 'grey').catch(() => {});
  },

  /** 校验机台存在并回传 id（create/update 共用；null = 未指定） */
  async resolveMachineId(machineId) {
    if (machineId === undefined || machineId === null || machineId === '') return null;
    const machine = await machineRepository.findById(Number(machineId));
    if (!machine) throw new BusinessError('所选机台不存在', ErrorCode.VALIDATION);
    return Number(machine.id);
  },

  async create(dto) {
    if (dto.batchNo) {
      const dup = await greyBatchRepository.findByNo(dto.batchNo);
      if (dup) throw new ConflictError(`批次号 ${dto.batchNo} 已存在`);
    }
    if (!(toNum0(dto.rollCount) > 0)) throw new BusinessError('匹数必须大于 0', ErrorCode.VALIDATION);
    if (!(toNum0(dto.totalWeight) > 0)) throw new BusinessError('总重量必须大于 0', ErrorCode.VALIDATION);

    const totalAmount = dto.totalAmount !== undefined && dto.totalAmount !== null && dto.totalAmount !== ''
      ? round(dto.totalAmount, 2)
      : calcTotalAmount(dto.unitPrice, dto.totalWeight);

    const machineId = await this.resolveMachineId(dto.machineId);
    const id = await greyBatchRepository.create({ ...dto, machineId, component: dto.component ?? 'face', totalAmount, status: 0 });
    await this.registerSupplier(dto.supplier);
    return this.detail(id);
  },

  async update(id, dto) {
    const current = await greyBatchRepository.findById(id);
    if (!current) throw new NotFoundError('白胚批次不存在');

    if (dto.batchNo && dto.batchNo !== current.batch_no) {
      const dup = await greyBatchRepository.findByNo(dto.batchNo);
      if (dup && Number(dup.id) !== Number(id)) throw new ConflictError(`批次号 ${dto.batchNo} 已被占用`);
    }

    // 不能改到低于已分配量
    const allocatedRolls = toNum0(current.allocated_roll_count);
    const allocatedWeight = toNum0(current.allocated_weight);
    if (dto.rollCount !== undefined && toNum0(dto.rollCount) < allocatedRolls) {
      throw new BusinessError(`匹数不能小于已分配匹数（${allocatedRolls}）`, ErrorCode.VALIDATION);
    }
    if (dto.totalWeight !== undefined && toNum0(dto.totalWeight) < allocatedWeight) {
      throw new BusinessError(`总重量不能小于已分配重量（${allocatedWeight} kg）`, ErrorCode.VALIDATION);
    }

    // 若单价或总重量变动且未显式给总价，则重算总价
    const nextUnitPrice = dto.unitPrice !== undefined ? dto.unitPrice : current.unit_price;
    const nextTotalWeight = dto.totalWeight !== undefined ? dto.totalWeight : current.total_weight;
    const patch = { ...dto };
    // 用途创建后不可修改（分配/下游按用途挂接）
    delete patch.component;
    if (dto.machineId !== undefined) {
      patch.machineId = await this.resolveMachineId(dto.machineId);
    }
    if ((dto.unitPrice !== undefined || dto.totalWeight !== undefined) && dto.totalAmount === undefined) {
      patch.totalAmount = calcTotalAmount(nextUnitPrice, nextTotalWeight);
    }

    await greyBatchRepository.update(id, patch);
    if (dto.supplier !== undefined) await this.registerSupplier(dto.supplier);
    return this.detail(id);
  },

  /** 内部：按已分配匹数重算状态 */
  async refreshStatus(id) {
    const row = await greyBatchRepository.findById(id);
    if (!row) return;
    const rolls = toNum0(row.roll_count);
    const allocated = toNum0(row.allocated_roll_count);
    const status = allocated === 0 ? 0 : allocated >= rolls ? 2 : 1;
    if (Number(row.status) !== status) {
      await greyBatchRepository.update(id, { status });
    }
  },

  async remove(id) {
    const row = await greyBatchRepository.findById(id);
    if (!row) throw new NotFoundError('白胚批次不存在');
    if (toNum0(row.allocation_count) > 0) {
      throw new BusinessError('该批次已有分配记录，请先删除分配明细', ErrorCode.VALIDATION);
    }
    await greyBatchRepository.remove(id);
    return true;
  },
};

export { decorate };
export default greyBatchService;
