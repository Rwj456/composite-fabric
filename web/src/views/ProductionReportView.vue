<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">产量报表</h2>
        <p class="xl-page__subtitle">按生产单元汇总白胚投入、摇绒产出与加工费</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton :loading="loading" @click="load">
          <template #icon><Refresh /></template>
          刷新
        </XxlButton>
      </div>
    </div>

    <div class="xl-grid xl-grid--stats">
      <XxlStatCard title="生产单元数" :value="summary.unitCount" unit="个" tone="primary" icon="Grid" />
      <XxlStatCard title="白胚投入" :value="summary.totalGreyWeight" unit="kg" kind="weight" tone="info" icon="Box" />
      <XxlStatCard title="摇绒产出" :value="summary.totalBrushWeight" unit="kg" kind="weight" tone="success" icon="CircleCheck" />
      <XxlStatCard title="加工费合计" :value="summary.totalProcessingFee" unit="元" kind="money" tone="warning" icon="Money" />
    </div>

    <XxlPanel flush>
      <div class="toolbar">
        <XxlSearchBar v-model="query" :fields="searchFields" :loading="loading" @search="onSearch" @reset="onSearch" />
      </div>

      <div class="table-wrap">
        <XxlDataTable
          :columns="columns"
          :data="list"
          :loading="loading"
          :pagination="false"
          :show-summary="true"
          :summary-method="summaryMethod"
          empty-text="暂无产量数据"
        >
          <template #unit="{ row }">
            <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
            <span class="sep">·</span>
            <span class="mono-code">{{ row.color_code }}</span>
          </template>
          <template #loss_rate="{ row }">
            <XxlNumCell :value="row.loss_rate" kind="percent" :level="row.loss_level" />
          </template>
          <template #status="{ row }">
            <XxlTag :content="row.status_label || '—'" type="info" />
          </template>
        </XxlDataTable>
      </div>
    </XxlPanel>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { Refresh } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlStatCard, XxlDataTable, XxlNumCell, XxlTag,
} from '@/components/index.js';
import { reportApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { colorCodeApi } from '@composite-fabric/api';
import { fmtWeight, fmtMoney, fmtPercent } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);
const customers = ref([]);
const colorCodes = ref([]);

const summary = reactive({
  totalGreyWeight: 0, totalBrushWeight: 0, totalProcessingFee: 0, unitCount: 0,
});

const query = reactive({ customerId: undefined, colorCodeId: undefined, keyword: '' });

const searchFields = computed(() => [
  {
    key: 'customerId', type: 'select', label: '客户', width: '180px',
    options: customers.value.map((c) => ({ label: c.name, value: c.id })),
  },
  {
    key: 'colorCodeId', type: 'select', label: '色号', width: '160px',
    options: colorCodes.value.map((c) => ({ label: c.code, value: c.id })),
  },
  { key: 'keyword', label: '关键字', placeholder: '客户 / 色号' },
]);

const columns = [
  { prop: 'unit', label: '生产单元', minWidth: 200 },
  { prop: 'grey_weight', label: '白胚投入(kg)', minWidth: 130, num: true },
  { prop: 'brush_weight', label: '摇绒产出(kg)', minWidth: 130, num: true },
  { prop: 'loss_rate', label: '损耗率', width: 110 },
  { prop: 'unit_price', label: '摇绒单价', width: 110, num: true, kind: 'money' },
  { prop: 'processing_fee', label: '加工费(元)', width: 130, num: true, kind: 'money' },
  { prop: 'status', label: '状态', width: 100 },
];

async function load() {
  loading.value = true;
  try {
    const params = { ...query };
    for (const k of Object.keys(params)) {
      if (params[k] === undefined || params[k] === '') delete params[k];
    }
    const res = await reportApi.production(params);
    list.value = res.list;
    Object.assign(summary, res.summary);
  } finally {
    loading.value = false;
  }
}

function onSearch(payload) {
  if (payload) {
    query.customerId = payload.customerId;
    query.colorCodeId = payload.colorCodeId;
    query.keyword = payload.keyword;
  }
  load();
}

function summaryMethod({ columns: cols, data }) {
  return cols.map((col, i) => {
    if (i === 0) return '合计';
    if (['grey_weight', 'brush_weight'].includes(col.property)) {
      return fmtWeight(data.reduce((a, r) => a + Number(r[col.property] || 0), 0));
    }
    if (col.property === 'processing_fee') {
      return fmtMoney(data.reduce((a, r) => a + Number(r.processing_fee || 0), 0));
    }
    if (col.property === 'loss_rate') {
      const g = data.reduce((a, r) => a + Number(r.grey_weight || 0), 0);
      const b = data.reduce((a, r) => a + Number(r.brush_weight || 0), 0);
      return g > 0 ? fmtPercent((g - b) / g) : '—';
    }
    return '';
  });
}

async function loadOptions() {
  const [cs, cos] = await Promise.all([customerApi.options(), colorCodeApi.options()]);
  customers.value = cs;
  colorCodes.value = cos;
}

onMounted(() => { load(); loadOptions(); });
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.table-wrap { padding: var(--xl-space-4) var(--xl-space-5); }
.strong { font-weight: var(--xl-font-weight-medium); }
.sep { margin: 0 4px; color: var(--xl-color-text-disabled); }
.mono-code { font-family: var(--xl-font-mono); }
</style>
