<template>
  <el-icon :size="size" :color="color"><component :is="name" /></el-icon>
</template>

<script setup>
/**
 * XxlIcon · L1 图标
 * 统一图标入口，图标名直接传 Element Plus 组件名（如 'Search'）。
 */
defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: undefined },
  color: { type: String, default: '' },
});
</script>
