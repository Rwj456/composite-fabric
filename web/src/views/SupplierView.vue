<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">供应商管理</h2>
        <p class="xl-page__subtitle">供应商档案 · 按类型区分（白胚/印染/摇粒/扎染/复合…），各业务下拉按类型取用</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="tab === 'suppliers' && auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          新增供应商
        </XxlButton>
        <XxlButton v-if="tab === 'types' && auth.canWrite" type="primary" @click="openTypeCreate">
          <template #icon><Plus /></template>
          新增类型
        </XxlButton>
      </div>
    </div>

    <el-tabs v-model="tab" class="supplier-tabs">
      <!-- 供应商档案 -->
      <el-tab-pane label="供应商档案" name="suppliers">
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
            empty-text="暂无供应商，点击右上角新增"
            :action-width="auth.canWrite ? 160 : 0"
          >
            <template #name="{ row }">
              <span class="strong">{{ row.name }}</span>
            </template>
            <template #type_name="{ row }">
              <XxlTag
                :content="row.type_name || '未分类'"
                :type="row.type_name ? 'primary' : 'info'"
              />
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
      </el-tab-pane>

      <!-- 类型管理 -->
      <el-tab-pane label="类型管理" name="types">
        <XxlPanel flush>
          <div class="type-hint">
            内置业务类型（白胚厂/印染厂/摇粒厂/扎染厂/复合厂）用于各环节供应商下拉过滤，编码不可修改、不可删除；可修改显示名称，也可新增自定义类型。
          </div>
          <XxlDataTable
            :columns="typeColumns"
            :data="typeList"
            :loading="typeLoading"
            :pagination="false"
            empty-text="暂无类型"
            :action-width="auth.canWrite ? 130 : 0"
          >
            <template #name="{ row }">
              <span class="strong">{{ row.name }}</span>
              <XxlTag v-if="isBuiltIn(row)" content="内置" type="info" class="ml" />
            </template>
            <template #status="{ row }">
              <XxlTag :content="row.status === 1 ? '启用' : '停用'" :type="row.status === 1 ? 'success' : 'info'" />
            </template>
            <template #actions="{ row }">
              <XxlButton size="small" text type="primary" @click="openTypeEdit(row)">编辑</XxlButton>
              <XxlButton
                v-if="!isBuiltIn(row)"
                size="small"
                text
                type="danger"
                :disabled="!auth.isAdmin"
                @click="removeType(row)"
              >删除</XxlButton>
            </template>
          </XxlDataTable>
        </XxlPanel>
      </el-tab-pane>
    </el-tabs>

    <!-- 新增/编辑供应商 -->
    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑供应商' : '新增供应商'"
      :loading="saving"
      @confirm="save"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px">
        <XxlFormItem label="供应商名称" prop="name" required>
          <XxlInput v-model="form.name" placeholder="供应商全称" />
        </XxlFormItem>
        <XxlFormItem label="供应商类型" prop="supplierTypeId">
          <XxlSelect
            v-model="form.supplierTypeId"
            :options="typeOptions"
            placeholder="选择类型（默认未分类）"
          />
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

    <!-- 新增/编辑类型 -->
    <XxlModal
      v-model="typeModal.visible"
      :title="typeModal.id ? '编辑类型' : '新增类型'"
      :loading="typeSaving"
      @confirm="saveType"
    >
      <el-form ref="typeFormRef" :model="typeForm" :rules="typeRules" label-width="88px">
        <XxlFormItem label="类型名称" prop="name" required>
          <XxlInput v-model="typeForm.name" placeholder="如：水洗厂" />
        </XxlFormItem>
        <XxlFormItem v-if="typeModal.id" label="类型编码">
          <XxlInput v-model="typeForm.code" disabled />
        </XxlFormItem>
        <XxlFormItem v-else label="类型编码" hint="留空自动生成；业务环节绑定仅支持内置五种编码">
          <XxlInput v-model="typeForm.code" placeholder="留空自动生成（小写字母开头）" />
        </XxlFormItem>
        <XxlFormItem label="排序" prop="sort">
          <XxlNumber v-model="typeForm.sort" kind="int" :precision="0" :min="0" :step="1" />
        </XxlFormItem>
        <XxlFormItem label="备注" prop="remark">
          <XxlInput v-model="typeForm.remark" />
        </XxlFormItem>
      </el-form>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal, XxlFormItem,
  XxlInput, XxlSelect, XxlNumber,
} from '@/components/index.js';
import { supplierApi, supplierTypeApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const tab = ref('suppliers');

/* ---------------- 供应商档案 ---------------- */
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const typeList = ref([]);

const query = reactive({ page: 1, pageSize: 20, keyword: '', status: undefined, typeId: undefined });
const searchFields = computed(() => [
  { key: 'keyword', label: '关键字', placeholder: '供应商名称 / 联系人' },
  {
    key: 'typeId', type: 'select', label: '类型', width: '150px',
    options: typeList.value.map((t) => ({ label: t.name, value: t.id })),
  },
  {
    key: 'status', type: 'select', label: '状态', width: '120px',
    options: [{ label: '启用', value: 1 }, { label: '停用', value: 0 }],
  },
]);

const columns = [
  { prop: 'name', label: '供应商名称', minWidth: 200 },
  { prop: 'type_name', label: '类型', width: 110 },
  { prop: 'contact', label: '联系人', width: 110 },
  { prop: 'phone', label: '联系电话', width: 150 },
  { prop: 'status', label: '状态', width: 90, tag: true },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const modal = reactive({ visible: false, id: null });
const formRef = ref(null);
const form = reactive({ name: '', supplierTypeId: undefined, contact: '', phone: '', remark: '' });
const rules = {
  name: [{ required: true, message: '请输入供应商名称', trigger: 'blur' }],
};

const typeOptions = computed(() => typeList.value
  .filter((t) => t.status === 1)
  .map((t) => ({ label: t.name, value: t.id })));

async function load() {
  loading.value = true;
  try {
    const res = await supplierApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadTypes() {
  const res = await supplierTypeApi.list();
  typeList.value = res.list || [];
}

function onSearch(payload) {
  if (payload) {
    query.keyword = payload.keyword;
    query.status = payload.status;
    query.typeId = payload.typeId;
  }
  query.page = 1;
  load();
}

function openCreate() {
  modal.id = null;
  Object.assign(form, { name: '', supplierTypeId: undefined, contact: '', phone: '', remark: '' });
  modal.visible = true;
  formRef.value?.clearValidate();
}

function openEdit(row) {
  modal.id = row.id;
  Object.assign(form, {
    name: row.name,
    supplierTypeId: row.supplier_type_id ?? undefined,
    contact: row.contact,
    phone: row.phone,
    remark: row.remark,
  });
  modal.visible = true;
}

async function save() {
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    const body = { ...form, supplierTypeId: form.supplierTypeId ?? null };
    if (modal.id) await supplierApi.update(modal.id, body);
    else await supplierApi.create(body);
    ElMessage.success('保存成功');
    modal.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function disable(row) {
  await supplierApi.disable(row.id);
  ElMessage.success('已停用');
  load();
}

async function remove(row) {
  await supplierApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

/* ---------------- 类型管理 ---------------- */
const typeLoading = ref(false);
const typeSaving = ref(false);
const typeModal = reactive({ visible: false, id: null, builtIn: false });
const typeFormRef = ref(null);
const typeForm = reactive({ name: '', code: '', sort: 0, remark: '' });
const typeRules = {
  name: [{ required: true, message: '请输入类型名称', trigger: 'blur' }],
};

const typeColumns = [
  { prop: 'name', label: '类型名称', minWidth: 180 },
  { prop: 'code', label: '编码', width: 140 },
  { prop: 'sort', label: '排序', width: 80, num: true, kind: 'int' },
  { prop: 'status', label: '状态', width: 90, tag: true },
  { prop: 'remark', label: '备注', minWidth: 160 },
];

const BUILT_IN_CODES = ['grey', 'dyeing', 'brushing', 'tiedye', 'composite'];
const isBuiltIn = (row) => BUILT_IN_CODES.includes(row.code);

function openTypeCreate() {
  typeModal.id = null;
  typeModal.builtIn = false;
  Object.assign(typeForm, { name: '', code: '', sort: typeList.value.length + 1, remark: '' });
  typeModal.visible = true;
  typeFormRef.value?.clearValidate();
}

function openTypeEdit(row) {
  typeModal.id = row.id;
  typeModal.builtIn = isBuiltIn(row);
  Object.assign(typeForm, { name: row.name, code: row.code, sort: row.sort, remark: row.remark });
  typeModal.visible = true;
}

async function saveType() {
  const valid = await typeFormRef.value.validate().catch(() => false);
  if (!valid) return;
  typeSaving.value = true;
  try {
    if (typeModal.id) {
      await supplierTypeApi.update(typeModal.id, {
        name: typeForm.name,
        sort: typeForm.sort,
        remark: typeForm.remark || null,
      });
    } else {
      await supplierTypeApi.create({
        name: typeForm.name,
        code: typeForm.code?.trim() || undefined,
        sort: typeForm.sort,
        remark: typeForm.remark || null,
      });
    }
    ElMessage.success('保存成功');
    typeModal.visible = false;
    await loadTypes();
  } finally {
    typeSaving.value = false;
  }
}

async function removeType(row) {
  await supplierTypeApi.remove(row.id);
  ElMessage.success('已删除');
  loadTypes();
}

onMounted(() => { load(); loadTypes(); });
</script>

<style scoped>
.supplier-tabs :deep(.el-tabs__header) { margin-bottom: var(--xl-space-4); }
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.strong { font-weight: var(--xl-font-weight-medium); }
.ml { margin-left: 6px; }
.type-hint {
  padding: var(--xl-space-3) var(--xl-space-5);
  font-size: var(--xl-font-size-sm);
  color: var(--xl-color-text-secondary);
  border-bottom: 1px solid var(--xl-color-border);
}
</style>
