/**
 * 报表服务层：把仓储原始行转成前端可直接消费的结构，
 * 统一数值类型（DECIMAL 可能是字符串）并计算平均损耗率与分档。
 */
import { reportRepository } from './report.repository.js';
import { lossLevel } from '../../utils/calc.js';
import { round, toNum, toNum0 } from '../../utils/http.js';
import config from '../../config/index.js';

function normalizeRows(rows, weightFields) {
  return rows.map((r) => {
    const out = { ...r };
    for (const f of weightFields) if (out[f] !== undefined) out[f] = round(out[f], 3);
    if (out.loss_rate !== undefined) {
      out.loss_rate = toNum(out.loss_rate);
      out.loss_level = lossLevel(out.loss_rate, config.loss);
      out.loss_rate_percent = out.loss_rate === null ? null : round(out.loss_rate * 100, 2);
    }
    if (out.composite_loss_rate !== undefined) {
      out.composite_loss_rate = toNum(out.composite_loss_rate);
      out.composite_loss_level = lossLevel(out.composite_loss_rate, config.loss);
      out.composite_loss_rate_percent = out.composite_loss_rate === null ? null : round(out.composite_loss_rate * 100, 2);
    }
    for (const f of ['unit_count', 'customer_id', 'color_code_id', 'customer_color_id', 'brushing_status', 'grey_roll_count']) {
      if (out[f] !== undefined) out[f] = toNum(out[f]);
    }
    if (out.processing_fee !== undefined) out.processing_fee = toNum(out.processing_fee);
    return out;
  });
}

export const reportService = {
  /** 损耗汇总：groupBy = unit | customer | color */
  async loss(query) {
    const groupBy = query.groupBy || 'unit';
    const filters = { customerId: query.customerId, colorCodeId: query.colorCodeId, keyword: query.keyword };

    const summaryRow = await reportRepository.lossSummary(filters);
    const totalGrey = toNum0(summaryRow.total_grey_weight);
    const totalBottomGrey = toNum0(summaryRow.total_bottom_grey_weight);
    const totalBrush = toNum0(summaryRow.total_brush_weight);
    const totalTiedye = toNum0(summaryRow.total_tiedye_output_weight);
    const totalComposite = toNum0(summaryRow.total_composite_weight);
    const totalCompositeLoss = toNum0(summaryRow.total_composite_loss_weight);
    const avgLossRate = totalGrey > 0 ? round((totalGrey - totalBrush) / totalGrey, 4) : null;
    const avgCompositeLossRate = (totalBrush + totalTiedye) > 0 && totalComposite > 0
      ? round((totalBrush + totalTiedye - totalComposite) / (totalBrush + totalTiedye), 4)
      : null;

    const summary = {
      unitCount: toNum0(summaryRow.unit_count),
      totalGreyWeight: round(totalGrey, 3),
      totalBottomGreyWeight: round(totalBottomGrey, 3),
      totalBrushWeight: round(totalBrush, 3),
      totalTiedyeOutputWeight: round(totalTiedye, 3),
      totalLossWeight: round(totalGrey - totalBrush, 3),
      avgLossRate,
      avgLossRatePercent: avgLossRate === null ? null : round(avgLossRate * 100, 2),
      avgLossLevel: lossLevel(avgLossRate, config.loss),
      totalCompositeWeight: round(totalComposite, 3),
      totalCompositeLossWeight: round(totalCompositeLoss, 3),
      avgCompositeLossRate,
      avgCompositeLossRatePercent: avgCompositeLossRate === null ? null : round(avgCompositeLossRate * 100, 2),
      avgCompositeLossLevel: lossLevel(avgCompositeLossRate, config.loss),
    };

    const EXTRA_FIELDS = [
      'composite_weight', 'composite_loss_weight', 'bottom_grey_weight', 'tiedye_output_weight',
    ];
    let list;
    if (groupBy === 'customer') {
      list = normalizeRows(
        await reportRepository.lossByCustomer(filters),
        ['grey_weight', 'brush_weight', 'loss_weight', ...EXTRA_FIELDS]
      );
    } else if (groupBy === 'color') {
      list = normalizeRows(
        await reportRepository.lossByColor(filters),
        ['grey_weight', 'brush_weight', 'loss_weight', ...EXTRA_FIELDS]
      );
    } else {
      list = normalizeRows(
        await reportRepository.lossByUnit({ ...filters, hasBrushing: query.hasBrushing }),
        ['grey_weight', 'brush_weight', 'loss_weight', ...EXTRA_FIELDS]
      ).map((r) => ({
        ...r,
        unitLabel: `${r.customer_short_name || r.customer_name} · ${r.color_code}`,
      }));
    }

    return { groupBy, summary, list, total: list.length };
  },

  /** 产量汇总 */
  async production(query) {
    const rows = await reportRepository.productionByUnit(query);
    const list = normalizeRows(rows, ['grey_weight', 'brush_weight']);
    const totals = list.reduce(
      (acc, r) => {
        acc.totalGreyWeight += toNum0(r.grey_weight);
        acc.totalBrushWeight += toNum0(r.brush_weight);
        acc.totalFee += toNum0(r.processing_fee);
        return acc;
      },
      { totalGreyWeight: 0, totalBrushWeight: 0, totalFee: 0 }
    );
    return {
      list,
      total: list.length,
      summary: {
        totalGreyWeight: round(totals.totalGreyWeight, 3),
        totalBrushWeight: round(totals.totalBrushWeight, 3),
        totalProcessingFee: round(totals.totalFee, 2),
        unitCount: list.length,
      },
    };
  },
};

export default reportService;
