<template>
  <div class="xxl-stat" :class="[`is-${tone}`, { 'is-clickable': clickable }]" @click="clickable && $emit('click')">
    <div class="xxl-stat__head">
      <span class="xxl-stat__title">{{ title }}</span>
      <slot name="extra" />
    </div>

    <div class="xxl-stat__value">
      <span class="xxl-stat__num">{{ displayValue }}</span>
      <span v-if="unit" class="xxl-stat__unit">{{ unit }}</span>
    </div>

    <div v-if="sub || $slots.footer" class="xxl-stat__foot">
      <slot name="footer">
        <span class="xxl-stat__sub" :class="subClass">{{ sub }}</span>
      </slot>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { fmtWeight, fmtMoney, fmtInt, fmtPercent } from '@/utils/format.js';

/**
 * XxlStatCard · L2 统计卡片
 * 只承载标签、数字与补充说明；tone/icon 参数保留兼容调用方，不再渲染装饰。
 * level（good/warn/bad）给数值加损耗语义色（用于损耗率卡）。
 */
const props = defineProps({
  title: { type: String, required: true },
  value: { type: [Number, String], default: null },
  unit: { type: String, default: '' },
  kind: { type: String, default: 'int' },        // int | weight | money | percent | raw
  /** 兼容保留：不再影响外观 */
  tone: { type: String, default: 'default' },
  /** 损耗分档：good | warn | bad —— 着色数值 */
  level: { type: String, default: '' },
  sub: { type: String, default: '' },
  /** 兼容保留：不再渲染图标 */
  icon: { type: String, default: '' },
  clickable: Boolean,
});
defineEmits(['click']);

const displayValue = computed(() => {
  const v = props.value;
  if (v === null || v === undefined || v === '') return '—';
  switch (props.kind) {
    case 'weight': return fmtWeight(v);
    case 'money': return fmtMoney(v);
    case 'percent': return fmtPercent(v);
    case 'raw': return String(v);
    default: return fmtInt(v);
  }
});

const subClass = computed(() => (props.level && props.level !== 'none' ? `xl-loss-${props.level}` : ''));
</script>

<style scoped>
.xxl-stat {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--card-radius);
  box-shadow: var(--card-shadow);
  padding: var(--space-4) var(--space-5);
  display: flex; flex-direction: column; gap: var(--space-2);
}
.xxl-stat.is-clickable { cursor: pointer; }
.xxl-stat.is-clickable:hover { background: var(--color-surface-hover); }

.xxl-stat__head { display: flex; align-items: center; justify-content: space-between; }
.xxl-stat__title { font-size: var(--font-size-sm); color: var(--color-text-secondary); }

.xxl-stat__value { display: flex; align-items: baseline; gap: var(--space-1); }
.xxl-stat__num {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-tight);
  color: var(--color-text);
}
.xxl-stat__unit { font-size: var(--font-size-sm); color: var(--color-text-secondary); }

.xxl-stat__foot { font-size: var(--font-size-xs); }
.xxl-stat__sub { color: var(--color-text-secondary); }
</style>
