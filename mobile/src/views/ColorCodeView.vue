<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="色号管理"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索色号/名称"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无色号数据</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.code"
          :label="item.name || '—'"
          class="color-cell"
          @click="openEdit(item)"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag v-if="item.category" type="primary" plain>{{ item.category }}</van-tag>
              <van-tag :type="item.status === 1 ? 'success' : 'default'" plain>
                {{ item.status === 1 ? '启用' : '禁用' }}
              </van-tag>
              <van-tag v-if="auth.isAdmin" type="danger" plain @click="remove(item)">删除</van-tag>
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
      :title="popup.id ? '编辑色号' : '新增色号'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field v-model="form.code" label="色号" placeholder="如 CC-001" required />
        <van-field v-model="form.name" label="色名" placeholder="选填" />
        <van-field
          v-model="categoryLabel"
          is-link
          readonly
          label="色系"
          placeholder="选择色系（选填）"
          @click="showCategoryPicker = true"
        />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
    </MFormPopup>

    <!-- 色系选择器 -->
    <van-popup v-model:show="showCategoryPicker" position="bottom" round>
      <van-picker
        :columns="categoryColumns"
        @confirm="onCategoryConfirm"
        @cancel="showCategoryPicker = false"
        @click-cancel="showCategoryPicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { colorCodeApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => colorCodeApi.list(params));
const saving = ref(false);

const popup = reactive({ visible: false, id: null });
const form = reactive({ code: '', name: '', category: '', remark: '' });

// 色系下拉（从已有色号收集）
const categories = ref([]);
const showCategoryPicker = ref(false);
const categoryColumns = computed(() => [
  { text: '无', value: '' },
  ...categories.value.map((c) => ({ text: c, value: c })),
]);
const categoryLabel = computed(() => form.category || '无');

function onCategoryConfirm({ selectedOptions }) {
  form.category = selectedOptions[0]?.value ?? '';
  showCategoryPicker.value = false;
}

function resetForm() {
  Object.assign(form, { code: '', name: '', category: '', remark: '' });
}

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    code: item.code || '',
    name: item.name || '',
    category: item.category || '',
    remark: item.remark || '',
  });
  popup.visible = true;
}

async function save() {
  if (!form.code) {
    showToast('请填写色号');
    return;
  }
  saving.value = true;
  try {
    const payload = {
      code: form.code,
      name: form.name || null,
      category: form.category || null,
      remark: form.remark || null,
    };
    if (popup.id) await colorCodeApi.update(popup.id, payload);
    else await colorCodeApi.create(payload);
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(1);
    loadCategories();
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认删除', message: `确定删除色号「${item.code}」？此操作不可恢复。` })) return;
  try {
    await colorCodeApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function loadCategories() {
  try { categories.value = await colorCodeApi.categories() || []; }
  catch { /* 色系加载失败不阻断 */ }
}

onMounted(() => { loadCategories(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.color-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
</style>