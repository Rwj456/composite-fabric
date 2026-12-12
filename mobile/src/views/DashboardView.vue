<template>
  <div class="m-page dashboard">
    <!-- 页面标题 -->
    <div class="m-page-header">
      <div>
        <h2 class="m-page-title">生产看板</h2>
        <p class="m-page-subtitle">在制单元 · 白胚库存 · 待完成工单</p>
      </div>
      <van-button size="small" :loading="loading" @click="load">刷新</van-button>
    </div>

    <!-- 统计卡片 -->
    <div class="stat-grid">
      <div class="stat-card" @click="$router.push({ name: 'customer-colors' })">
        <div class="stat-card__header">
          <span class="stat-card__label">在制生产单元</span>
        </div>
        <div class="stat-card__value">{{ units.total }}</div>
        <div class="stat-card__sub">
          <span>待生产 {{ units.pending }}</span>
          <span>生产中 {{ units.inProgress }}</span>
          <span>已完成 {{ units.done }}</span>
        </div>
      </div>

      <div class="stat-card" @click="$router.push({ name: 'loss-report' })">
        <div class="stat-card__header">
          <span class="stat-card__label">本月损耗率</span>
        </div>
        <div class="stat-card__value" :class="lossClass">
          {{ loss.monthLossRate !== null ? fmtPercent(loss.monthLossRate) : '—' }}
        </div>
        <div class="stat-card__sub">
          <span>累计 {{ loss.allLossRate !== null ? fmtPercent(loss.allLossRate) : '—' }}</span>
        </div>
      </div>

      <div class="stat-card" @click="$router.push({ name: 'grey-batches' })">
        <div class="stat-card__header">
          <span class="stat-card__label">白胚库存</span>
        </div>
        <div class="stat-card__value">{{ fmtWeight(inventory.remainWeight) }} <small>kg</small></div>
        <div class="stat-card__sub">
          <span>剩余 {{ inventory.remainRolls }} 匹</span>
          <span>累计 {{ inventory.totalRolls }} 匹</span>
        </div>
      </div>

      <div class="stat-card">
        <div class="stat-card__header">
          <span class="stat-card__label">待完成工单</span>
        </div>
        <div class="stat-card__value">{{ pendingOrders.total }}</div>
        <div class="stat-card__sub">
          <span>印染 {{ pendingOrders.dyeing }}</span>
          <span>摇绒 {{ pendingOrders.brushing }}</span>
        </div>
      </div>
    </div>

    <!-- 损耗分布 -->
    <div class="m-card">
      <div class="m-card__title">损耗分档分布</div>
      <div class="tier-chart">
        <div class="tier-row">
          <span class="tier-label">正常<span class="tier-range">≤5%</span></span>
          <span class="tier-track"><i class="tier-bar good" :style="{ width: tierPct(loss.distribution.good) }" /></span>
          <span class="tier-count"><b>{{ loss.distribution.good }}</b><small>{{ tierShare(loss.distribution.good) }}</small></span>
        </div>
        <div class="tier-row">
          <span class="tier-label">偏高<span class="tier-range">5~10%</span></span>
          <span class="tier-track"><i class="tier-bar warn" :style="{ width: tierPct(loss.distribution.warn) }" /></span>
          <span class="tier-count"><b>{{ loss.distribution.warn }}</b><small>{{ tierShare(loss.distribution.warn) }}</small></span>
        </div>
        <div class="tier-row">
          <span class="tier-label">异常<span class="tier-range">&gt;10%</span></span>
          <span class="tier-track"><i class="tier-bar bad" :style="{ width: tierPct(loss.distribution.bad) }" /></span>
          <span class="tier-count"><b>{{ loss.distribution.bad }}</b><small>{{ tierShare(loss.distribution.bad) }}</small></span>
        </div>
      </div>
      <div class="tier-total">
        <span>生产单元总数</span>
        <b>{{ allUnitsCount }}</b>
      </div>
      <van-divider style="margin: 12px 0;" />
      <div class="cum-row">
        <span>累计损耗率</span>
        <span class="m-num" :class="lossClass">{{ loss.allLossRate !== null ? fmtPercent(loss.allLossRate) : '—' }}</span>
      </div>
      <div class="cum-row">
        <span>白胚累计投入</span>
        <span class="m-num">{{ fmtWeight(inventory.totalWeight) }} kg</span>
      </div>
      <div class="cum-row">
        <span>已分配重量</span>
        <span class="m-num">{{ fmtWeight(inventory.allocatedWeight) }} kg</span>
      </div>
    </div>

    <!-- 最近工单 -->
    <div class="m-card">
      <div class="m-card__title">最近工单动态</div>
      <van-tabs v-model:active="recentTab">
        <van-tab title="印染工单" name="dyeing">
          <div v-if="recent.dyeingOrders.length === 0" class="m-empty">暂无印染工单</div>
          <div v-for="order in recent.dyeingOrders" :key="order.id" class="order-item">
            <div class="order-item__left">
              <div class="order-item__no">{{ order.order_no }}</div>
              <div class="order-item__meta">{{ order.customer_name }} · {{ order.color_code }}</div>
            </div>
            <div class="order-item__right">
              <van-tag :type="dyeingTag(order.status)" plain>{{ dyeingStatus(order.status) }}</van-tag>
            </div>
          </div>
        </van-tab>
        <van-tab title="摇绒工单" name="brushing">
          <div v-if="recent.brushingOrders.length === 0" class="m-empty">暂无摇绒工单</div>
          <div v-for="order in recent.brushingOrders" :key="order.id" class="order-item">
            <div class="order-item__left">
              <div class="order-item__no">{{ order.order_no }}</div>
              <div class="order-item__meta">{{ order.customer_name }} · {{ order.color_code }}</div>
            </div>
            <div class="order-item__right">
              <van-tag :type="brushingTag(order.status)" plain>{{ brushingStatus(order.status) }}</van-tag>
            </div>
          </div>
        </van-tab>
      </van-tabs>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { dashboardApi } from '@composite-fabric/api';
import { fmtPercent, fmtWeight } from '@/utils/format.js';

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

/** 分档条长与占比：占生产单元总数的比例 */
const tierPct = (n) => (allUnitsCount.value > 0 ? `${((n / allUnitsCount.value) * 100).toFixed(1)}%` : '0%');
const tierShare = (n) => (allUnitsCount.value > 0 ? fmtPercent(n / allUnitsCount.value, 1) : '—');

const lossClass = computed(() => {
  const lv = loss.monthLossLevel || 'none';
  return `m-loss-${lv === 'good' ? 'good' : lv === 'warn' ? 'warn' : lv === 'bad' ? 'bad' : 'none'}`;
});

const DYE_STATUS = { 0: '待印染', 1: '印染中', 2: '已印染' };
const DYE_TAG_MAP = { 0: 'warning', 1: 'warning', 2: 'success' };
const BRUSH_STATUS = { 0: '待摇绒', 1: '摇绒中', 2: '已完成' };
const BRUSH_TAG_MAP = { 0: 'warning', 1: 'warning', 2: 'success' };

const dyeingStatus = (s) => DYE_STATUS[s] || '—';
const dyeingTag = (s) => DYE_TAG_MAP[s] || 'default';
const brushingStatus = (s) => BRUSH_STATUS[s] || '—';
const brushingTag = (s) => BRUSH_TAG_MAP[s] || 'default';

async function load() {
  loading.value = true;
  try {
    const d = await dashboardApi.summary();
    Object.assign(units, d.units);
    Object.assign(inventory, d.inventory);
    Object.assign(pendingOrders, d.pendingOrders);
    Object.assign(loss, d.loss);
    Object.assign(recent, d.recent);
  } catch { /* Toast 由全局错误处理 */ }
  finally { loading.value = false; }
}

onMounted(load);
</script>

<style scoped>
.dashboard {
  padding: var(--sp-4);
  padding-bottom: calc(50px + var(--sp-4));
}

/* 统计卡片网格 */
.stat-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--sp-3);
  margin-bottom: var(--sp-4);
}

.stat-card {
  background: var(--m-white);
  border-radius: var(--radius-lg);
  padding: var(--sp-4);
  cursor: pointer;
  transition: box-shadow 0.2s;
}
.stat-card:active { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1); }

.stat-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--sp-2);
}
.stat-card__label {
  font-size: var(--fs-sm);
  color: var(--m-text-secondary);
}
.stat-card__value {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: var(--fs-2xl);
  font-weight: 600;
  line-height: 1.2;
}
.stat-card__value small {
  font-size: var(--fs-sm);
  font-weight: 400;
  color: var(--m-text-secondary);
}
.stat-card__sub {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
}

/* 损耗分档横条图：全屏唯一彩色处，颜色只表达分档含义 */
.tier-chart {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.tier-row {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) 84px;
  align-items: center;
  gap: var(--sp-2);
}
.tier-label {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
  font-size: var(--fs-sm);
  color: var(--m-text-secondary);
}
.tier-range {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
}
.tier-track {
  height: 10px;
  background: #f2f3f5;
  border-radius: 999px;
  overflow: hidden;
}
.tier-bar {
  display: block;
  height: 100%;
  border-radius: 999px;
  transition: width 0.3s ease;
}
.tier-bar.good { background: var(--loss-good); }
.tier-bar.warn { background: var(--loss-warn); }
.tier-bar.bad { background: var(--loss-bad); }
.tier-count {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 4px;
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
.tier-count b {
  font-size: var(--fs-base);
  font-weight: 600;
  color: var(--m-text);
}
.tier-count small {
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
}
.tier-total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--sp-3);
  font-size: var(--fs-sm);
  color: var(--m-text-secondary);
}
.tier-total b {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--m-text);
}

.cum-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-1) 0;
  font-size: var(--fs-sm);
}
.cum-row > span:first-child { color: var(--m-text-secondary); }

/* 最近工单 */
.order-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-3) 0;
  border-bottom: 1px solid var(--m-border);
}
.order-item:last-child { border-bottom: none; }
.order-item__no {
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  font-weight: 500;
}
.order-item__meta {
  font-size: var(--fs-xs);
  color: var(--m-text-secondary);
  margin-top: 2px;
}

/* 颜色 class 映射 */
.m-loss-good { color: var(--loss-good); }
.m-loss-warn { color: var(--loss-warn); }
.m-loss-bad  { color: var(--loss-bad); }
.m-loss-none { color: var(--m-text-tertiary); }
</style>