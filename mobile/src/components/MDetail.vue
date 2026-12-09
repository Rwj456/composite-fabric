<template>
  <div class="m-detail">
    <van-cell-group>
      <van-cell
        v-for="field in fields"
        :key="field.key"
        :title="field.label"
      >
        <span class="m-detail__value" :class="field.cls">{{ formatVal(field) }}</span>
      </van-cell>
    </van-cell-group>
  </div>
</template>

<script setup>
const props = defineProps({
  fields: { type: Array, default: () => [] },
  data: { type: Object, default: () => ({}) },
});

function formatVal(field) {
  const val = props.data?.[field.key];
  if (field.fmt && typeof field.fmt === 'function') return field.fmt(val);
  if (val === null || val === undefined || val === '') return '—';
  return val;
}
</script>

<style scoped>
.m-detail__value { font-weight: 500; }
</style>