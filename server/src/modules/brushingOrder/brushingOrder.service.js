/**
 * 摇绒工单服务层 ★损耗计算核心
 *
 * 业务规则（严格对齐设计稿 R3/R5/R7/R10/R11 + A4/A5）：
 *  R5  损耗分母 = 该生产单元白胚总重量 W_grey(U)
 *         lossWeight = W_grey(U) − outputWeight
 *         lossRate   = lossWeight / W_grey(U)
 *  R11/A4 加工费 = 摇绒单价 × 摇绒后总重量（后端计算，不接受前端传入）
 *  R10/A5 一个生产单元最多一张摇绒工单（40011）
 *  重量 3 位小数、比率 4 位小数
 */
import { getDb } from '../../db/index.js';
import { brushingOrderRepository } from './brushingOrder.repository.js';
import { allocationRepository } from '../allocation/allocation.repository.js';
import { dyeingOrderRepository } from '../dyeingOrder/dyeingOrder.repository.js';
import { customerColorRepository } from '../customerColor/customerColor.repository.js';
import { supplierService } from '../supplier/supplier.service.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { calcLoss, calcProcessingFee, lossLevel } from '../../utils/calc.js';
import { makeOrderNo, toNum, toNum0, round, ymd } from '../../utils/http.js';
import config from '../../config/index.js';

const STATUS_LABEL = { 0: '待摇绒', 1: '摇绒中', 2: '已完成' };

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'customer_color_id', 'customer_id', 'color_code_id', 'dyeing_order_id',
    'width', 'gram_weight', 'roll_count', 'output_weight', 'unit_price', 'processing_fee',
    'loss_weight', 'loss_rate', 'status', 'grey_weight', 'grey_roll_count', 'dyeing_input_weight']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  out.loss_level = lossLevel(out.loss_rate, config.loss);
  // 保证展示口径：损耗字段与白胚重量一致（以实时归集为准，避免历史快照与实际分配不一致）
  if (out.grey_weight !== null && out.grey_weight !== undefined && out.output_weight !== null) {
    const { lossWeight, lossRate } = calcLoss(out.grey_weight, out.output_weight);
    out.loss_weight = lossWeight;
    out.loss_rate = lossRate;
    out.loss_level = lossLevel(lossRate, config.loss);
  }
  return out;
}

export const brushingOrderService = {
  async list(query) {
    const { list, total } = await brushingOrderRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await brushingOrderRepository.findById(id);
    if (!row) throw new NotFoundError('摇绒工单不存在');
    return decorate(row);
  },

  /**
   * 开摇绒工单：录入摇绒后重量与单价 → 后端算损耗与加工费。
   * 若同时录入 outputWeight，视为「开单即完成称重」，直接落库计算结果。
   */
  async create(dto) {
    const unit = await customerColorRepository.findRaw(dto.customerColorId);
    if (!unit) throw new NotFoundError('生产单元（客户+色号）不存在');

    // R10/A5：一个生产单元最多一张摇绒工单
    const exist = await brushingOrderRepository.findByUnit(dto.customerColorId);
    if (exist) {
      throw new BusinessError(
        `该生产单元已存在摇绒工单（${exist.order_no}），每个生产单元仅允许一张`,
        ErrorCode.BRUSHING_EXISTS
      );
    }

    // R5：分母是该生产单元「面部」白胚总重量
    const grey = await allocationRepository.sumByUnit(dto.customerColorId);
    if (!(grey.faceWeight > 0)) {
      throw new BusinessError('该生产单元尚无「面部」白胚分配，无法计算损耗', ErrorCode.BRUSHING_NO_GREY);
    }

    // 若指定了印染工单，校验存在且属于同一生产单元
    let dyeingOrderId = dto.dyeingOrderId ?? null;
    if (dyeingOrderId) {
      const dye = await dyeingOrderRepository.findById(dyeingOrderId);
      if (!dye) throw new NotFoundError('印染工单不存在');
      if (Number(dye.customer_color_id) !== Number(dto.customerColorId)) {
        throw new BusinessError('印染工单与所选生产单元不一致', ErrorCode.VALIDATION);
      }
    } else {
      // 未指定则自动关联该单元的印染工单
      const dye = await dyeingOrderRepository.findByUnit(dto.customerColorId);
      if (dye) dyeingOrderId = Number(dye.id);
    }

    const outputWeight = toNum(dto.outputWeight);
    const unitPrice = toNum(dto.unitPrice);
    const hasOutput = outputWeight !== null && outputWeight > 0;

    const calc = hasOutput
      ? computeFields(grey.faceWeight, outputWeight, unitPrice)
      : { lossWeight: null, lossRate: null, processingFee: null };

    const db = getDb();
    const id = await db.transaction(async (tx) => {
      const datePrefix = `YRRO${ymd()}`;
      const seq = await brushingOrderRepository.maxSeqOnDate(datePrefix);
      const orderNo = makeOrderNo('YRRO', new Date(), seq + 1);

      const newId = await brushingOrderRepository.create(
        {
          orderNo,
          dyeingOrderId,
          customerColorId: dto.customerColorId,
          supplier: dto.supplier,
          width: dto.width,
          gramWeight: dto.gramWeight,
          rollCount: dto.rollCount ?? grey.rolls,
          outputWeight: hasOutput ? outputWeight : 0,
          unitPrice,
          processingFee: calc.processingFee,
          lossWeight: calc.lossWeight,
          lossRate: calc.lossRate,
          brushingDate: dto.brushingDate ?? null,
          status: dto.status ?? (hasOutput ? 2 : 0),
          remark: dto.remark,
        },
        tx
      );
      if (Number(unit.status) < 1) {
        await customerColorRepository.update(dto.customerColorId, { status: 1 }, tx);
      }
      return newId;
    });

    // 供应商字典维护：新输入的供应商自动登记为「摇粒厂」
    await supplierService.registerSupplier(dto.supplier, 'brushing').catch(() => {});
    return this.detail(id);
  },

  /** 更新摇绒工单：录入/修改摇绒后重量与单价，自动重算损耗与加工费 */
  async update(id, dto) {
    const current = await brushingOrderRepository.findById(id);
    if (!current) throw new NotFoundError('摇绒工单不存在');

    // R11：加工费只读
    if (dto.processingFee !== undefined) {
      throw new BusinessError('摇绒加工费由系统按「单价 × 摇绒后重量」计算，不允许手工修改', ErrorCode.BRUSHING_FEE_IMMUTABLE);
    }

    const grey = await allocationRepository.sumByUnit(current.customer_color_id);
    const greyDenominator = grey.faceWeight > 0 ? grey.faceWeight : toNum0(current.grey_weight);
    const nextOutput = dto.outputWeight !== undefined ? toNum(dto.outputWeight) : toNum(current.output_weight);
    const nextPrice = dto.unitPrice !== undefined ? toNum(dto.unitPrice) : toNum(current.unit_price);

    const patch = {};
    for (const k of ['supplier', 'width', 'gramWeight', 'rollCount', 'brushingDate', 'status', 'remark']) {
      if (dto[k] !== undefined) patch[k] = dto[k];
    }
    if (dto.outputWeight !== undefined) patch.outputWeight = nextOutput ?? 0;
    if (dto.unitPrice !== undefined) patch.unitPrice = nextPrice;

    // 只要白胚重量 / 摇绒后重量 / 单价 任一变化，就重算全部派生字段
    const hasOutput = nextOutput !== null && nextOutput > 0;
    if (hasOutput) {
      const calc = computeFields(greyDenominator, nextOutput, nextPrice);
      patch.lossWeight = calc.lossWeight;
      patch.lossRate = calc.lossRate;
      patch.processingFee = calc.processingFee;
    } else {
      patch.lossWeight = null;
      patch.lossRate = null;
      patch.processingFee = null;
    }

    await brushingOrderRepository.update(id, patch);
    if (dto.supplier !== undefined) {
      // 供应商字典维护：新输入的供应商自动登记为「摇粒厂」
      await supplierService.registerSupplier(dto.supplier, 'brushing').catch(() => {});
    }

    // 复合环节接管最终完成：摇绒完成只保证生产单元处于「生产中」，复合完成才置「已完成」
    const finalStatus = patch.status !== undefined ? Number(patch.status) : Number(current.status);
    if (finalStatus === 2) {
      const unit = await customerColorRepository.findRaw(current.customer_color_id);
      if (unit && Number(unit.status) < 1) {
        await customerColorRepository.update(current.customer_color_id, { status: 1 });
      }
    }
    return this.detail(id);
  },

  async remove(id) {
    const current = await brushingOrderRepository.findById(id);
    if (!current) throw new NotFoundError('摇绒工单不存在');
    await brushingOrderRepository.remove(id);
    return true;
  },

  /** 供报表/看板复用：生产单元损耗明细 */
  async unitLoss(customerColorId) {
    const unit = await customerColorRepository.findById(customerColorId);
    if (!unit) throw new NotFoundError('生产单元不存在');
    const brushing = await brushingOrderRepository.findByUnit(customerColorId);
    const greyWeight = toNum0(unit.grey_weight);
    const brushWeight = brushing ? toNum0(brushing.output_weight) : 0;
    const { lossWeight, lossRate } = greyWeight ? calcLoss(greyWeight, brushWeight) : { lossWeight: null, lossRate: null };
    return {
      customerColorId: Number(customerColorId),
      customerName: unit.customer_name,
      colorCode: unit.color_code,
      greyWeight: round(greyWeight, 3),
      brushWeight: round(brushWeight, 3),
      lossWeight,
      lossRate,
      lossLevel: lossLevel(lossRate, config.loss),
      hasBrushing: Boolean(brushing),
    };
  },
};

/** 统一计算派生字段 */
function computeFields(greyWeight, outputWeight, unitPrice) {
  const { lossWeight, lossRate } = calcLoss(greyWeight, outputWeight);
  const processingFee = calcProcessingFee(unitPrice, outputWeight);
  return { lossWeight, lossRate, processingFee };
}

export { decorate };
export default brushingOrderService;
