<template>
  <XxlDataTable
    :columns="columns"
    :data="list"
    :loading="loading"
    :pagination="false"
    empty-text="暂无损耗数据"
    :show-summary="showSummary"
    :summary-method="summaryMethod"
    :max-height="maxHeight"
  >
    <!-- 生产单元列（unit 分组时才有） -->
    <template #unitLabel="{ row }">
      <span>{{ row.unitLabel || `${row.customer_short_name || row.customer_name} · ${row.color_code}` }}</span>
    </template>
    <template #customer_name="{ row }">
      <span>{{ row.customer_short_name || row.customer_name || '—' }}</span>
    </template>
  </XxlDataTable>
</template>

<script setup>
import { computed } from 'vue';
import XxlDataTable from '../l2/XxlDataTable.vue';
import { fmtWeight, fmtPercent } from '@/utils/format.js';

/**
 * LossSummaryTable · L3 损耗汇总表
 * 按 groupBy 切换列结构：unit（生产单元）/ customer（客户）/ color（色号）。
 * 损耗率列必须按分档着色（levelProp 指向后端返回的 loss_level）。
 */
const props = defineProps({
  list: { type: Array, default: () => [] },
  groupBy: { type: String, default: 'unit' },   // unit | customer | color
  loading: Boolean,
  maxHeight: { type: [String, Number], default: undefined },
  showSummary: { type: Boolean, default: false },
});

const columns = computed(() => {
  const base = [];
  if (props.groupBy === 'unit') {
    base.push({ prop: 'unitLabel', label: '生产单元', minWidth: 180 });
    base.push({ prop: 'grey_roll_count', label: '白胚匹数', width: 100, num: true, kind: 'int' });
  } else if (props.groupBy === 'customer') {
    base.push({ prop: 'customer_name', label: '客户', minWidth: 140 });
    base.push({ prop: 'unit_count', label: '单元数', width: 80, num: true, kind: 'int' });
  } else {
    base.push({ prop: 'color_code', label: '色号', width: 120 });
    base.push({ prop: 'color_name', label: '色名', minWidth: 120 });
    base.push({ prop: 'unit_count', label: '单元数', width: 80, num: true, kind: 'int' });
  }

  base.push(
    { prop: 'grey_weight', label: '面部白胚(kg)', minWidth: 115, num: true, kind: 'weight' },
    { prop: 'bottom_grey_weight', label: '底部白胚(kg)', minWidth: 115, num: true, kind: 'weight' },
    { prop: 'brush_weight', label: '摇绒后(kg)', minWidth: 110, num: true, kind: 'weight' },
    { prop: 'tiedye_output_weight', label: '扎染后(kg)', minWidth: 110, num: true, kind: 'weight' },
    { prop: 'composite_weight', label: '复合后(kg)', minWidth: 110, num: true, kind: 'weight' },
    { prop: 'loss_weight', label: '摇绒损耗(kg)', minWidth: 115, num: true, kind: 'weight' },
    { prop: 'loss_rate', label: '摇绒损耗率', width: 105, num: true, kind: 'percent', levelProp: 'loss_level' },
    { prop: 'composite_loss_weight', label: '复合损耗(kg)', minWidth: 110, num: true, kind: 'weight' },
    { prop: 'composite_loss_rate', label: '复合损耗率', width: 105, num: true, kind: 'percent', levelProp: 'composite_loss_level' },
  );
  return base;
});

/** 合计行：重量求和，损耗率按合计重量重算（不可对率求平均） */
function summaryMethod({ columns: cols, data }) {
  const sumOf = (prop) => data.reduce((acc, r) => acc + Number(r[prop] || 0), 0);
  return cols.map((col, i) => {
    if (i === 0) return '合计';
    if (['grey_weight', 'bottom_grey_weight', 'brush_weight', 'tiedye_output_weight', 'composite_weight', 'loss_weight', 'composite_loss_weight'].includes(col.property)) {
      return fmtWeight(sumOf(col.property));
    }
    if (col.property === 'loss_rate') {
      const g = sumOf('grey_weight');
      const b = sumOf('brush_weight');
      return g > 0 ? fmtPercent((g - b) / g) : '—';
    }
    if (col.property === 'composite_loss_rate') {
      const total = sumOf('brush_weight') + sumOf('tiedye_output_weight');
      const c = sumOf('composite_weight');
      return total > 0 && c > 0 ? fmtPercent((total - c) / total) : '—';
    }
    return '';
  });
}
</script>
