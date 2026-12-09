/**
 * 复合工单服务层 ★双组分汇合（链路末环）
 *
 * 业务规则：
 *  - 面部投入 = 该生产单元摇绒后总重量（快照，自动归集，只读）
 *  - 底部投入 = 按"客户+色名"从扎染库存出账：手动录入本次使用匹数与投入重量；
 *    使用匹数不得超过该色名的可用库存匹数（扎染产出 − 已复合出账）
 *  - 总投入 = 面部投入 + 底部投入
 *  - 复合损耗：lossWeight = 总投入 − 复合后重量；lossRate = lossWeight / 总投入
 *  - 加工费 = 米数 × 复合单价(元/m)（按米数计价，后端计算，不接受前端传入）
 *  - 一个生产单元最多一张复合工单（40016）
 *  - 复合完成（status=2）→ 生产单元置为已完成（链路收尾）
 *  重量 3 位小数、比率 4 位小数、金额 2 位。
 */
import { getDb } from '../../db/index.js';
import { compositeOrderRepository } from './compositeOrder.repository.js';
import { brushingOrderRepository } from '../brushingOrder/brushingOrder.repository.js';
import { tiedyeOrderRepository } from '../tiedyeOrder/tiedyeOrder.repository.js';
import { customerColorRepository } from '../customerColor/customerColor.repository.js';
import { supplierService } from '../supplier/supplier.service.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { calcLoss, lossLevel } from '../../utils/calc.js';
import { makeOrderNo, toNum, toNum0, round, ymd } from '../../utils/http.js';
import config from '../../config/index.js';

const STATUS_LABEL = { 0: '待复合', 1: '复合中', 2: '已完成' };

function decorate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'customer_color_id', 'customer_id', 'color_code_id', 'brushing_order_id',
    'width', 'gram_weight', 'meter_count', 'output_weight', 'output_roll_count', 'input_weight',
    'bottom_input_weight', 'bottom_rolls_used', 'unit_price',
    'processing_fee', 'material_cost', 'loss_weight', 'loss_rate', 'status',
    'brushing_output_weight', 'tiedye_output_weight', 'shipped_rolls', 'shipped_weight']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  out.loss_level = lossLevel(out.loss_rate, config.loss);
  // 保证展示口径：损耗以实时面/底投入之和为分母
  const faceInput = toNum0(out.brushing_output_weight ?? out.input_weight);
  const bottomInput = toNum0(out.bottom_input_weight);
  const totalInput = faceInput + bottomInput;
  if (totalInput > 0 && out.output_weight !== null && out.output_weight !== undefined) {
    const { lossWeight, lossRate } = calcLoss(totalInput, out.output_weight);
    out.loss_weight = lossWeight;
    out.loss_rate = lossRate;
    out.loss_level = lossLevel(lossRate, config.loss);
  }
  // 成品库存：复合产出匹数 − 已装车匹数
  out.stock_rolls = toNum0(out.output_roll_count) - toNum0(out.shipped_rolls);
  return out;
}

export const compositeOrderService = {
  async list(query) {
    const { list, total } = await compositeOrderRepository.list(query);
    return { list: list.map(decorate), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await compositeOrderRepository.findById(id);
    if (!row) throw new NotFoundError('复合工单不存在');
    return decorate(row);
  },

  /** 解析双投入：面部=摇绒后（按单元自动）；底部=按客户+色名从扎染库存出账 */
  async resolveInputs(customerColorId, bottomColorName, bottomRollsUsed, bottomInputWeight) {
    const unit = await customerColorRepository.findRaw(customerColorId);
    if (!unit) throw new NotFoundError('生产单元（客户+色号）不存在');

    const brushing = await brushingOrderRepository.findByUnit(customerColorId);
    const faceInput = brushing ? toNum0(brushing.output_weight) : 0;
    if (!faceInput) {
      throw new BusinessError('该生产单元面部摇绒后重量尚未录入，无法开复合工单', ErrorCode.COMPOSITE_NO_BRUSH);
    }

    const colorName = String(bottomColorName || '').trim();
    if (!colorName) throw new BusinessError('请选择底部色名', ErrorCode.COMPOSITE_NO_BOTTOM);
    const rollsUsed = toNum0(bottomRollsUsed);
    if (!(rollsUsed > 0)) throw new BusinessError('请录入本次使用底部匹数', ErrorCode.COMPOSITE_NO_BOTTOM);
    const inputWeight = toNum(bottomInputWeight);
    if (!(inputWeight > 0)) throw new BusinessError('请录入底部投入重量(kg)', ErrorCode.COMPOSITE_NO_BOTTOM);

    // 库存出账校验：本次使用匹数 ≤ 该客户+色名可用库存匹数
    const stockRow = await tiedyeOrderRepository.stockRow(unit.customer_id, colorName);
    if (rollsUsed > stockRow.stockRolls) {
      throw new BusinessError(
        `本次使用匹数超出色名「${colorName}」的扎染库存（可用 ${stockRow.stockRolls} 匹，本次 ${rollsUsed} 匹）`,
        ErrorCode.COMPOSITE_NO_BOTTOM
      );
    }

    return {
      unit,
      brushing,
      colorName,
      rollsUsed,
      faceInput,
      bottomInput: inputWeight,
      totalInput: faceInput + inputWeight,
    };
  },

  /**
   * 开复合工单：面部自动归集 + 底部按"客户+色名"从扎染库存出账。
   * 若同时录入 outputWeight，视为「开单即完成称重」，直接落库计算结果。
   */
  async create(dto) {
    const exist = await compositeOrderRepository.findByUnit(dto.customerColorId);
    if (exist) {
      throw new BusinessError(
        `该生产单元已存在复合工单（${exist.order_no}），每个生产单元仅允许一张`,
        ErrorCode.COMPOSITE_EXISTS
      );
    }

    const inputs = await this.resolveInputs(
      dto.customerColorId, dto.bottomColorName, dto.bottomRollsUsed, dto.bottomInputWeight
    );

    const outputWeight = toNum(dto.outputWeight);
    const unitPrice = toNum(dto.unitPrice);
    const meterCount = toNum(dto.meterCount);
    const hasOutput = outputWeight !== null && outputWeight > 0;
    // 复合后匹数默认按面部（印染+摇绒后）摇绒工单匹数带入；显式传值时以传值为准
    const faceRolls = toNum0(inputs.brushing?.roll_count);
    const passedRolls = toNum0(dto.outputRollCount);
    const outputRollCount = passedRolls > 0
      ? passedRolls
      : (faceRolls > 0 ? faceRolls : 1);

    const calc = hasOutput
      ? computeFields(inputs.totalInput, outputWeight, unitPrice, meterCount)
      : { lossWeight: null, lossRate: null, processingFee: null };

    const db = getDb();
    const id = await db.transaction(async (tx) => {
      const datePrefix = `FH${ymd()}`;
      const seq = await compositeOrderRepository.maxSeqOnDate(datePrefix);
      const orderNo = makeOrderNo('FH', new Date(), seq + 1);

      const newId = await compositeOrderRepository.create(
        {
          orderNo,
          customerColorId: dto.customerColorId,
          brushingOrderId: Number(inputs.brushing.id),
          supplier: dto.supplier,
          processType: dto.processType,
          width: dto.width,
          gramWeight: dto.gramWeight,
          meterCount,
          outputWeight: hasOutput ? outputWeight : 0,
          outputRollCount: hasOutput ? outputRollCount : 0,
          inputWeight: inputs.faceInput,
          bottomInputWeight: inputs.bottomInput,
          bottomColorName: inputs.colorName,
          bottomRollsUsed: inputs.rollsUsed,
          unitPrice,
          processingFee: calc.processingFee,
          materialCost: dto.materialCost,
          lossWeight: calc.lossWeight,
          lossRate: calc.lossRate,
          compositeDate: dto.compositeDate ?? null,
          status: dto.status ?? (hasOutput ? 2 : 0),
          remark: dto.remark,
        },
        tx
      );
      if (Number(inputs.unit.status) < 1) {
        await customerColorRepository.update(dto.customerColorId, { status: 1 }, tx);
      }
      return newId;
    });

    // 供应商字典维护：新输入的供应商自动登记为「复合厂」
    await supplierService.registerSupplier(dto.supplier, 'composite').catch(() => {});
    return this.detail(id);
  },

  /** 更新复合工单：录入/修改复合后重量、米数与单价，可调整底部色名与出账量 */
  async update(id, dto) {
    const current = await compositeOrderRepository.findById(id);
    if (!current) throw new NotFoundError('复合工单不存在');

    // 加工费/损耗由后端计算，显式拦截前端传值
    if (dto.processingFee !== undefined || dto.lossWeight !== undefined || dto.lossRate !== undefined) {
      throw new BusinessError(
        '复合加工费/损耗由系统按公式计算，不允许手工修改',
        ErrorCode.COMPOSITE_FEE_IMMUTABLE
      );
    }

    // 双投入：面部实时归集；底部按（可能调整的）色名库存出账
    const bottomColorName = dto.bottomColorName !== undefined
      ? String(dto.bottomColorName || '').trim()
      : (current.bottom_color_name || '');
    const bottomRollsUsed = dto.bottomRollsUsed !== undefined
      ? toNum0(dto.bottomRollsUsed)
      : toNum0(current.bottom_rolls_used);
    const bottomInputWeight = dto.bottomInputWeight !== undefined
      ? toNum(dto.bottomInputWeight)
      : toNum(current.bottom_input_weight);
    const inputs = await this.resolveInputs(
      current.customer_color_id, bottomColorName, bottomRollsUsed, bottomInputWeight
    );

    const nextOutput = dto.outputWeight !== undefined ? toNum(dto.outputWeight) : toNum(current.output_weight);
    let nextOutputRolls = dto.outputRollCount !== undefined
      ? toNum0(dto.outputRollCount)
      : toNum0(current.output_roll_count);
    const nextPrice = toNum(dto.unitPrice !== undefined ? dto.unitPrice : current.unit_price);
    const nextMeter = toNum(dto.meterCount !== undefined ? dto.meterCount : current.meter_count);

    const hasOutput = nextOutput !== null && nextOutput > 0;
    const rollsPassed = nextOutputRolls > 0;
    // 复合后匹数缺省时按面部（印染+摇绒后）摇绒匹数兜底；显式传值时以传值为准
    if (hasOutput && !rollsPassed) {
      const faceRolls = toNum0(inputs.brushing?.roll_count);
      nextOutputRolls = faceRolls > 0 ? faceRolls : 1;
    }

    const patch = {};
    for (const k of ['supplier', 'processType', 'width', 'gramWeight', 'compositeDate', 'status', 'remark', 'materialCost']) {
      if (dto[k] !== undefined) patch[k] = dto[k];
    }
    if (dto.bottomColorName !== undefined || dto.bottomRollsUsed !== undefined || dto.bottomInputWeight !== undefined) {
      patch.bottomColorName = inputs.colorName;
      patch.bottomRollsUsed = inputs.rollsUsed;
      patch.bottomInputWeight = inputs.bottomInput;
    }
    if (dto.outputWeight !== undefined) patch.outputWeight = nextOutput ?? 0;
    if (dto.outputRollCount !== undefined || (hasOutput && !rollsPassed)) patch.outputRollCount = nextOutputRolls;
    if (dto.unitPrice !== undefined) patch.unitPrice = nextPrice;
    if (dto.meterCount !== undefined) patch.meterCount = nextMeter;

    // 装车累计不得超过复合产出匹数（产出匹数被调小时校验）
    if (hasOutput && dto.outputRollCount !== undefined && nextOutputRolls < toNum0(current.output_roll_count)) {
      const shipped = await compositeOrderRepository.sumShipmentRolls(id);
      if (shipped > nextOutputRolls) {
        throw new BusinessError(
          `复合后匹数不可小于已装车匹数（已装车 ${shipped} 匹）`,
          ErrorCode.SHIPMENT_OVER
        );
      }
    }

    if (hasOutput) {
      const calc = computeFields(inputs.totalInput, nextOutput, nextPrice, nextMeter);
      patch.lossWeight = calc.lossWeight;
      patch.lossRate = calc.lossRate;
      patch.processingFee = calc.processingFee;
    } else {
      patch.lossWeight = null;
      patch.lossRate = null;
      patch.processingFee = null;
    }

    await compositeOrderRepository.update(id, patch);
    if (dto.supplier !== undefined) {
      // 供应商字典维护：新输入的供应商自动登记为「复合厂」
      await supplierService.registerSupplier(dto.supplier, 'composite').catch(() => {});
    }

    // 复合完成 → 生产单元置为已完成（链路收尾）；其余状态不回退单元状态
    const finalStatus = patch.status !== undefined ? Number(patch.status) : Number(current.status);
    if (finalStatus === 2) {
      await customerColorRepository.update(current.customer_color_id, { status: 2 });
    }
    return this.detail(id);
  },

  async remove(id) {
    const current = await compositeOrderRepository.findById(id);
    if (!current) throw new NotFoundError('复合工单不存在');
    // 级联清理装车记录（成品库存随之回退/消失）
    const shipments = await compositeOrderRepository.listShipments(id);
    const db = getDb();
    await db.transaction(async (tx) => {
      for (const s of shipments) {
        await compositeOrderRepository.removeShipment(id, Number(s.id), tx);
      }
      await compositeOrderRepository.remove(id, tx);
    });
    return true;
  },

  // ---- 装车（发货）登记 ----

  async listShipments(compositeOrderId) {
    await this.detail(compositeOrderId);
    const rows = await compositeOrderRepository.listShipments(compositeOrderId);
    return rows.map((r) => ({
      id: Number(r.id),
      compositeOrderId: Number(r.composite_order_id),
      rolls: toNum0(r.rolls),
      weight: toNum0(r.weight),
      shipDate: r.ship_date,
      remark: r.remark,
    }));
  },

  /** 装车登记：累计匹数不得超过复合产出匹数 */
  async addShipment(compositeOrderId, dto) {
    const current = await this.detail(compositeOrderId);
    const rolls = toNum0(dto.rolls);
    if (!(rolls > 0)) throw new BusinessError('请录入装车匹数', ErrorCode.VALIDATION);
    const weight = toNum0(dto.weight);
    if (!(weight > 0)) throw new BusinessError('请录入装车重量(kg)', ErrorCode.VALIDATION);

    const outputRolls = toNum0(current.output_roll_count);
    if (!(outputRolls > 0)) {
      throw new BusinessError('该复合工单尚未录入复合后匹数，无法装车', ErrorCode.SHIPMENT_OVER);
    }
    const shipped = await compositeOrderRepository.sumShipmentRolls(compositeOrderId);
    if (shipped + rolls > outputRolls) {
      throw new BusinessError(
        `装车匹数超出复合产出匹数（产出 ${outputRolls} 匹，已装车 ${shipped} 匹，本次 ${rolls} 匹）`,
        ErrorCode.SHIPMENT_OVER
      );
    }

    await compositeOrderRepository.createShipment({
      compositeOrderId,
      rolls,
      weight,
      shipDate: dto.shipDate ?? null,
      remark: dto.remark ?? null,
    });
    return this.detail(compositeOrderId);
  },

  /** 撤销装车记录（回退库存） */
  async removeShipment(compositeOrderId, shipmentId) {
    const shipment = await compositeOrderRepository.findShipment(compositeOrderId, shipmentId);
    if (!shipment) throw new NotFoundError('装车记录不存在');
    await compositeOrderRepository.removeShipment(compositeOrderId, shipmentId);
    return true;
  },

  /** 成品库存：按生产单元汇总（复合产出 − 已装车 = 库存） */
  async productStock() {
    const rows = await compositeOrderRepository.productStock();
    return rows.map((r) => {
      const outputRolls = toNum0(r.output_roll_count);
      const outputWeight = toNum0(r.output_weight);
      const shippedRolls = toNum0(r.shipped_rolls);
      const shippedWeight = toNum0(r.shipped_weight);
      return {
        customerColorId: Number(r.customer_color_id),
        customerName: r.customer_name,
        customerShortName: r.customer_short_name,
        colorCode: r.color_code,
        colorName: r.color_name,
        compositeOrderId: Number(r.composite_order_id),
        compositeOrderNo: r.composite_order_no,
        compositeStatusLabel: STATUS_LABEL[Number(r.composite_status)] ?? '未知',
        outputRolls,
        outputWeight: round(outputWeight, 3),
        shippedRolls,
        shippedWeight: round(shippedWeight, 3),
        stockRolls: outputRolls - shippedRolls,
        stockWeight: round(outputWeight - shippedWeight, 3),
      };
    });
  },

  /** 供录入面板复用：面部投入 + 底部色名库存选项（同客户、有可用库存） */
  async unitInfo(customerColorId) {
    const unit = await customerColorRepository.findRaw(customerColorId);
    if (!unit) throw new NotFoundError('生产单元不存在');

    const brushing = await brushingOrderRepository.findByUnit(customerColorId);
    const faceInput = brushing ? toNum0(brushing.output_weight) : 0;
    const faceRolls = brushing ? toNum0(brushing.roll_count) : 0;
    const exist = await compositeOrderRepository.findByUnit(customerColorId);
    const bottomOptions = await tiedyeOrderRepository.stock(unit.customer_id);

    return {
      customerColorId: Number(customerColorId),
      customerId: Number(unit.customer_id),
      customerName: unit.customer_name,
      customerShortName: unit.customer_short_name,
      colorCode: unit.color_code,
      brushOrderNo: brushing?.order_no ?? null,
      faceInput: round(faceInput, 3),
      faceRolls: faceRolls > 0 ? Math.round(faceRolls) : null,
      hasFace: faceInput > 0,
      hasComposite: Boolean(exist),
      bottomOptions: bottomOptions
        .filter((r) => r.stockRolls > 0)
        .map((r) => ({
          colorName: r.colorName,
          availableRolls: r.stockRolls,
          availableWeight: r.stockWeight,
        })),
    };
  },
};

/** 统一计算派生字段：损耗按双投入合计分母；加工费按米数计价（单价 元/m × 米数） */
function computeFields(totalInput, outputWeight, unitPrice, meterCount) {
  const { lossWeight, lossRate } = calcLoss(totalInput, outputWeight);
  const processingFee = toNum(unitPrice) === null || !(toNum0(meterCount) > 0)
    ? null
    : round(toNum(unitPrice) * toNum0(meterCount), 2);
  return { lossWeight, lossRate, processingFee };
}

export { decorate };
export default compositeOrderService;
