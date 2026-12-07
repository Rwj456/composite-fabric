<template>
  <el-select
    v-bind="$attrs"
    :model-value="modelValue"
    :placeholder="placeholder"
    :clearable="clearable"
    :filterable="filterable"
    :multiple="multiple"
    :disabled="disabled"
    :loading="loading"
    @update:model-value="$emit('update:modelValue', $event)"
    @change="$emit('change', $event)"
  >
    <!-- options 简写：数组项支持 string 或 { label, value, disabled } -->
    <template v-if="options.length">
      <el-option
        v-for="opt in normalized"
        :key="opt.value"
        :label="opt.label"
        :value="opt.value"
        :disabled="opt.disabled"
      />
    </template>
    <slot v-else />
  </el-select>
</template>

<script setup>
import { computed } from 'vue';

/**
 * XxlSelect · L1 下拉选择
 * 支持 options 简写数组，也可用默认插槽自定义 el-option。
 */
defineOptions({ inheritAttrs: false });
const props = defineProps({
  modelValue: { type: [String, Number, Array, null], default: undefined },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '请选择' },
  clearable: { type: Boolean, default: true },
  filterable: { type: Boolean, default: true },
  multiple: Boolean,
  disabled: Boolean,
  loading: Boolean,
});
defineEmits(['update:modelValue', 'change']);

const normalized = computed(() =>
  props.options.map((o) =>
    typeof o === 'object' && o !== null
      ? { label: o.label ?? o.name ?? String(o.value ?? o.id), value: o.value ?? o.id, disabled: o.disabled }
      : { label: String(o), value: o, disabled: false }
  )
);
</script>
