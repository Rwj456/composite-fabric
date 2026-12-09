<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">摇绒工单</h2>
        <p class="xl-page__subtitle">损耗率 = (白胚总重量 − 摇绒后重量) ÷ 白胚总重量 · 加工费 = 单价 × 摇绒后重量</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          开摇绒工单
        </XxlButton>
      </div>
    </div>

    <!-- 全站损耗口径图例 -->
    <XxlPanel flush class="legend-panel">
      <div class="loss-legend">
        <span class="legend-title">损耗分档口径</span>
        <span class="legend-item"><i class="dot is-good" /> ≤5% 正常</span>
        <span class="legend-item"><i class="dot is-warn" /> 5%~10% 偏高</span>
        <span class="legend-item"><i class="dot is-bad" /> &gt;10% 或 &lt;0 异常</span>
      </div>
    </XxlPanel>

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
        empty-text="暂无摇绒工单"
        :action-width="auth.canWrite ? 190 : 0"
      >
        <template #order_no="{ row }">
          <span class="mono-code">{{ row.order_no }}</span>
        </template>
        <template #unit="{ row }">
          <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
          <span class="sep">·</span>
          <span class="mono-code">{{ row.color_code }}</span>
        </template>
        <template #grey_weight="{ row }">
          <XxlNumCell :value="row.grey_weight" kind="weight" />
        </template>
        <template #output_weight="{ row }">
          <XxlNumCell :value="row.output_weight" kind="weight" />
        </template>
        <template #loss_rate="{ row }">
          <XxlNumCell :value="row.loss_rate" kind="percent" :level="row.loss_level" />
        </template>
        <template #status="{ row }">
          <XxlTag :content="row.status_label" :type="statusTagType(row.status_label)" />
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">录入/修改</XxlButton>
          <XxlButton
            v-if="row.status < 2"
            size="small"
            text
            type="success"
            @click="advance(row)"
          >{{ row.status === 0 ? '开始摇绒' : '标记完成' }}</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新建 -->
    <XxlModal v-model="create.visible" title="开摇绒工单" width="820px" :loading="saving" @confirm="saveCreate">
      <el-form label-width="96px" class="mb">
        <XxlFormItem
          label="生产单元"
          required
          hint="选择已有白胚分配的生产单元；损耗分母取该单元白胚总重量"
        >
          <ProductionUnitPicker v-model="create.customerColorId" @change="onUnitChange" />
        </XxlFormItem>
      </el-form>
      <el-alert
        v-if="create.customerColorId && create.unitInfo && create.unitInfo.greyWeight === 0"
        type="warning"
        :closable="false"
        show-icon
        title="该生产单元尚无白胚分配，无法计算损耗"
        class="mb"
      />
      <XxlSteps :steps="flowSteps" :active="1" class="mb" />
      <BrushingLossPanel
        ref="createPanelRef"
        :unit-info="create.unitInfo"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>

    <!-- 编辑 -->
    <XxlModal v-model="edit.visible" title="录入 / 修改摇绒数据" width="820px" :loading="saving" @confirm="saveEdit">
      <BrushingLossPanel
        ref="editPanelRef"
        :unit-info="edit.unitInfo"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal, XxlFormItem,
  XxlNumCell, XxlSteps, ProductionUnitPicker, BrushingLossPanel,
} from '@/components/index.js';
import { brushingOrderApi } from '@composite-fabric/api';
import { supplierApi } from '@composite-fabric/api';
import { statusTagType } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const suppliers = ref([]);

const flowSteps = [
  { title: '白胚分配' },
  { title: '印染/扎染' },
  { title: '摇绒' },
  { title: '复合' },
];

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '工单号 / 客户 / 色号' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '待摇绒', value: 0 }, { label: '摇绒中', value: 1 }, { label: '已完成', value: 2 }],
  },
];

const columns = [
  { prop: 'order_no', label: '工单号', width: 160 },
  { prop: 'unit', label: '生产单元', minWidth: 200 },
  { prop: 'grey_weight', label: '白胚总重(kg)', width: 140 },
  { prop: 'output_weight', label: '摇绒后(kg)', width: 130 },
  { prop: 'loss_weight', label: '损耗(kg)', width: 120, num: true },
  { prop: 'loss_rate', label: '损耗率', width: 110 },
  { prop: 'unit_price', label: '单价', width: 100, num: true, kind: 'money' },
  { prop: 'processing_fee', label: '加工费(元)', width: 130, num: true, kind: 'money' },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'brushing_date', label: '摇绒日期', width: 120, format: 'date' },
];

const create = reactive({ visible: false, customerColorId: undefined, unitInfo: null });
const createPanelRef = ref(null);
const edit = reactive({ visible: false, row: null, unitInfo: null });
const editPanelRef = ref(null);

async function load() {
  loading.value = true;
  try {
    const res = await brushingOrderApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadSuppliers() {
  /** 供应商下拉统一取自供应商字典（选项为名称字符串） */
  suppliers.value = (await supplierApi.options('brushing')).map((s) => s.name);
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  Object.assign(create, { visible: true, customerColorId: undefined, unitInfo: null });
}

/** 选中生产单元 → 取白胚归集重量作为损耗分母 */
async function onUnitChange(id) {
  if (!id) { create.unitInfo = null; return; }
  create.unitInfo = await brushingOrderApi.unitLoss(id);
}

/** 弹窗确认 → 面板校验后收集数据 */
function saveCreate() {
  if (!create.customerColorId) { ElMessage.warning('请选择生产单元'); return; }
  if (!create.unitInfo || create.unitInfo.greyWeight === 0) {
    ElMessage.warning('该生产单元尚无白胚分配，无法计算损耗'); return;
  }
  if (!createPanelRef.value?.canSubmit) { ElMessage.warning('请录入摇绒后重量'); return; }
  doCreate();
}

async function doCreate() {
  const body = createPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await brushingOrderApi.create({ customerColorId: create.customerColorId, ...body });
    ElMessage.success('摇绒工单已创建');
    create.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function openEdit(row) {
  edit.row = row;
  edit.unitInfo = {
    customerName: row.customer_name,
    colorCode: row.color_code,
    greyWeight: row.grey_weight,
    hasBrushing: true,
  };
  edit.visible = true;
  // 让面板回填已有摇绒数据
  setTimeout(() => editPanelRef.value?.fill?.(row), 0);
}

function saveEdit() {
  saveEditWith(null);
}

async function saveEditWith() {
  const body = editPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await brushingOrderApi.update(edit.row.id, body);
    ElMessage.success('已保存');
    edit.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function advance(row) {
  await brushingOrderApi.update(row.id, { status: row.status + 1 });
  ElMessage.success('状态已推进');
  load();
}

async function remove(row) {
  await brushingOrderApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(() => { load(); loadSuppliers(); });
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.strong { font-weight: var(--xl-font-weight-medium); }
.sep { margin: 0 4px; color: var(--xl-color-text-disabled); }
.mono-code { font-family: var(--xl-font-mono); }
.mb { margin-bottom: var(--xl-space-4); }
.legend-panel { margin-bottom: 0; }
.loss-legend { display: flex; align-items: center; gap: var(--xl-space-5); padding: var(--xl-space-3) var(--xl-space-5); flex-wrap: wrap; }
.legend-title { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.legend-item { display: inline-flex; align-items: center; gap: 4px; font-size: var(--xl-font-size-sm); }
.dot { width: 8px; height: 8px; border-radius: var(--xl-radius-full); display: inline-block; }
.dot.is-good { background: var(--xl-loss-good); }
.dot.is-warn { background: var(--xl-loss-warn); }
.dot.is-bad { background: var(--xl-loss-bad); }
</style>
