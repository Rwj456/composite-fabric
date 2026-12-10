<template>
  <div class="xxl-panel">
    <div v-if="title || $slots.title || $slots.actions" class="xxl-panel__head">
      <div class="xxl-panel__title">
        <slot name="title">{{ title }}</slot>
        <span v-if="subtitle" class="xxl-panel__subtitle">{{ subtitle }}</span>
      </div>
      <div v-if="$slots.actions" class="xxl-panel__actions"><slot name="actions" /></div>
    </div>
    <div class="xxl-panel__body" :class="{ 'is-flush': flush }">
      <slot />
    </div>
  </div>
</template>

<script setup>
/**
 * XxlPanel · L2 内容面板
 * 统一卡片标题栏与操作区，供各业务页面复用。
 */
defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  flush: Boolean,     // 内容贴边（表格场景）
});
</script>

<style scoped>
.xxl-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--card-radius);
  box-shadow: var(--card-shadow);
  overflow: hidden;
}
.xxl-panel__head {
  display: flex; align-items: center; justify-content: space-between;
  gap: var(--space-4); flex-wrap: wrap;
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--color-border);
}
.xxl-panel__title { display: flex; align-items: baseline; gap: var(--space-2); }
.xxl-panel__title > :first-child { font-size: var(--font-size-base); font-weight: var(--font-weight-semibold); }
.xxl-panel__subtitle { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.xxl-panel__actions { display: flex; align-items: center; gap: var(--space-2); }
.xxl-panel__body { padding: var(--space-5); }
.xxl-panel__body.is-flush { padding: 0; }
</style>
