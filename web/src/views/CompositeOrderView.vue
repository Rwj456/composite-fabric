<template>
  <div class="page">
    <div class="page-header">
      <div>
        <h2 class="page-title">复合工单</h2>
        <p class="page-subtitle">面部（摇绒后）+ 底部（扎染后）双投入 · 复合损耗率 = (总投入 − 复合后重量) ÷ 总投入 · 加工费 = 单价(元/m) × 米数</p>
      </div>
      <div class="page-actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          开复合工单
        </XxlButton>
      </div>
    </div>

    <!-- 全站链路口径图例 -->
    <XxlPanel flush>
      <div class="flow-wrap">
        <XxlSteps :steps="flowSteps" :active="3" />
      </div>
    </XxlPanel>

    <XxlPanel flush>
      <div class="table-toolbar">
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
        empty-text="暂无复合工单"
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
        <template #process_type="{ row }">
          <span>{{ PROCESS_TYPE_LABEL[row.process_type] || '—' }}</span>
        </template>
        <template #status="{ row }">
          <XxlTag :content="row.status_label" :type="statusTagType(row.status_label)" />
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">录入/修改</XxlButton>
          <XxlButton size="small" text type="success" @click="openShipments(row)">装车登记</XxlButton>
          <XxlButton
            v-if="row.status < 2"
            size="small"
            text
            type="warning"
            @click="advance(row)"
          >{{ row.status === 0 ? '开始复合' : '标记完成' }}</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新建 -->
    <XxlModal v-model="create.visible" title="开复合工单" width="860px" :loading="saving" @confirm="saveCreate">
      <el-form label-width="96px" class="mb">
        <XxlFormItem label="生产单元" required hint="面部投入 = 该单元摇绒后重量（自动归集）">
          <ProductionUnitPicker v-model="create.customerColorId" @change="onUnitChange" />
        </XxlFormItem>
        <XxlFormItem label="底部色名" required hint="从扎染库存出账（按客户+色名）">
          <XxlSelect
            v-model="create.bottomColorName"
            :options="bottomOptions"
            filterable
            placeholder="选择底部色名"
            @change="onBottomChange"
          />
        </XxlFormItem>
        <XxlFormItem label="使用匹数" required hint="默认按面部匹数 1:1 带入（不可超库存），可修改">
          <XxlNumber v-model="create.bottomRolls" kind="int" :precision="0" :min="1" :step="1" @change="onBottomRollsChange" />
        </XxlFormItem>
        <XxlFormItem label="底部投入重量(kg)" required hint="默认 = 使用匹数 × 池平均单匹重，可修改">
          <XxlNumber v-model="create.bottomInputWeight" kind="weight" :precision="3" :min="0" @change="onBottomWeightChange" />
        </XxlFormItem>
      </el-form>
      <el-alert
        v-if="create.customerColorId && create.unitInfo && !create.unitInfo.hasFace"
        type="warning"
        :closable="false"
        show-icon
        title="该生产单元面部（摇绒后）投入尚未就绪，无法开复合工单"
        class="mb"
      />
      <el-alert
        v-if="create.customerColorId && create.unitInfo?.hasFace && !create.bottomColorName"
        type="warning"
        :closable="false"
        show-icon
        title="请选择底部色名（需有扎染库存）"
        class="mb"
      />
      <el-alert
        v-if="create.customerColorId && create.unitInfo?.hasComposite"
        type="warning"
        :closable="false"
        show-icon
        title="该生产单元已存在复合工单（每个生产单元仅允许一张）"
        class="mb"
      />
      <el-alert
        v-if="create.bottomShortfall"
        type="warning"
        :closable="false"
        show-icon
        :title="`底部库存不足：按面部匹数 1:1 应需 ${create.faceRollsNeeded} 匹，该色名仅有 ${create.bottomAvailableRolls} 匹可用，已按可用库存带入（可另选色名或手改）`"
        class="mb"
      />
      <XxlSteps :steps="flowSteps" :active="3" class="mb" />
      <CompositePanel
        ref="createPanelRef"
        :unit-info="create.panelInfo"
        :face-rolls="create.unitInfo?.faceRolls ?? null"
        :bottom-rolls="create.bottomRolls ?? null"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>

    <!-- 编辑 -->
    <XxlModal v-model="edit.visible" title="录入 / 修改复合数据" width="860px" :loading="saving" @confirm="saveEdit">
      <CompositePanel
        ref="editPanelRef"
        :unit-info="edit.unitInfo"
        :face-rolls="edit.faceRolls ?? null"
        :bottom-rolls="edit.row?.bottom_rolls_used ?? null"
        :suppliers="suppliers"
        :loading="saving"
      />
    </XxlModal>

    <!-- 装车登记 -->
    <XxlModal v-model="ship.visible" :title="`装车登记 · ${ship.row?.order_no || ''}`" width="720px">
      <el-alert
        v-if="ship.row"
        type="info"
        :closable="false"
        show-icon
        :title="`复合后匹数 ${ship.row.output_roll_count} 匹 · 已装车 ${ship.shippedRolls} 匹 · 库存 ${ship.row.output_roll_count - ship.shippedRolls} 匹`"
        class="mb"
      />
      <XxlDataTable
        :columns="shipColumns"
        :data="ship.list"
        :loading="ship.loading"
        :pagination="false"
        empty-text="尚未装车"
        :max-height="ship.list.length > 0 ? 200 : undefined"
        class="mb"
      >
        <template #actions="{ row }">
          <XxlButton size="small" text type="danger" @click="removeShipment(row)">撤销</XxlButton>
        </template>
      </XxlDataTable>
      <el-form label-width="96px">
        <el-row :gutter="16">
          <el-col :span="8">
            <XxlFormItem label="装车匹数" required>
              <XxlNumber v-model="shipForm.rolls" kind="int" :precision="0" :min="1" :step="1" />
            </XxlFormItem>
          </el-col>
          <el-col :span="8">
            <XxlFormItem label="装车重量(kg)" required>
              <XxlNumber v-model="shipForm.weight" kind="weight" :precision="3" :min="0" />
            </XxlFormItem>
          </el-col>
          <el-col :span="8">
            <XxlFormItem label="装车日期">
              <XxlDatePicker v-model="shipForm.shipDate" />
            </XxlFormItem>
          </el-col>
          <el-col :span="24">
            <XxlFormItem label="备注">
              <XxlInput v-model="shipForm.remark" placeholder="如车牌号 / 拉往哪个复合厂" />
            </XxlFormItem>
          </el-col>
        </el-row>
      </el-form>
      <div class="ship-footer">
        <XxlButton type="primary" :loading="ship.saving" :disabled="!canShip" @click="addShipment">登记装车</XxlButton>
      </div>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal, XxlFormItem, XxlSelect,
  XxlNumber, XxlDatePicker, XxlInput, XxlSteps, ProductionUnitPicker, CompositePanel,
} from '@/components/index.js';
import { compositeOrderApi } from '@composite-fabric/api';
import { allocationApi } from '@composite-fabric/api';
import { supplierApi } from '@composite-fabric/api';
import { statusTagType, num } from '@/utils/format.js';
import { PROCESS_TYPE_LABEL } from '@/utils/composite.js';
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
  { key: 'keyword', label: '关键字', placeholder: '工单号 / 复合厂 / 客户 / 色号' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '待复合', value: 0 }, { label: '复合中', value: 1 }, { label: '已完成', value: 2 }],
  },
];

const columns = [
  { prop: 'order_no', label: '工单号', width: 150 },
  { prop: 'unit', label: '生产单元', minWidth: 170 },
  { prop: 'tiedye_color_name', label: '底部色名', width: 110 },
  { prop: 'bottom_rolls_used', label: '使用匹数', width: 100, num: true, kind: 'int' },
  { prop: 'input_weight', label: '摇绒后投入(kg)', width: 140, num: true },
  { prop: 'output_weight', label: '复合后(kg)', width: 120, num: true },
  { prop: 'output_roll_count', label: '复合后匹数', width: 100, num: true, kind: 'int' },
  { prop: 'stock_rolls', label: '库存匹数', width: 100, num: true, kind: 'int' },
  { prop: 'meter_count', label: '米数(m)', width: 100, num: true },
  { prop: 'loss_weight', label: '损耗(kg)', width: 110, num: true },
  { prop: 'loss_rate', label: '损耗率', width: 110, num: true, kind: 'percent', levelProp: 'loss_level' },
  { prop: 'process_type', label: '工艺', width: 100 },
  { prop: 'unit_price', label: '单价(元/m)', width: 110, num: true, kind: 'money' },
  { prop: 'processing_fee', label: '加工费(元)', width: 120, num: true, kind: 'money' },
  { prop: 'material_cost', label: '辅料成本(元)', width: 120, num: true, kind: 'money' },
  { prop: 'status', label: '状态', width: 100, tag: true },
  { prop: 'composite_date', label: '复合日期', width: 120, format: 'date' },
];

const create = reactive({
  visible: false, customerColorId: undefined, unitInfo: null,
  bottomColorName: '', bottomRolls: undefined, bottomInputWeight: undefined, panelInfo: null,
  faceRollsNeeded: null, bottomAvailableRolls: null, bottomShortfall: false,
});
const createPanelRef = ref(null);
const bottomOptions = ref([]);
const bottomPoolAvg = ref(null);
const edit = reactive({ visible: false, row: null, unitInfo: null, faceRolls: null });
const editPanelRef = ref(null);

/** 装车登记 */
const ship = reactive({
  visible: false, row: null, list: [], loading: false, saving: false, shippedRolls: 0,
});
const shipForm = reactive({ rolls: undefined, weight: undefined, shipDate: new Date().toISOString().slice(0, 10), remark: '' });
const shipColumns = [
  { prop: 'ship_date', label: '装车日期', width: 120, format: 'date' },
  { prop: 'rolls', label: '匹数', width: 90, num: true, kind: 'int' },
  { prop: 'weight', label: '重量(kg)', width: 120, num: true },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const canShip = computed(() => {
  if (ship.saving) return false;
  const rolls = num(shipForm.rolls);
  const weight = num(shipForm.weight);
  if (!(rolls > 0) || !(weight > 0)) return false;
  return ship.shippedRolls + rolls <= num(ship.row?.output_roll_count);
});

function openShipments(row) {
  ship.row = row;
  ship.visible = true;
  Object.assign(shipForm, { rolls: undefined, weight: undefined, shipDate: new Date().toISOString().slice(0, 10), remark: '' });
  loadShipments();
}

async function loadShipments() {
  ship.loading.value = true;
  try {
    ship.list = await compositeOrderApi.listShipments(ship.row.id);
    ship.shippedRolls = ship.list.reduce((acc, r) => acc + num(r.rolls), 0);
  } finally {
    ship.loading.value = false;
  }
}

async function addShipment() {
  if (!canShip.value) return;
  ship.saving.value = true;
  try {
    await compositeOrderApi.addShipment(ship.row.id, {
      rolls: num(shipForm.rolls),
      weight: num(shipForm.weight),
      shipDate: shipForm.shipDate || null,
      remark: shipForm.remark || null,
    });
    ElMessage.success('装车登记成功');
    Object.assign(shipForm, { rolls: undefined, weight: undefined, shipDate: new Date().toISOString().slice(0, 10), remark: '' });
    await loadShipments();
    load();
  } finally {
    ship.saving.value = false;
  }
}

async function removeShipment(row) {
  await compositeOrderApi.removeShipment(ship.row.id, row.id);
  ElMessage.success('已撤销（回退库存）');
  await loadShipments();
  load();
}

async function load() {
  loading.value = true;
  try {
    const res = await compositeOrderApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadSuppliers() {
  /** 供应商下拉统一取自供应商字典（选项为名称字符串） */
  suppliers.value = (await supplierApi.options('composite')).map((s) => s.name);
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  Object.assign(create, { visible: true, customerColorId: undefined, unitInfo: null });
}

/** 选中生产单元 → 取面部投入 + 该客户底部色名库存选项 */
async function onUnitChange(id) {
  if (!id) {
    create.unitInfo = null; create.panelInfo = null;
    create.bottomColorName = ''; create.bottomRolls = undefined; create.bottomInputWeight = undefined;
    create.bottomShortfall = false; create.faceRollsNeeded = null;
    bottomOptions.value = [];
    return;
  }
  create.unitInfo = await compositeOrderApi.unitInfo(id);
  bottomOptions.value = (create.unitInfo.bottomOptions || []).map((o) => ({
    label: `${o.colorName} · 可用 ${o.availableRolls} 匹 / ${o.availableWeight} kg`,
    value: o.colorName,
    availableRolls: o.availableRolls,
    availableWeight: o.availableWeight,
  }));
  create.bottomColorName = '';
  create.bottomRolls = undefined;
  create.bottomInputWeight = undefined;
  create.panelInfo = null;
  // 池平均单匹重（底部投入重量推算依据）
  const pool = await allocationApi.bottomPool();
  bottomPoolAvg.value = pool.totalRolls > 0 ? Math.round((pool.totalWeight / pool.totalRolls) * 10000) / 10000 : null;
}

function selectedBottomOption() {
  return bottomOptions.value.find((o) => o.value === create.bottomColorName) || null;
}

/** 选择底部色名 → 按面部匹数 1:1 带入（库存不足时取可用库存），重量按池均价推算 */
function onBottomChange() {
  const opt = selectedBottomOption();
  if (!opt) return;
  const faceRolls = Number(create.unitInfo?.faceRolls || 0);
  create.faceRollsNeeded = faceRolls > 0 ? faceRolls : null;
  create.bottomAvailableRolls = opt.availableRolls;
  create.bottomShortfall = faceRolls > opt.availableRolls;
  // 1:1 带入；面部匹数未知或超库存时回退为可用库存值
  create.bottomRolls = faceRolls > 0 ? Math.min(faceRolls, opt.availableRolls) : opt.availableRolls;
  create.bottomInputWeight = bottomPoolAvg.value
    ? Math.round(create.bottomRolls * bottomPoolAvg.value * 1000) / 1000
    : Math.round((create.bottomRolls / (opt.availableRolls || 1)) * opt.availableWeight * 1000) / 1000;
  buildPanelInfo();
}

/** 使用匹数变化 → 重算投入重量（可再手工覆盖） */
function onBottomRollsChange() {
  if (bottomPoolAvg.value && num(create.bottomRolls) > 0) {
    create.bottomInputWeight = Math.round(num(create.bottomRolls) * bottomPoolAvg.value * 1000) / 1000;
  }
  buildPanelInfo();
}

function onBottomWeightChange() {
  buildPanelInfo();
}

/** 组装面板双投入基数据 */
function buildPanelInfo() {
  const face = Number(create.unitInfo?.faceInput || 0);
  const bottom = Number(create.bottomInputWeight || 0);
  create.panelInfo = {
    customerName: create.unitInfo?.customerName,
    colorCode: create.unitInfo?.colorCode,
    faceInput: face,
    bottomInput: bottom,
    totalInput: face + bottom,
    hasFace: create.unitInfo?.hasFace,
    hasBottom: bottom > 0,
  };
}

/** 弹窗确认 → 面板校验后收集数据 */
function saveCreate() {
  if (!create.customerColorId) { ElMessage.warning('请选择生产单元'); return; }
  if (!create.unitInfo || !create.unitInfo.hasFace) {
    ElMessage.warning('该生产单元面部（摇绒后）投入尚未就绪'); return;
  }
  if (!create.bottomColorName) { ElMessage.warning('请选择底部色名'); return; }
  const opt = selectedBottomOption();
  if (!opt) { ElMessage.warning('请选择底部色名'); return; }
  if (num(create.bottomRolls) > opt.availableRolls) {
    ElMessage.warning(`使用匹数超出该色名可用库存（可用 ${opt.availableRolls} 匹）`);
    return;
  }
  if (!(num(create.bottomInputWeight) > 0)) { ElMessage.warning('请录入底部投入重量'); return; }
  if (!createPanelRef.value?.canSubmit) { ElMessage.warning('请录入复合后重量'); return; }
  doCreate();
}

async function doCreate() {
  const body = createPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await compositeOrderApi.create({
      customerColorId: create.customerColorId,
      bottomColorName: create.bottomColorName,
      bottomRollsUsed: num(create.bottomRolls),
      bottomInputWeight: num(create.bottomInputWeight),
      ...body,
    });
    ElMessage.success('复合工单已创建');
    create.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function openEdit(row) {
  edit.row = row;
  edit.faceRolls = null;
  edit.unitInfo = {
    customerName: row.customer_name,
    colorCode: row.color_code,
    faceInput: row.input_weight,
    bottomInput: row.bottom_input_weight,
    totalInput: Number(row.input_weight) + Number(row.bottom_input_weight || 0),
    hasFace: true,
    hasBottom: true,
  };
  edit.visible = true;
  // 让面板回填已有复合数据
  setTimeout(() => editPanelRef.value?.fill?.(row), 0);
  // 面部（印染+摇绒后）匹数，仅作对照展示
  try {
    const info = await compositeOrderApi.unitInfo(row.customer_color_id);
    edit.faceRolls = info?.faceRolls ?? null;
  } catch { /* 仅对照展示，失败不阻断 */ }
}

async function saveEdit() {
  const body = editPanelRef.value?.collect();
  if (!body) return;
  saving.value = true;
  try {
    await compositeOrderApi.update(edit.row.id, body);
    ElMessage.success('已保存');
    edit.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function advance(row) {
  await compositeOrderApi.update(row.id, { status: row.status + 1 });
  ElMessage.success('状态已推进');
  load();
}

async function remove(row) {
  await compositeOrderApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(() => { load(); loadSuppliers(); });
</script>

<style scoped>
.table-toolbar { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--color-border-light); }
.flow-wrap { padding: var(--space-4) var(--space-5); }
.strong { font-weight: var(--font-weight-medium); }
.sep { margin: 0 4px; color: var(--color-text-muted); }
.mono-code { font-family: var(--font-mono); }
.mb { margin-bottom: var(--space-4); }
</style>
