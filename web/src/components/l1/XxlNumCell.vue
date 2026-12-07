<template>
  <!-- 通用数字单元格：等宽 + 右对齐 + 按 kind 定精度；支持损耗分档着色 -->
  <span
    class="xl-num"
    :class="levelClass"
  >{{ text }}</span>
</template>

<script setup>
import { computed } from 'vue';
import { fmtWeight, fmtMoney, fmtRate, fmtInt, fmtPercent } from '@/utils/format.js';

/**
 * XxlNumCell · L1 数字单元格
 * 设计稿硬性要求：所有重量/金额/比率必须等宽字体 + 右对齐 + 固定小数位。
 * kind: weight(3) | money(2) | rate(4) | percent(2位带%) | int
 * level: good | warn | bad | none —— 传了即按损耗分档着色
 */
const props = defineProps({
  value: { type: [Number, String], default: null },
  kind: { type: String, default: 'weight' },
  level: { type: String, default: '' },
  suffix: { type: String, default: '' },
});

const text = computed(() => {
  let base;
  switch (props.kind) {
    case 'money': base = fmtMoney(props.value); break;
    case 'rate': base = fmtRate(props.value); break;
    case 'percent': base = fmtPercent(props.value); break;
    case 'int': base = fmtInt(props.value); break;
    default: base = fmtWeight(props.value);
  }
  return props.suffix && base !== '—' ? `${base}${props.suffix}` : base;
});

const levelClass = computed(() => (props.level && props.level !== 'none' ? `xl-loss-${props.level}` : ''));
</script>
