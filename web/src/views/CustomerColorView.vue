<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">生产单元</h2>
        <p class="xl-page__subtitle">生产单元 = 客户 + 色号，是白胚分配与损耗核算的基本单位</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          挂接生产单元
        </XxlButton>
      </div>
    </div>

    <el-tabs v-model="tab" class="unit-tabs">
      <el-tab-pane label="列表视图" name="list">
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
            empty-text="暂无生产单元，点击右上角挂接"
            :action-width="auth.canWrite ? 130 : 0"
          >
            <template #unit="{ row }">
              <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
              <span class="sep">·</span>
              <span class="mono-code">{{ row.color_code }}</span>
              <span class="muted">{{ row.color_name }}</span>
            </template>
            <template #status="{ row }">
              <XxlTag :content="row.status_label" :type="statusType(row.status)" />
            </template>
            <template #grey_weight="{ row }">
              <XxlNumCell :value="row.grey_weight" kind="weight" />
            </template>
            <template #loss_rate="{ row }">
              <XxlNumCell :value="row.loss_rate" kind="percent" :level="row.loss_level" />
            </template>
            <template #actions="{ row }">
              <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
              <XxlButton size="small" text type="danger" @click="remove(row)">删除</XxlButton>
            </template>
          </XxlDataTable>
        </XxlPanel>
      </el-tab-pane>

      <el-tab-pane label="客户-色号矩阵" name="matrix">
        <XxlPanel>
          <CustomerColorMatrix
            ref="matrixRef"
            :can-write="auth.canWrite"
            @pick-empty="onPickEmpty"
            @pick-unit="onPickUnit"
          />
        </XxlPanel>
      </el-tab-pane>
    </el-tabs>

    <!-- 挂接/编辑 -->
    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑生产单元' : '挂接生产单元'"
      :loading="saving"
      @confirm="save"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <XxlFormItem label="客户" prop="customerId" required>
          <XxlSelect v-model="form.customerId" :options="customerOptions" :disabled="!!modal.id" placeholder="选择客户" />
        </XxlFormItem>
        <XxlFormItem v-if="!modal.id" label="色号" prop="colorCodeIds" required hint="可一次多选，批量挂接到该客户">
          <XxlSelect v-model="form.colorCodeIds" :options="colorOptions" multiple placeholder="选择色号（可多选）" />
        </XxlFormItem>
        <XxlFormItem v-else label="色号">
          <span class="mono-code">{{ modal.label }}</span>
        </XxlFormItem>
        <XxlFormItem label="需求备注" prop="demandRemark">
          <XxlInput v-model="form.demandRemark" placeholder="选填，如交期、数量要求" />
        </XxlFormItem>
        <XxlFormItem v-if="modal.id" label="状态" prop="status">
          <XxlSelect
            v-model="form.status"
            :options="[{ label: '待生产', value: 0 }, { label: '生产中', value: 1 }, { label: '已完成', value: 2 }]"
          />
        </XxlFormItem>
      </el-form>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal,
  XxlFormItem, XxlInput, XxlSelect, XxlNumCell, CustomerColorMatrix,
} from '@/components/index.js';
import { customerColorApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { colorCodeApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const tab = ref('list');
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const matrixRef = ref(null);

const customers = ref([]);
const colors = ref([]);

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '客户 / 色号' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '待生产', value: 0 }, { label: '生产中', value: 1 }, { label: '已完成', value: 2 }],
  },
];

const columns = [
  { prop: 'unit', label: '生产单元', minWidth: 220 },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'grey_weight', label: '白胚重量(kg)', minWidth: 130 },
  { prop: 'brush_weight', label: '摇绒后(kg)', minWidth: 130 },
  { prop: 'loss_rate', label: '损耗率', width: 110 },
  { prop: 'demand_remark', label: '需求备注', minWidth: 140 },
];

const STATUS_TYPE = { 0: 'info', 1: 'warning', 2: 'success' };
const statusType = (s) => STATUS_TYPE[s] || 'info';

const customerOptions = computed(() => customers.value.map((c) => ({ label: `${c.name}（${c.code}）`, value: c.id })));
const colorOptions = computed(() => colors.value.map((c) => ({
  label: `${c.code}${c.name ? ` ${c.name}` : ''}`, value: c.id,
})));

const modal = reactive({ visible: false, id: null, label: '' });
const formRef = ref(null);
const form = reactive({ customerId: undefined, colorCodeIds: [], demandRemark: '', status: 0 });
const rules = {
  customerId: [{ required: true, message: '请选择客户', trigger: 'change' }],
  colorCodeIds: [{ type: 'array', required: true, min: 1, message: '至少选择一个色号', trigger: 'change' }],
};

async function load() {
  loading.value = true;
  try {
    const res = await customerColorApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadOptions() {
  const [cs, cos] = await Promise.all([customerApi.options(), colorCodeApi.options()]);
  customers.value = cs;
  colors.value = cos;
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  modal.id = null;
  Object.assign(form, { customerId: undefined, colorCodeIds: [], demandRemark: '', status: 0 });
  modal.visible = true;
  formRef.value?.clearValidate();
}

function openEdit(row) {
  modal.id = row.id;
  modal.label = `客户 ${row.customer_name} · ${row.color_code}`;
  Object.assign(form, { customerId: row.customer_id, colorCodeIds: [], demandRemark: row.demand_remark, status: row.status });
  modal.visible = true;
}

/** 矩阵点击空白格 → 预填客户与色号 */
function onPickEmpty({ customerId, colorCodeId }) {
  modal.id = null;
  Object.assign(form, { customerId, colorCodeIds: [colorCodeId], demandRemark: '', status: 0 });
  modal.visible = true;
  formRef.value?.clearValidate();
}

function onPickUnit(cell) {
  ElMessage.info(`该生产单元当前状态：${['待生产', '生产中', '已完成'][cell.status] || '未知'}`);
}

async function save() {
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    if (modal.id) {
      await customerColorApi.update(modal.id, { demandRemark: form.demandRemark, status: form.status });
    } else {
      const res = await customerColorApi.batchCreate({
        customerId: form.customerId,
        colorCodeIds: form.colorCodeIds,
        demandRemark: form.demandRemark || null,
      });
      const skipped = res?.skippedCount || 0;
      ElMessage.success(
        `挂接完成：新增 ${res?.createdCount ?? 0} 个${skipped ? `，跳过 ${skipped} 个（已存在）` : ''}`
      );
    }
    modal.visible = false;
    load();
    matrixRef.value?.refresh();
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  await customerColorApi.remove(row.id);
  ElMessage.success('已删除');
  load();
  matrixRef.value?.refresh();
}

onMounted(() => { load(); loadOptions(); });
</script>

<style scoped>
.unit-tabs :deep(.el-tabs__header) { margin-bottom: var(--xl-space-4); }
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.strong { font-weight: var(--xl-font-weight-medium); }
.sep { margin: 0 4px; color: var(--xl-color-text-disabled); }
.mono-code { font-family: var(--xl-font-mono); }
.muted { color: var(--xl-color-text-secondary); font-size: var(--xl-font-size-xs); margin-left: 6px; }
</style>
