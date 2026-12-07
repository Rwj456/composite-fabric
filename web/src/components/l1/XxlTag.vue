<template>
  <!-- 损耗档位专用：传 level 自动着色；普通标签传 type -->
  <span v-if="level" class="xl-loss-badge" :class="`is-${level}`">{{ content }}</span>
  <el-tag v-else :type="type" :size="size" :effect="effect" :closable="closable" @close="$emit('close')">
    <slot>{{ content }}</slot>
  </el-tag>
</template>

<script setup>
/**
 * XxlTag · L1 标签
 * - 普通用法：type 走 Element Plus 语义色
 * - 损耗专用：传 level='good|warn|bad|none' 渲染统一损耗徽标（底色 + 语义色，全站唯一实现）
 */
defineProps({
  content: { type: [String, Number], default: '' },
  type: { type: String, default: 'info' },
  size: { type: String, default: 'default' },
  effect: { type: String, default: 'light' },
  closable: Boolean,
  /** good | warn | bad | none */
  level: { type: String, default: '' },
});
defineEmits(['close']);
</script>
