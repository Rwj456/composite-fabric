<template>
  <el-descriptions :column="column" :border="border" :size="size" class="xxl-desc">
    <el-descriptions-item
      v-for="(item, i) in items"
      :key="i"
      :label="item.label"
      :span="item.span || 1"
      :label-class-name="'xxl-desc__label'"
    >
      <!-- 数字项：等宽右对齐，可按损耗分档着色 -->
      <XxlNumCell
        v-if="item.num"
        :value="item.value"
        :kind="item.kind || 'weight'"
        :level="item.level || ''"
        :suffix="item.suffix || ''"
      />
      <XxlTag v-else-if="item.tag" :content="item.value ?? '—'" :type="item.tagType || 'info'" />
      <span v-else :class="{ 'xxl-desc__strong': item.strong }">{{ item.value ?? '—' }}</span>
    </el-descriptions-item>
  </el-descriptions>
</template>

<script setup>
import XxlNumCell from '../l1/XxlNumCell.vue';
import XxlTag from '../l1/XxlTag.vue';

/**
 * XxlDescriptions · L2 详情描述列表
 * items[]: { label, value, span, num, kind, level, suffix, tag, tagType, strong }
 */
defineProps({
  items: { type: Array, default: () => [] },
  column: { type: Number, default: 3 },
  border: { type: Boolean, default: true },
  size: { type: String, default: 'default' },
});
</script>

<style scoped>
.xxl-desc :deep(.xxl-desc__label) { width: 120px; color: var(--xl-color-text-secondary); }
.xxl-desc__strong { font-weight: var(--xl-font-weight-medium); }
</style>
