<template>
  <el-form-item :label="label" :prop="prop" :required="required" :error="error" class="xxl-form-item">
    <slot />
    <template v-if="hint" #label>
      <span class="xxl-form-item__label">{{ label }}</span>
      <XxlTooltip :content="hint">
        <el-icon class="xxl-form-item__hint"><QuestionFilled /></el-icon>
      </XxlTooltip>
    </template>
  </el-form-item>
</template>

<script setup>
import { QuestionFilled } from '@element-plus/icons-vue';
import XxlTooltip from '../l1/XxlTooltip.vue';

/**
 * XxlFormItem · L2 表单项
 * 支持 hint 悬浮说明（口径解释），用于"总价可覆盖""投入重量自动归集"等业务提示。
 */
defineProps({
  label: { type: String, default: '' },
  prop: { type: String, default: '' },
  required: Boolean,
  error: { type: String, default: '' },
  hint: { type: String, default: '' },
});
</script>

<style scoped>
.xxl-form-item { margin-bottom: var(--xl-space-4); }
.xxl-form-item__hint { margin-left: 4px; color: var(--xl-color-text-secondary); cursor: help; }
</style>
