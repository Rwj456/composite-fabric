<template>
  <div class="m-list">
    <div v-if="loading && items.length === 0" class="m-list__loading">
      <van-loading type="spinner" /> 加载中...
    </div>
    <div v-else-if="!loading && items.length === 0" class="m-empty">
      {{ emptyText }}
    </div>
    <div v-else>
      <slot />
    </div>
    <div v-if="items.length > 0 && loading" class="m-load-more">
      <van-loading type="spinner" /> 加载中...
    </div>
    <div v-if="items.length > 0 && !loading && hasMore" class="m-load-more" @click="$emit('loadMore')">
      加载更多
    </div>
  </div>
</template>

<script setup>
defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  hasMore: { type: Boolean, default: false },
  emptyText: { type: String, default: '暂无数据' },
});

defineEmits(['loadMore']);
</script>

<style scoped>
.m-list__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  padding: var(--sp-8) 0;
  color: var(--m-text-tertiary);
  font-size: var(--fs-sm);
}
</style>