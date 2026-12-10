<template>
  <div class="xxl-empty">
    <el-empty :description="loading ? '加载中…' : description" :image-size="80">
      <template v-if="$slots.default" #description>
        <slot />
      </template>
      <slot name="action" />
    </el-empty>
  </div>
</template>

<script setup>
/**
 * XxlEmpty · L2 空状态
 * 空数据必须带引导（设计稿 §4）：用 #action 插槽给出下一步动作。
 */
defineProps({
  description: { type: String, default: '暂无数据' },
  loading: Boolean,
});
</script>

<style scoped>
.xxl-empty { padding: var(--space-4) 0; }
.xxl-empty :deep(.el-empty) { padding: 0; }
.xxl-empty :deep(.el-empty__image) { margin-bottom: var(--space-2); }
.xxl-empty :deep(.el-empty__description) { margin-top: 0; }
</style>
