<template>
  <div class="composite-panel">
    <!-- 表头：生产单元信息 + 面/底双投入（损耗分母，只读） -->
    <div class="composite-panel__head">
      <div class="head-item">
        <span class="head-item__label">生产单元</span>
        <span class="head-item__value" :class="{ 'is-placeholder': !unitInfo }">
          {{ unitInfo ? `${unitInfo.customerName} · ${unitInfo.colorCode}` : '请先选择生产单元' }}
        </span>
      </div>
      <div class="head-item">
        <span class="head-item__label">面部投入（摇绒后，只读）</span>
        <span class="xl-num head-item__value head-item__value--strong">
          {{ unitInfo ? fmtWeight(unitInfo.faceInput) : '—' }}
        </span>
      </div>
      <div class="head-item">
        <span class="head-item__label">底部投入（扎染后，只读）</span>
        <span class="xl-num head-item__value head-item__value--strong">
          {{ unitInfo ? fmtWeight(unitInfo.bottomInput) : '—' }}
        </span>
      </div>
      <div class="head-item">
        <span class="head-item__label">总投入（损耗分母）</span>
        <span class="xl-num head-item__value head-item__value--strong">
          {{ unitInfo ? fmtWeight(unitInfo.totalInput) : '—' }}
        </span>
      </div>
    </div>

    <div class="composite-panel__body">
      <!-- 左：录入 -->
      <div class="composite-panel__form">
        <div class="field-row">
          <span class="field-row__label">门幅(cm)</span>
          <XxlNumber v-model="width" :precision="1" :min="0" placeholder="用于按米数估算" />
        </div>
        <div class="field-row">
          <span class="field-row__label">克重(g/m²)</span>
          <XxlNumber v-model="gramWeight" :precision="1" :min="0" placeholder="用于按米数估算" />
        </div>
        <div class="field-row">
          <span class="field-row__label">复合后米数(m)</span>
          <div class="field-row__input">
            <XxlNumber v-model="meterCount" :precision="2" :min="0" placeholder="复合后米数" />
            <XxlButton
              v-if="estimatedWeight"
              size="small"
              text
              type="primary"
              @click="applyEstimate"
            >按米数估算重量</XxlButton>
          </div>
        </div>
        <div class="field-row">
          <span class="field-row__label">复合后匹数</span>
          <XxlNumber
            v-model="outputRollCount"
            kind="int"
            :precision="0"
            :min="0"
            :step="1"
            placeholder="默认按面部匹数带入，可修改"
          />
        </div>
        <div v-if="hasRollsHint" class="field-row">
          <span class="field-row__label"></span>
          <span class="rolls-hint">
            面部匹数 <b>{{ faceRolls ?? '—' }}</b> 匹 · 底部使用匹数 <b>{{ bottomRolls ?? '—' }}</b> 匹（仅对照，不强制一致）
          </span>
        </div>
        <div class="field-row">
          <span class="field-row__label">复合后总重量(kg)</span>
          <XxlNumber
            v-model="outputWeight"
            kind="weight"
            :precision="3"
            :min="0"
            placeholder="录入复合后称重"
          />
        </div>
        <div class="field-row">
          <span class="field-row__label">复合工艺</span>
          <XxlSelect v-model="processType" :options="processTypeOptions" placeholder="选择工艺类型" />
        </div>
        <div class="field-row">
          <span class="field-row__label">复合单价(元/m)</span>
          <XxlNumber v-model="unitPrice" kind="money" :precision="2" :min="0" placeholder="按米计价" />
        </div>
        <div class="field-row">
          <span class="field-row__label">胶水/辅料成本(元)</span>
          <XxlNumber v-model="materialCost" kind="money" :precision="2" :min="0" placeholder="该单辅料成本合计" />
        </div>
        <div class="field-row">
          <span class="field-row__label">复合日期</span>
          <XxlDatePicker v-model="compositeDate" />
        </div>
        <div class="field-row">
          <span class="field-row__label">复合厂</span>
          <XxlSelect v-model="supplier" :options="supplierOptions" filterable allow-create placeholder="选择或输入" />
        </div>
      </div>

      <!-- 右：实时测算结果，按分档着色 -->
      <div class="composite-panel__result" :class="`is-${level}`">
        <div class="result-card">
          <span class="result-card__label">复合损耗重量</span>
          <span class="xl-num result-card__value" :class="levelClass">{{ fmtWeight(lossWeight) }}</span>
          <span class="result-card__unit">kg</span>
        </div>
        <div class="result-card result-card--main">
          <span class="result-card__label">复合损耗率</span>
          <span class="xl-num result-card__value" :class="levelClass">{{ fmtPercent(lossRate) }}</span>
          <span class="result-card__unit">（{{ fmtRate(lossRate) }}）</span>
        </div>
        <div class="result-card">
          <span class="result-card__label">复合加工费</span>
          <span class="xl-num result-card__value">{{ fmtMoney(processingFee) }}</span>
          <span class="result-card__unit">元</span>
        </div>

        <div class="result-formula">
          复合损耗率 = (面/底总投入 − 复合后重量) ÷ 总投入　·　加工费 = 复合单价(元/m) × 米数
          <template v-if="estimatedWeight">
            　·　米数估算 = 米数 × 门幅(m) × 克重 ÷ 1000 ≈ {{ fmtWeight(estimatedWeight) }} kg
          </template>
        </div>

        <div class="result-legend">
          <span class="legend-dot is-good" /> ≤5% 正常
          <span class="legend-dot is-warn" /> 5~10% 偏高
          <span class="legend-dot is-bad" /> &gt;10% 异常
        </div>
      </div>
    </div>

    <div v-if="warningMsg" class="composite-panel__warn">
      <el-alert :type="level === 'bad' ? 'error' : 'warning'" :closable="false" show-icon :title="warningMsg" />
    </div>

    <div v-if="standalone" class="composite-panel__footer">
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
  calcLossRate, num,
} from '@/utils/format.js';
import { PROCESS_TYPE_OPTIONS, estimateWeightFromMeters } from '@/utils/composite.js';

/**
 * CompositePanel · L3 复合损耗录入与测算 ★核心（链路末环，双组分汇合）
 * 口径：
 *   面部投入 = 摇绒后重量（后端归集快照，不可改）
 *   底部投入 = 扎染后重量（后端归集快照，不可改）
 *   总投入 = 面部投入 + 底部投入（损耗分母）
 *   lossWeight = 总投入 − 复合后重量；lossRate = lossWeight ÷ 总投入
 *   加工费 = 复合单价(元/m) × 米数（按米数计价）
 * 米数与公斤数独立录入，可按「米数 × 门幅 × 克重」估算公斤数后手工覆盖。
 */
const props = defineProps({
  /** 由父级加载的复合基数据：{ customerName, colorCode, faceInput, bottomInput, totalInput, hasFace, hasBottom } */
  unitInfo: { type: Object, default: null },
  /** 面部（印染+摇绒后）摇绒匹数：用于"复合后匹数"默认带入与对照展示 */
  faceRolls: { type: [Number, String], default: null },
  /** 底部本次使用匹数：仅作对照展示 */
  bottomRolls: { type: [Number, String], default: null },
  suppliers: { type: Array, default: () => [] },
  loading: Boolean,
  disabled: Boolean,
  submitText: { type: String, default: '保存复合记录' },
  /** 是否显示自带页脚（嵌入弹窗时应关闭，由弹窗 footer 接管） */
  standalone: { type: Boolean, default: false },
});
const emit = defineEmits(['submit', 'cancel']);

const width = ref(undefined);
const gramWeight = ref(undefined);
const meterCount = ref(undefined);
const outputRollCount = ref(undefined);
const outputWeight = ref(undefined);
const processType = ref(undefined);
const unitPrice = ref(undefined);
const materialCost = ref(undefined);
const compositeDate = ref(new Date().toISOString().slice(0, 10));
const supplier = ref('');

const processTypeOptions = PROCESS_TYPE_OPTIONS;
const supplierOptions = computed(() => props.suppliers.map((s) => ({ label: s, value: s })));

/** 面/底匹数对照行（任一有值即展示） */
const hasRollsHint = computed(() => Number(props.faceRolls) > 0 || Number(props.bottomRolls) > 0);

const brushWeight = computed(() => Number(props.unitInfo?.totalInput || 0));

/** 按米数估算重量（门幅/克重/米数齐全时可用） */
const estimatedWeight = computed(() =>
  estimateWeightFromMeters(meterCount.value, width.value, gramWeight.value)
);

const lossCalc = computed(() => {
  if (!brushWeight.value || outputWeight.value === undefined || outputWeight.value === null) {
    return { lossWeight: null, lossRate: null };
  }
  return calcLossRate(brushWeight.value, outputWeight.value);
});

const lossWeight = computed(() => lossCalc.value.lossWeight);
const lossRate = computed(() => lossCalc.value.lossRate);

const level = computed(() => lossLevel(lossRate.value));
const levelClass = computed(() => (level.value !== 'none' ? `xl-loss-${level.value}` : ''));

/** 加工费按米数计价：单价(元/m) × 米数 */
const processingFee = computed(() => {
  if (unitPrice.value === undefined || unitPrice.value === null) return null;
  if (!(num(meterCount.value) > 0)) return null;
  return Math.round(num(unitPrice.value) * num(meterCount.value) * 100) / 100;
});

/** 输入值异常：复合后重量超过面/底总投入 → 损耗为负（口径判定为异常） */
const warningMsg = computed(() => {
  if (lossRate.value === null) return '';
  if (lossRate.value < 0) {
    return `复合后重量超过面/底总投入（${fmtWeight(brushWeight.value)} kg），损耗为负，请核对称重数据`;
  }
  if (level.value === 'bad') {
    return `复合损耗率 ${fmtPercent(lossRate.value)} 已超过 10%，请核实生产异常原因后再提交`;
  }
  return '';
});

const canSubmit = computed(() => {
  if (props.disabled) return false;
  if (!(brushWeight.value > 0)) return false;
  if (outputWeight.value === undefined || outputWeight.value === null) return false;
  return outputRollCount.value !== undefined && outputRollCount.value !== null;
});

function applyEstimate() {
  if (estimatedWeight.value) outputWeight.value = estimatedWeight.value;
}

/** 收集录入值（供父级弹窗确认按钮直接调用） */
function collect() {
  return {
    width: width.value === undefined ? null : Number(width.value),
    gramWeight: gramWeight.value === undefined ? null : Number(gramWeight.value),
    meterCount: meterCount.value === undefined ? null : Number(meterCount.value),
    outputRollCount: outputRollCount.value === undefined ? null : Number(outputRollCount.value),
    outputWeight: outputWeight.value === undefined ? null : Number(outputWeight.value),
    processType: processType.value || null,
    unitPrice: unitPrice.value === undefined ? null : Number(unitPrice.value),
    materialCost: materialCost.value === undefined ? null : Number(materialCost.value),
    compositeDate: compositeDate.value || null,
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
  width.value = record?.width ?? record?.width ?? undefined;
  gramWeight.value = record?.gram_weight ?? record?.gramWeight ?? undefined;
  meterCount.value = record?.meter_count ?? record?.meterCount ?? undefined;
  outputRollCount.value = record?.output_roll_count ?? record?.outputRollCount ?? undefined;
  // 新开单（无回填记录）时，"复合后匹数"默认按面部（印染+摇绒后）匹数带入，仍可手改
  if (outputRollCount.value === undefined && !record && Number(props.faceRolls) > 0) {
    outputRollCount.value = Math.round(Number(props.faceRolls));
  }
  outputWeight.value = record?.output_weight ?? record?.outputWeight ?? undefined;
  processType.value = record?.process_type ?? record?.processType ?? undefined;
  unitPrice.value = record?.unit_price ?? record?.unitPrice ?? undefined;
  materialCost.value = record?.material_cost ?? record?.materialCost ?? undefined;
  compositeDate.value = record?.composite_date ?? record?.compositeDate ?? new Date().toISOString().slice(0, 10);
  supplier.value = record?.supplier ?? '';
}

defineExpose({ fill, collect, submit, canSubmit });
onMounted(() => fill(null));
watch(() => props.unitInfo, () => fill(null));
</script>

<style scoped>
.composite-panel { display: flex; flex-direction: column; gap: var(--xl-space-4); }

.composite-panel__head {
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

.composite-panel__body { display: grid; grid-template-columns: 1.2fr 1fr; gap: var(--xl-space-5); }
@media (max-width: 900px) { .composite-panel__body { grid-template-columns: 1fr; } }

.composite-panel__form { display: flex; flex-direction: column; gap: var(--xl-space-3); }
.field-row { display: flex; align-items: center; gap: var(--xl-space-3); }
.field-row__label { width: 130px; flex: 0 0 130px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.field-row__input { display: flex; align-items: center; gap: var(--xl-space-2); flex: 1; }
.rolls-hint { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.rolls-hint b { color: var(--xl-color-text-primary); font-weight: var(--xl-font-weight-medium); font-family: var(--xl-font-mono); }

.composite-panel__result {
  padding: var(--xl-space-4);
  border-radius: var(--xl-radius-md);
  border: 1px solid var(--xl-color-border);
  display: flex; flex-direction: column; gap: var(--xl-space-3);
  transition: background var(--xl-duration-fast) var(--xl-easing-standard),
              border-color var(--xl-duration-fast) var(--xl-easing-standard);
}
.composite-panel__result.is-good { background: var(--xl-loss-good-bg); border-color: var(--xl-loss-good); }
.composite-panel__result.is-warn { background: var(--xl-loss-warn-bg); border-color: var(--xl-loss-warn); }
.composite-panel__result.is-bad  { background: var(--xl-loss-bad-bg);  border-color: var(--xl-loss-bad); }

.result-card { display: flex; align-items: baseline; gap: var(--xl-space-2); }
.result-card__label { width: 100px; flex: 0 0 100px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.result-card__value { font-size: var(--xl-font-size-xl); font-weight: var(--xl-font-weight-semibold); }
.result-card--main .result-card__value { font-size: var(--xl-font-size-2xl); }
.result-card__unit { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }

.result-formula { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); line-height: 1.6; }
.result-legend { display: flex; align-items: center; gap: var(--xl-space-3); font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); flex-wrap: wrap; }
.legend-dot { width: 8px; height: 8px; border-radius: var(--xl-radius-full); display: inline-block; margin-right: 2px; }
.legend-dot.is-good { background: var(--xl-loss-good); }
.legend-dot.is-warn { background: var(--xl-loss-warn); }
.legend-dot.is-bad { background: var(--xl-loss-bad); }

.composite-panel__footer {
  display: flex; justify-content: flex-end; gap: var(--xl-space-2);
  padding-top: var(--xl-space-4); border-top: 1px solid var(--xl-color-border);
}
</style>
