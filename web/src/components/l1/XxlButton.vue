<template>
  <el-button
    v-bind="$attrs"
    :type="type"
    :size="size"
    :loading="loading"
    :disabled="disabled || readonly"
  >
    <template v-if="$slots.icon" #icon><slot name="icon" /></template>
    <slot />
  </el-button>
</template>

<script setup>
/**
 * XxlButton · L1 基础按钮
 * 在 el-button 上收敛默认尺寸与语义，业务层统一使用。
 * readonly=true 时强制禁用（用于权限不足场景）。
 */
defineOptions({ inheritAttrs: false });
defineProps({
  type: { type: String, default: 'default' },   // default | primary | success | warning | danger | info | text
  size: { type: String, default: 'default' },
  loading: Boolean,
  disabled: Boolean,
  readonly: Boolean,
});
</script>
