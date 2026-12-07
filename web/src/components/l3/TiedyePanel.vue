<template>
  <div class="tiedye-panel">
    <!-- 表头：客户·色名 + 池平均单匹重（投入重量推算依据） -->
    <div class="tiedye-panel__head">
      <div class="head-item">
        <span class="head-item__label">客户 · 色名（底部）</span>
        <span class="head-item__value" :class="{ 'is-placeholder': !customerLabel }">
          {{ customerLabel || '请先选择客户与色名' }}
        </span>
      </div>
      <div class="head-item">
        <span class="head-item__label">池平均单匹重（推算依据）</span>
        <span class="xl-num head-item__value head-item__value--strong">
          {{ avgRollWeight ? `${fmtWeight(avgRollWeight)} kg/匹` : '—' }}
        </span>
      </div>
    </div>

    <div class="tiedye-panel__body">
      <!-- 左：录入 -->
      <div class="tiedye-panel__form">
        <div class="field-row">
          <span class="field-row__label">投入匹数</span>
          <div class="field-row__pair">
            <XxlNumber
              v-model="inputRollCount"
              kind="int"
              :precision="0"
              :min="1"
              :step="1"
              placeholder="本次送染匹数"
            />
          </div>
        </div>
        <div class="field-row">
          <span class="field-row__label">投入重量(kg)</span>
          <span class="xl-num field-row__auto" :class="{ 'is-zero': !inputWeightAuto }">
            {{ inputWeightAuto ? fmtWeight(inputWeightAuto) : '—' }}
          </span>
          <span class="preview-item__formula">系统自动推算 = 投入匹数 × 池平均单匹重</span>
        </div>
        <div class="field-row">
          <span class="field-row__label">扎染后匹数</span>
          <XxlNumber v-model="outputRollCount" kind="int" :precision="0" :min="0" :step="1" placeholder="产出匹数（入库存）" />
        </div>
        <div class="field-row">
          <span class="field-row__label">扎染后重量(kg)</span>
          <XxlNumber v-model="outputWeight" kind="weight" :precision="3" :min="0" placeholder="录入扎染后称重" />
        </div>
        <div class="field-row">
          <span class="field-row__label">扎染单价(元/kg)</span>
          <XxlNumber v-model="unitPrice" kind="money" :precision="2" :min="0" placeholder="本单独立计价" />
        </div>
        <div class="field-row">
          <span class="field-row__label">门幅(cm) / 克重(g/m²)</span>
          <div class="field-row__pair">
            <XxlNumber v-model="width" :precision="1" :min="0" placeholder="门幅" />
            <XxlNumber v-model="gramWeight" :precision="1" :min="0" placeholder="克重" />
          </div>
        </div>
        <div class="field-row">
          <span class="field-row__label">扎染日期</span>
          <XxlDatePicker v-model="tieDyeDate" />
        </div>
        <div class="field-row">
          <span class="field-row__label">扎染厂</span>
          <XxlSelect v-model="supplier" :options="supplierOptions" filterable allow-create placeholder="选择或输入" />
        </div>
        <div class="field-row">
          <span class="field-row__label">备注</span>
          <XxlInput v-model="remark" placeholder="选填" />
        </div>
      </div>

      <!-- 右：投入/产出与加工费（扎染不计算损耗） -->
      <div class="tiedye-panel__result">
        <div class="result-card">
          <span class="result-card__label">投入重量</span>
          <span class="xl-num result-card__value">{{ fmtWeight(inputWeightAuto) }}</span>
          <span class="result-card__unit">kg（自动推算）</span>
        </div>
        <div class="result-card">
          <span class="result-card__label">扎染后重量</span>
          <span class="xl-num result-card__value">{{ fmtWeight(outputWeight) }}</span>
          <span class="result-card__unit">kg</span>
        </div>
        <div class="result-card">
          <span class="result-card__label">扎染加工费</span>
          <span class="xl-num result-card__value">{{ fmtMoney(processingFee) }}</span>
          <span class="result-card__unit">元</span>
        </div>

        <div class="result-formula">
          投入重量 = 投入匹数 × 池平均单匹重（系统自动推算）　·　加工费 = 扎染单价 × 扎染后重量　·　扎染不计算损耗
        </div>
      </div>
    </div>

    <div v-if="standalone" class="tiedye-panel__footer">
      <XxlButton @click="$emit('cancel')">取消</XxlButton>
      <XxlButton type="primary" :loading="loading" :disabled="!canSubmit" @click="submit">
        {{ submitText }}
      </XxlButton>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  XxlNumber, XxlDatePicker, XxlSelect, XxlInput, XxlButton,
} from '@/components/index.js';
import {
  fmtWeight, fmtMoney, num, calcProcessingFee,
} from '@/utils/format.js';

/**
 * TiedyePanel · L3 扎染损耗录入与测算（底部组分）
 * 口径：
 *   投入匹数必填；投入重量默认 = 投入匹数 × 底部池平均单匹重（可手工覆盖）
 *   lossWeight = 投入重量 − 扎染后重量；lossRate = lossWeight ÷ 投入重量
 *   加工费 = 扎染单价 × 扎染后总重量（单价按单独立计价）
 *   扎染后匹数/重量为产出，自动入扎染库存账（按客户+色名）
 */
const props = defineProps({
  /** 客户·色名显示文本 */
  customerLabel: { type: String, default: '' },
  /** 底部池平均单匹重（kg/匹），用于推算投入重量 */
  avgRollWeight: { type: Number, default: null },
  suppliers: { type: Array, default: () => [] },
  loading: Boolean,
  disabled: Boolean,
  submitText: { type: String, default: '保存扎染记录' },
  /** 是否显示自带页脚（嵌入弹窗时应关闭，由弹窗 footer 接管） */
  standalone: { type: Boolean, default: false },
});
const emit = defineEmits(['submit', 'cancel']);

const inputRollCount = ref(undefined);
const outputRollCount = ref(undefined);
const outputWeight = ref(undefined);
const unitPrice = ref(undefined);
const width = ref(undefined);
const gramWeight = ref(undefined);
const tieDyeDate = ref(new Date().toISOString().slice(0, 10));
const supplier = ref('');
const remark = ref('');

const supplierOptions = computed(() => props.suppliers.map((s) => ({ label: s, value: s })));

/** 投入重量：系统自动推算 = 投入匹数 × 底部池平均单匹重（不可录入） */
const inputWeightAuto = computed(() => {
  const avg = num(props.avgRollWeight);
  const rolls = num(inputRollCount.value);
  if (!(avg > 0) || !(rolls > 0)) return null;
  return Math.round(avg * rolls * 1000) / 1000;
});

const processingFee = computed(() =>
  outputWeight.value === undefined || outputWeight.value === null
    ? null
    : calcProcessingFee(unitPrice.value, outputWeight.value)
);

const canSubmit = computed(() => {
  if (props.disabled) return false;
  if (!(num(props.avgRollWeight) > 0)) return false; // 底部总库存为空时无法推算投入重量
  if (!(num(inputRollCount.value) > 0)) return false;
  return outputWeight.value !== undefined && outputWeight.value !== null;
});

/** 收集录入值（供父级弹窗确认按钮直接调用；投入重量由后端自动推算） */
function collect() {
  return {
    inputRollCount: num(inputRollCount.value) || null,
    outputRollCount: outputRollCount.value === undefined ? null : num(outputRollCount.value),
    outputWeight: outputWeight.value === undefined ? null : Number(outputWeight.value),
    unitPrice: unitPrice.value === undefined ? null : Number(unitPrice.value),
    width: width.value === undefined ? null : Number(width.value),
    gramWeight: gramWeight.value === undefined ? null : Number(gramWeight.value),
    tieDyeDate: tieDyeDate.value || null,
    supplier: supplier.value || null,
    remark: remark.value || null,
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
  inputRollCount.value = record?.input_roll_count ?? record?.inputRollCount ?? undefined;
  outputRollCount.value = record?.output_roll_count ?? record?.outputRollCount ?? undefined;
  outputWeight.value = record?.output_weight ?? record?.outputWeight ?? undefined;
  unitPrice.value = record?.unit_price ?? record?.unitPrice ?? undefined;
  width.value = record?.width ?? undefined;
  gramWeight.value = record?.gram_weight ?? record?.gramWeight ?? undefined;
  tieDyeDate.value = record?.tie_dye_date ?? record?.tieDyeDate ?? new Date().toISOString().slice(0, 10);
  supplier.value = record?.supplier ?? '';
  remark.value = record?.remark ?? '';
}

defineExpose({ fill, collect, submit, canSubmit });
onMounted(() => fill(null));
</script>

<style scoped>
.tiedye-panel { display: flex; flex-direction: column; gap: var(--xl-space-4); }

.tiedye-panel__head {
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

.tiedye-panel__body { display: grid; grid-template-columns: 1fr 1.1fr; gap: var(--xl-space-5); }
@media (max-width: 900px) { .tiedye-panel__body { grid-template-columns: 1fr; } }

.tiedye-panel__form { display: flex; flex-direction: column; gap: var(--xl-space-3); }
.field-row { display: flex; align-items: center; gap: var(--xl-space-3); }
.field-row__label { width: 130px; flex: 0 0 130px; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.field-row__pair { display: flex; gap: var(--xl-space-2); flex: 1; align-items: center; }
.field-row__auto { font-family: var(--xl-font-mono); font-size: var(--xl-font-size-base); font-weight: var(--xl-font-weight-semibold); }
.field-row__auto.is-zero { color: var(--xl-color-text-disabled); font-weight: var(--xl-font-weight-regular); }

.tiedye-panel__result {
  padding: var(--xl-space-4);
  border-radius: var(--xl-radius-md);
  border: 1px solid var(--xl-color-border);
  display: flex; flex-direction: column; gap: var(--xl-space-3);
  transition: background var(--xl-duration-fast) var(--xl-easing-standard),
              border-color var(--xl-duration-fast) var(--xl-easing-standard);
}
.tiedye-panel__result.is-good { background: var(--xl-loss-good-bg); border-color: var(--xl-loss-good); }
.tiedye-panel__result.is-warn { background: var(--xl-loss-warn-bg); border-color: var(--xl-loss-warn); }
.tiedye-panel__result.is-bad  { background: var(--xl-loss-bad-bg);  border-color: var(--xl-loss-bad); }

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

.tiedye-panel__footer {
  display: flex; justify-content: flex-end; gap: var(--xl-space-2);
  padding-top: var(--xl-space-4); border-top: 1px solid var(--xl-color-border);
}
</style>
