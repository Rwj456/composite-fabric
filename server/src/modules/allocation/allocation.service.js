/**
 * 白胚分配服务层 ★核心枢纽
 *
 * 业务规则（严格对齐设计稿 R1/R2/R6）：
 *  R1 同一批次累计分配匹数 ≤ 批次匹数
 *  R2 分配重量 = 单匹重量 × 分配匹数；单匹重量 = 批次总重量 / 批次总匹数（快照落库）
 *  R6 已被印染工单引用的分配不可改/删（需先撤销印染工单）
 *  多步写入使用事务：写分配 + 刷新批次状态
 */
import { getDb } from '../../db/index.js';
import { allocationRepository } from './allocation.repository.js';
import { greyBatchRepository } from '../greyBatch/greyBatch.repository.js';
import { customerColorRepository } from '../customerColor/customerColor.repository.js';
import { customerRepository } from '../customer/customer.repository.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { calcUnitWeight, calcAllocatedWeight } from '../../utils/calc.js';
import { toNum, toNum0, round } from '../../utils/http.js';

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'grey_batch_id', 'customer_color_id', 'roll_count', 'unit_weight', 'allocated_weight',
    'batch_roll_count', 'batch_total_weight', 'customer_id', 'color_code_id']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  return out;
}

export const allocationService = {
  async listByBatch(batchId) {
    const batch = await greyBatchRepository.findById(batchId);
    if (!batch) throw new NotFoundError('白胚批次不存在');
    const list = await allocationRepository.listByBatch(batchId);
    return {
      batch: {
        id: toNum(batch.id),
        batchNo: batch.batch_no,
        rollCount: toNum(batch.roll_count),
        totalWeight: toNum(batch.total_weight),
        allocatedRollCount: toNum(batch.allocated_roll_count),
        remainRollCount: toNum(batch.remain_roll_count),
        remainWeight: toNum(batch.remain_weight),
        unitWeight: round(toNum0(batch.total_weight) / Math.max(1, toNum0(batch.roll_count)), 4),
        status: toNum(batch.status),
        statusLabel: batch.status_label ?? null,
      },
      list: list.map(decorate),
    };
  },

  async list(query) {
    const { list, total } = await allocationRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  /**
   * 分配到生产单元（面部）或客户+色名（底部），事务
   * @returns 分配快照 + 批次剩余匹数
   */
  async allocate(batchId, dto) {
    const isBottom = dto.component === 'bottom';

    let customerColorId = null;
    let customerId = null;
    let bottomColorName = null;
    let unit = null;
    let batch = null;
    if (isBottom) {
      // 底部：池分配，不关联来源采购批次（batchId 忽略）
      const customer = await customerRepository.findById(dto.customerId);
      if (!customer) throw new NotFoundError('客户不存在');
      customerId = Number(dto.customerId);
      bottomColorName = String(dto.bottomColorName || '').trim();
    } else {
      if (!batchId) throw new BusinessError('请选择白胚批次', ErrorCode.VALIDATION);
      batch = await greyBatchRepository.findRaw(batchId);
      if (!batch) throw new NotFoundError('白胚批次不存在');
      // 分配组分必须与批次用途一致
      if ((batch.component || 'face') !== (dto.component ?? 'face')) {
        throw new BusinessError(
          `所选批次为「${(batch.component || 'face') === 'bottom' ? '底部' : '面部'}」用途，请选择对应用途的批次`,
          ErrorCode.VALIDATION
        );
      }
      unit = await customerColorRepository.findRaw(dto.customerColorId);
      if (!unit) throw new NotFoundError('生产单元（客户+色号）不存在');
      customerColorId = Number(dto.customerColorId);
    }

    const rollCount = toNum0(dto.rollCount);
    if (!(rollCount > 0)) throw new BusinessError('分配匹数必须大于 0', ErrorCode.VALIDATION);

    // 面部：单匹重量快照 × 匹数；底部：只记匹数（不产生重量，按池匹数校验）
    let unitWeight = 0;
    let allocatedWeight = 0;
    let pool = null;
    let batchRolls = 0;
    let batchWeight = 0;
    if (isBottom) {
      pool = await allocationRepository.bottomPool();
      if (rollCount > pool.remainRolls) {
        throw new BusinessError(
          `分配匹数超出底部总库存剩余匹数（剩余 ${pool.remainRolls} 匹，本次 ${rollCount} 匹）`,
          ErrorCode.ALLOCATION_OVER_ROLL
        );
      }
    } else {
      batchRolls = toNum0(batch.roll_count);
      batchWeight = toNum0(batch.total_weight);
      if (!(batchRolls > 0) || !(batchWeight > 0)) {
        throw new BusinessError('批次匹数或总重量为 0，无法分配', ErrorCode.VALIDATION);
      }
      unitWeight = calcUnitWeight(batchWeight, batchRolls);
      allocatedWeight = calcAllocatedWeight(unitWeight, rollCount);
    }

    const db = getDb();
    const result = await db.transaction(async (tx) => {
      if (isBottom) {
        // R1'：底部按总量池匹数校验（锁内再校验，防并发超分）
        const live = await allocationRepository.bottomPool(tx);
        if (rollCount > live.remainRolls) {
          throw new BusinessError(
            `分配匹数超出底部总库存剩余匹数（剩余 ${live.remainRolls} 匹，本次 ${rollCount} 匹）`,
            ErrorCode.ALLOCATION_OVER_ROLL
          );
        }
      } else {
        // R1：面部按匹数校验（锁内再校验，防并发超分）
        const usedRolls = await allocationRepository.sumRollsByBatch(batchId, null, tx);
        if (usedRolls + rollCount > batchRolls) {
          throw new BusinessError(
            `分配匹数超出剩余匹数（剩余 ${batchRolls - usedRolls} 匹，本次 ${rollCount} 匹）`,
            ErrorCode.ALLOCATION_OVER_ROLL
          );
        }
      }

      const id = await allocationRepository.create(
        { greyBatchId: isBottom ? null : batchId, component: dto.component ?? 'face', customerColorId, customerId, bottomColorName, rollCount, unitWeight, allocatedWeight: isBottom ? 0 : allocatedWeight, operator: dto.operator },
        tx
      );

      // 刷新批次状态——仅面部（底部为池分配，不落批次）
      if (!isBottom) {
        const status = (await allocationRepository.sumRollsByBatch(batchId, null, tx)) >= batchRolls ? 2 : 1;
        await greyBatchRepository.update(batchId, { status }, tx);
        // 推进生产单元状态（待生产 → 生产中）——必须在事务内执行（传 tx）
        if (Number(unit.status) === 0) {
          await customerColorRepository.update(customerColorId, { status: 1 }, tx);
        }
      }

      return { id, unitWeight, allocatedWeight };
    });

    const out = {
      id: result.id,
      component: dto.component ?? 'face',
      customerColorId,
      customerId,
      bottomColorName,
      rollCount,
      unitWeight: result.unitWeight,
      allocatedWeight: result.allocatedWeight,
    };
    if (isBottom) {
      const after = await allocationRepository.bottomPool();
      out.pool = after;
    } else {
      out.greyBatchId = batchId;
      out.remainWeight = round(batchWeight - await allocationRepository.sumWeightByBatch(batchId), 3);
      out.remainRollCount = toNum0(batchRolls) - toNum0(await allocationRepository.sumRollsByBatch(batchId));
    }
    return out;
  },

  /** 修改分配（未引用时），重新计算重量并刷新批次状态 */
  async update(id, dto) {
    const alloc = await allocationRepository.findById(id);
    if (!alloc) throw new NotFoundError('分配记录不存在');

    // R6：面部已被印染工单引用不可改（底部为池匹数记录，可自由调整）
    const ref = alloc.component === 'bottom'
      ? null
      : await allocationRepository.isReferencedByDyeing(alloc.customer_color_id);
    if (ref) {
      throw new BusinessError(
        `该生产单元已开具印染工单（${ref.order_no}），请先撤销印染工单再修改分配`,
        ErrorCode.ALLOCATION_REFERENCED
      );
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      const isBottom = alloc.component === 'bottom';
      const patch = {};
      if (dto.operator !== undefined) patch.operator = dto.operator;
      if (isBottom) {
        // 底部：只维护匹数，容量按总量池校验（排除自身后总匹数 ≤ 池总匹数）
        if (dto.rollCount !== undefined) {
          const rollCount = toNum0(dto.rollCount);
          if (!(rollCount > 0)) throw new BusinessError('分配匹数必须大于 0', ErrorCode.VALIDATION);
          const pool = await allocationRepository.bottomPool(tx);
          const remainOthers = pool.remainRolls + toNum0(alloc.roll_count);
          if (rollCount > remainOthers) {
            throw new BusinessError(
              `分配匹数超出底部总库存剩余匹数（剩余 ${remainOthers} 匹，本次 ${rollCount} 匹）`,
              ErrorCode.ALLOCATION_OVER_ROLL
            );
          }
          patch.rollCount = rollCount;
        }
      } else if (dto.rollCount !== undefined) {
        const rollCount = toNum0(dto.rollCount);
        if (!(rollCount > 0)) throw new BusinessError('分配匹数必须大于 0', ErrorCode.VALIDATION);

        const batch = await greyBatchRepository.findRaw(alloc.grey_batch_id);
        const batchRolls = toNum0(batch.roll_count);
        const batchWeight = toNum0(batch.total_weight);
        const usedOthers = await allocationRepository.sumRollsByBatch(alloc.grey_batch_id, id, tx);
        if (usedOthers + rollCount > batchRolls) {
          throw new BusinessError(
            `分配匹数超出剩余匹数（剩余 ${batchRolls - usedOthers} 匹，本次 ${rollCount} 匹）`,
            ErrorCode.ALLOCATION_OVER_ROLL
          );
        }
        const unitWeight = calcUnitWeight(batchWeight, batchRolls);
        patch.rollCount = rollCount;
        patch.unitWeight = unitWeight;
        patch.allocatedWeight = calcAllocatedWeight(unitWeight, rollCount);
      }
      await allocationRepository.update(id, patch, tx);

      // 刷新批次状态——仅面部（底部为池分配，不落批次，撤销/修改自然回池）
      if (!isBottom) {
        const batch = await greyBatchRepository.findRaw(alloc.grey_batch_id);
        const totalUsed = await allocationRepository.sumRollsByBatch(alloc.grey_batch_id, null, tx);
        const status = totalUsed === 0 ? 0 : totalUsed >= toNum0(batch.roll_count) ? 2 : 1;
        await greyBatchRepository.update(alloc.grey_batch_id, { status }, tx);
      }
    });

    return decorate(await allocationRepository.findById(id));
  },

  async remove(id) {
    const alloc = await allocationRepository.findById(id);
    if (!alloc) throw new NotFoundError('分配记录不存在');
    const ref = alloc.component === 'bottom'
      ? null
      : await allocationRepository.isReferencedByDyeing(alloc.customer_color_id);
    if (ref) {
      throw new BusinessError(
        `该生产单元已开具印染工单（${ref.order_no}），请先撤销印染工单再删除分配`,
        ErrorCode.ALLOCATION_REFERENCED
      );
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      await allocationRepository.remove(id, tx);
      // 刷新批次状态——仅面部（底部为池分配，撤销自然回池）
      if (alloc.component !== 'bottom') {
        const batch = await greyBatchRepository.findRaw(alloc.grey_batch_id);
        const totalUsed = await allocationRepository.sumRollsByBatch(alloc.grey_batch_id, null, tx);
        const status = totalUsed === 0 ? 0 : totalUsed >= toNum0(batch.roll_count) ? 2 : 1;
        await greyBatchRepository.update(alloc.grey_batch_id, { status }, tx);
      }
    });
    return true;
  },

  /** 供印染服务调用：取该生产单元白胚汇总 */
  async unitGreySummary(customerColorId, runner = null) {
    return allocationRepository.sumByUnit(customerColorId, runner);
  },
};

export { decorate };
export default allocationService;
