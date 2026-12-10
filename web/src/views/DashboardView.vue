<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">生产看板</h2>
        <p class="page-subtitle">在制单元 · 白胚库存 · 待完成工单 · 损耗概览</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-secondary" @click="load">
          <el-icon><Refresh /></el-icon>
          刷新
        </button>
      </div>
    </div>

    <!-- 统计卡片 -->
    <div class="grid grid-stats">
      <div 
        v-for="stat in stats" 
        :key="stat.label"
        class="stat-card"
        :class="[`tone-${stat.tone}`, { clickable: stat.clickable }]"
        @click="stat.clickable && $router.push(stat.route)"
      >
        <div class="stat-card-header">
          <span class="stat-card-label">{{ stat.label }}</span>
          <div class="stat-card-icon">
            <el-icon><component :is="stat.icon" /></el-icon>
          </div>
        </div>
        <div class="stat-card-value">
          {{ stat.value }}
          <small v-if="stat.unit">{{ stat.unit }}</small>
        </div>
        <div v-if="stat.sub" class="stat-card-sub">
          {{ stat.sub }}
        </div>
      </div>
    </div>

    <!-- 损耗分布 + 最近工单 -->
    <div class="grid grid-2">
      <!-- 损耗分布卡片 -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">损耗分档分布</h3>
            <p class="card-subtitle">按生产单元统计（全站统一口径）</p>
          </div>
        </div>
        
        <div class="dist-grid">
          <div class="dist-item good">
            <div class="dist-num">{{ loss.distribution.good }}</div>
            <div class="dist-label">≤ 5% 正常</div>
          </div>
          <div class="dist-item warn">
            <div class="dist-num">{{ loss.distribution.warn }}</div>
            <div class="dist-label">5% ~ 10% 偏高</div>
          </div>
          <div class="dist-item bad">
            <div class="dist-num">{{ loss.distribution.bad }}</div>
            <div class="dist-label">&gt; 10% 异常</div>
          </div>
          <div class="dist-item total">
            <div class="dist-num">{{ allUnitsCount }}</div>
            <div class="dist-label">生产单元总数</div>
          </div>
        </div>

        <div class="divider">
          <span class="divider-text">累计口径</span>
        </div>

        <div class="cum-row">
          <span class="cum-label">累计损耗率</span>
          <span class="cum-value" :class="`loss-text-${loss.allLossLevel}`">
            {{ fmtPercent(loss.allLossRate) }}
          </span>
        </div>
        <div class="cum-row">
          <span class="cum-label">白胚累计投入</span>
          <span class="cum-value mono">{{ fmtWeight(inventory.totalWeight) }} kg</span>
        </div>
        <div class="cum-row">
          <span class="cum-label">已分配重量</span>
          <span class="cum-value mono">{{ fmtWeight(inventory.allocatedWeight) }} kg</span>
        </div>
      </div>

      <!-- 最近工单卡片 -->
      <div class="card">
        <div class="card-header">
          <div>
            <h3 class="card-title">最近工单动态</h3>
            <p class="card-subtitle">印染 / 摇绒 各取最近 5 条</p>
          </div>
        </div>

        <el-tabs v-model="recentTab" class="recent-tabs">
          <el-tab-pane label="印染工单" name="dyeing">
            <div class="order-list">
              <div v-if="recent.dyeingOrders.length === 0" class="empty-state">
                暂无印染工单
              </div>
              <div 
                v-for="order in recent.dyeingOrders" 
                :key="order.id"
                class="order-item"
              >
                <div class="order-info">
                  <div class="order-no mono">{{ order.order_no }}</div>
                  <div class="order-meta">{{ order.customer_name }} · {{ order.color_code }}</div>
                </div>
                <el-tag :type="DYE_TAG[order.status]" size="small" effect="light">
                  {{ DYE_STATUS[order.status] }}
                </el-tag>
              </div>
            </div>
          </el-tab-pane>
          
          <el-tab-pane label="摇绒工单" name="brushing">
            <div class="order-list">
              <div v-if="recent.brushingOrders.length === 0" class="empty-state">
                暂无摇绒工单
              </div>
              <div 
                v-for="order in recent.brushingOrders" 
                :key="order.id"
                class="order-item"
              >
                <div class="order-info">
                  <div class="order-no mono">{{ order.order_no }}</div>
                  <div class="order-meta">{{ order.customer_name }} · {{ order.color_code }}</div>
                </div>
                <el-tag :type="BRUSH_TAG[order.status]" size="small" effect="light">
                  {{ BRUSH_STATUS[order.status] }}
                </el-tag>
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import { dashboardApi } from '@composite-fabric/api';
import { fmtPercent, fmtWeight } from '@/utils/format.js';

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

const stats = computed(() => [
  {
    label: '在制生产单元',
    value: units.total,
    unit: '个',
    tone: 'primary',
    icon: 'Grid',
    sub: `待生产 ${units.pending} · 生产中 ${units.inProgress} · 已完成 ${units.done}`,
    clickable: true,
    route: { name: 'customer-colors' },
  },
  {
    label: '本月损耗率',
    value: loss.monthLossRate,
    kind: 'percent',
    tone: toneOf(loss.monthLossLevel),
    icon: 'TrendCharts',
    sub: loss.monthLossRate === null ? '本月暂无完成摇绒' : `累计 ${fmtPercent(loss.allLossRate)}`,
    clickable: true,
    route: { name: 'loss-report' },
  },
  {
    label: '白胚库存',
    value: inventory.remainWeight,
    unit: 'kg',
    kind: 'weight',
    tone: 'info',
    icon: 'Box',
    sub: `剩余 ${inventory.remainRolls} 匹 / 累计 ${inventory.totalRolls} 匹`,
    clickable: true,
    route: { name: 'grey-batches' },
  },
  {
    label: '待完成工单',
    value: pendingOrders.total,
    unit: '张',
    tone: 'warning',
    icon: 'Tickets',
    sub: `印染 ${pendingOrders.dyeing} · 摇绒 ${pendingOrders.brushing}`,
  },
]);

const TONE = { good: 'success', warn: 'warning', bad: 'danger', none: 'default' };
const toneOf = (lv) => TONE[lv] || 'default';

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
/* 损耗分布网格 */
.dist-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}

.dist-item {
  border-radius: var(--radius-md);
  padding: var(--space-4);
  text-align: center;
  transition: transform var(--duration-fast);
}

.dist-item:hover {
  transform: scale(1.05);
}

.dist-item.good { background: var(--loss-good-bg); }
.dist-item.warn { background: var(--loss-warn-bg); }
.dist-item.bad { background: var(--loss-bad-bg); }
.dist-item.total { background: var(--slate-100); }

.dist-num {
  font-family: var(--font-mono);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-bold);
  margin-bottom: var(--space-1);
}

.dist-item.good .dist-num { color: var(--loss-good); }
.dist-item.warn .dist-num { color: var(--loss-warn); }
.dist-item.bad .dist-num { color: var(--loss-bad); }
.dist-item.total .dist-num { color: var(--color-text); }

.dist-label {
  font-size: var(--font-size-xs);
  color: var(--color-text-secondary);
}

/* 分割线 */
.divider {
  position: relative;
  text-align: center;
  margin: var(--space-4) 0;
}

.divider::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 1px;
  background: var(--color-border);
}

.divider-text {
  position: relative;
  display: inline-block;
  padding: 0 var(--space-3);
  background: var(--color-surface);
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  font-weight: var(--font-weight-medium);
}

/* 累计行 */
.cum-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) 0;
  font-size: var(--font-size-sm);
  border-bottom: 1px solid var(--color-border-light);
}

.cum-row:last-child {
  border-bottom: none;
}

.cum-label {
  color: var(--color-text-secondary);
}

.cum-value {
  font-weight: var(--font-weight-medium);
}

.loss-text-good { color: var(--loss-good); }
.loss-text-warn { color: var(--loss-warn); }
.loss-text-bad { color: var(--loss-bad); }
.loss-text-none { color: var(--color-text-muted); }

/* 工单列表 */
.recent-tabs :deep(.el-tabs__header) {
  margin-bottom: var(--space-4);
}

.order-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 300px;
  overflow-y: auto;
}

.order-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--slate-50);
  transition: all var(--duration-fast);
}

.order-item:hover {
  background: var(--slate-100);
  transform: translateX(4px);
}

.order-info {
  flex: 1;
  min-width: 0;
}

.order-no {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--color-text);
  margin-bottom: 2px;
}

.order-meta {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.empty-state {
  text-align: center;
  padding: var(--space-8);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

/* 按钮样式 */
.btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border: none;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: all var(--duration-fast);
}

.btn-secondary {
  background: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border);
}

.btn-secondary:hover {
  background: var(--color-surface-hover);
  border-color: var(--slate-300);
}
</style>