<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="损耗报表"
    />

    <div class="m-page-body">
      <!-- 汇总卡 -->
      <div class="stat-grid">
        <div class="stat-card">
          <span class="stat-card__label">生产单元数</span>
          <span class="stat-card__value">{{ summary.unitCount }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">白胚总重量</span>
          <span class="stat-card__value">{{ fmtWeight(summary.totalGreyWeight) }} kg</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">摇绒后总重量</span>
          <span class="stat-card__value">{{ fmtWeight(summary.totalBrushWeight) }} kg</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">平均损耗率</span>
          <span class="stat-card__value" :class="lossClass(summary.avgLossLevel)">{{ fmtPercent(summary.avgLossRate) }}</span>
        </div>
      </div>

      <!-- 维度切换 -->
      <div class="m-card">
        <div class="m-card__title">明细列表</div>
        <van-tabs v-model:active="query.groupBy" @change="onGroupChange">
          <van-tab title="按生产单元" name="unit" />
          <van-tab title="按客户" name="customer" />
          <van-tab title="按色号" name="color" />
        </van-tabs>

        <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
        <div v-else-if="list.length === 0" class="m-empty">暂无损耗数据</div>
        <div v-else>
          <div v-for="(item, idx) in list" :key="idx" class="loss-row">
            <div class="loss-row__header">
              <span class="loss-row__label">{{ rowLabel(item) }}</span>
              <span class="m-loss-badge" :class="badgeClass(item.loss_level)">{{ fmtPercent(item.loss_rate) }}</span>
            </div>
            <div class="loss-row__detail">
              <span>白胚 {{ fmtWeight(item.grey_weight) }} kg</span>
              <span>摇绒后 {{ fmtWeight(item.brush_weight) }} kg</span>
              <span>损耗 {{ fmtWeight(item.loss_weight) }} kg</span>
            </div>
            <div v-if="item.composite_loss_rate !== null && item.composite_loss_rate !== undefined" class="loss-row__detail">
              <span>复合损耗率 {{ fmtPercent(item.composite_loss_rate) }}</span>
              <span>复合后 {{ fmtWeight(item.composite_weight) }} kg</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { reportApi } from '@composite-fabric/api';
import { fmtWeight, fmtPercent } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);

const summary = reactive({
  unitCount: 0, totalGreyWeight: 0, totalBrushWeight: 0, totalLossWeight: 0,
  avgLossRate: null, avgLossLevel: 'none',
  totalCompositeWeight: 0, totalCompositeLossWeight: 0,
  avgCompositeLossRate: null, avgCompositeLossLevel: 'none',
  totalBottomGreyWeight: 0, totalTiedyeOutputWeight: 0,
});

const query = reactive({ groupBy: 'unit', keyword: '' });

function lossClass(level) {
  return { good: 'm-loss-good', warn: 'm-loss-warn', bad: 'm-loss-bad', none: '' }[level] || '';
}
function badgeClass(level) {
  return { good: 'is-good', warn: 'is-warn', bad: 'is-bad', none: 'is-none' }[level] || 'is-none';
}

function rowLabel(item) {
  if (query.groupBy === 'unit') return item.unitLabel || `${item.customer_short_name || item.customer_name} · ${item.color_code}`;
  if (query.groupBy === 'customer') return item.customer_short_name || item.customer_name;
  return item.color_code || '—';
}

function onGroupChange() {
  load();
}

async function load() {
  loading.value = true;
  try {
    const params = { groupBy: query.groupBy };
    if (query.keyword) params.keyword = query.keyword;
    const res = await reportApi.loss(params);
    list.value = res.list || [];
    Object.assign(summary, res.summary);
  } catch { /* 全局 Toast */ }
  finally { loading.value = false; }
}

onMounted(load);
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }

.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--sp-2);
  margin-bottom: var(--sp-3);
}
.stat-card {
  background: var(--m-white);
  border-radius: var(--radius-md);
  padding: var(--sp-3);
  text-align: center;
}
.stat-card__label { display: block; font-size: var(--fs-xs); color: var(--m-text-secondary); margin-bottom: var(--sp-1); }
.stat-card__value { display: block; font-family: var(--font-mono); font-size: var(--fs-lg); font-weight: 600; }

.m-card__title { font-size: var(--fs-lg); font-weight: 600; margin-bottom: var(--sp-3); }

.loss-row {
  padding: var(--sp-3) 0;
  border-bottom: 1px solid var(--m-border);
}
.loss-row:last-child { border-bottom: none; }
.loss-row__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--sp-2);
}
.loss-row__label { font-weight: 500; font-size: var(--fs-sm); }
.loss-row__detail {
  display: flex;
  gap: var(--sp-4);
  font-size: var(--fs-xs);
  color: var(--m-text-secondary);
}

.m-loss-good { color: var(--loss-good); }
.m-loss-warn { color: var(--loss-warn); }
.m-loss-bad  { color: var(--loss-bad); }
</style>