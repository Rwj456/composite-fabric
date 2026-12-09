<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">成品细码单</h2>
        <p class="xl-page__subtitle">卷号级录入校核 · 自动查错 · 按发货客户区分 · 导出定稿版</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" :loading="creating" @click="createSheet">
          <template #icon><Plus /></template>
          新建细码单
        </XxlButton>
      </div>
    </div>

    <XxlPanel flush>
      <div class="toolbar">
        <XxlSearchBar
          v-model="query"
          :fields="searchFields"
          :loading="loading"
          @search="onSearch"
          @reset="onSearch"
        />
      </div>

      <XxlDataTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :pagination="true"
        :total="total"
        v-model:page="query.page"
        v-model:page-size="query.pageSize"
        @page-change="load"
        @update:page-size="load"
        empty-text="暂无细码单，点击右上角新建"
        :action-width="auth.canWrite ? 200 : 0"
      >
        <template #title="{ row }">
          <span class="strong link" @click="openEdit(row)">{{ row.title }}</span>
        </template>
        <template #sheetDate="{ row }">
          <span class="xl-mono">{{ row.sheetDate }}</span>
        </template>
        <template #sectionCount="{ row }">
          <span class="xl-mono">{{ row.sectionCount }}</span>
        </template>
        <template #rollCount="{ row }">
          <span class="xl-mono">{{ row.rollCount }}</span>
        </template>
        <template #totalMeters="{ row }">
          <span class="xl-mono">{{ row.totalMeters.toFixed(1) }}</span>
        </template>
        <template #totalKg="{ row }">
          <span class="xl-mono">{{ row.totalKg.toFixed(1) }}</span>
        </template>
        <template #customers="{ row }">
          <template v-if="row.shipGroups && row.shipGroups.length">
            <XxlTag
              v-for="g in row.shipGroups.slice(0, 3)"
              :key="g.id"
              :content="g.customerShortName || g.customerName || '未指定'"
              :type="g.customerId ? 'primary' : 'info'"
              class="mr"
            />
            <span v-if="row.shipGroups.length > 3" class="muted">+{{ row.shipGroups.length - 3 }}</span>
          </template>
          <span v-else class="muted">—</span>
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
          <XxlButton v-if="auth.canWrite" size="small" text type="primary" :loading="copyingId === row.id" @click="copySheet(row)">复制</XxlButton>
          <XxlButton
            v-if="auth.isAdmin"
            size="small"
            text
            type="danger"
            :disabled="!auth.isAdmin"
            @click="remove(row)"
          >删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag,
} from '@/components/index.js';
import { finishedSheetApi } from '@composite-fabric/api';
import { customerApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const router = useRouter();
const auth = useAuthStore();
const loading = ref(false);
const creating = ref(false);
const copyingId = ref(null);
const list = ref([]);
const total = ref(0);
const customerOptions = ref([]);

const query = reactive({ page: 1, pageSize: 20, keyword: '', dateRange: [], customerId: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '单据标题' },
  { key: 'dateRange', type: 'daterange', label: '单据日期' },
  {
    key: 'customerId', type: 'select', label: '收货客户', width: '180px',
    options: customerOptions, placeholder: '全部（含未指定）',
  },
];

const columns = [
  { prop: 'title', label: '标题', minWidth: 200 },
  { prop: 'sheetDate', label: '日期', width: 110 },
  { prop: 'sectionCount', label: '栏段', width: 70 },
  { prop: 'rollCount', label: '卷数', width: 80 },
  { prop: 'totalMeters', label: '米数合计(M)', width: 120 },
  { prop: 'totalKg', label: '公斤合计(KG)', width: 120 },
  { prop: 'customers', label: '发货客户', minWidth: 180 },
];

function buildParams() {
  const p = { page: query.page, pageSize: query.pageSize, keyword: query.keyword || undefined };
  if (query.dateRange && query.dateRange.length === 2) {
    p.dateFrom = query.dateRange[0];
    p.dateTo = query.dateRange[1];
  }
  if (query.customerId) p.customerId = query.customerId;
  return p;
}

async function load() {
  loading.value = true;
  try {
    const res = await finishedSheetApi.list(buildParams());
    list.value = res.list || [];
    total.value = res.total || 0;
  } finally {
    loading.value = false;
  }
}

function onSearch(payload) {
  if (payload) {
    query.keyword = payload.keyword;
    query.dateRange = payload.dateRange || [];
    query.customerId = payload.customerId;
  }
  query.page = 1;
  load();
}

/** 新建：落库一张空单（单头+默认栏段）后直接进编辑器，编辑器统一 PUT 覆盖保存 */
async function createSheet() {
  creating.value = true;
  try {
    const today = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const sheetDate = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
    const created = await finishedSheetApi.create({
      title: `细码单 ${sheetDate}`,
      sheetDate,
      density: 1.02,
      note: '',
      shipGroups: [],
      sections: [{ name: '未命名', sectionDate: sheetDate, rolls: [] }],
    });
    router.push({ name: 'finished-sheet-edit', params: { id: created.id } });
  } finally {
    creating.value = false;
  }
}

function openEdit(row) {
  router.push({ name: 'finished-sheet-edit', params: { id: row.id } });
}

async function copySheet(row) {
  copyingId.value = row.id;
  try {
    const created = await finishedSheetApi.copy(row.id);
    ElMessage.success(`已复制为「${created.title}」`);
    router.push({ name: 'finished-sheet-edit', params: { id: created.id } });
  } finally {
    copyingId.value = null;
  }
}

async function remove(row) {
  await finishedSheetApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(async () => {
  load();
  try {
    const opts = await customerApi.options();
    customerOptions.value = (opts || []).map((c) => ({
      label: c.short_name || c.name,
      value: c.id,
    }));
  } catch { /* 客户选项加载失败不阻塞列表 */ }
});
</script>

<style scoped>
.toolbar { padding: 12px 16px 0; }
.strong { font-weight: var(--xl-font-weight-medium); }
.link { cursor: pointer; color: var(--xl-color-primary); }
.link:hover { text-decoration: underline; }
.muted { color: var(--xl-color-text-secondary); font-size: var(--xl-font-size-sm); }
.mr { margin-right: 6px; }
</style>
