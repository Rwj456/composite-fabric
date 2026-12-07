<template>
  <!-- 只读态：纯文本（无边框），强调"系统计算不可改"语义 -->
  <span v-if="readonly" class="xl-readonly-value" :class="{ 'is-mono': mono }">
    {{ displayReadonly }}
  </span>

  <el-input-number
    v-else
    v-bind="$attrs"
    :model-value="modelValue"
    :min="min"
    :max="max"
    :step="step"
    :precision="precision"
    :controls="controls"
    :disabled="disabled"
    :placeholder="placeholder"
    class="xxl-number"
    :class="{ 'is-mono': mono }"
    @update:model-value="$emit('update:modelValue', $event)"
    @change="$emit('change', $event)"
  />
</template>

<script setup>
import { computed } from 'vue';
import { fmtWeight, fmtMoney } from '@/utils/format.js';

/**
 * XxlNumber · L1 数字输入
 * 统一精度与等宽右对齐：weight 3 位 / money 2 位 / ratio 4 位。
 * readonly=true 时降级为纯文本展示（如"投入重量"），不参与表单提交。
 */
defineOptions({ inheritAttrs: false });
const props = defineProps({
  modelValue: { type: [Number, String], default: undefined },
  precision: { type: Number, default: 3 },
  min: { type: Number, default: 0 },
  max: { type: Number, default: Number.MAX_SAFE_INTEGER },
  step: { type: Number, default: 1 },
  controls: { type: Boolean, default: false },
  disabled: Boolean,
  readonly: Boolean,
  /** 数字语义：weight(3位) / money(2位) / ratio(4位) / int */
  kind: { type: String, default: 'weight' },
  placeholder: { type: String, default: '' },
});
defineEmits(['update:modelValue', 'change']);

const mono = computed(() => props.kind !== 'int');

const displayReadonly = computed(() => {
  const v = props.modelValue;
  if (v === null || v === undefined || v === '') return '—';
  if (props.kind === 'money') return fmtMoney(v);
  if (props.kind === 'int') return String(Number(v));
  return fmtWeight(v);
});
</script>

<style scoped>
.xxl-number { width: 100%; }
.xxl-number :deep(.el-input__inner) {
  font-family: var(--xl-font-mono);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
