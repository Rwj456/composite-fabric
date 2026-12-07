<template>
  <div class="loss-panel">
    <!-- 表头：生产单元信息 + 白胚总重量（损耗分母） -->
    <div class="loss-panel__head">
      <div class="head-item">
        <span class="head-item__label">生产单元</span>
        <span class="head-item__value" :class="{ 'is-placeholder': !unitInfo }">
          {{ unitInfo ? `${unitInfo.customerName} · ${unitInfo.colorCode}` : '请先选择生产单元' }}
        </span>
      </div>
      <div class="head-item">
        <span class="head-item__label">白胚总重量（损耗分母）</span>
        <span class="xl-num head-item__value head-item__value--strong">
          {{ unitInfo ? fmtWeight(unitInfo.greyWeight) : '—' }}
        </span>
      </div>
    </div>

    <div class="loss-panel__body">
      <!-- 左：录入 -->
      <div class="loss-panel__form">
        <div class="field-row">
          <span class="field-row__label">摇绒后总重量(kg)</span>
          <XxlNumber
            v-model="outputWeight"
            kind="weight"
            :precision="3"
            :min="0"
            placeholder="录入摇绒后称重"
          />
        </div>
        <div class="field-row">
          <span class="field-row__label">摇绒单价(元/kg)</span>
          <XxlNumber v-model="unitPrice" kind="money" :precision="2" :min="0" placeholder="加工单价" />
        </div>
        <div class="field-row">
          <span class="field-row__label">摇绒日期</span>
          <XxlDatePicker v-model="brushingDate" />
        </div>
        <div class="field-row">
          <span class="field-row__label">供应商</span>
          <XxlSelect v-model="supplier" :options="supplierOptions" filterable allow-create placeholder="选择或输入" />
        </div>
      </div>

      <!-- 右：实时测算结果，按分档着色 -->
      <div class="loss-panel__result" :class="`is-${level}`">
        <div class="result-card">
          <span class="result-card__label">损耗重量</span>
          <span class="xl-num result-card__value" :class="levelClass">{{ fmtWeight(lossWeight) }}</span>
          <span class="result-card__unit">kg</span>
        </div>
        <div class="result-card result-card--main">
          <span class="result-card__label">损耗率</span>
          <span class="xl-num result-card__value" :class="levelClass">{{ fmtPercent(lossRate) }}</span>
          <span class="result-card__unit">（{{ fmtRate(lossRate) }}）</span>
        </div>
        <div class="result-card">
          <span class="result-card__label">加工费</span>
          <span class="xl-num result-card__value">{{ fmtMoney(processingFee) }}</span>
          <span class="result-card__unit">元</span>
        </div>

        <div class="result-formula">
          损耗率 = (白胚总重量 − 摇绒后重量) ÷ 白胚总重量　·　加工费 = 摇绒单价 × 摇绒后重量
        </div>

        <div class="result-legend">
          <span class="legend-dot is-good" /> ≤5% 正常
          <span class="legend-dot is-warn" /> 5~10% 偏高
          <span class="legend-dot is-bad" /> &gt;10% 异常
        </div>
      </div>
    </div>

    <div v-if="warningMsg" class="loss-panel__warn">
      <el-alert :type="level === 'bad' ? 'error' : 'warning'" :closable="false" show-icon :title="warningMsg" />
    </div>

    <div v-if="standalone" class="loss-panel__footer">
      <XxlButton @click="$emit('cancel')">取消</XxlButton>
      <XxlButton type="primary" :loading="loading" :disabled="!canSubmit" @click="submit">
        {{ submitText }}
      </XxlButton>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import {
  XxlNumber, XxlDatePicker, XxlSelect, XxlButton,
} from '@/components/index.js';
import {
  fmtWeight, fmtMoney, fmtRate, fmtPercent, lossLevel,
  calcLossRate, calcProcessingFee,
} from '@/utils/format.js';

/**
 * BrushingLossPanel · L3 摇绒损耗录入与测算 ★核心
 * 口径（R5/R11/A4）：
 *   损耗分母 = 该生产单元白胚总重量 W_grey(U)（来自后端归集，不可改）
 *   lossWeight = W_grey(U) − 摇绒后重量；lossRate = lossWeight ÷ W_grey(U)
 *   加工费 = 摇绒单价 × 摇绒后总重量
 * 实时按分档着色：≤5% 绿 / 5~10% 黄 / >10% 或 <0 红。
 */
const props = defineProps({
  /** 由父级加载的生产单元损耗基数据：{ customerName, colorCode, greyWeight, hasBrushing } */
  unitInfo: { type: Object, default: null },
  suppliers: { type: Array, default: () => [] },
  loading: Boolean,
  disabled: Boolean,
  submitText: { type: String, default: '保存摇绒记录' },
  /** 是否显示自带页脚（嵌入弹窗时应关闭，由弹窗 footer 接管） */
  standalone: { type: Boolean, default: false },
});
const emit = defineEmits(['submit', 'cancel']);

const outputWeight = ref(undefined);
const unitPrice = ref(undefined);
const brushingDate = ref(new Date().toISOString().slice(0, 10));
const supplier = ref('');

const supplierOptions = computed(() => props.suppliers.map((s) => ({ label: s, value: s })));

const greyWeight = computed(() => Number(props.unitInfo?.greyWeight || 0));

const lossCalc = computed(() => {
  if (!greyWeight.value || outputWeight.value === undefined || outputWeight.value === null) {
    return { lossWeight: null, lossRate: null };
  }
  return calcLossRate(greyWeight.value, outputWeight.value);
});

const lossWeight = computed(() => lossCalc.value.lossWeight);
const lossRate = computed(() => lossCalc.value.lossRate);

const level = computed(() => lossLevel(lossRate.value));
const levelClass = computed(() => (level.value !== 'none' ? `xl-loss-${level.value}` : ''));

const processingFee = computed(() =>
  outputWeight.value === undefined || outputWeight.value === null
    ? null
    : calcProcessingFee(unitPrice.value, outputWeight.value)
);

/** 输入值异常：摇绒后重量超过白胚 → 损耗为负（A 口径判定为异常） */
const warningMsg = computed(() => {
  if (lossRate.value === null) return '';
  if (lossRate.value < 0) {
    return `摇绒后重量超过白胚总重量（${fmtWeight(greyWeight.value)} kg），损耗为负，请核对称重数据`;
  }
  if (level.value === 'bad') {
    return `损耗率 ${fmtPercent(lossRate.value)} 已超过 10%，请核实生产异常原因后再提交`;
  }
  return '';
});

const canSubmit = computed(
  () => !props.disabled && greyWeight.value > 0 && outputWeight.value !== undefined && outputWeight.value !== null
);

/** 收集录入值（供父级弹窗确认按钮直接调用） */
function collect() {
  return {
    outputWeight: outputWeight.value === undefined ? null : Number(outputWeight.value),
    unitPrice: unitPrice.value === undefined ? null : Number(unitPrice.value),
    brushingDate: brushingDate.value || null,
    supplier: supplier.value || null,
  };
}

function submit() {
  if (!canSubmit.value) return;
  const body = collect();
  emit('submit', {
    ...body,
    // 仅用于父级展示，后端会自行重算
    _preview: { lossWeight: lossWeight.value, lossRate: lossRate.value, processingFee: processingFee.value },
  });
}

function fill(record) {
  outputWeight.value = record?.output_weight ?? record?.outputWeight ?? undefined;
  unitPrice.value = record?.unit_price ?? record?.unitPrice ?? undefined;
  brushingDate.value = record?.brushing_date ?? record?.brushingDate ?? new Date().toISOString().slice(0, 10);
  supplier.value = record?.supplier ?? '';
}

defineExpose({ fill, collect, submit, canSubmit });
onMounted(() => fill(null));
watch(() => props.unitInfo, () => fill(null));
</script>

<style scoped>
.loss-panel { display: flex; flex-direction: column; gap: var(--xl-space-4); }

.loss-panel__head {
  display: flex; gap: var(--xl-space-8); flex-wrap: wrap;
  padding: var(--xl-space-3) var(--xl-space-4);
  background: var(--xl-color-bg-hover);
  border-radius: var(--xl-radius-md);
}
.head-item { display: flex; flex-direction: column; gap: 2px; }
.head-item__label { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.head-item__value { font-size: var(--xl-font-size-base); font-weight: var(--xl-font-weight-medium); }
.head-item__value--strong { font-family: var(--xl-font-mono); font-size: var(--xl-font-size-lg); text-align: left; }
.head-item__value.is-placeholder { color: var(--xl-color-text-disabled); font-weight: var(--xl-font-weight-regular); }

.loss-panel__body { display: grid; grid-template-columns: 1fr 1.1fr; gap: var(--xl-space-5); }
@media (max-width: 900px) { .loss-panel__body { grid-template-columns: 1fr; } }

.loss-panel__form { display: flex; flex-direction: column; gap: var(--xl-space-3); }
.field-row { display: flex; align-items: center; gap: var(--xl-space-3); }
.field-row__label { width: 130px; flex: 0 0 130px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }

.loss-panel__result {
  padding: var(--xl-space-4);
  border-radius: var(--xl-radius-md);
  border: 1px solid var(--xl-color-border);
  display: flex; flex-direction: column; gap: var(--xl-space-3);
  transition: background var(--xl-duration-fast) var(--xl-easing-standard),
              border-color var(--xl-duration-fast) var(--xl-easing-standard);
}
.loss-panel__result.is-good { background: var(--xl-loss-good-bg); border-color: var(--xl-loss-good); }
.loss-panel__result.is-warn { background: var(--xl-loss-warn-bg); border-color: var(--xl-loss-warn); }
.loss-panel__result.is-bad  { background: var(--xl-loss-bad-bg);  border-color: var(--xl-loss-bad); }

.result-card { display: flex; align-items: baseline; gap: var(--xl-space-2); }
.result-card__label { width: 88px; flex: 0 0 88px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.result-card__value { font-size: var(--xl-font-size-xl); font-weight: var(--xl-font-weight-semibold); }
.result-card--main .result-card__value { font-size: var(--xl-font-size-2xl); }
.result-card__unit { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }

.result-formula { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); line-height: 1.6; }
.result-legend { display: flex; align-items: center; gap: var(--xl-space-3); font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); flex-wrap: wrap; }
.legend-dot { width: 8px; height: 8px; border-radius: var(--xl-radius-full); display: inline-block; margin-right: 2px; }
.legend-dot.is-good { background: var(--xl-loss-good); }
.legend-dot.is-warn { background: var(--xl-loss-warn); }
.legend-dot.is-bad { background: var(--xl-loss-bad); }

.loss-panel__footer {
  display: flex; justify-content: flex-end; gap: var(--xl-space-2);
  padding-top: var(--xl-space-4); border-top: 1px solid var(--xl-color-border);
}
</style>
