<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">白胚采购</h2>
        <p class="xl-page__subtitle">采购入库 · 单匹重量 = 总重量 ÷ 匹数，作为分配基数</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          新增采购批次
        </XxlButton>
      </div>
    </div>

    <!-- 库存概览 -->
    <div class="xl-grid xl-grid--stats">
      <XxlStatCard title="批次总数" :value="inventory.batchCount" unit="批" tone="primary" icon="Files" />
      <XxlStatCard title="累计采购重量" :value="inventory.totalWeight" unit="kg" kind="weight" tone="info" icon="Box" />
      <XxlStatCard title="采购总金额" :value="inventory.totalAmount" unit="元" kind="money" tone="primary" icon="Coin" />
      <XxlStatCard title="剩余可分配" :value="inventory.remainWeight" unit="kg" kind="weight" tone="success" icon="CircleCheck"
        :sub="`${inventory.remainRolls} 匹`" />
      <XxlStatCard title="已分配重量" :value="inventory.allocatedWeight" unit="kg" kind="weight" tone="warning" icon="Share"
        :sub="`${inventory.allocatedRolls} 匹`" />
    </div>

    <XxlPanel flush>
      <div class="toolbar">
        <XxlSearchBar v-model="query" :fields="searchFields" :loading="loading" @search="onSearch" @reset="onSearch" />
      </div>

      <XxlDataTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :pagination="true"
        :total="total"
        v-model:page="query.page"
        v-model:page-size="query.pageSize"
        @page-change="load"
        @update:page-size="load"
        empty-text="暂无采购批次"
        :action-width="auth.canWrite ? 190 : 0"
      >
        <template #batch_no="{ row }">
          <span class="mono-code">{{ row.batch_no }}</span>
        </template>
        <template #component="{ row }">
          <XxlTag :content="(row.component || 'face') === 'bottom' ? '底部' : '面部'" :type="(row.component || 'face') === 'bottom' ? 'warning' : 'info'" />
        </template>
        <template #status="{ row }">
          <XxlTag :content="row.status_label" :type="statusTagType(row.status_label)" />
        </template>
        <template #remain="{ row }">
          <span class="remain-inline">
            <b class="xl-mono">{{ row.remain_roll_count }}</b>
            <span class="muted">/ {{ row.roll_count }} 匹</span>
          </span>
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="viewDetail(row)">详情</XxlButton>
          <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="row.allocation_count > 0" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新增/编辑 -->
    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑采购批次' : '新增采购批次'"
      width="760px"
      :loading="saving"
      @confirm="save"
    >
      <GreyBatchForm
        ref="formRef"
        :record="modal.record"
        :suppliers="suppliers"
        :submit-text="modal.id ? '保存修改' : '确认入库'"
        @submit="onFormSubmit"
        @cancel="modal.visible = false"
      />
    </XxlModal>

    <!-- 详情（含分配明细） -->
    <XxlModal v-model="detail.visible" :title="`批次详情 · ${detail.row?.batch_no || ''}`" width="760px">
      <XxlDescriptions v-if="detail.row" :column="3" :items="detailItems" />
      <XxlDivider label="分配明细" />
      <XxlDataTable
        :columns="allocColumns"
        :data="detailAllocations"
        :loading="detailLoading"
        :pagination="false"
        empty-text="该批次尚未分配"
        :max-height="280"
      />
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal,
  XxlStatCard, XxlDescriptions, XxlDivider, GreyBatchForm,
} from '@/components/index.js';
import { greyBatchApi } from '@composite-fabric/api';
import { supplierApi } from '@composite-fabric/api';
import { machineApi } from '@composite-fabric/api';
import { statusTagType } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const suppliers = ref([]);
const machines = ref([]);

const inventory = reactive({
  batchCount: 0, totalRolls: 0, totalWeight: 0, totalAmount: 0, allocatedRolls: 0, allocatedWeight: 0, remainRolls: 0, remainWeight: 0,
});

const query = reactive({ page: 1, pageSize: 20, keyword: '', supplier: undefined, component: undefined, machineId: undefined, dateRange: [] });
const searchFields = computed(() => [
  { key: 'keyword', label: '关键字', placeholder: '批次号 / 供应商' },
  { key: 'supplier', type: 'select', label: '供应商', width: '180px', options: suppliers.value.map((s) => ({ label: s, value: s })) },
  {
    key: 'component', type: 'select', label: '用途', width: '120px',
    options: [{ label: '面部', value: 'face' }, { label: '底部', value: 'bottom' }],
  },
  {
    key: 'machineId', type: 'select', label: '机台', width: '130px',
    options: machines.value.map((m) => ({ label: m.name, value: m.id })),
  },
  { key: 'dateRange', type: 'daterange', label: '采购日期' },
]);

const columns = [
  { prop: 'batch_no', label: '批次号', width: 150 },
  { prop: 'component', label: '用途', width: 80 },
  { prop: 'supplier', label: '供应商', minWidth: 130 },
  { prop: 'machine_name', label: '机台', width: 90 },
  { prop: 'unit_price', label: '单价', width: 100, num: true, kind: 'money' },
  { prop: 'roll_count', label: '匹数', width: 80, num: true, kind: 'int' },
  { prop: 'total_weight', label: '总重量(kg)', width: 130, num: true },
  { prop: 'unit_weight', label: '单匹(kg)', width: 110, num: true, kind: 'rate' },
  { prop: 'total_amount', label: '总价(元)', width: 130, num: true, kind: 'money' },
  { prop: 'remain', label: '剩余', width: 120 },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'purchase_date', label: '采购日期', width: 120, format: 'date' },
];

const modal = reactive({ visible: false, id: null, record: null });
const formRef = ref(null);

const detail = reactive({ visible: false, row: null });
const detailAllocations = ref([]);
const detailLoading = ref(false);

const detailItems = computed(() => {
  const r = detail.row || {};
  return [
    { label: '批次号', value: r.batch_no, strong: true },
    { label: '用途', value: (r.component || 'face') === 'bottom' ? '底部' : '面部' },
    { label: '供应商', value: r.supplier || '—' },
    { label: '机台', value: r.machine_name || '未指定' },
    { label: '采购日期', value: r.purchase_date || '—' },
    { label: '单价', value: r.unit_price, num: true, kind: 'money', suffix: ' 元/kg' },
    { label: '门幅', value: r.width, num: true, kind: 'raw', suffix: ' cm' },
    { label: '克重', value: r.gram_weight, num: true, kind: 'raw', suffix: ' g/m²' },
    { label: '匹数', value: r.roll_count, num: true, kind: 'int', suffix: ' 匹' },
    { label: '总重量', value: r.total_weight, num: true, kind: 'weight', suffix: ' kg' },
    { label: '单匹重量', value: r.unit_weight, num: true, kind: 'rate', suffix: ' kg' },
    { label: '总价', value: r.total_amount, num: true, kind: 'money', suffix: ' 元' },
    { label: '已分配重量', value: r.allocated_weight, num: true, kind: 'weight', suffix: ' kg' },
    { label: '剩余匹数', value: r.remain_roll_count, num: true, kind: 'int', suffix: ' 匹' },
  ];
});

const allocColumns = [
  { prop: 'customer_name', label: '客户', minWidth: 130 },
  { prop: 'color_code', label: '色号', width: 110 },
  { prop: 'roll_count', label: '匹数', width: 90, num: true, kind: 'int' },
  { prop: 'unit_weight', label: '单匹(kg)', width: 110, num: true, kind: 'rate' },
  { prop: 'allocated_weight', label: '分配重量(kg)', width: 140, num: true },
  { prop: 'operator', label: '操作人', width: 100 },
  { prop: 'created_at', label: '分配时间', width: 150, format: 'datetime' },
];

async function load() {
  loading.value = true;
  try {
    const [res] = await Promise.all([greyBatchApi.list(buildQuery()), loadInventory()]);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

function buildQuery() {
  const q = { ...query };
  delete q.dateRange;
  if (query.dateRange?.length === 2) {
    q.dateFrom = query.dateRange[0];
    q.dateTo = query.dateRange[1];
  }
  return q;
}

async function loadInventory() {
  // 统计随搜索条件联动：复用列表筛选（剥离分页字段）
  const { page, pageSize, ...filters } = buildQuery();
  Object.assign(inventory, await greyBatchApi.inventory(filters));
}

async function loadSuppliers() {
  /** 供应商下拉统一取自供应商字典（选项为名称字符串） */
  suppliers.value = (await supplierApi.options('grey')).map((s) => s.name);
}

async function loadMachines() {
  /** 机台筛选项取自机台字典（启用项） */
  machines.value = await machineApi.options();
}

function onSearch(payload) {
  if (payload) {
    query.keyword = payload.keyword;
    query.supplier = payload.supplier;
    query.component = payload.component;
    query.machineId = payload.machineId;
    query.dateRange = payload.dateRange || [];
  }
  query.page = 1;
  load();
}

function openCreate() {
  modal.id = null;
  modal.record = null;
  modal.visible = true;
  formRef.value?.fill?.(null);
}

function openEdit(row) {
  modal.id = row.id;
  modal.record = row;
  modal.visible = true;
}

/** GreyBatchForm 抛出的字段为 camelCase，直传后端 */
async function onFormSubmit(payload) {
  const { _amountOverridden, ...body } = payload;
  // 未覆盖时让后端按公式自算；覆盖时显式传 totalAmount
  if (!_amountOverridden) delete body.totalAmount;
  saving.value = true;
  try {
    if (modal.id) await greyBatchApi.update(modal.id, body);
    else await greyBatchApi.create(body);
    ElMessage.success('保存成功');
    modal.visible = false;
    load();
    loadSuppliers();
  } finally {
    saving.value = false;
  }
}

async function viewDetail(row) {
  detail.row = row;
  detail.visible = true;
  detailLoading.value = true;
  try {
    const res = await greyBatchApi.listAllocations(row.id);
    detailAllocations.value = res?.list || [];
  } finally {
    detailLoading.value = false;
  }
}

async function remove(row) {
  await greyBatchApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(() => { load(); loadSuppliers(); loadMachines(); });
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.mono-code { font-family: var(--xl-font-mono); font-weight: var(--xl-font-weight-medium); }
.remain-inline { display: inline-flex; align-items: baseline; gap: 4px; }
.muted { color: var(--xl-color-text-secondary); font-size: var(--xl-font-size-xs); }
</style>
