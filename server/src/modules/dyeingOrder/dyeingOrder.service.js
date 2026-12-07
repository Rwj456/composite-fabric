/**
 * 印染工单服务层。
 *
 * 业务规则（严格对齐设计稿 R3/R4/R9 + A3/A5 + D7）：
 *  R4/A3 投入白胚重量 = 印染总重量，自动归集该生产单元「面部」分配重量，禁止手工传（40012）
 *  R9/A5/D4 一个生产单元最多一张印染工单，重复开单报错（40010）
 *  D7 不设 output_weight，印染总重量恒等于 input_weight
 */
import { dyeingOrderRepository } from './dyeingOrder.repository.js';
import { allocationRepository } from '../allocation/allocation.repository.js';
import { customerColorRepository } from '../customerColor/customerColor.repository.js';
import { supplierService } from '../supplier/supplier.service.js';
import { NotFoundError, BusinessError, ErrorCode } from '../../utils/errors.js';
import { makeOrderNo, toNum, toNum0, round, ymd } from '../../utils/http.js';
import { getDb } from '../../db/index.js';

const STATUS_LABEL = { 0: '待印染', 1: '印染中', 2: '已印染' };

function decorate(row, loss) {
  if (!row) return row;
  const out = { ...row };
  for (const f of ['id', 'customer_color_id', 'customer_id', 'color_code_id', 'unit_price', 'width',
    'input_weight', 'status', 'grey_weight', 'grey_roll_count']) {
    if (out[f] !== undefined) out[f] = toNum(out[f]);
  }
  out.status_label = STATUS_LABEL[Number(out.status)] ?? '未知';
  // 印染总重量 = 投入重量（A3/D7）
  out.output_weight = out.input_weight;
  if (loss) {
    out.loss_weight = loss.loss_weight ?? null;
    out.loss_rate = loss.loss_rate ?? null;
  }
  return out;
}

export const dyeingOrderService = {
  async list(query) {
    const { list, total } = await dyeingOrderRepository.list(query);
    return { list: list.map((r) => decorate(r)), total, page: query.page, pageSize: query.pageSize };
  },

  async detail(id) {
    const row = await dyeingOrderRepository.findById(id);
    if (!row) throw new NotFoundError('印染工单不存在');
    return decorate(row);
  },

  /** 开印染工单：自动归集投入重量 */
  async create(dto) {
    const unit = await customerColorRepository.findRaw(dto.customerColorId);
    if (!unit) throw new NotFoundError('生产单元（客户+色号）不存在');

    // R9/A5：一个生产单元最多一张印染工单
    const exist = await dyeingOrderRepository.findByUnit(dto.customerColorId);
    if (exist) {
      throw new BusinessError(
        `该生产单元已存在印染工单（${exist.order_no}），每个生产单元仅允许一张`,
        ErrorCode.DYEING_EXISTS
      );
    }

    // R4：自动归集投入重量（仅「面部」组分白胚）
    const grey = await allocationRepository.sumByUnit(dto.customerColorId);
    if (!(grey.faceWeight > 0)) {
      throw new BusinessError('该生产单元尚无「面部」白胚分配，无法开印染工单', ErrorCode.VALIDATION);
    }

    const db = getDb();
    const id = await db.transaction(async (tx) => {
      const datePrefix = `YR${ymd()}`;
      const seq = await dyeingOrderRepository.maxSeqOnDate(datePrefix);
      const orderNo = makeOrderNo('YR', new Date(), seq + 1);

      const newId = await dyeingOrderRepository.create(
        {
          orderNo,
          customerColorId: dto.customerColorId,
          supplier: dto.supplier,
          unitPrice: dto.unitPrice,
          width: dto.width,
          inputWeight: round(grey.faceWeight, 3),
          dyeingDate: dto.dyeingDate ?? null,
          status: dto.status ?? 0,
          remark: dto.remark,
        },
        tx
      );
      // 生产单元状态推进
      if (Number(unit.status) < 1) {
        await customerColorRepository.update(dto.customerColorId, { status: 1 });
      }
      return newId;
    });

    // 供应商字典维护：新输入的供应商自动登记为「印染厂」
    await supplierService.registerSupplier(dto.supplier, 'dyeing').catch(() => {});
    return this.detail(id);
  },

  async update(id, dto) {
    const current = await dyeingOrderRepository.findById(id);
    if (!current) throw new NotFoundError('印染工单不存在');

    // R4：投入重量只读，不接受客户端传入
    if (dto.inputWeight !== undefined) {
      throw new BusinessError('投入白胚重量由系统自动归集，不允许手工修改', ErrorCode.DYEING_INPUT_IMMUTABLE);
    }

    const patch = {};
    for (const k of ['supplier', 'unitPrice', 'width', 'dyeingDate', 'status', 'remark']) {
      if (dto[k] !== undefined) patch[k] = dto[k];
    }
    await dyeingOrderRepository.update(id, patch);
    if (dto.supplier !== undefined) {
      await supplierService.registerSupplier(dto.supplier, 'dyeing').catch(() => {});
    }

    // 印染完成 → 推进生产单元状态
    if (dto.status !== undefined && Number(dto.status) === 2) {
      const unit = await customerColorRepository.findRaw(current.customer_color_id);
      if (Number(unit.status) < 1) {
        await customerColorRepository.update(current.customer_color_id, { status: 1 });
      }
    }
    return this.detail(id);
  },

  /** 撤销印染工单（解锁被引用的分配） */
  async remove(id) {
    const current = await dyeingOrderRepository.findById(id);
    if (!current) throw new NotFoundError('印染工单不存在');

    // 若下游已有摇绒工单，需先撤销摇绒
    const brushing = await getDb().queryOne(
      'SELECT id, order_no FROM brushing_order WHERE customer_color_id = ? AND dyeing_order_id = ?',
      [current.customer_color_id, id]
    );
    if (brushing) {
      throw new BusinessError(
        `该印染工单已被摇绒工单（${brushing.order_no}）引用，请先撤销摇绒工单`,
        ErrorCode.ALLOCATION_REFERENCED
      );
    }
    await dyeingOrderRepository.remove(id);
    return true;
  },
};

export { decorate };
export default dyeingOrderService;
