<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">色号管理</h2>
        <p class="xl-page__subtitle">色号全局共用 · 支持色号卡批量导入（按 code 幂等 upsert）</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" @click="importVisible = true">
          <template #icon><Upload /></template>
          批量导入
        </XxlButton>
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          新增色号
        </XxlButton>
      </div>
    </div>

    <XxlPanel flush>
      <div class="toolbar">
        <XxlSearchBar v-model="query" :fields="searchFields" :loading="loading" @search="onSearch" @reset="onSearch" />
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
        empty-text="暂无色号，可新增或批量导入"
        :action-width="auth.canWrite ? 130 : 0"
      >
        <template #code="{ row }">
          <span class="mono-code">{{ row.code }}</span>
        </template>
        <template #unit_count="{ row }">
          <XxlTag
            v-if="row.unit_count"
            :content="`${row.unit_count} 个单元`"
            type="info"
          />
          <span v-else class="muted">未使用</span>
        </template>
        <template #actions="{ row }">
          <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
          <XxlButton size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <!-- 新增/编辑 -->
    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑色号' : '新增色号'"
      :loading="saving"
      @confirm="save"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px">
        <XxlFormItem label="色号" prop="code" required>
          <XxlInput v-model="form.code" placeholder="如 23-0418" />
        </XxlFormItem>
        <XxlFormItem label="色名" prop="name">
          <XxlInput v-model="form.name" placeholder="如 米白" />
        </XxlFormItem>
        <XxlFormItem label="色系" prop="category">
          <XxlSelect v-model="form.category" :options="categoryOptions" allow-create filterable placeholder="选择或输入色系" />
        </XxlFormItem>
        <XxlFormItem label="备注" prop="remark">
          <XxlInput v-model="form.remark" />
        </XxlFormItem>
      </el-form>
    </XxlModal>

    <!-- 批量导入 -->
    <XxlModal v-model="importVisible" title="色号卡批量导入" width="720px" :loading="importing" @confirm="doImport">
      <el-alert
        v-if="!parsed.rows.length"
        type="info"
        :closable="false"
        show-icon
        title="支持 Excel（.xlsx/.xls）与 CSV/TXT。表头默认识别「色号 / 色名 / 色系」，未识别时按第一列为色号。已存在的色号会被更新而非重复新建。"
        class="mb"
      />

      <template v-if="!parsed.rows.length">
        <XxlUpload text="点击或拖拽色号卡文件（Excel / CSV）" hint="支持 .xlsx / .xls / .csv / .txt" @file="onFile" />
        <div class="tpl-row">
          <XxlButton size="small" text type="primary" @click="downloadTemplate">下载 Excel 模板</XxlButton>
        </div>
        <XxlDivider label="或直接粘贴" />
        <el-input
          v-model="importText"
          type="textarea"
          :rows="6"
          placeholder="色号,色名,色系&#10;23-0418,米白,浅色系&#10;23-0419,雾蓝,冷色系"
        />
        <div class="tpl-row">
          <XxlButton size="small" text type="primary" :disabled="!importText.trim()" @click="parseText">
            解析粘贴内容
          </XxlButton>
        </div>
      </template>

      <!-- 解析预览：导入前必须让用户确认，避免脏数据入库 -->
      <template v-else>
        <div class="preview-bar">
          <span class="preview-bar__info">
            已解析 <b>{{ parsed.rows.length }}</b> 条
            <span v-if="parsed.source === 'excel'">（工作表「{{ parsed.sheetName }}」）</span>
            <span v-if="parsed.fileName">· {{ parsed.fileName }}</span>
          </span>
          <XxlTag
            :content="parsed.headerFound ? '已识别表头' : '未识别表头，按第一列为色号'"
            :type="parsed.headerFound ? 'success' : 'warning'"
          />
          <XxlButton size="small" text @click="resetImport">重新选择</XxlButton>
        </div>

        <XxlDataTable
          :columns="previewColumns"
          :data="parsed.rows.slice(0, 50)"
          :pagination="false"
          :max-height="300"
          empty-text="未解析到有效数据（请检查是否包含「色号」列）"
        />
        <p v-if="parsed.rows.length > 50" class="preview-more">
          仅预览前 50 条，实际将导入全部 {{ parsed.rows.length }} 条
        </p>

        <div v-if="importResult" class="import-result">
          <p>
            新增 <b>{{ importResult.created }}</b> · 更新 <b>{{ importResult.updated }}</b>
            · 跳过 <b>{{ importResult.skipped }}</b> · 失败 <b>{{ importResult.failed }}</b>
          </p>
          <p v-for="(e, i) in (importResult.errors || []).slice(0, 5)" :key="i" class="import-result__err">
            第 {{ e.row }} 行「{{ e.code }}」：{{ e.message }}
          </p>
        </div>
      </template>
    </XxlModal>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus, Upload } from '@element-plus/icons-vue';
import {
  XxlPanel, XxlButton, XxlSearchBar, XxlDataTable, XxlTag, XxlModal,
  XxlFormItem, XxlInput, XxlSelect, XxlUpload, XxlDivider,
} from '@/components/index.js';
import { colorCodeApi } from '@composite-fabric/api';
import { parseColorCardFile, parseDelimitedText, buildTemplateBlob } from '@/utils/colorCardParser.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const categories = ref([]);

const query = reactive({ page: 1, pageSize: 20, keyword: '', category: undefined });
const searchFields = computed(() => [
  { key: 'keyword', label: '关键字', placeholder: '色号 / 色名' },
  {
    key: 'category', type: 'select', label: '色系', width: '160px',
    options: categories.value.map((c) => ({ label: c, value: c })),
  },
]);

const columns = [
  { prop: 'code', label: '色号', width: 140 },
  { prop: 'name', label: '色名', minWidth: 140 },
  { prop: 'category', label: '色系', width: 120 },
  { prop: 'unit_count', label: '引用', width: 110 },
  { prop: 'remark', label: '备注', minWidth: 120 },
];

const modal = reactive({ visible: false, id: null });
const formRef = ref(null);
const form = reactive({ code: '', name: '', category: '', remark: '' });
const rules = { code: [{ required: true, message: '请输入色号', trigger: 'blur' }] };

const categoryOptions = computed(() => categories.value.map((c) => ({ label: c, value: c })));

const importVisible = ref(false);
const importing = ref(false);
const importText = ref('');
const importResult = ref(null);
/** 解析结果（导入前预览） */
const parsed = reactive({ rows: [], headerFound: false, source: '', sheetName: '', fileName: '' });

const previewColumns = [
  { prop: 'code', label: '色号', width: 160 },
  { prop: 'name', label: '色名', minWidth: 140 },
  { prop: 'category', label: '色系', width: 140 },
];

async function load() {
  loading.value = true;
  try {
    const res = await colorCodeApi.list(query);
    list.value = res.list;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadCategories() {
  categories.value = await colorCodeApi.categories();
}

function onSearch(payload) {
  if (payload) { query.keyword = payload.keyword; query.category = payload.category; }
  query.page = 1;
  load();
}

function openCreate() {
  modal.id = null;
  Object.assign(form, { code: '', name: '', category: '', remark: '' });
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
    if (modal.id) await colorCodeApi.update(modal.id, form);
    else await colorCodeApi.create(form);
    ElMessage.success('保存成功');
    modal.visible = false;
    load();
    loadCategories();
  } finally {
    saving.value = false;
  }
}

async function remove(row) {
  await colorCodeApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

/** 上传文件 → 前端解析（Excel 走 SheetJS）→ 预览 */
async function onFile(file) {
  try {
    const res = await parseColorCardFile(file);
    Object.assign(parsed, res, { fileName: file.name });
    importResult.value = null;
    if (!parsed.rows.length) ElMessage.warning('未解析到有效数据，请检查文件是否包含「色号」列');
  } catch (e) {
    ElMessage.error(`文件解析失败：${e.message || '格式不支持'}`);
  }
}

/** 解析粘贴文本 */
function parseText() {
  const res = parseDelimitedText(importText.value);
  Object.assign(parsed, res, { fileName: '' });
  importResult.value = null;
  if (!parsed.rows.length) ElMessage.warning('未解析到有效数据，请检查内容格式');
}

function resetImport() {
  Object.assign(parsed, { rows: [], headerFound: false, source: '', sheetName: '', fileName: '' });
  importText.value = '';
  importResult.value = null;
}

/** 下载 Excel 模板 */
function downloadTemplate() {
  const url = URL.createObjectURL(buildTemplateBlob());
  const a = document.createElement('a');
  a.href = url;
  a.download = '色号卡导入模板.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

async function doImport() {
  if (!parsed.rows.length) {
    // 未解析时尝试把粘贴内容当作输入
    if (importText.value.trim()) parseText();
    if (!parsed.rows.length) { ElMessage.warning('请先选择文件或粘贴内容'); return; }
  }
  importing.value = true;
  try {
    importResult.value = await colorCodeApi.import({
      rows: parsed.rows,
      sourceFile: parsed.fileName || undefined,
    });
    ElMessage.success(`导入完成：新增 ${importResult.value.created}，更新 ${importResult.value.updated}`);
    // 保留结果展示供核对，用户关闭弹窗时再重置
    load();
    loadCategories();
  } finally {
    importing.value = false;
  }
}

/** 关闭弹窗时清理状态（避免下次打开看到旧数据） */
watch(importVisible, (v) => { if (!v) resetImport(); });

onMounted(() => { load(); loadCategories(); });
</script>

<style scoped>
.toolbar { padding: var(--xl-space-4) var(--xl-space-5); border-bottom: 1px solid var(--xl-color-border); }
.mono-code { font-family: var(--xl-font-mono); font-weight: var(--xl-font-weight-medium); }
.muted { color: var(--xl-color-text-disabled); font-size: var(--xl-font-size-xs); }
.mb { margin-bottom: var(--xl-space-3); }
.tpl-row { margin-top: var(--xl-space-2); display: flex; justify-content: flex-end; }
.preview-bar { display: flex; align-items: center; gap: var(--xl-space-3); margin-bottom: var(--xl-space-3); flex-wrap: wrap; }
.preview-bar__info { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-regular); }
.preview-bar__info b { font-family: var(--xl-font-mono); color: var(--xl-color-primary-600); }
.preview-more { margin: var(--xl-space-2) 0 0; font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.import-result { margin-top: var(--xl-space-3); font-size: var(--xl-font-size-sm); color: var(--xl-color-text-regular); }
.import-result b { font-family: var(--xl-font-mono); color: var(--xl-color-primary-600); }
.import-result__err { margin: 2px 0 0; font-size: var(--xl-font-size-xs); color: var(--xl-color-danger); }
</style>
