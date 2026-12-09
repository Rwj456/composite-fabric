<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="产量报表"
    />

    <div class="m-page-body">
      <!-- 汇总卡 -->
      <div class="stat-grid">
        <div class="stat-card">
          <span class="stat-card__label">生产单元数</span>
          <span class="stat-card__value">{{ summary.unitCount }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">白胚投入</span>
          <span class="stat-card__value">{{ fmtWeight(summary.totalGreyWeight) }} kg</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">摇绒产出</span>
          <span class="stat-card__value">{{ fmtWeight(summary.totalBrushWeight) }} kg</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">加工费合计</span>
          <span class="stat-card__value">{{ fmtNum(summary.totalProcessingFee, 2) }} 元</span>
        </div>
      </div>

      <!-- 明细列表 -->
      <div class="m-card">
        <div class="m-card__title">明细列表</div>

        <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
        <div v-else-if="list.length === 0" class="m-empty">暂无产量数据</div>
        <div v-else>
          <div v-for="(item, idx) in list" :key="idx" class="prod-row">
            <div class="prod-row__header">
              <span class="prod-row__label">{{ item.customer_short_name || item.customer_name }} · {{ item.color_code }}</span>
              <van-tag :type="statusTag(item.status_label)" plain>{{ item.status_label || '—' }}</van-tag>
            </div>
            <div class="prod-row__stats">
              <div class="prod-stat">
                <span class="prod-stat__value">{{ fmtWeight(item.grey_weight) }}</span>
                <span class="prod-stat__label">白胚(kg)</span>
              </div>
              <div class="prod-stat">
                <span class="prod-stat__value">{{ fmtWeight(item.brush_weight) }}</span>
                <span class="prod-stat__label">摇绒后(kg)</span>
              </div>
              <div class="prod-stat">
                <span class="prod-stat__value" :class="lossClass(item.loss_level)">{{ fmtPercent(item.loss_rate) }}</span>
                <span class="prod-stat__label">损耗率</span>
              </div>
              <div class="prod-stat">
                <span class="prod-stat__value">{{ fmtNum(item.processing_fee, 2) }}</span>
                <span class="prod-stat__label">加工费(元)</span>
              </div>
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
import { fmtWeight, fmtPercent, fmtNum } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);

const summary = reactive({
  totalGreyWeight: 0, totalBrushWeight: 0, totalProcessingFee: 0, unitCount: 0,
});

function lossClass(level) {
  return { good: 'm-loss-good', warn: 'm-loss-warn', bad: 'm-loss-bad' }[level] || '';
}
function statusTag(label) {
  if (!label) return 'default';
  if (label.includes('完成') || label.includes('已')) return 'success';
  if (label.includes('中') || label.includes('进行')) return 'warning';
  return 'default';
}

async function load() {
  loading.value = true;
  try {
    const res = await reportApi.production({});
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

.prod-row {
  padding: var(--sp-3) 0;
  border-bottom: 1px solid var(--m-border);
}
.prod-row:last-child { border-bottom: none; }
.prod-row__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--sp-3);
}
.prod-row__label { font-weight: 500; font-size: var(--fs-sm); }
.prod-row__stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--sp-2); text-align: center; }
.prod-stat__value { display: block; font-family: var(--font-mono); font-size: var(--fs-base); font-weight: 600; }
.prod-stat__label { display: block; font-size: var(--fs-xs); color: var(--m-text-tertiary); margin-top: 2px; }

.m-loss-good { color: var(--loss-good); }
.m-loss-warn { color: var(--loss-warn); }
.m-loss-bad  { color: var(--loss-bad); }
</style>