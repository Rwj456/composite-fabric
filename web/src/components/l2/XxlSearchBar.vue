<template>
  <div class="xxl-search-bar">
    <div class="xxl-search-bar__fields">
      <!-- fields: [{ key, label, type: 'input'|'select'|'date'|'daterange'|'number',
                     options?, placeholder?, width? }] -->
      <div
        v-for="f in fields"
        :key="f.key"
        class="xxl-search-bar__item"
        :style="{ width: f.width || defaultWidth(f) }"
      >
        <span v-if="f.label" class="xxl-search-bar__label">{{ f.label }}</span>

        <XxlInput
          v-if="!f.type || f.type === 'input'"
          :model-value="model[f.key]"
          :placeholder="f.placeholder || `请输入${f.label || ''}`"
          @update:model-value="setField(f.key, $event)"
          @enter="emitSearch"
        />

        <XxlSelect
          v-else-if="f.type === 'select'"
          :model-value="model[f.key]"
          :options="f.options || []"
          :placeholder="f.placeholder || `请选择${f.label || ''}`"
          @update:model-value="setField(f.key, $event)"
          @change="emitSearch"
        />

        <XxlDatePicker
          v-else-if="f.type === 'date'"
          :model-value="model[f.key]"
          @update:model-value="setField(f.key, $event)"
        />
        <XxlDatePicker
          v-else-if="f.type === 'daterange'"
          type="daterange"
          :model-value="model[f.key]"
          @update:model-value="setField(f.key, $event)"
        />

        <XxlNumber
          v-else-if="f.type === 'number'"
          :model-value="model[f.key]"
          :kind="f.kind || 'weight'"
          :placeholder="f.placeholder"
          @update:model-value="setField(f.key, $event)"
        />
      </div>
    </div>

    <div class="xxl-search-bar__actions">
      <slot name="actions" />
      <XxlButton type="primary" :loading="loading" @click="emitSearch">
        <template #icon><Search /></template>
        查询
      </XxlButton>
      <XxlButton @click="emitReset">
        <template #icon><RefreshLeft /></template>
        重置
      </XxlButton>
    </div>
  </div>
</template>

<script setup>
import { reactive, watch } from 'vue';
import { Search, RefreshLeft } from '@element-plus/icons-vue';
import XxlInput from '../l1/XxlInput.vue';
import XxlSelect from '../l1/XxlSelect.vue';
import XxlDatePicker from '../l1/XxlDatePicker.vue';
import XxlNumber from '../l1/XxlNumber.vue';
import XxlButton from '../l1/XxlButton.vue';

/**
 * XxlSearchBar · L2 搜索栏
 * fields[] 声明式描述筛选项，内部维护 model 并向上抛 search / reset。
 */
const props = defineProps({
  fields: { type: Array, default: () => [] },
  modelValue: { type: Object, default: () => ({}) },
  loading: Boolean,
});
const emit = defineEmits(['update:modelValue', 'search', 'reset']);

const model = reactive({ ...props.modelValue });
watch(() => props.modelValue, (v) => Object.assign(model, v), { deep: true });

function setField(key, val) {
  model[key] = val;
  emit('update:modelValue', { ...model });
}

function emitSearch() { emit('search', { ...model }); }

function emitReset() {
  for (const f of props.fields) {
    model[f.key] = f.type === 'daterange' ? [] : undefined;
  }
  emit('update:modelValue', { ...model });
  emit('reset', { ...model });
}

function defaultWidth(f) {
  if (f.type === 'daterange') return '260px';
  if (f.type === 'select') return '180px';
  if (f.type === 'date') return '160px';
  return '180px';
}
</script>

<style scoped>
.xxl-search-bar {
  display: flex; align-items: center; justify-content: space-between;
  gap: var(--xl-space-4); flex-wrap: wrap;
}
.xxl-search-bar__fields { display: flex; align-items: center; gap: var(--xl-space-3); flex-wrap: wrap; }
.xxl-search-bar__item { display: flex; align-items: center; gap: var(--xl-space-2); }
.xxl-search-bar__label { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); white-space: nowrap; }
.xxl-search-bar__actions { display: flex; align-items: center; gap: var(--xl-space-2); }
</style>
