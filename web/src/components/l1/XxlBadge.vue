<template>
  <!-- 徽标：数值为 0 时自动隐藏 -->
  <el-badge
    :value="value"
    :max="max"
    :hidden="hidden || !value"
    :type="type"
    :is-dot="isDot"
  >
    <slot />
  </el-badge>
</template>

<script setup>
/**
 * XxlBadge · L1 徽标
 * 值为 0 默认隐藏（计数场景语义）。
 */
defineProps({
  value: { type: [String, Number], default: 0 },
  max: { type: Number, default: 99 },
  hidden: Boolean,
  type: { type: String, default: 'danger' },
  isDot: Boolean,
});
</script>
