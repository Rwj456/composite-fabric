<template>
  <div class="m-search">
    <van-search
      v-model="keyword"
      placeholder="搜索..."
      @search="$emit('search', keyword)"
      @clear="$emit('search', '')"
      @blur="$emit('search', keyword)"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';

const emit = defineEmits(['search']);
const keyword = ref('');
</script>

<style scoped>
.m-search { padding: 0 0 var(--sp-3); }
</style>