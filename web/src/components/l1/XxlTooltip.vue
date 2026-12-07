<template>
  <el-tooltip :content="content" :placement="placement" :disabled="!content">
    <span class="xxl-tooltip-trigger"><slot /></span>
  </el-tooltip>
</template>

<script setup>
/**
 * XxlTooltip · L1 文字提示
 * 传 content 即启用；无 content 时直接透传插槽（避免空提示）。
 */
defineProps({
  content: { type: String, default: '' },
  placement: { type: String, default: 'top' },
});
</script>

<style scoped>
.xxl-tooltip-trigger { display: inline-flex; align-items: center; }
</style>
