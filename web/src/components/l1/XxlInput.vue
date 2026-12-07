<template>
  <el-input
    v-bind="$attrs"
    :model-value="modelValue"
    :placeholder="placeholder"
    :clearable="clearable"
    :disabled="disabled || readonly"
    :readonly="readonly"
    @update:model-value="$emit('update:modelValue', $event)"
    @keyup.enter="$emit('enter', $event)"
  >
    <template v-if="$slots.prefix" #prefix><slot name="prefix" /></template>
    <template v-if="$slots.suffix" #suffix><slot name="suffix" /></template>
    <template v-if="$slots.append" #append><slot name="append" /></template>
    <template v-if="$slots.prepend" #prepend><slot name="prepend" /></template>
  </el-input>
</template>

<script setup>
/**
 * XxlInput · L1 文本输入
 * readonly 状态下展示为无边框纯文本（对齐设计稿「只读字段」规范）。
 */
defineOptions({ inheritAttrs: false });
defineProps({
  modelValue: { type: [String, Number], default: '' },
  placeholder: { type: String, default: '请输入' },
  clearable: { type: Boolean, default: true },
  disabled: Boolean,
  readonly: Boolean,
});
defineEmits(['update:modelValue', 'enter']);
</script>
