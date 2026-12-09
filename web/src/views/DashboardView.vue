<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">生产看板</h2>
        <p class="xl-page__subtitle">在制单元 · 白胚库存 · 待完成工单 · 损耗概览</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton :loading="loading" @click="load">
          <template #icon><Refresh /></template>
          刷新
        </XxlButton>
      </div>
    </div>

    <!-- 统计卡 -->
    <div class="xl-grid xl-grid--stats">
      <XxlStatCard
        title="在制生产单元"
        :value="units.total"
        unit="个"
        tone="primary"
        icon="Grid"
        clickable
        :sub="`待生产 ${units.pending} · 生产中 ${units.inProgress} · 已完成 ${units.done}`"
        @click="$router.push({ name: 'customer-colors' })"
      />
      <XxlStatCard
        title="本月损耗率"
        :value="loss.monthLossRate"
        kind="percent"
        :tone="toneOf(loss.monthLossLevel)"
        :level="loss.monthLossLevel"
        icon="TrendCharts"
        :sub="monthLossSub"
        clickable
        @click="$router.push({ name: 'loss-report' })"
      />
      <XxlStatCard
        title="白胚库存"
        :value="inventory.remainWeight"
        unit="kg"
        kind="weight"
        tone="info"
        icon="Box"
        clickable
        :sub="`剩余 ${inventory.remainRolls} 匹 / 累计 ${inventory.totalRolls} 匹`"
        @click="$router.push({ name: 'grey-batches' })"
      />
      <XxlStatCard
        title="待完成工单"
        :value="pendingOrders.total"
        unit="张"
        tone="warning"
        icon="Tickets"
        :sub="`印染 ${pendingOrders.dyeing} · 摇绒 ${pendingOrders.brushing}`"
      />
    </div>

    <!-- 损耗分布 + 累计 -->
    <div class="xl-grid xl-grid--2">
      <XxlPanel title="损耗分档分布" subtitle="按生产单元统计（全站统一口径）">
        <div class="dist">
          <div class="dist__item is-good">
            <div class="dist__num">{{ loss.distribution.good }}</div>
            <div class="dist__label">≤ 5% 正常</div>
          </div>
          <div class="dist__item is-warn">
            <div class="dist__num">{{ loss.distribution.warn }}</div>
            <div class="dist__label">5% ~ 10% 偏高</div>
          </div>
          <div class="dist__item is-bad">
            <div class="dist__num">{{ loss.distribution.bad }}</div>
            <div class="dist__label">&gt; 10% 异常</div>
          </div>
          <div class="dist__item is-total">
            <div class="dist__num">{{ allUnitsCount }}</div>
            <div class="dist__label">生产单元总数</div>
          </div>
        </div>
        <XxlDivider label="累计口径" />
        <div class="cum">
          <span>累计损耗率</span>
          <XxlNumCell :value="loss.allLossRate" kind="percent" :level="loss.allLossLevel" />
        </div>
        <div class="cum">
          <span>白胚累计投入</span>
          <XxlNumCell :value="inventory.totalWeight" kind="weight" suffix=" kg" />
        </div>
        <div class="cum">
          <span>已分配重量</span>
          <XxlNumCell :value="inventory.allocatedWeight" kind="weight" suffix=" kg" />
        </div>
      </XxlPanel>

      <XxlPanel title="最近工单动态" subtitle="印染 / 摇绒 各取最近 5 条">
        <el-tabs v-model="recentTab" class="recent-tabs">
          <el-tab-pane label="印染工单" name="dyeing">
            <XxlDataTable
              :columns="dyeingColumns"
              :data="recent.dyeingOrders"
              :pagination="false"
              empty-text="暂无印染工单"
              :max-height="300"
            >
              <template #status="{ row }">
                <XxlTag :content="DYE_STATUS[row.status] || '—'" :type="DYE_TAG[row.status] || 'info'" />
              </template>
            </XxlDataTable>
          </el-tab-pane>
          <el-tab-pane label="摇绒工单" name="brushing">
            <XxlDataTable
              :columns="brushingColumns"
              :data="recent.brushingOrders"
              :pagination="false"
              empty-text="暂无摇绒工单"
              :max-height="300"
            >
              <template #status="{ row }">
                <XxlTag :content="BRUSH_STATUS[row.status] || '—'" :type="BRUSH_TAG[row.status] || 'info'" />
              </template>
            </XxlDataTable>
          </el-tab-pane>
        </el-tabs>
      </XxlPanel>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import {
  XxlStatCard, XxlPanel, XxlButton, XxlDataTable, XxlNumCell, XxlDivider, XxlTag,
} from '@/components/index.js';
import { dashboardApi } from '@composite-fabric/api';
import { fmtPercent } from '@/utils/format.js';

/** 看板最近工单的状态文案（后端 summary 只给 status 数字） */
const DYE_STATUS = { 0: '待印染', 1: '印染中', 2: '已印染' };
const DYE_TAG = { 0: 'warning', 1: 'warning', 2: 'success' };
const BRUSH_STATUS = { 0: '待摇绒', 1: '摇绒中', 2: '已完成' };
const BRUSH_TAG = { 0: 'warning', 1: 'warning', 2: 'success' };

const loading = ref(false);
const recentTab = ref('dyeing');

const units = reactive({ total: 0, pending: 0, inProgress: 0, done: 0 });
const inventory = reactive({
  totalRolls: 0, totalWeight: 0, allocatedRolls: 0, allocatedWeight: 0, remainRolls: 0, remainWeight: 0,
});
const pendingOrders = reactive({ dyeing: 0, brushing: 0, total: 0 });
const loss = reactive({
  monthLossRate: null, monthLossRatePercent: null, monthLossLevel: 'none',
  allLossRate: null, allLossLevel: 'none',
  distribution: { good: 0, warn: 0, bad: 0 },
});
const recent = reactive({ dyeingOrders: [], brushingOrders: [] });

const allUnitsCount = computed(() => loss.distribution.good + loss.distribution.warn + loss.distribution.bad);
const monthLossSub = computed(() =>
  loss.monthLossRate === null ? '本月暂无完成摇绒' : `累计 ${fmtPercent(loss.allLossRate)}`
);

const TONE = { good: 'success', warn: 'warning', bad: 'danger', none: 'default' };
const toneOf = (lv) => TONE[lv] || 'default';

const dyeingColumns = [
  { prop: 'order_no', label: '工单号', minWidth: 150 },
  { prop: 'customer_name', label: '客户', minWidth: 100 },
  { prop: 'color_code', label: '色号', width: 90 },
  { prop: 'input_weight', label: '投入(kg)', width: 110, num: true },
  { prop: 'status', label: '状态', width: 90 },
];

const brushingColumns = [
  { prop: 'order_no', label: '工单号', minWidth: 150 },
  { prop: 'customer_name', label: '客户', minWidth: 100 },
  { prop: 'color_code', label: '色号', width: 90 },
  { prop: 'loss_rate', label: '损耗率', width: 100, num: true, kind: 'percent' },
  { prop: 'status', label: '状态', width: 90 },
];

async function load() {
  loading.value = true;
  try {
    const d = await dashboardApi.summary();
    Object.assign(units, d.units);
    Object.assign(inventory, d.inventory);
    Object.assign(pendingOrders, d.pendingOrders);
    Object.assign(loss, d.loss);
    Object.assign(recent, d.recent);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.dist { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--xl-space-3); }
.dist__item {
  border-radius: var(--xl-radius-md); padding: var(--xl-space-3);
  text-align: center; border: 1px solid transparent;
}
.dist__item.is-good { background: var(--xl-loss-good-bg); }
.dist__item.is-warn { background: var(--xl-loss-warn-bg); }
.dist__item.is-bad { background: var(--xl-loss-bad-bg); }
.dist__item.is-total { background: var(--xl-color-bg-hover); }
.dist__num { font-family: var(--xl-font-mono); font-size: var(--xl-font-size-2xl); font-weight: var(--xl-font-weight-semibold); }
.dist__item.is-good .dist__num { color: var(--xl-loss-good); }
.dist__item.is-warn .dist__num { color: var(--xl-loss-warn); }
.dist__item.is-bad .dist__num { color: var(--xl-loss-bad); }
.dist__label { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); margin-top: 2px; }

.cum { display: flex; align-items: center; justify-content: space-between; padding: var(--xl-space-1) 0; font-size: var(--xl-font-size-sm); }
.cum > span:first-child { color: var(--xl-color-text-secondary); }

.recent-tabs :deep(.el-tabs__header) { margin-bottom: var(--xl-space-3); }
</style>
