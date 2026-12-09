<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">客户管理</h2>
        <p class="xl-page__subtitle">客户档案 · 一客户可与多个色号组合成生产单元</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          新增客户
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
        empty-text="暂无客户，点击右上角新增"
        :action-width="auth.canWrite ? 160 : 0"
      >
        <template #name="{ row }">
          <span class="strong">{{ row.name }}</span>
          <span class="muted">（{{ row.short_name || '—' }}）</span>
        </template>
        <template #status="{ row }">
          <XxlTag :content="row.status === 1 ? '启用' : '停用'" :type="row.status === 1 ? 'success' : 'info'" />
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
          <XxlButton
            v-if="row.status === 1"
            size="small"
            text
            type="warning"
            @click="disable(row)"
          >停用</XxlButton>
          <XxlButton v-else size="small" text type="danger" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑客户' : '新增客户'"
      :loading="saving"
      @confirm="save"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px">
        <XxlFormItem label="客户编码" prop="code" required>
          <XxlInput v-model="form.code" placeholder="如 C001" />
        </XxlFormItem>
        <XxlFormItem label="客户名称" prop="name" required>
          <XxlInput v-model="form.name" placeholder="客户全称" />
        </XxlFormItem>
        <XxlFormItem label="客户简称" prop="short_name">
          <XxlInput v-model="form.short_name" placeholder="用于生产单元展示" />
        </XxlFormItem>
        <XxlFormItem label="联系人" prop="contact">
          <XxlInput v-model="form.contact" />
        </XxlFormItem>
        <XxlFormItem label="联系电话" prop="phone">
          <XxlInput v-model="form.phone" />
        </XxlFormItem>
        <XxlFormItem label="备注" prop="remark">
          <XxlInput v-model="form.remark" />
        </XxlFormItem>
      </el-form>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal, XxlFormItem, XxlInput,
} from '@/components/index.js';
import { customerApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined });
const searchFields = [
  { key: 'keyword', label: '关键字', placeholder: '客户编码 / 名称' },
  {
    key: 'status', type: 'select', label: '状态', width: '140px',
    options: [{ label: '启用', value: 1 }, { label: '停用', value: 0 }],
  },
];

const columns = [
  { prop: 'code', label: '客户编码', width: 120 },
  { prop: 'name', label: '客户名称', minWidth: 200 },
  { prop: 'contact', label: '联系人', width: 100 },
  { prop: 'phone', label: '联系电话', width: 140 },
  { prop: 'status', label: '状态', width: 90, tag: true },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const modal = reactive({ visible: false, id: null });
const formRef = ref(null);
const form = reactive({ code: '', name: '', short_name: '', contact: '', phone: '', remark: '' });
const rules = {
  code: [{ required: true, message: '请输入客户编码', trigger: 'blur' }],
  name: [{ required: true, message: '请输入客户名称', trigger: 'blur' }],
};

async function load() {
  loading.value = true;
  try {
    const res = await customerApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.status = payload.status; }
  query.page = 1;
  load();
}

function openCreate() {
  modal.id = null;
  Object.assign(form, { code: '', name: '', short_name: '', contact: '', phone: '', remark: '' });
  modal.visible = true;
  formRef.value?.clearValidate();
}

function openEdit(row) {
  modal.id = row.id;
  Object.assign(form, row);
  modal.visible = true;
}

async function save() {
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    if (modal.id) await customerApi.update(modal.id, form);
    else await customerApi.create(form);
    ElMessage.success('保存成功');
    modal.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function disable(row) {
  await customerApi.disable(row.id);
  ElMessage.success('已停用');
  load();
}

async function remove(row) {
  await customerApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(load);
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.strong { font-weight: var(--xl-font-weight-medium); }
.muted { color: var(--xl-color-text-secondary); font-size: var(--xl-font-size-sm); }
</style>
