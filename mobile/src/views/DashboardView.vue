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
          <van-icon name="apps-o" class="stat-card__icon" />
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
          <van-icon name="chart-trending-o" class="stat-card__icon" />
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
          <van-icon name="shop-o" class="stat-card__icon" />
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
          <van-icon name="orders-o" class="stat-card__icon" />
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
      <div class="dist-grid">
        <div class="dist-item is-good">
          <div class="dist-item__num">{{ loss.distribution.good }}</div>
          <div class="dist-item__label">≤5% 正常</div>
        </div>
        <div class="dist-item is-warn">
          <div class="dist-item__num">{{ loss.distribution.warn }}</div>
          <div class="dist-item__label">5~10% 偏高</div>
        </div>
        <div class="dist-item is-bad">
          <div class="dist-item__num">{{ loss.distribution.bad }}</div>
          <div class="dist-item__label">&gt;10% 异常</div>
        </div>
        <div class="dist-item is-total">
          <div class="dist-item__num">{{ allUnitsCount }}</div>
          <div class="dist-item__label">单元总数</div>
        </div>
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
.stat-card__icon {
  font-size: 18px;
  color: var(--m-text-tertiary);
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

/* 损耗分布 */
.dist-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--sp-2);
  margin-bottom: var(--sp-3);
}
.dist-item {
  text-align: center;
  padding: var(--sp-3) var(--sp-2);
  border-radius: var(--radius-md);
}
.dist-item.is-good { background: var(--loss-good-bg); }
.dist-item.is-warn { background: var(--loss-warn-bg); }
.dist-item.is-bad  { background: var(--loss-bad-bg); }
.dist-item.is-total { background: #f5f5f5; }
.dist-item__num {
  font-family: var(--font-mono);
  font-size: var(--fs-xl);
  font-weight: 600;
}
.dist-item.is-good .dist-item__num { color: var(--loss-good); }
.dist-item.is-warn .dist-item__num { color: var(--loss-warn); }
.dist-item.is-bad .dist-item__num  { color: var(--loss-bad); }
.dist-item__label {
  font-size: var(--fs-xs);
  color: var(--m-text-secondary);
  margin-top: 2px;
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