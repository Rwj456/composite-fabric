<template>
  <div class="matrix">
    <div class="matrix__scroll">
      <table class="matrix__table">
        <thead>
          <tr>
            <th class="matrix__corner">客户 \ 色号</th>
            <th v-for="c in colorCodes" :key="c.id" class="matrix__col-head">
              <div class="col-head__code">{{ c.code }}</div>
              <div class="col-head__name">{{ c.name || '—' }}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in customers" :key="row.id">
            <th class="matrix__row-head">
              <div class="row-head__name">{{ row.short_name || row.name }}</div>
              <div class="row-head__code">{{ row.code }}</div>
            </th>
            <td
              v-for="c in colorCodes"
              :key="c.id"
              class="matrix__cell"
              :class="cellClass(row.id, c.id)"
              @click="onCellClick(row, c)"
            >
              <template v-if="getCell(row.id, c.id)">
                <span class="cell__status">{{ statusText(row.id, c.id) }}</span>
                <span
                  v-if="getCell(row.id, c.id).lossRate !== null"
                  class="cell__loss xl-num"
                  :class="`xl-loss-${lossLevelOf(row.id, c.id)}`"
                >{{ fmtPercent(getCell(row.id, c.id).lossRate) }}</span>
              </template>
              <span v-else class="cell__empty">+</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="matrix__legend">
      <span><i class="dot" style="background: var(--xl-color-success)" /> 已完成</span>
      <span><i class="dot" style="background: var(--xl-color-warning)" /> 生产中</span>
      <span><i class="dot" style="background: var(--xl-color-info)" /> 待生产</span>
      <span class="matrix__hint">点击空白格快速挂接生产单元</span>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { customerColorApi } from '@/api/customerColor.js';
import { fmtPercent, lossLevel } from '@/utils/format.js';

/**
 * CustomerColorMatrix · L3 客户-色号矩阵
 * 横轴色号、纵轴客户，交叉格显示该生产单元状态与损耗率。
 * 数据来自 /customer-colors/matrix：{ customers[], colorCodes[], cells[[...]] 或 map }
 * 设计稿要求：空白格可点击快速挂接。
 */
const props = defineProps({
  canWrite: { type: Boolean, default: true },
  loading: Boolean,
});
const emit = defineEmits(['pick-empty', 'pick-unit']);

const raw = ref({ customers: [], colors: [], cells: {} });

const customers = computed(() => raw.value.customers || []);
const colorCodes = computed(() => raw.value.colors || []);

/**
 * 后端返回 cells 为对象映射：{ `${customerId}_${colorId}`: { unitId, status,
 * demandRemark, greyWeight, lossRate } }
 */
function getCell(customerId, colorId) {
  return (raw.value.cells || {})[`${customerId}_${colorId}`];
}

const STATUS_TEXT = { 0: '待生产', 1: '生产中', 2: '已完成' };
function statusText(customerId, colorId) {
  const c = getCell(customerId, colorId);
  return c ? (STATUS_TEXT[c.status] || '') : '';
}

function lossLevelOf(customerId, colorId) {
  const c = getCell(customerId, colorId);
  return c ? lossLevel(c.lossRate) : 'none';
}

function cellClass(customerId, colorId) {
  const c = getCell(customerId, colorId);
  if (!c) return 'is-empty';
  return `is-status-${c.status}`;
}

function onCellClick(row, col) {
  const cell = getCell(row.id, col.id);
  if (cell) {
    emit('pick-unit', { ...cell, customerId: row.id, colorCodeId: col.id, customer: row, color: col });
  } else if (props.canWrite) {
    emit('pick-empty', { customerId: row.id, colorCodeId: col.id, customer: row, color: col });
  }
}

async function load() {
  raw.value = await customerColorApi.matrix();
}

defineExpose({ refresh: load });
onMounted(load);
</script>

<style scoped>
.matrix { display: flex; flex-direction: column; gap: var(--xl-space-3); }
.matrix__scroll { overflow: auto; max-height: 560px; border: 1px solid var(--xl-color-border); border-radius: var(--xl-radius-md); }

.matrix__table { border-collapse: separate; border-spacing: 0; font-size: var(--xl-font-size-xs); min-width: 100%; }
.matrix__table th, .matrix__table td {
  border-right: 1px solid var(--xl-color-border);
  border-bottom: 1px solid var(--xl-color-border);
  padding: var(--xl-space-2);
  text-align: center;
  white-space: nowrap;
}
.matrix__corner, .matrix__row-head {
  position: sticky; left: 0; z-index: 2;
  background: var(--xl-table-header-bg);
  text-align: left; min-width: 130px;
}
.matrix__col-head {
  position: sticky; top: 0; z-index: 1;
  background: var(--xl-table-header-bg);
  min-width: 88px;
}
.matrix__corner { top: 0; z-index: 3; }
.col-head__code { font-weight: var(--xl-font-weight-medium); }
.col-head__name { color: var(--xl-color-text-secondary); font-weight: var(--xl-font-weight-regular); font-size: 11px; }
.row-head__name { font-weight: var(--xl-font-weight-medium); }
.row-head__code { color: var(--xl-color-text-secondary); font-weight: var(--xl-font-weight-regular); font-size: 11px; }

.matrix__cell { cursor: pointer; height: 46px; transition: background var(--xl-duration-fast) var(--xl-easing-standard); }
.matrix__cell:hover { background: var(--xl-color-bg-hover); }
.matrix__cell.is-empty .cell__empty { color: var(--xl-color-text-disabled); font-size: var(--xl-font-size-lg); }
.matrix__cell.is-status-0 { background: color-mix(in srgb, var(--xl-color-info) 10%, transparent); }
.matrix__cell.is-status-1 { background: color-mix(in srgb, var(--xl-color-warning) 12%, transparent); }
.matrix__cell.is-status-2 { background: color-mix(in srgb, var(--xl-color-success) 12%, transparent); }
.cell__status { display: block; }
.cell__loss { display: block; font-size: 11px; }

.matrix__legend { display: flex; align-items: center; gap: var(--xl-space-4); font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); flex-wrap: wrap; }
.matrix__legend .dot { width: 8px; height: 8px; border-radius: var(--xl-radius-full); display: inline-block; margin-right: 4px; }
.matrix__hint { color: var(--xl-color-text-disabled); }
</style>
