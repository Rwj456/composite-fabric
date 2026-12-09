<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">扎染工单</h2>
        <p class="xl-page__subtitle">底部组分 · 投入重量 = 投入匹数 × 池平均单匹重 · 加工费 = 扎染单价 × 扎染后重量（不计算损耗）</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          开扎染工单
        </XxlButton>
      </div>
    </div>

    <!-- 扎染库存账（按客户+色名：产出入账、复合出账、剩余库存） -->
    <XxlPanel flush class="mb-panel">
      <div class="stock-head">
        <span class="xl-page__subtitle">扎染库存账（产出 − 已用于复合 = 库存）</span>
        <XxlButton size="small" text type="primary" :loading="stockLoading" @click="loadStock">刷新</XxlButton>
      </div>
      <XxlDataTable
        :columns="stockColumns"
        :data="stockRows"
        :loading="stockLoading"
        :pagination="false"
        empty-text="暂无扎染库存"
        :max-height="240"
      >
        <template #customer_name="{ row }">
          <span>{{ row.customer_short_name || row.customer_name }}</span>
        </template>
      </XxlDataTable>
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
        empty-text="暂无扎染工单"
        :action-width="auth.canWrite ? 190 : 0"
      >
        <template #order_no="{ row }">
          <span class="mono-code">{{ row.order_no }}</span>
        </template>
        <template #unit="{ row }">
          <span class="strong">{{ row.customer_short_name || row.customer_name }}</span>
          <span class="sep">·</span>
          <span>{{ row.color_name }}</span>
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
          >{{ row.status === 0 ? '开始扎染' : '标记完成' }}</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新建 -->
    <XxlModal v-model="create.visible" title="开扎染工单" width="860px" :loading="saving" @confirm="saveCreate">
      <el-form label-width="96px" class="mb">
        <XxlFormItem label="客户" required>
          <XxlSelect
            v-model="create.customerId"
            :options="customerOptions"
            filterable
            placeholder="选择客户"
            @change="onCustomerChange"
          />
        </XxlFormItem>
        <XxlFormItem label="色名" required hint="自由输入；输入过的色名会自动收集供下次选择">
          <XxlSelect
            v-model="create.colorName"
            :options="colorNameOptions"
            filterable
            allow-create
            default-first-option
            placeholder="输入或选择色名"
          />
        </XxlFormItem>
      </el-form>
      <TiedyePanel
        ref="createPanelRef"
        :customer-label="customerLabel"
        :avg-roll-weight="avgRollWeight"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>

    <!-- 编辑 -->
    <XxlModal v-model="edit.visible" title="录入 / 修改扎染数据" width="860px" :loading="saving" @confirm="saveEdit">
      <TiedyePanel
        ref="editPanelRef"
        :customer-label="edit.customerLabel"
        :avg-roll-weight="avgRollWeight"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal, XxlFormItem, XxlSelect,
  TiedyePanel,
} from '@/components/index.js';
import { tiedyeOrderApi } from '@composite-fabric/api';
import { allocationApi } from '@composite-fabric/api';
import { supplierApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { statusTagType } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const suppliers = ref([]);
const customerOptions = ref([]);

/** 底部池平均单匹重（投入重量推算依据） */
const avgRollWeight = ref(null);
async function loadAvgRollWeight() {
  const pool = await allocationApi.bottomPool();
  avgRollWeight.value = pool.totalRolls > 0 ? Math.round((pool.totalWeight / pool.totalRolls) * 10000) / 10000 : null;
}

/** 扎染库存账 */
const stockRows = ref([]);
const stockLoading = ref(false);
async function loadStock() {
  stockLoading.value = true;
  try {
    stockRows.value = await tiedyeOrderApi.stock();
  } finally {
    stockLoading.value = false;
  }
}
const stockColumns = [
  { prop: 'customer_name', label: '客户', minWidth: 120 },
  { prop: 'color_name', label: '色名', minWidth: 120 },
  { prop: 'output_rolls', label: '产出匹数', width: 100, num: true, kind: 'int' },
  { prop: 'output_weight', label: '产出重量(kg)', width: 120, num: true },
  { prop: 'used_rolls', label: '已用匹数', width: 100, num: true, kind: 'int' },
  { prop: 'used_weight', label: '已用重量(kg)', width: 120, num: true },
  { prop: 'stock_rolls', label: '库存匹数', width: 100, num: true, kind: 'int' },
  { prop: 'stock_weight', label: '库存重量(kg)', width: 120, num: true },
];

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '工单号 / 扎染厂 / 客户 / 色名' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '待扎染', value: 0 }, { label: '扎染中', value: 1 }, { label: '已扎染', value: 2 }],
  },
];

const columns = [
  { prop: 'order_no', label: '工单号', width: 150 },
  { prop: 'unit', label: '客户 · 色名', minWidth: 170 },
  { prop: 'input_roll_count', label: '投入匹数', width: 100, num: true, kind: 'int' },
  { prop: 'input_weight', label: '投入重量(kg)', width: 120, num: true },
  { prop: 'output_roll_count', label: '产出匹数', width: 100, num: true, kind: 'int' },
  { prop: 'output_weight', label: '扎染后(kg)', width: 110, num: true },
  { prop: 'unit_price', label: '单价', width: 100, num: true, kind: 'money' },
  { prop: 'processing_fee', label: '加工费(元)', width: 120, num: true, kind: 'money' },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'tie_dye_date', label: '扎染日期', width: 120, format: 'date' },
];

const create = reactive({ visible: false, customerId: undefined, colorName: '' });
const createPanelRef = ref(null);
const colorNameOptions = ref([]);
const edit = reactive({ visible: false, row: null, customerLabel: '' });
const editPanelRef = ref(null);

const customerLabel = computed(() => {
  const c = customerOptions.value.find((o) => o.value === create.customerId);
  return c ? `${c.label} · ${create.colorName || ''}` : '';
});

async function load() {
  loading.value = true;
  try {
    const res = await tiedyeOrderApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadSuppliers() {
  /** 供应商下拉统一取自供应商字典（选项为名称字符串） */
  suppliers.value = (await supplierApi.options('tiedye')).map((s) => s.name);
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  Object.assign(create, { visible: true, customerId: undefined, colorName: '' });
  colorNameOptions.value = [];
}

/** 选客户 → 加载该客户历史色名 */
async function onCustomerChange(customerId) {
  create.colorName = '';
  colorNameOptions.value = [];
  if (!customerId) return;
  const names = await tiedyeOrderApi.colorNames(customerId);
  colorNameOptions.value = names.map((n) => ({ label: n, value: n }));
}

/** 弹窗确认 → 面板校验后收集数据 */
function saveCreate() {
  if (!create.customerId) { ElMessage.warning('请选择客户'); return; }
  if (!create.colorName?.trim()) { ElMessage.warning('请输入色名'); return; }
  if (!createPanelRef.value?.canSubmit) { ElMessage.warning('请完整录入投入匹数/重量与扎染后重量'); return; }
  doCreate();
}

async function doCreate() {
  const body = createPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await tiedyeOrderApi.create({ customerId: create.customerId, colorName: String(create.colorName).trim(), ...body });
    ElMessage.success('扎染工单已创建');
    create.visible = false;
    load();
    loadStock();
  } finally {
    saving.value = false;
  }
}

async function openEdit(row) {
  edit.row = row;
  edit.customerLabel = `${row.customer_name} · ${row.color_name}`;
  edit.visible = true;
  // 让面板回填已有扎染数据
  setTimeout(() => editPanelRef.value?.fill?.(row), 0);
}

async function saveEdit() {
  const body = editPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await tiedyeOrderApi.update(edit.row.id, body);
    ElMessage.success('已保存');
    edit.visible = false;
    load();
    loadStock();
  } finally {
    saving.value = false;
  }
}

async function advance(row) {
  await tiedyeOrderApi.update(row.id, { status: row.status + 1 });
  ElMessage.success('状态已推进');
  load();
}

async function remove(row) {
  await tiedyeOrderApi.remove(row.id);
  ElMessage.success('已删除');
  load();
  loadStock();
}

onMounted(async () => {
  load();
  loadStock();
  loadAvgRollWeight();
  loadSuppliers();
  const cs = await customerApi.options();
  customerOptions.value = cs.map((c) => ({ label: c.name, value: c.id }));
});
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.stock-head {
  display: flex; justify-content: space-between; align-items: center;
  padding: var(--xl-space-4) var(--xl-space-5) var(--xl-space-2);
}
.mb-panel { margin-bottom: var(--xl-space-4); }
.strong { font-weight: var(--xl-font-weight-medium); }
.sep { margin: 0 4px; color: var(--xl-color-text-disabled); }
.mono-code { font-family: var(--xl-font-mono); }
.mb { margin-bottom: var(--xl-space-4); }
</style>
