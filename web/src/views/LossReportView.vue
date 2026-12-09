<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">损耗报表</h2>
        <p class="xl-page__subtitle">摇绒损耗率 = (面部白胚 − 摇绒后) ÷ 面部白胚 · 复合损耗率 = (面/底总投入 − 复合后) ÷ 总投入（扎染不计算损耗）</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton :loading="loading" @click="load">
          <template #icon><Refresh /></template>
          刷新
        </XxlButton>
        <XxlButton @click="exportCsv">
          <template #icon><Download /></template>
          导出 CSV
        </XxlButton>
      </div>
    </div>

    <!-- 汇总卡 -->
    <div class="xl-grid xl-grid--stats">
      <XxlStatCard title="生产单元数" :value="summary.unitCount" unit="个" tone="primary" icon="Grid" />
      <XxlStatCard title="白胚总重量" :value="summary.totalGreyWeight" unit="kg" kind="weight" tone="info" icon="Box" />
      <XxlStatCard title="摇绒后总重量" :value="summary.totalBrushWeight" unit="kg" kind="weight" tone="success" icon="CircleCheck" />
      <XxlStatCard title="扎染后总重量" :value="summary.totalTiedyeOutputWeight" unit="kg" kind="weight" tone="success" icon="Opportunity" />
      <XxlStatCard
        title="平均损耗率"
        :value="summary.avgLossRate"
        kind="percent"
        :tone="toneOf(summary.avgLossLevel)"
        :level="summary.avgLossLevel"
        icon="TrendCharts"
        :sub="`损耗总量 ${fmtWeight(summary.totalLossWeight)} kg`"
      />
      <XxlStatCard
        title="平均复合损耗率"
        :value="summary.avgCompositeLossRate"
        kind="percent"
        :tone="toneOf(summary.avgCompositeLossLevel)"
        :level="summary.avgCompositeLossLevel"
        icon="CopyDocument"
        :sub="`复合后总重 ${fmtWeight(summary.totalCompositeWeight)} kg`"
      />
    </div>
    <div class="xl-grid xl-grid--stats" style="margin-top: 0;">
      <XxlStatCard title="底部白胚总重量" :value="summary.totalBottomGreyWeight" unit="kg" kind="weight" tone="info" icon="Box" />
      <XxlStatCard title="扎染后总重量" :value="summary.totalTiedyeOutputWeight" unit="kg" kind="weight" tone="success" icon="Opportunity" />
    </div>

    <XxlPanel flush>
      <div class="toolbar">
        <XxlSearchBar v-model="query" :fields="searchFields" :loading="loading" @search="onSearch" @reset="onSearch">
          <template #actions>
            <XxlTag :content="currentGroupLabel" type="info" />
          </template>
        </XxlSearchBar>
      </div>

      <div class="table-wrap">
        <LossSummaryTable
          :list="list"
          :group-by="query.groupBy"
          :loading="loading"
          show-summary
        />
      </div>
    </XxlPanel>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { Refresh, Download } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlStatCard, XxlTag, LossSummaryTable,
} from '@/components/index.js';
import { reportApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { colorCodeApi } from '@composite-fabric/api';
import { fmtWeight, fmtPercent } from '@/utils/format.js';

const loading = ref(false);
const list = ref([]);
const customers = ref([]);
const colorCodes = ref([]);

const summary = reactive({
  unitCount: 0, totalGreyWeight: 0, totalBrushWeight: 0, totalLossWeight: 0,
  avgLossRate: null, avgLossRatePercent: null, avgLossLevel: 'none',
  totalCompositeWeight: 0, totalCompositeLossWeight: 0,
  avgCompositeLossRate: null, avgCompositeLossRatePercent: null, avgCompositeLossLevel: 'none',
  totalBottomGreyWeight: 0, totalTiedyeOutputWeight: 0,
});

const query = reactive({ groupBy: 'unit', customerId: undefined, colorCodeId: undefined, keyword: '', hasBrushing: undefined });

const searchFields = computed(() => [
  {
    key: 'groupBy', type: 'select', label: '汇总维度', width: '150px',
    options: [
      { label: '按生产单元', value: 'unit' },
      { label: '按客户', value: 'customer' },
      { label: '按色号', value: 'color' },
    ],
  },
  {
    key: 'customerId', type: 'select', label: '客户', width: '180px',
    options: customers.value.map((c) => ({ label: c.name, value: c.id })),
  },
  {
    key: 'colorCodeId', type: 'select', label: '色号', width: '160px',
    options: colorCodes.value.map((c) => ({ label: c.code, value: c.id })),
  },
  {
    key: 'hasBrushing', type: 'select', label: '摇绒状态', width: '150px',
    options: [{ label: '已完成摇绒', value: 'true' }, { label: '未摇绒', value: 'false' }],
  },
  { key: 'keyword', label: '关键字', placeholder: '客户 / 色号' },
]);

const GROUP_LABEL = { unit: '按生产单元', customer: '按客户', color: '按色号' };
const currentGroupLabel = computed(() => GROUP_LABEL[query.groupBy] || '');

const TONE = { good: 'success', warn: 'warning', bad: 'danger', none: 'default' };
const toneOf = (lv) => TONE[lv] || 'default';

async function load() {
  loading.value = true;
  try {
    const params = { ...query };
    for (const k of Object.keys(params)) {
      if (params[k] === undefined || params[k] === '') delete params[k];
    }
    const res = await reportApi.loss(params);
    list.value = res.list;
    Object.assign(summary, res.summary);
  } finally {
    loading.value = false;
  }
}

function onSearch(payload) {
  if (payload) {
    query.groupBy = payload.groupBy || 'unit';
    query.customerId = payload.customerId;
    query.colorCodeId = payload.colorCodeId;
    query.keyword = payload.keyword;
    query.hasBrushing = payload.hasBrushing;
  }
  load();
}

/** 前端导出：与页面同口径，损耗率按合计重量重算 */
function exportCsv() {
  const headers = query.groupBy === 'unit'
    ? ['生产单元', '面部白胚(kg)', '底部白胚(kg)', '摇绒后(kg)', '扎染后(kg)', '复合后(kg)', '摇绒损耗(kg)', '摇绒损耗率', '复合损耗(kg)', '复合损耗率']
    : query.groupBy === 'customer'
      ? ['客户', '面部白胚(kg)', '底部白胚(kg)', '摇绒后(kg)', '扎染后(kg)', '复合后(kg)', '摇绒损耗(kg)', '摇绒损耗率', '复合损耗(kg)', '复合损耗率']
      : ['色号', '色名', '面部白胚(kg)', '底部白胚(kg)', '摇绒后(kg)', '扎染后(kg)', '复合后(kg)', '摇绒损耗(kg)', '摇绒损耗率', '复合损耗(kg)', '复合损耗率'];

  const rows = list.value.map((r) => {
    const label = query.groupBy === 'unit'
      ? (r.unitLabel || `${r.customer_short_name || r.customer_name} · ${r.color_code}`)
      : query.groupBy === 'customer'
        ? (r.customer_short_name || r.customer_name)
        : r.color_code;
    const base = [label];
    if (query.groupBy === 'color') base.push(r.color_name || '');
    base.push(
      fmtWeight(r.grey_weight),
      fmtWeight(r.bottom_grey_weight),
      fmtWeight(r.brush_weight),
      fmtWeight(r.tiedye_output_weight),
      fmtWeight(r.composite_weight),
      fmtWeight(r.loss_weight),
      fmtPercent(r.loss_rate),
      r.composite_loss_weight === null || r.composite_loss_weight === undefined ? '' : fmtWeight(r.composite_loss_weight),
      fmtPercent(r.composite_loss_rate)
    );
    return base;
  });

  const csv = [headers, ...rows]
    .map((line) => line.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  // 加 BOM 保证 Excel 打开中文不乱码
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `损耗报表_${currentGroupLabel.value}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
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
</style>
