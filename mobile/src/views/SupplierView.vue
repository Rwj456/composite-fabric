<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="供应商管理"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索供应商名称"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无供应商数据</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.name"
          :label="`${item.type_name || '—'} · ${item.type_code || '—'}`"
          class="supplier-cell"
          @click="openEdit(item)"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag :type="item.status === 1 ? 'success' : 'default'" plain>
                {{ item.status === 1 ? '启用' : '禁用' }}
              </van-tag>
              <template v-if="auth.canWrite">
                <van-tag v-if="item.status === 1" type="warning" plain @click="disable(item)">停用</van-tag>
                <van-tag v-else-if="auth.isAdmin" type="danger" plain @click="remove(item)">删除</van-tag>
              </template>
            </div>
          </template>
        </van-cell>

        <div v-if="total > pageSize" class="m-load-more" @click="loadMore">
          <span v-if="loadingMore"><van-loading type="spinner" /> 加载中...</span>
          <span v-else>加载更多（{{ list.length }}/{{ total }}）</span>
        </div>
      </div>
    </div>

    <!-- 新增/编辑弹窗 -->
    <MFormPopup
      v-model:visible="popup.visible"
      :title="popup.id ? '编辑供应商' : '新增供应商'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field v-model="form.name" label="供应商名称" placeholder="供应商全称" required />
        <van-field
          v-model="typeLabel"
          is-link
          readonly
          label="供应商类型"
          placeholder="选择类型（选填）"
          @click="showTypePicker = true"
        />
        <van-field v-model="form.contact" label="联系人" placeholder="选填" />
        <van-field v-model="form.phone" label="联系电话" placeholder="选填" />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
    </MFormPopup>

    <!-- 类型选择器 -->
    <van-popup v-model:show="showTypePicker" position="bottom" round>
      <van-picker
        :columns="typeColumns"
        @confirm="onTypeConfirm"
        @cancel="showTypePicker = false"
        @click-cancel="showTypePicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { supplierApi, supplierTypeApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => supplierApi.list(params));
const saving = ref(false);

const popup = reactive({ visible: false, id: null });
const form = reactive({ name: '', contact: '', phone: '', remark: '', supplier_type_id: null });

// 供应商类型下拉
const types = ref([]);
const showTypePicker = ref(false);
const typeColumns = computed(() => [
  { text: '未分类', value: null },
  ...types.value.map((t) => ({ text: t.name, value: t.id })),
]);
const typeLabel = computed(() => {
  if (!form.supplier_type_id) return '未分类';
  const t = types.value.find((x) => x.id === form.supplier_type_id);
  return t ? t.name : '未分类';
});

function onTypeConfirm({ selectedOptions }) {
  form.supplier_type_id = selectedOptions[0]?.value ?? null;
  showTypePicker.value = false;
}

function resetForm() {
  Object.assign(form, { name: '', contact: '', phone: '', remark: '', supplier_type_id: null });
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
    contact: item.contact || '',
    phone: item.phone || '',
    remark: item.remark || '',
    supplier_type_id: item.supplier_type_id ?? null,
  });
  popup.visible = true;
}

async function save() {
  if (!form.name) {
    showToast('请填写供应商名称');
    return;
  }
  saving.value = true;
  try {
    const payload = { ...form };
    if (payload.supplier_type_id === null) payload.supplier_type_id = null;
    if (popup.id) await supplierApi.update(popup.id, payload);
    else await supplierApi.create(payload);
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function disable(item) {
  if (!await confirmAction({ title: '确认停用', message: `确定停用「${item.name}」？` })) return;
  try {
    await supplierApi.disable(item.id);
    showToast({ type: 'success', message: '已停用' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认删除', message: `确定删除「${item.name}」？此操作不可恢复。` })) return;
  try {
    await supplierApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function loadTypes() {
  try {
    const data = await supplierTypeApi.list({ pageSize: 100 });
    types.value = data.list || [];
  } catch { /* 类型加载失败不阻断 */ }
}

onMounted(() => { loadTypes(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.supplier-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
</style>