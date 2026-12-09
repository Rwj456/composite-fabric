/**
 * 扎染工单服务层（底部组分：客户+色名）
 *
 * 业务规则：
 *  - 底部分配只记匹数（不产生重量），扎染按"投入匹数"送染；
 *  - 投入重量 = 投入匹数 × 底部池平均单匹重（系统自动推算，不可录入）；
 *  - 扎染后匹数/重量为产出，自动入"扎染库存"账（按客户+色名）；
 *  - 扎染不计算损耗；
 *  - 加工费 = 扎染单价 × 扎染后重量（单价独立计价，后端计算，不接受前端传入）；
 *  - 同一客户+色名允许多张扎染工单（分批送染），库存按色名聚合。
 *  重量 3 位小数、金额 2 位。
 */
import { getDb } from '../../db/index.js';
import { tiedyeOrderRepository } from './tiedyeOrder.repository.js';
import { allocationRepository } from '../allocation/allocation.repository.js';
import { customerRepository } from '../customer/customer.repository.js';
import { supplierService } from '../supplier/supplier.service.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { calcProcessingFee } from '../../utils/calc.js';
import { makeOrderNo, toNum, toNum0, round, ymd } from '../../utils/http.js';

const STATUS_LABEL = { 0: '待扎染', 1: '扎染中', 2: '已扎染' };

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'customer_id', 'width', 'gram_weight',
    'input_roll_count', 'input_weight', 'output_roll_count', 'output_weight',
    'unit_price', 'processing_fee', 'status']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  return out;
}

async function assertCustomerExists(customerId) {
  const row = await customerRepository.findById(customerId);
  if (!row) throw new NotFoundError('客户不存在');
  return row;
}

/** 底部池平均单匹重（kg/匹）：池无数据时返回 null */
async function avgRollWeight() {
  const pool = await allocationRepository.bottomPool();
  if (!(pool.totalRolls > 0)) return null;
  return round(pool.totalWeight / pool.totalRolls, 4);
}

export const tiedyeOrderService = {
  async list(query) {
    const { list, total } = await tiedyeOrderRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await tiedyeOrderRepository.findById(id);
    if (!row) throw new NotFoundError('扎染工单不存在');
    return decorate(row);
  },

  /** 历史色名（按客户收集，供 allow-create 下拉） */
  async colorNames(customerId) {
    return tiedyeOrderRepository.colorNames(customerId);
  },

  /** 扎染库存账（按客户+色名；customerId 可选，缺省全部） */
  async stock(customerId) {
    return tiedyeOrderRepository.stock(customerId);
  },

  /**
   * 开扎染工单：投入匹数必填；投入重量由系统按"投入匹数 × 池平均单匹重"自动推算（不接收录入）。
   * 若同时录入 outputWeight，视为「开单即完成称重」，直接落库计算结果并入库存账。
   */
  async create(dto) {
    await assertCustomerExists(dto.customerId);

    const inputRollCount = toNum0(dto.inputRollCount);
    if (!(inputRollCount > 0)) throw new BusinessError('请录入投入匹数', ErrorCode.VALIDATION);

    // 投入重量：系统自动推算（投入匹数 × 池平均单匹重），不接受录入
    const avg = await avgRollWeight();
    if (avg === null) {
      throw new BusinessError('底部总库存为空（无底部采购或未录总重量），无法推算投入重量', ErrorCode.VALIDATION);
    }
    const inputWeight = round(inputRollCount * avg, 3);

    const outputWeight = toNum(dto.outputWeight);
    const outputRollCount = toNum0(dto.outputRollCount);
    const unitPrice = toNum(dto.unitPrice);
    const hasOutput = outputWeight !== null && outputWeight > 0;

    const processingFee = hasOutput ? calcProcessingFee(unitPrice, outputWeight) : null;

    const db = getDb();
    const id = await db.transaction(async (tx) => {
      const datePrefix = `ZR${ymd()}`;
      const seq = await tiedyeOrderRepository.maxSeqOnDate(datePrefix);
      const orderNo = makeOrderNo('ZR', new Date(), seq + 1);

      const newId = await tiedyeOrderRepository.create(
        {
          orderNo,
          customerId: dto.customerId,
          colorName: dto.colorName,
          supplier: dto.supplier,
          width: dto.width,
          gramWeight: dto.gramWeight,
          inputRollCount,
          inputWeight,
          outputRollCount: hasOutput ? (outputRollCount || 0) : 0,
          outputWeight: hasOutput ? outputWeight : 0,
          unitPrice,
          processingFee,
          lossWeight: null,
          lossRate: null,
          tieDyeDate: dto.tieDyeDate ?? null,
          status: dto.status ?? (hasOutput ? 2 : 0),
          remark: dto.remark,
        },
        tx
      );
      return newId;
    });

    // 供应商字典维护：新输入的供应商自动登记为「扎染厂」
    await supplierService.registerSupplier(dto.supplier, 'tiedye').catch(() => {});
    return this.detail(id);
  },

  /** 更新扎染工单：录入/修改投入与产出，自动重算加工费（同步库存账） */
  async update(id, dto) {
    const current = await tiedyeOrderRepository.findById(id);
    if (!current) throw new NotFoundError('扎染工单不存在');

    // 加工费由后端计算；损耗已取消，同样不接受传入
    if (dto.processingFee !== undefined || dto.lossWeight !== undefined || dto.lossRate !== undefined) {
      throw new BusinessError(
        '扎染加工费由系统按公式计算，不允许手工修改',
        ErrorCode.TIEDYE_FEE_IMMUTABLE
      );
    }

    const nextInputRoll = dto.inputRollCount !== undefined ? toNum0(dto.inputRollCount) : toNum0(current.input_roll_count);
    if (!(nextInputRoll > 0)) throw new BusinessError('投入匹数必须大于 0', ErrorCode.VALIDATION);

    // 投入重量：系统按"投入匹数 × 池平均单匹重"推算，不接受录入；
    // 仅当匹数变化时按当前池均价重推，历史工单口径不随池价漂移
    let nextInputWeight = toNum(current.input_weight);
    if (dto.inputRollCount !== undefined && nextInputRoll !== toNum0(current.input_roll_count)) {
      const avg = await avgRollWeight();
      if (avg === null) {
        throw new BusinessError('底部总库存为空（无底部采购或未录总重量），无法推算投入重量', ErrorCode.VALIDATION);
      }
      nextInputWeight = round(nextInputRoll * avg, 3);
    }
    if (!(nextInputWeight > 0)) {
      const avg = await avgRollWeight();
      if (avg === null) {
        throw new BusinessError('底部总库存为空（无底部采购或未录总重量），无法推算投入重量', ErrorCode.VALIDATION);
      }
      nextInputWeight = round(nextInputRoll * avg, 3);
    }

    const nextOutput = dto.outputWeight !== undefined ? toNum(dto.outputWeight) : toNum(current.output_weight);
    const nextOutputRolls = dto.outputRollCount !== undefined ? toNum0(dto.outputRollCount) : toNum0(current.output_roll_count);
    const nextPrice = dto.unitPrice !== undefined ? toNum(dto.unitPrice) : toNum(current.unit_price);

    const patch = {};
    for (const k of ['supplier', 'width', 'gramWeight', 'tieDyeDate', 'status', 'remark']) {
      if (dto[k] !== undefined) patch[k] = dto[k];
    }
    patch.inputRollCount = nextInputRoll;
    patch.inputWeight = nextInputWeight;
    if (dto.outputRollCount !== undefined) patch.outputRollCount = nextOutputRolls;
    if (dto.outputWeight !== undefined) patch.outputWeight = nextOutput ?? 0;

    const hasOutput = nextOutput !== null && nextOutput > 0;
    patch.processingFee = hasOutput ? calcProcessingFee(nextPrice, nextOutput) : null;
    patch.lossWeight = null;
    patch.lossRate = null;

    await tiedyeOrderRepository.update(id, patch);
    if (dto.supplier !== undefined) {
      // 供应商字典维护：新输入的供应商自动登记为「扎染厂」
      await supplierService.registerSupplier(dto.supplier, 'tiedye').catch(() => {});
    }
    return this.detail(id);
  },

  async remove(id) {
    const current = await tiedyeOrderRepository.findById(id);
    if (!current) throw new NotFoundError('扎染工单不存在');
    await tiedyeOrderRepository.remove(id);
    return true;
  },

  /** 底部色名库存选项（某客户下有可用库存的色名，供复合工单出账配对） */
  async bottomOptions(customerId) {
    await assertCustomerExists(customerId);
    const rows = await tiedyeOrderRepository.stock(customerId);
    const avg = await avgRollWeight();
    return rows
      .filter((r) => r.stockRolls > 0)
      .map((r) => ({
        colorName: r.colorName,
        availableRolls: r.stockRolls,
        availableWeight: r.stockWeight,
        avgRollWeight: avg,
      }));
  },
};

export { decorate };
export default tiedyeOrderService;
