<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="成品库存"
    />

    <div class="m-page-body">
      <!-- 汇总卡 -->
      <div class="stat-grid">
        <div class="stat-card">
          <span class="stat-card__label">复合产出匹数</span>
          <span class="stat-card__value">{{ summary.outputRolls }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">复合产出重量</span>
          <span class="stat-card__value">{{ fmtWeight(summary.outputWeight) }} kg</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">已装车匹数</span>
          <span class="stat-card__value">{{ summary.shippedRolls }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">库存匹数</span>
          <span class="stat-card__value">{{ summary.stockRolls }}</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__label">库存重量</span>
          <span class="stat-card__value">{{ fmtWeight(summary.stockWeight) }} kg</span>
        </div>
      </div>

      <!-- 成品库存列表 -->
      <div class="m-card">
        <div class="m-card__title">成品库存（按生产单元）</div>

        <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
        <div v-else-if="list.length === 0" class="m-empty">暂无成品库存</div>
        <div v-else>
          <div v-for="(item, idx) in list" :key="idx" class="stock-row">
            <div class="stock-row__header">
              <span class="stock-row__label">{{ item.customer_short_name || item.customer_name }} · {{ item.color_code }}</span>
              <van-tag :type="statusTag(item.composite_status_label)" plain>{{ item.composite_status_label || '—' }}</van-tag>
            </div>
            <div class="stock-row__stats">
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.output_roll_count || 0 }}</span>
                <span class="stock-stat__label">复合匹数</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ fmtWeight(item.output_weight) }}</span>
                <span class="stock-stat__label">复合重量(kg)</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.shipped_rolls || 0 }}</span>
                <span class="stock-stat__label">已装车</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.stock_rolls || 0 }}</span>
                <span class="stock-stat__label">库存匹数</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ fmtWeight(item.stock_weight) }}</span>
                <span class="stock-stat__label">库存重量(kg)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 底部扎染库存 -->
      <div class="m-card">
        <div class="m-card__title">底部扎染库存（按客户+色名）</div>

        <div v-if="bottomLoading && bottomList.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
        <div v-else-if="bottomList.length === 0" class="m-empty">暂无底部扎染库存</div>
        <div v-else>
          <div v-for="(item, idx) in bottomList" :key="idx" class="stock-row">
            <div class="stock-row__header">
              <span class="stock-row__label">{{ item.customerName }} · {{ item.colorName }}</span>
            </div>
            <div class="stock-row__stats">
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.outputRolls || 0 }}</span>
                <span class="stock-stat__label">产出匹数</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ fmtWeight(item.outputWeight) }}</span>
                <span class="stock-stat__label">产出重量(kg)</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.usedRolls || 0 }}</span>
                <span class="stock-stat__label">已用匹数</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ item.stockRolls || 0 }}</span>
                <span class="stock-stat__label">库存匹数</span>
              </div>
              <div class="stock-stat">
                <span class="stock-stat__value">{{ fmtWeight(item.stockWeight) }}</span>
                <span class="stock-stat__label">库存重量(kg)</span>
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
import { compositeOrderApi } from '@composite-fabric/api';
import { tiedyeOrderApi } from '@composite-fabric/api';
import { fmtWeight } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);
const bottomLoading = ref(false);
const bottomList = ref([]);

const summary = reactive({
  outputRolls: 0, outputWeight: 0, shippedRolls: 0, shippedWeight: 0, stockRolls: 0, stockWeight: 0,
});

function statusTag(label) {
  if (!label) return 'default';
  if (label.includes('已复合') || label.includes('完成')) return 'success';
  if (label.includes('复合中') || label.includes('进行')) return 'warning';
  return 'default';
}

async function load() {
  loading.value = true;
  try {
    const rows = await compositeOrderApi.productStock();
    list.value = rows || [];
    summary.outputRolls = rows.reduce((a, r) => a + Number(r.output_roll_count || 0), 0);
    summary.outputWeight = rows.reduce((a, r) => a + Number(r.output_weight || 0), 0);
    summary.shippedRolls = rows.reduce((a, r) => a + Number(r.shipped_rolls || 0), 0);
    summary.shippedWeight = rows.reduce((a, r) => a + Number(r.shipped_weight || 0), 0);
    summary.stockRolls = rows.reduce((a, r) => a + Number(r.stock_rolls || 0), 0);
    summary.stockWeight = rows.reduce((a, r) => a + Number(r.stock_weight || 0), 0);
  } catch { /* 全局 Toast */ }
  finally { loading.value = false; }
}

async function loadBottomStock() {
  bottomLoading.value = true;
  try { bottomList.value = await tiedyeOrderApi.stock() || []; }
  catch { /* 全局 Toast */ }
  finally { bottomLoading.value = false; }
}

onMounted(() => { load(); loadBottomStock(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }

.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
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

.stock-row {
  padding: var(--sp-3) 0;
  border-bottom: 1px solid var(--m-border);
}
.stock-row:last-child { border-bottom: none; }
.stock-row__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--sp-3);
}
.stock-row__label { font-weight: 500; font-size: var(--fs-sm); }
.stock-row__stats { display: grid; grid-template-columns: repeat(5, 1fr); gap: var(--sp-1); text-align: center; }
.stock-stat__value { display: block; font-family: var(--font-mono); font-size: var(--fs-base); font-weight: 600; }
.stock-stat__label { display: block; font-size: var(--fs-xs); color: var(--m-text-tertiary); margin-top: 2px; }
</style>