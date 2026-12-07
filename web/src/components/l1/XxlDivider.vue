<template>
  <div class="xxl-divider" :class="[`is-${direction}`, { 'is-dashed': dashed }]">
    <span v-if="$slots.default || label" class="xxl-divider__text">
      <slot>{{ label }}</slot>
    </span>
  </div>
</template>

<script setup>
/**
 * XxlDivider · L1 分隔线
 * 轻量封装，统一颜色为 --xl-color-border。
 */
defineProps({
  direction: { type: String, default: 'horizontal' },  // horizontal | vertical
  label: { type: String, default: '' },
  dashed: Boolean,
});
</script>

<style scoped>
.xxl-divider__text { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.xxl-divider.is-horizontal {
  display: flex; align-items: center; gap: var(--xl-space-3);
  margin: var(--xl-space-4) 0; color: var(--xl-color-border);
}
.xxl-divider.is-horizontal::before,
.xxl-divider.is-horizontal::after {
  content: ''; flex: 1; height: 1px; background: var(--xl-color-border);
}
.xxl-divider.is-horizontal.is-dashed::before,
.xxl-divider.is-horizontal.is-dashed::after {
  background: repeating-linear-gradient(90deg, var(--xl-color-border) 0 4px, transparent 4px 8px);
}
.xxl-divider.is-vertical {
  display: inline-block; width: 1px; height: 1em; margin: 0 var(--xl-space-2);
  background: var(--xl-color-border); vertical-align: middle;
}
</style>
