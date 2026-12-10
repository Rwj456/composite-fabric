<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">成品库存</h2>
        <p class="page-subtitle">库存匹数 = 复合后匹数 − 已装车匹数 · 重量口径同理（装车重量手工登记）</p>
      </div>
      <div class="page-actions">
        <XxlButton :loading="loading" @click="load">
          <template #icon><Refresh /></template>
          刷新
        </XxlButton>
      </div>
    </div>

    <!-- 汇总卡 -->
    <div class="grid grid-stats">
      <XxlStatCard title="复合产出匹数" :value="summary.outputRolls" unit="匹" kind="int" tone="primary" icon="CopyDocument" />
      <XxlStatCard title="复合产出重量" :value="summary.outputWeight" unit="kg" kind="weight" tone="info" icon="Box" />
      <XxlStatCard title="已装车匹数" :value="summary.shippedRolls" unit="匹" kind="int" tone="warning" icon="Van" />
      <XxlStatCard title="库存匹数" :value="summary.stockRolls" unit="匹" kind="int" tone="success" icon="CircleCheck" />
      <XxlStatCard title="库存重量" :value="summary.stockWeight" unit="kg" kind="weight" tone="success" icon="Box" />
    </div>

    <XxlPanel flush>
      <div class="table-toolbar">
        <XxlSearchBar v-model="query" :fields="searchFields" :loading="loading" @search="onSearch" @reset="onSearch" />
      </div>

      <XxlDataTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :pagination="false"
        empty-text="暂无成品库存（复合工单录入复合后匹数后自动生成）"
      >
        <template #unit="{ row }">
          <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
          <span class="sep">·</span>
          <span class="mono-code">{{ row.color_code }}</span>
        </template>
        <template #composite_order_no="{ row }">
          <span class="mono-code">{{ row.composite_order_no }}</span>
        </template>
        <template #composite_status_label="{ row }">
          <XxlTag :content="row.composite_status_label" :type="statusTagType(row.composite_status_label)" />
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 底部扎染库存（与复合产出一处看全） -->
    <XxlPanel flush>
      <div class="toolbar stock-head">
        <span class="page-subtitle">底部扎染库存（按客户+色名：扎染产出 − 已用于复合 = 库存）</span>
        <XxlButton size="small" text type="primary" :loading="bottomLoading" @click="loadBottomStock">刷新</XxlButton>
      </div>
      <XxlDataTable
        :columns="bottomColumns"
        :data="bottomList"
        :loading="bottomLoading"
        :pagination="false"
        empty-text="暂无底部扎染库存（扎染工单录入产出后自动生成）"
        :max-height="bottomList.length > 0 ? 320 : undefined"
      >
        <template #customerName="{ row }">
          <span class="strong">{{ row.customerName }}</span>
        </template>
        <template #colorName="{ row }">
          <span class="mono-code">{{ row.colorName }}</span>
        </template>
      </XxlDataTable>
    </XxlPanel>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlStatCard,
} from '@/components/index.js';
import { compositeOrderApi } from '@composite-fabric/api';
import { tiedyeOrderApi } from '@composite-fabric/api';
import { statusTagType } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);

const summary = reactive({
  outputRolls: 0, outputWeight: 0, shippedRolls: 0, shippedWeight: 0, stockRolls: 0, stockWeight: 0,
});

const query = reactive({ keyword: '' });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '客户 / 色号 / 复合工单号' },
];

const columns = [
  { prop: 'unit', label: '生产单元', minWidth: 170 },
  { prop: 'composite_order_no', label: '复合工单', width: 150 },
  { prop: 'composite_status_label', label: '复合状态', width: 100, tag: true },
  { prop: 'output_roll_count', label: '复合后匹数', width: 110, num: true, kind: 'int' },
  { prop: 'output_weight', label: '复合后重量(kg)', width: 130, num: true },
  { prop: 'shipped_rolls', label: '已装车匹数', width: 110, num: true, kind: 'int' },
  { prop: 'shipped_weight', label: '已装车重量(kg)', width: 130, num: true },
  { prop: 'stock_rolls', label: '库存匹数', width: 105, num: true, kind: 'int' },
  { prop: 'stock_weight', label: '库存重量(kg)', width: 120, num: true },
];

async function load() {
  loading.value = true;
  try {
    const rows = await compositeOrderApi.productStock();
    const kw = (query.keyword || '').trim().toLowerCase();
    const filtered = kw
      ? rows.filter((r) => [r.customer_name, r.customer_short_name, r.color_code, r.color_name, r.composite_order_no]
        .some((v) => String(v || '').toLowerCase().includes(kw)))
      : rows;
    list.value = filtered;
    summary.outputRolls = filtered.reduce((a, r) => a + Number(r.output_roll_count || 0), 0);
    summary.outputWeight = filtered.reduce((a, r) => a + Number(r.output_weight || 0), 0);
    summary.shippedRolls = filtered.reduce((a, r) => a + Number(r.shipped_rolls || 0), 0);
    summary.shippedWeight = filtered.reduce((a, r) => a + Number(r.shipped_weight || 0), 0);
    summary.stockRolls = filtered.reduce((a, r) => a + Number(r.stock_rolls || 0), 0);
    summary.stockWeight = filtered.reduce((a, r) => a + Number(r.stock_weight || 0), 0);
  } finally {
    loading.value = false;
  }
}

function onSearch(payload) {
  if (payload) query.keyword = payload.keyword;
  load();
}

/* ---------------- 底部扎染库存 ---------------- */
const bottomLoading = ref(false);
const bottomList = ref([]);
const bottomColumns = [
  { prop: 'customerName', label: '客户', minWidth: 120 },
  { prop: 'colorName', label: '色名', minWidth: 120 },
  { prop: 'outputRolls', label: '产出匹数', width: 100, num: true, kind: 'int' },
  { prop: 'outputWeight', label: '产出重量(kg)', width: 120, num: true },
  { prop: 'usedRolls', label: '已用匹数', width: 100, num: true, kind: 'int' },
  { prop: 'usedWeight', label: '已用重量(kg)', width: 120, num: true },
  { prop: 'stockRolls', label: '库存匹数', width: 100, num: true, kind: 'int' },
  { prop: 'stockWeight', label: '库存重量(kg)', width: 120, num: true },
];

async function loadBottomStock() {
  bottomLoading.value = true;
  try {
    bottomList.value = await tiedyeOrderApi.stock();
  } finally {
    bottomLoading.value = false;
  }
}

onMounted(() => { load(); loadBottomStock(); });
</script>

<style scoped>
.table-toolbar { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--color-border-light); }
.stock-head {
  display: flex; align-items: center; justify-content: space-between;
}
.strong { font-weight: var(--font-weight-medium); }
.sep { margin: 0 4px; color: var(--color-text-muted); }
.mono-code { font-family: var(--font-mono); }
</style>
