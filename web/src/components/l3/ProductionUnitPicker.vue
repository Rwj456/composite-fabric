<template>
  <XxlSelect
    :model-value="modelValue"
    :options="normalizedOptions"
    :loading="loading"
    :placeholder="placeholder"
    :disabled="disabled"
    filterable
    @update:model-value="onChange"
  />
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import XxlSelect from '../l1/XxlSelect.vue';
import { customerColorApi } from '@/api/customerColor.js';

/**
 * ProductionUnitPicker · L3 生产单元选择器
 * 设计稿硬性要求：客户 + 色号必须用级联选择器，禁止两段独立下拉。
 * 数据源为 /customer-colors/selector，label 形如「客户简称 · 色号」。
 * 可用 status 过滤（如仅"待生产"）。
 */
const props = defineProps({
  modelValue: { type: [Number, String, null], default: undefined },
  placeholder: { type: String, default: '选择生产单元（客户+色号）' },
  disabled: Boolean,
  /** 传 status 数组则只保留这些状态的单元，如 [0] 表示仅待生产 */
  status: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:modelValue', 'change']);

const units = ref([]);
const loading = ref(false);

const normalizedOptions = computed(() =>
  units.value
    .filter((u) => !props.status.length || props.status.includes(u.status))
    .map((u) => ({ label: u.label, value: u.id, raw: u }))
);

async function load() {
  loading.value = true;
  try {
    units.value = await customerColorApi.selector();
  } finally {
    loading.value = false;
  }
}

function onChange(v) {
  emit('update:modelValue', v);
  emit('change', v, units.value.find((u) => u.id === v) || null);
}

/** 供父级在新建单元后刷新列表 */
defineExpose({ refresh: load });

onMounted(load);
watch(() => props.status, () => {}, { deep: true });
</script>
