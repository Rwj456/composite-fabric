<template>
  <div class="alloc-panel">
    <!-- 左：面部选批次 / 底部看总量池 -->
    <div class="alloc-panel__section">
      <template v-if="component === 'face'">
        <div class="alloc-panel__label">选择白胚批次</div>
        <XxlSelect
          v-model="batchId"
          :options="batchOptions"
          placeholder="选择可分配的白胚批次"
          @change="onBatchChange"
        />
        <div v-if="batch" class="alloc-panel__batch xl-card">
          <div class="batch-row">
            <span>批次号</span><b>{{ batch.batch_no }}</b>
          </div>
          <div class="batch-row">
            <span>供应商</span><span>{{ batch.supplier || '—' }}</span>
          </div>
          <div class="batch-row">
            <span>总匹数 / 已分配 / 剩余</span>
            <span>
              <b class="xl-mono">{{ batch.roll_count }}</b>
              <span class="sep">/</span>
              <span class="xl-mono">{{ allocatedRolls }}</span>
              <span class="sep">/</span>
              <b class="xl-mono remain" :class="{ 'is-zero': remainRolls === 0 }">{{ remainRolls }}</b>
            </span>
          </div>
          <div class="batch-row">
            <span>单匹重量</span>
            <b class="xl-mono">{{ fmtWeight(unitWeight) }} kg</b>
          </div>
        </div>
      </template>
      <template v-else>
        <div class="alloc-panel__label">底部总库存（不分采购批次）</div>
        <div class="alloc-panel__batch xl-card">
          <div class="batch-row">
            <span>总匹数 / 已分配 / 剩余</span>
            <span>
              <b class="xl-mono">{{ pool.totalRolls }}</b>
              <span class="sep">/</span>
              <span class="xl-mono">{{ pool.allocatedRolls }}</span>
              <span class="sep">/</span>
              <b class="xl-mono remain" :class="{ 'is-zero': pool.remainRolls <= 0 }">{{ pool.remainRolls }}</b>
            </span>
          </div>
          <div class="batch-row">
            <span>口径</span>
            <span>分多处采购，分配只记匹数；重量在扎染环节按池均价推算</span>
          </div>
        </div>
      </template>
    </div>

    <!-- 中：分配录入 -->
    <div class="alloc-panel__section">
      <div class="alloc-panel__label">分配到生产单元</div>
      <!-- 面部：生产单元（客户+色号） -->
      <ProductionUnitPicker v-if="component === 'face'" ref="unitPickerRef" v-model="customerColorId" />
      <!-- 底部：客户 + 色名（自由输入，历史色名自动收集） -->
      <template v-else>
        <XxlSelect
          v-model="bottomCustomerId"
          :options="customerOptions"
          filterable
          placeholder="选择客户"
          @change="onBottomCustomerChange"
        />
        <XxlSelect
          v-model="bottomColorName"
          :options="colorNameOptions"
          filterable
          allow-create
          default-first-option
          placeholder="输入或选择色名"
        />
      </template>

      <div class="alloc-panel__input">
        <span class="alloc-panel__input-label">组分</span>
        <XxlSelect
          v-model="component"
          :options="[
            { label: '面部（印染/摇绒）', value: 'face' },
            { label: '底部（扎染）', value: 'bottom' },
          ]"
          placeholder="选择组分"
        />
      </div>

      <div class="alloc-panel__input">
        <span class="alloc-panel__input-label">分配匹数</span>
        <XxlNumber
          v-model="rollCount"
          kind="int"
          :precision="0"
          :min="1"
          :step="1"
          placeholder="输入匹数"
          @change="onRollCountChange"
        />
        <span v-if="component === 'face'" class="alloc-panel__quick">
          <XxlButton size="small" :disabled="!remainRolls" @click="setRolls(remainRolls)">全部剩余</XxlButton>
        </span>
        <span v-else class="alloc-panel__quick">
          <XxlButton size="small" :disabled="pool.remainRolls <= 0" @click="setRolls(pool.remainRolls)">全部剩余</XxlButton>
        </span>
      </div>

      <div class="alloc-panel__input">
        <span class="alloc-panel__input-label">操作人</span>
        <XxlInput v-model="operator" placeholder="选填" />
      </div>

      <!-- 实时推算 -->
      <div class="alloc-panel__preview" :class="previewClass">
        <div class="preview-item">
          <span class="preview-item__label">本次分配匹数</span>
          <span class="xl-num preview-item__value">{{ num(rollCount) || 0 }}</span>
          <span class="preview-item__unit">匹</span>
        </div>
        <div class="preview-item">
          <span class="preview-item__label">分配后剩余</span>
          <span class="xl-num preview-item__value" :class="{ 'is-danger': overflow }">
            {{ component === 'face' ? `${remainAfter} 匹` : `${remainRollsPoolAfter} 匹` }}
          </span>
        </div>
        <div class="preview-item__formula">
          {{ component === 'face'
            ? '分配重量 = 单匹重量 × 分配匹数'
            : '底部只记匹数；送染重量在扎染环节按投入匹数 × 池平均单匹重推算' }}
        </div>
      </div>

      <!-- 超限提示：禁用提交并说明原因（设计稿 §4 硬性要求） -->
      <el-alert
        v-if="overflow"
        type="error"
        :closable="false"
        show-icon
        :title="component === 'face'
          ? `分配匹数超出该批次剩余匹数（剩余 ${remainRolls} 匹）`
          : `分配匹数超出底部总库存剩余匹数（剩余 ${pool.remainRolls} 匹）`"
      />

      <XxlButton
        type="primary"
        :loading="loading"
        :disabled="!canSubmit"
        class="alloc-panel__submit"
        @click="submit"
      >
        <template #icon><Plus /></template>
        确认分配
      </XxlButton>
    </div>

    <!-- 右：该批次已有分配 -->
    <div class="alloc-panel__section alloc-panel__section--list">
      <div class="alloc-panel__label">本批次分配记录</div>
      <XxlDataTable
        :columns="allocColumns"
        :data="allocations"
        :loading="loadingAlloc"
        :pagination="false"
        empty-text="该批次尚未分配"
        :max-height="320"
      >
        <template #customer_name="{ row }">
          <span>{{ row.customer_short_name || row.customer_name }}</span>
        </template>
        <template #color_code="{ row }">
          <span>{{ row.component === 'bottom' ? `色名:${row.bottom_color_name}` : row.color_code }}</span>
        </template>
        <template #component="{ row }">
          <span>{{ row.component === 'bottom' ? '底部' : '面部' }}</span>
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="danger" :disabled="!canWrite" @click="$emit('remove-alloc', row)">
            撤销
          </XxlButton>
        </template>
      </XxlDataTable>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlSelect, XxlNumber, XxlInput, XxlButton, XxlDataTable,
} from '@/components/index.js';
import ProductionUnitPicker from './ProductionUnitPicker.vue';
import { greyBatchApi } from '@composite-fabric/api';
import { allocationApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { tiedyeOrderApi } from '@composite-fabric/api';
import { calcUnitWeight, fmtWeight, num } from '@/utils/format.js';

/**
 * GreyAllocationPanel · L3 白胚分配面板
 * 交互（设计稿 §2/§4）：选批次 → 选生产单元 → 输匹数，实时显示剩余匹数与推算重量。
 * 硬性约束：分配匹数 > 剩余匹数时禁用提交并给出明确提示（后端仍会兜底 40001）。
 */
const props = defineProps({
  canWrite: { type: Boolean, default: true },
  loading: Boolean,
});
const emit = defineEmits(['allocated', 'remove-alloc']);

const batches = ref([]);
const batchId = ref(undefined);
const customerColorId = ref(undefined);
const component = ref('face');
const bottomCustomerId = ref(undefined);
const bottomColorName = ref('');
const customerOptions = ref([]);
const colorNameOptions = ref([]);
const rollCount = ref(undefined);
const operator = ref('');
const unitPickerRef = ref(null);

const allocations = ref([]);
const loadingAlloc = ref(false);

const batch = computed(() => batches.value.find((b) => b.id === batchId.value) || null);

/** 底部总量池 */
const pool = ref({ totalRolls: 0, totalWeight: 0, allocatedRolls: 0, allocatedWeight: 0, remainRolls: 0, remainWeight: 0 });
async function loadPool() {
  pool.value = await allocationApi.bottomPool();
}

const allocatedRolls = computed(() => num(batch.value?.allocated_roll_count));
const remainRolls = computed(() => num(batch.value?.remain_roll_count));
const unitWeight = computed(() => calcUnitWeight(batch.value?.total_weight, batch.value?.roll_count));

/** 本次分配重量：面部 = 单匹重量 × 匹数（底部只记匹数，不产生重量） */
const allocWeight = computed(() => {
  if (component.value === 'bottom') return 0;
  return num(rollCount.value) > 0 ? unitWeight.value * num(rollCount.value) : 0;
});
const remainAfter = computed(() => Math.max(0, remainRolls.value - num(rollCount.value)));
const remainRollsPoolAfter = computed(() => Math.max(0, num(pool.value.remainRolls) - num(rollCount.value)));
const overflow = computed(() => (component.value === 'bottom'
  ? num(rollCount.value) > num(pool.value.remainRolls)
  : num(rollCount.value) > remainRolls.value));

const canSubmit = computed(() => {
  if (!props.canWrite || num(rollCount.value) <= 0 || overflow.value) return false;
  if (component.value === 'bottom') {
    return Boolean(bottomCustomerId.value) && Boolean(bottomColorName.value?.trim());
  }
  return Boolean(batchId.value) && Boolean(customerColorId.value);
});

const previewClass = computed(() => (overflow.value ? 'is-error' : 'is-ok'));

/** 批次下拉：面部只能选面部用途批次 */
const batchOptions = computed(() =>
  batches.value
    .filter((b) => (b.component || 'face') === 'face')
    .map((b) => ({
      label: `${b.batch_no} · 余 ${b.remain_roll_count ?? b.roll_count} 匹 / ${fmtWeight(num(b.remain_weight))} kg`,
      value: b.id,
      disabled: num(b.remain_roll_count) <= 0,
    }))
);

const allocColumns = [
  { prop: 'customer_name', label: '客户', minWidth: 100 },
  { prop: 'color_code', label: '色号', width: 90 },
  { prop: 'component', label: '组分', width: 70 },
  { prop: 'roll_count', label: '匹数', width: 70, num: true, kind: 'int' },
  { prop: 'allocated_weight', label: '分配重量(kg)', width: 120, num: true },
];

async function loadBatches() {
  const res = await greyBatchApi.list({ page: 1, pageSize: 200 });
  batches.value = res.list || [];
}

/** 底部：加载客户选项 */
async function loadCustomers() {
  if (customerOptions.value.length) return;
  const list = await customerApi.options();
  customerOptions.value = list.map((c) => ({ label: c.name, value: c.id }));
}

/** 底部：客户变化 → 加载该客户历史色名（供 allow-create 下拉） */
async function onBottomCustomerChange(customerId) {
  bottomColorName.value = '';
  colorNameOptions.value = [];
  if (!customerId) return;
  const names = await tiedyeOrderApi.colorNames(customerId);
  colorNameOptions.value = names.map((n) => ({ label: n, value: n }));
}

async function loadAllocations() {
  if (!batchId.value) { allocations.value = []; return; }
  loadingAlloc.value = true;
  try {
    const res = await greyBatchApi.listAllocations(batchId.value);
    // 接口返回 { batch, list }；batch 为最新汇总，用于纠正本地剩余匹数
    allocations.value = res?.list || [];
    if (res?.batch && batch.value) {
      batch.value.allocated_roll_count = res.batch.allocatedRollCount;
      batch.value.remain_roll_count = res.batch.remainRollCount;
      batch.value.status = res.batch.status;
    }
  } finally {
    loadingAlloc.value = false;
  }
}

function onBatchChange() {
  rollCount.value = undefined;
  loadAllocations();
}
/** 切换组分 → 重置录入（底部切换时加载总量池） */
watch(component, (v) => {
  batchId.value = undefined;
  rollCount.value = undefined;
  allocations.value = [];
  if (v === 'bottom') loadPool();
});
function onRollCountChange() { /* 校验由 computed 驱动，无需额外处理 */ }
function setRolls(n) { rollCount.value = n; }

async function submit() {
  if (!canSubmit.value) return;
  if (component.value === 'bottom') {
    // 底部：池分配（不挂批次、只记匹数）
    const res = await allocationApi.create({
      component: 'bottom',
      customerId: bottomCustomerId.value,
      bottomColorName: String(bottomColorName.value).trim(),
      rollCount: num(rollCount.value),
      operator: operator.value || null,
    });
    rollCount.value = undefined;
    await loadPool();
    emit('allocated', res);
    return;
  }
  // 面部：按批次分配
  const res = await greyBatchApi.allocate(batchId.value, {
    component: 'face',
    customerColorId: customerColorId.value,
    rollCount: num(rollCount.value),
    operator: operator.value || null,
  });
  // 用后端返回的最新剩余量刷新本地批次（保持单一事实来源）
  if (batch.value) {
    if (res.remainWeight !== undefined) batch.value.remain_weight = res.remainWeight;
    if (res.remainRollCount !== undefined) batch.value.remain_roll_count = res.remainRollCount;
    batch.value.allocated_weight = num(batch.value.allocated_weight) + allocWeight.value;
  }
  rollCount.value = undefined;
  await loadAllocations();
  emit('allocated', res);
}

defineExpose({ refresh: () => { loadBatches(); loadAllocations(); } });

onMounted(() => { loadBatches(); loadCustomers(); });
watch(() => props.canWrite, () => {});
</script>

<style scoped>
.alloc-panel { display: grid; grid-template-columns: 1fr 1.2fr 1.4fr; gap: var(--xl-space-4); }
@media (max-width: 1200px) { .alloc-panel { grid-template-columns: 1fr; } }

.alloc-panel__section { display: flex; flex-direction: column; gap: var(--xl-space-3); }
.alloc-panel__label { font-size: var(--xl-font-size-sm); font-weight: var(--xl-font-weight-medium); color: var(--xl-color-text-regular); }

.alloc-panel__batch { padding: var(--xl-space-3) var(--xl-space-4); display: flex; flex-direction: column; gap: var(--xl-space-2); }
.batch-row { display: flex; justify-content: space-between; align-items: baseline; font-size: var(--xl-font-size-sm); }
.batch-row > span:first-child { color: var(--xl-color-text-secondary); }
.batch-row .sep { color: var(--xl-color-text-disabled); margin: 0 2px; }
.remain.is-zero { color: var(--xl-color-danger); }

.alloc-panel__input { display: flex; align-items: center; gap: var(--xl-space-3); }
.alloc-panel__input-label { width: 64px; flex: 0 0 64px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.alloc-panel__quick { flex: 0 0 auto; }

.alloc-panel__preview {
  padding: var(--xl-space-3) var(--xl-space-4);
  border-radius: var(--xl-radius-md);
  display: flex; flex-direction: column; gap: var(--xl-space-2);
  background: var(--xl-color-bg-hover);
}
.alloc-panel__preview.is-error { background: var(--xl-loss-bad-bg); }
.preview-item { display: flex; align-items: baseline; gap: var(--xl-space-2); }
.preview-item__label { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.preview-item__value { font-size: var(--xl-font-size-lg); font-weight: var(--xl-font-weight-semibold); }
.preview-item__value.is-danger { color: var(--xl-loss-bad); }
.preview-item__unit { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.preview-item__formula { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-disabled); }

.alloc-panel__submit { align-self: flex-start; }
</style>
