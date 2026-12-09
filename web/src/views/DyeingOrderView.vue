<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">印染工单</h2>
        <p class="xl-page__subtitle">投入重量由系统自动归集该生产单元全部白胚分配重量（只读）</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          开印染工单
        </XxlButton>
      </div>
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
        empty-text="暂无印染工单"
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
        <template #status="{ row }">
          <XxlTag :content="row.status_label" :type="statusTagType(row.status_label)" />
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
          <XxlButton
            v-if="row.status < 2"
            size="small"
            text
            type="success"
            @click="advance(row)"
          >{{ row.status === 0 ? '开始印染' : '标记完成' }}</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新建 -->
    <XxlModal v-model="create.visible" title="开印染工单" width="680px" :loading="saving" @confirm="saveCreate">
      <el-form label-width="96px" class="mb">
        <XxlFormItem label="生产单元" required hint="选择已分配白胚的生产单元">
          <ProductionUnitPicker v-model="create.customerColorId" @change="onUnitChange" />
        </XxlFormItem>
      </el-form>
      <el-alert
        v-if="create.customerColorId && create.inputWeight === 0"
        type="warning"
        :closable="false"
        show-icon
        title="该生产单元尚无白胚分配，无法开印染工单"
        class="mb"
      />
      <DyeingOrderCard
        ref="createCardRef"
        :unit-id="create.customerColorId"
        :unit-label="create.unitLabel"
        :input-weight="create.inputWeight"
        :suppliers="suppliers"
        :loading="saving"
        @submit="onCardSubmit"
      />
    </XxlModal>

    <!-- 编辑 -->
    <XxlModal v-model="edit.visible" title="编辑印染工单" width="680px" :loading="saving" @confirm="saveEdit">
      <DyeingOrderCard
        ref="editCardRef"
        :order="edit.row"
        :suppliers="suppliers"
        :loading="saving"
        @submit="onEditSubmit"
      />
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal,
  XxlFormItem, ProductionUnitPicker, DyeingOrderCard,
} from '@/components/index.js';
import { dyeingOrderApi } from '@composite-fabric/api';
import { brushingOrderApi } from '@composite-fabric/api';
import { supplierApi } from '@composite-fabric/api';
import { statusTagType, fmtWeight } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const suppliers = ref([]);

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '工单号 / 客户 / 色号' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '待印染', value: 0 }, { label: '印染中', value: 1 }, { label: '已印染', value: 2 }],
  },
];

const columns = [
  { prop: 'order_no', label: '工单号', width: 160 },
  { prop: 'unit', label: '生产单元', minWidth: 200 },
  { prop: 'supplier', label: '供应商', minWidth: 120 },
  { prop: 'unit_price', label: '单价', width: 100, num: true, kind: 'money' },
  { prop: 'width', label: '门幅(cm)', width: 100, num: true, kind: 'raw' },
  { prop: 'input_weight', label: '投入重量(kg)', width: 140, num: true },
  { prop: 'output_weight', label: '印染总重(kg)', width: 140, num: true },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'dyeing_date', label: '印染日期', width: 120, format: 'date' },
];

const create = reactive({ visible: false, customerColorId: undefined, unitLabel: '', inputWeight: null });
const createCardRef = ref(null);
const edit = reactive({ visible: false, row: null });
const editCardRef = ref(null);

async function load() {
  loading.value = true;
  try {
    const res = await dyeingOrderApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadSuppliers() {
  /** 供应商下拉统一取自供应商字典（选项为名称字符串） */
  suppliers.value = (await supplierApi.options('dyeing')).map((s) => s.name);
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  Object.assign(create, { visible: true, customerColorId: undefined, unitLabel: '', inputWeight: null });
}

/** 选中生产单元 → 预取该单元白胚归集重量，展示在只读区 */
async function onUnitChange(id, unit) {
  create.unitLabel = unit ? unit.label : '';
  if (!id) { create.inputWeight = null; return; }
  const res = await brushingOrderApi.unitLoss(id);
  create.inputWeight = res.greyWeight;
}

/** 弹窗确认 → 由卡片收集表单值后回调 */
function saveCreate() {
  createCardRef.value?.submit();
}

function onCardSubmit(payload) {
  doCreate(payload);
}

async function doCreate(payload) {
  if (!create.customerColorId) { ElMessage.warning('请选择生产单元'); return; }
  if (!create.inputWeight) { ElMessage.warning('该生产单元尚无白胚分配，无法开印染工单'); return; }
  saving.value = true;
  try {
    // 不传 inputWeight：由后端自动归集（传了会触发 40012）
    await dyeingOrderApi.create({ customerColorId: create.customerColorId, ...payload });
    ElMessage.success('印染工单已创建');
    create.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

function openEdit(row) {
  edit.row = row;
  edit.visible = true;
}

function saveEdit() {
  saveEditWith(null);
}

function onEditSubmit(payload) {
  saveEditWith(payload);
}

async function saveEditWith(payload) {
  // 未从卡片回调时，直接从卡片组件收集
  const body = payload || editCardRef.value?.collect?.();
  if (!body) return;
  saving.value = true;
  try {
    await dyeingOrderApi.update(edit.row.id, body);
    ElMessage.success('已保存');
    edit.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function advance(row) {
  await dyeingOrderApi.update(row.id, { status: row.status + 1 });
  ElMessage.success('状态已推进');
  load();
}

async function remove(row) {
  await dyeingOrderApi.remove(row.id);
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
.mb { margin-bottom: var(--xl-space-3); }
</style>
