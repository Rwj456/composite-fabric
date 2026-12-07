<template>
  <el-steps :active="active" :simple="simple" :align-center="alignCenter" finish-status="success" class="xxl-steps">
    <el-step
      v-for="(s, i) in steps"
      :key="i"
      :title="s.title"
      :description="s.description || ''"
    />
  </el-steps>
</template>

<script setup>
/**
 * XxlSteps · L2 步骤条
 * 用于生产单元流转：白胚分配 → 印染 → 摇绒 →〔复合〕
 * active 为当前进行中的步骤序号（0 起）。
 */
defineProps({
  steps: { type: Array, default: () => [] },     // [{ title, description }]
  active: { type: Number, default: 0 },
  simple: Boolean,
  alignCenter: { type: Boolean, default: true },
});
</script>

<style scoped>
.xxl-steps { padding: var(--xl-space-2) 0; }
.xxl-steps :deep(.el-step__title) { font-size: var(--xl-font-size-sm); }
</style>
