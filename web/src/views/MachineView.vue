<template>
  <div class="xl-page">
    <div class="xl-page__header">
      <div>
        <h2 class="xl-page__title">机台管理</h2>
        <p class="xl-page__subtitle">白胚来源机台字典 · 列表直接汇总各机台的批次数/匹数/重量/金额，用于对比产出</p>
      </div>
      <div class="xl-page__actions">
        <XxlButton v-if="auth.canWrite" type="primary" @click="openCreate">
          <template #icon><Plus /></template>
          新增机台
        </XxlButton>
      </div>
    </div>

    <XxlPanel flush>
      <XxlDataTable
        :columns="columns"
        :data="list"
        :loading="loading"
        :pagination="false"
        empty-text="暂无机台，点击右上角新增"
        :action-width="auth.canWrite ? 160 : 0"
      >
        <template #name="{ row }">
          <span class="strong">{{ row.name }}</span>
          <XxlTag v-if="row.unassigned" content="未指定" type="info" class="ml" />
        </template>
        <template #batch_count="{ row }">
          <span class="xl-mono">{{ row.batch_count }}</span>
        </template>
        <template #total_rolls="{ row }">
          <span class="xl-mono">{{ row.total_rolls }}</span>
        </template>
        <template #total_weight="{ row }">
          <span class="xl-mono">{{ fmtWeight(row.total_weight) }}</span>
        </template>
        <template #total_amount="{ row }">
          <span class="xl-mono">{{ fmtMoney(row.total_amount) }}</span>
        </template>
        <template #status="{ row }">
          <XxlTag
            v-if="row.unassigned"
            content="—"
            type="info"
          />
          <XxlTag v-else :content="row.status === 1 ? '启用' : '停用'" :type="row.status === 1 ? 'success' : 'info'" />
        </template>
        <template #actions="{ row }">
          <template v-if="!row.unassigned">
            <XxlButton size="small" text type="primary" @click="openEdit(row)">编辑</XxlButton>
            <XxlButton
              v-if="row.status === 1"
              size="small"
              text
              type="warning"
              @click="disable(row)"
            >停用</XxlButton>
            <XxlButton v-else size="small" text type="danger" :disabled="!auth.isAdmin" @click="remove(row)">删除</XxlButton>
          </template>
          <span v-else class="muted">在白胚入库时为批次补选机台即可归零</span>
        </template>
      </XxlDataTable>
    </XxlPanel>

    <XxlModal
      v-model="modal.visible"
      :title="modal.id ? '编辑机台' : '新增机台'"
      :loading="saving"
      @confirm="save"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="88px">
        <XxlFormItem label="机台名称" prop="name" required hint="如：1#、2#（批次统计按名称展示）">
          <XxlInput v-model="form.name" placeholder="机台名称" />
        </XxlFormItem>
        <XxlFormItem label="排序" prop="sort" hint="数字越小越靠前">
          <XxlNumber v-model="form.sort" kind="int" :precision="0" :min="0" :step="1" />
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
  XxlPanel, XxlButton, XxlDataTable, XxlTag, XxlModal, XxlFormItem, XxlInput, XxlNumber,
} from '@/components/index.js';
import { machineApi } from '@composite-fabric/api';
import { fmtWeight, fmtMoney } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);

const columns = [
  { prop: 'name', label: '机台名称', minWidth: 160 },
  { prop: 'batch_count', label: '批次数', width: 100 },
  { prop: 'total_rolls', label: '匹数', width: 110 },
  { prop: 'total_weight', label: '总重量(kg)', width: 140 },
  { prop: 'total_amount', label: '总金额(元)', width: 150 },
  { prop: 'status', label: '状态', width: 90, tag: true },
  { prop: 'remark', label: '备注', minWidth: 140 },
];

const modal = reactive({ visible: false, id: null });
const formRef = ref(null);
const form = reactive({ name: '', sort: 0, remark: '' });
const rules = {
  name: [{ required: true, message: '请输入机台名称', trigger: 'blur' }],
};

async function load() {
  loading.value = true;
  try {
    list.value = await machineApi.list();
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  modal.id = null;
  Object.assign(form, { name: '', sort: list.value.length + 1, remark: '' });
  modal.visible = true;
  formRef.value?.clearValidate();
}

function openEdit(row) {
  modal.id = row.id;
  Object.assign(form, { name: row.name, sort: row.sort ?? 0, remark: row.remark });
  modal.visible = true;
}

async function save() {
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    if (modal.id) await machineApi.update(modal.id, form);
    else await machineApi.create(form);
    ElMessage.success('保存成功');
    modal.visible = false;
    load();
  } finally {
    saving.value = false;
  }
}

async function disable(row) {
  await machineApi.disable(row.id);
  ElMessage.success('已停用（入库下拉不再出现，统计保留）');
  load();
}

async function remove(row) {
  await machineApi.remove(row.id);
  ElMessage.success('已删除');
  load();
}

onMounted(load);
</script>

<style scoped>
.strong { font-weight: var(--xl-font-weight-medium); }
.muted { color: var(--xl-color-text-secondary); font-size: var(--xl-font-size-sm); }
.ml { margin-left: 6px; }
</style>
