<template>
  <el-date-picker
    v-bind="$attrs"
    :model-value="modelValue"
    :type="type"
    :value-format="valueFormat"
    :placeholder="placeholder"
    :disabled="disabled"
    :clearable="clearable"
    :start-placeholder="startPlaceholder"
    :end-placeholder="endPlaceholder"
    class="xxl-date"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>

<script setup>
/**
 * XxlDatePicker · L1 日期选择
 * 统一 value-format 为 YYYY-MM-DD（后端 schema 限长 10）。
 */
defineOptions({ inheritAttrs: false });
defineProps({
  modelValue: { type: [String, Array, Date, null], default: undefined },
  type: { type: String, default: 'date' },          // date | daterange | month
  placeholder: { type: String, default: '选择日期' },
  startPlaceholder: { type: String, default: '开始日期' },
  endPlaceholder: { type: String, default: '结束日期' },
  valueFormat: { type: String, default: 'YYYY-MM-DD' },
  clearable: { type: Boolean, default: true },
  disabled: Boolean,
});
defineEmits(['update:modelValue']);
</script>

<style scoped>
.xxl-date { width: 100%; }
</style>
