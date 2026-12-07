<template>
  <div class="xxl-stat" :class="[`is-${tone}`, { 'is-clickable': clickable }]" @click="clickable && $emit('click')">
    <div class="xxl-stat__head">
      <span class="xxl-stat__title">{{ title }}</span>
      <slot name="extra">
        <XxlIcon v-if="icon" :name="icon" class="xxl-stat__icon" />
      </slot>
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
import XxlIcon from '../l1/XxlIcon.vue';
import { fmtWeight, fmtMoney, fmtInt, fmtPercent } from '@/utils/format.js';

/**
 * XxlStatCard · L2 统计卡片（看板核心）
 * kind 决定数字精度；level（good/warn/bad）给整块卡片加损耗语义色（用于损耗率卡）。
 */
const props = defineProps({
  title: { type: String, required: true },
  value: { type: [Number, String], default: null },
  unit: { type: String, default: '' },
  kind: { type: String, default: 'int' },        // int | weight | money | percent | raw
  /** 卡片强调色：default | primary | success | warning | danger | info */
  tone: { type: String, default: 'default' },
  /** 损耗分档：good | warn | bad —— 着色数值 */
  level: { type: String, default: '' },
  sub: { type: String, default: '' },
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
  background: var(--xl-color-bg-container);
  border: 1px solid var(--xl-color-border);
  border-radius: var(--xl-card-radius);
  box-shadow: var(--xl-card-shadow);
  padding: var(--xl-space-4) var(--xl-space-5);
  display: flex; flex-direction: column; gap: var(--xl-space-2);
  transition: box-shadow var(--xl-duration-fast) var(--xl-easing-standard),
              transform var(--xl-duration-fast) var(--xl-easing-standard);
  border-left: 3px solid transparent;
}
.xxl-stat.is-clickable { cursor: pointer; }
.xxl-stat.is-clickable:hover { box-shadow: var(--xl-shadow-md); transform: translateY(-1px); }

.xxl-stat.is-primary { border-left-color: var(--xl-color-primary-500); }
.xxl-stat.is-success { border-left-color: var(--xl-color-success); }
.xxl-stat.is-warning { border-left-color: var(--xl-color-warning); }
.xxl-stat.is-danger  { border-left-color: var(--xl-color-danger); }
.xxl-stat.is-info    { border-left-color: var(--xl-color-info); }

.xxl-stat__head { display: flex; align-items: center; justify-content: space-between; }
.xxl-stat__title { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.xxl-stat__icon { color: var(--xl-color-text-disabled); }

.xxl-stat__value { display: flex; align-items: baseline; gap: var(--xl-space-1); }
.xxl-stat__num {
  font-family: var(--xl-font-mono);
  font-variant-numeric: tabular-nums;
  font-size: var(--xl-font-size-2xl);
  font-weight: var(--xl-font-weight-semibold);
  line-height: var(--xl-line-height-tight);
  color: var(--xl-color-text-primary);
}
.xxl-stat__unit { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }

.xxl-stat__foot { font-size: var(--xl-font-size-xs); }
.xxl-stat__sub { color: var(--xl-color-text-secondary); }
</style>
