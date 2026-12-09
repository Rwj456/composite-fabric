<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="成品细码单"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="$router.push({ name: 'finished-sheet-new' })" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索单号/客户"
        @search="load(1)"
        @clear="load(1)"
        @blur="load(1)"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无成品细码单</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.sheet_no"
          :label="`${item.customer_name || '—'} · ${item.date || '—'}`"
          is-link
          class="sheet-cell"
          @click="$router.push({ name: 'finished-sheet-edit', params: { id: item.id } })"
        />

        <div v-if="total > pageSize" class="m-load-more" @click="loadMore">
          <span v-if="loadingMore"><van-loading type="spinner" /> 加载中...</span>
          <span v-else>加载更多（{{ list.length }}/{{ total }}）</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { finishedSheetApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();

const keyword = ref('');
const loading = ref(false);
const loadingMore = ref(false);
const list = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;

async function load(p = 1) {
  if (p === 1) loading.value = true;
  else loadingMore.value = true;
  page.value = p;
  try {
    const params = { page: p, pageSize };
    if (keyword.value) params.keyword = keyword.value;
    const data = await finishedSheetApi.list(params);
    if (p === 1) list.value = data.list || [];
    else list.value = [...list.value, ...(data.list || [])];
    total.value = data.total || 0;
  } catch { /* 全局 Toast */ }
  finally { loading.value = false; loadingMore.value = false; }
}

function loadMore() { if (!loadingMore.value) load(page.value + 1); }

onMounted(() => load(1));
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.sheet-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
</style>