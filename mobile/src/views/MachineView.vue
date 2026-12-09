<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="机台管理"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <div v-if="loading" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无机台数据</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.name"
          :label="item.unassigned ? '未指定机台' : `排序 ${item.sort}`"
          class="machine-cell"
          @click="!item.unassigned && openEdit(item)"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag :type="item.status === 1 ? 'success' : 'default'" plain>
                {{ item.status === 1 ? '启用' : '禁用' }}
              </van-tag>
              <template v-if="auth.canWrite && !item.unassigned">
                <van-tag v-if="item.status === 1" type="warning" plain @click="disable(item)">停用</van-tag>
                <van-tag v-else-if="auth.isAdmin" type="danger" plain @click="remove(item)">删除</van-tag>
              </template>
            </div>
          </template>
        </van-cell>

        <!-- 统计信息 -->
        <div class="machine-stats">
          <div class="machine-stat">
            <span class="machine-stat__value">{{ fmtNum(totalBatch) }}</span>
            <span class="machine-stat__label">批次</span>
          </div>
          <div class="machine-stat">
            <span class="machine-stat__value">{{ fmtNum(totalRolls) }}</span>
            <span class="machine-stat__label">匹数</span>
          </div>
          <div class="machine-stat">
            <span class="machine-stat__value">{{ fmtWeight(totalWeight) }}</span>
            <span class="machine-stat__label">重量(kg)</span>
          </div>
          <div class="machine-stat">
            <span class="machine-stat__value">{{ fmtNum(totalAmount, 2) }}</span>
            <span class="machine-stat__label">金额(元)</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 新增/编辑弹窗 -->
    <MFormPopup
      v-model:visible="popup.visible"
      :title="popup.id ? '编辑机台' : '新增机台'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field v-model="form.name" label="机台名称" placeholder="如 1号机" required />
        <van-field v-model="form.sort" label="排序" type="digit" placeholder="数字越小越靠前" />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
    </MFormPopup>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast, showConfirmDialog } from 'vant';
import { machineApi } from '@composite-fabric/api';
import { fmtNum, fmtWeight } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const loading = ref(false);
const saving = ref(false);
const list = ref([]);

const popup = reactive({ visible: false, id: null });
const form = reactive({ name: '', sort: '', remark: '' });

const totalBatch = computed(() => list.value.reduce((a, r) => a + Number(r.batch_count || 0), 0));
const totalRolls = computed(() => list.value.reduce((a, r) => a + Number(r.total_rolls || 0), 0));
const totalWeight = computed(() => list.value.reduce((a, r) => a + Number(r.total_weight || 0), 0));
const totalAmount = computed(() => list.value.reduce((a, r) => a + Number(r.total_amount || 0), 0));

function resetForm() {
  Object.assign(form, { name: '', sort: '', remark: '' });
}

async function load() {
  loading.value = true;
  try { list.value = await machineApi.list() || []; }
  catch { /* 全局 Toast */ }
  finally { loading.value = false; }
}

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    name: item.name || '',
    sort: item.sort != null ? String(item.sort) : '',
    remark: item.remark || '',
  });
  popup.visible = true;
}

async function save() {
  if (!form.name) {
    showToast('请填写机台名称');
    return;
  }
  saving.value = true;
  try {
    const payload = { name: form.name, remark: form.remark || null };
    if (form.sort !== '') payload.sort = Number(form.sort);
    if (popup.id) await machineApi.update(popup.id, payload);
    else await machineApi.create(payload);
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load();
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function disable(item) {
  try {
    await showConfirmDialog({ title: '确认停用', message: `确定停用「${item.name}」？` });
  } catch { return; }
  try {
    await machineApi.disable(item.id);
    showToast({ type: 'success', message: '已停用' });
    load();
  } catch { /* 全局 Toast */ }
}

async function remove(item) {
  try {
    await showConfirmDialog({ title: '确认删除', message: `确定删除「${item.name}」？此操作不可恢复。`, confirmButtonColor: '#ee0a24' });
  } catch { return; }
  try {
    await machineApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load();
  } catch { /* 全局 Toast */ }
}

onMounted(load);
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.machine-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
.machine-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; text-align: center; margin-top: 12px; padding: 12px; background: var(--m-white); border-radius: 8px; }
.machine-stat__value { display: block; font-family: var(--font-mono); font-size: var(--fs-lg); font-weight: 600; }
.machine-stat__label { display: block; font-size: var(--fs-xs); color: var(--m-text-tertiary); margin-top: 2px; }
</style>