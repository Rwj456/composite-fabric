<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">白胚分配</h2>
        <p class="xl-page__subtitle">按匹数把白胚批次分配到生产单元（客户+色号），实时校验剩余匹数</p>
      </div>
    </div>

    <el-tabs v-model="tab" class="alloc-tabs">
      <!-- 分配操作台 -->
      <el-tab-pane label="分配操作" name="panel">
        <XxlPanel v-if="auth.canWrite" title="新建分配" subtitle="选批次 → 选生产单元 → 输匹数">
          <GreyAllocationPanel
            ref="panelRef"
            :can-write="auth.canWrite"
            :loading="submitting"
            @allocated="onAllocated"
            @remove-alloc="onRemoveAlloc"
          />
        </XxlPanel>
        <XxlPanel v-else title="只读模式">
          <XxlEmpty description="当前账号无分配权限（需操作员及以上）" />
        </XxlPanel>
      </el-tab-pane>

      <!-- 分配明细 -->
      <el-tab-pane label="分配明细" name="list">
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
            empty-text="暂无分配记录"
            :action-width="auth.canWrite ? 130 : 0"
          >
            <template #unit="{ row }">
              <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
              <span class="sep">·</span>
              <span class="mono-code">{{ row.color_code }}</span>
            </template>
            <template #batch_no="{ row }">
              <span class="mono-code">{{ row.batch_no }}</span>
            </template>
            <template #actions="{ row }">
              <XxlButton size="small" text type="primary" @click="openEdit(row)">改匹数</XxlButton>
              <XxlButton size="small" text type="danger" @click="removeAlloc(row)">撤销</XxlButton>
            </template>
          </XxlDataTable>
        </XxlPanel>
      </el-tab-pane>
    </el-tabs>

    <!-- 修改分配匹数 -->
    <XxlModal v-model="modal.visible" title="修改分配" :loading="saving" @confirm="saveEdit">
      <div v-if="modal.row" class="edit-info">
        <div class="edit-row"><span>批次</span><b class="mono-code">{{ modal.row.batch_no }}</b></div>
        <div class="edit-row"><span>生产单元</span><b>{{ modal.row.customer_name }} · {{ modal.row.color_code }}</b></div>
        <div class="edit-row"><span>本批次剩余匹数</span><b class="xl-mono">{{ modal.remain }}</b></div>
      </div>
      <el-form label-width="100px">
        <XxlFormItem label="分配匹数" required>
          <XxlNumber
            v-model="modal.rollCount"
            kind="int"
            :precision="0"
            :min="1"
            :max="modal.remain + modal.originalRolls"
            :step="1"
          />
        </XxlFormItem>
        <XxlFormItem label="操作人">
          <XxlInput v-model="modal.operator" placeholder="选填" />
        </XxlFormItem>
      </el-form>
      <el-alert
        v-if="modal.rollCount > modal.remain + modal.originalRolls"
        type="error"
        :closable="false"
        show-icon
        title="分配匹数超出该批次可分配上限"
      />
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlModal, XxlFormItem,
  XxlInput, XxlNumber, XxlEmpty, GreyAllocationPanel,
} from '@/components/index.js';
import { allocationApi } from '@composite-fabric/api';
import { greyBatchApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const tab = ref('panel');
const panelRef = ref(null);
const submitting = ref(false);

const loading = ref(false);
const list = ref([]);
const total = ref(0);
const batches = ref([]);

const query = reactive({ page: 1, pageSize: 20, batchId: undefined });
const searchFields = computed(() => [
  {
    key: 'batchId', type: 'select', label: '批次', width: '220px',
    options: batches.value.map((b) => ({ label: b.batch_no, value: b.id })),
  },
]);

const columns = [
  { prop: 'batch_no', label: '批次号', width: 150 },
  { prop: 'unit', label: '生产单元', minWidth: 200 },
  { prop: 'roll_count', label: '匹数', width: 80, num: true, kind: 'int' },
  { prop: 'unit_weight', label: '单匹(kg)', width: 110, num: true, kind: 'rate' },
  { prop: 'allocated_weight', label: '分配重量(kg)', width: 140, num: true },
  { prop: 'operator', label: '操作人', width: 100 },
  { prop: 'created_at', label: '分配时间', width: 150, format: 'datetime' },
];

const modal = reactive({
  visible: false, row: null, rollCount: 1, operator: '', remain: 0, originalRolls: 0,
});
const saving = ref(false);

async function load() {
  loading.value = true;
  try {
    const res = await allocationApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadBatches() {
  const res = await greyBatchApi.list({ page: 1, pageSize: 200 });
  batches.value = res.list;
}

function onSearch(payload) {
  if (payload) query.batchId = payload.batchId;
  query.page = 1;
  load();
}

function onAllocated() {
  ElMessage.success('分配成功');
  loadBatches();
  load();
}

async function onRemoveAlloc(row) {
  await removeAlloc(row);
}

async function openEdit(row) {
  modal.row = row;
  modal.rollCount = row.roll_count;
  modal.operator = row.operator || '';
  modal.originalRolls = row.roll_count;
  // 该批次当前剩余匹数（不含本条占用）
  const batch = batches.value.find((b) => b.id === row.grey_batch_id);
  modal.remain = batch ? Number(batch.remain_roll_count) : 0;
  modal.visible = true;
}

async function saveEdit() {
  if (modal.rollCount > modal.remain + modal.originalRolls) {
    ElMessage.error('分配匹数超出可分配上限');
    return;
  }
  saving.value = true;
  try {
    await allocationApi.update(modal.row.id, {
      rollCount: Number(modal.rollCount),
      operator: modal.operator || null,
    });
    ElMessage.success('修改成功');
    modal.visible = false;
    load();
    loadBatches();
  } finally {
    saving.value = false;
  }
}

async function removeAlloc(row) {
  await allocationApi.remove(row.id);
  ElMessage.success('已撤销分配');
  load();
  loadBatches();
}

onMounted(() => { load(); loadBatches(); });
</script>

<style scoped>
.alloc-tabs :deep(.el-tabs__header) { margin-bottom: var(--xl-space-4); }
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.strong { font-weight: var(--xl-font-weight-medium); }
.sep { margin: 0 4px; color: var(--xl-color-text-disabled); }
.mono-code { font-family: var(--xl-font-mono); }
.edit-info { display: flex; flex-direction: column; gap: var(--xl-space-2); margin-bottom: var(--xl-space-4); padding: var(--xl-space-3) var(--xl-space-4); background: var(--xl-color-bg-hover); border-radius: var(--xl-radius-md); }
.edit-row { display: flex; justify-content: space-between; font-size: var(--xl-font-size-sm); }
.edit-row > span:first-child { color: var(--xl-color-text-secondary); }
</style>
