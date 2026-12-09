<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="客户管理"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <!-- 搜索 -->
      <van-search
        v-model="keyword"
        placeholder="搜索客户名称/编码"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <!-- 列表 -->
      <div v-if="loading && list.length === 0" class="m-empty">
        <van-loading type="spinner" /> 加载中...
      </div>
      <div v-else-if="list.length === 0" class="m-empty">暂无客户数据</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.name"
          :label="`${item.code} · ${item.short_name || '—'}`"
          class="customer-cell"
          @click="openEdit(item)"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag :type="item.status === 1 ? 'success' : 'default'" plain>
                {{ item.status === 1 ? '启用' : '禁用' }}
              </van-tag>
              <template v-if="auth.canWrite">
                <van-tag
                  v-if="item.status === 1"
                  type="warning"
                  plain
                  @click="disable(item)"
                >停用</van-tag>
                <van-tag
                  v-else-if="auth.isAdmin"
                  type="danger"
                  plain
                  @click="remove(item)"
                >删除</van-tag>
              </template>
            </div>
          </template>
        </van-cell>

        <!-- 分页 -->
        <div v-if="total > pageSize" class="m-load-more" @click="loadMore">
          <span v-if="loadingMore"><van-loading type="spinner" /> 加载中...</span>
          <span v-else>加载更多（{{ list.length }}/{{ total }}）</span>
        </div>
      </div>
    </div>

    <!-- 新增/编辑弹窗 -->
    <MFormPopup
      v-model:visible="popup.visible"
      :title="popup.id ? '编辑客户' : '新增客户'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field v-model="form.code" label="客户编码" placeholder="如 C001" required />
        <van-field v-model="form.name" label="客户名称" placeholder="客户全称" required />
        <van-field v-model="form.short_name" label="客户简称" placeholder="用于生产单元展示" />
        <van-field v-model="form.contact" label="联系人" placeholder="选填" />
        <van-field v-model="form.phone" label="联系电话" placeholder="选填" />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
    </MFormPopup>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { showToast } from 'vant';
import { customerApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => customerApi.list(params));
const saving = ref(false);

const popup = reactive({ visible: false, id: null });
const form = reactive({ code: '', name: '', short_name: '', contact: '', phone: '', remark: '' });

function resetForm() {
  Object.assign(form, { code: '', name: '', short_name: '', contact: '', phone: '', remark: '' });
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
    short_name: item.short_name || '',
    contact: item.contact || '',
    phone: item.phone || '',
    remark: item.remark || '',
  });
  popup.visible = true;
}

async function save() {
  if (!form.code || !form.name) {
    showToast('请填写客户编码和名称');
    return;
  }
  saving.value = true;
  try {
    if (popup.id) await customerApi.update(popup.id, { ...form });
    else await customerApi.create({ ...form });
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function disable(item) {
  if (!await confirmAction({ title: '确认停用', message: `确定停用「${item.name}」？` })) return;
  try {
    await customerApi.disable(item.id);
    showToast({ type: 'success', message: '已停用' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认删除', message: `确定删除「${item.name}」？此操作不可恢复。` })) return;
  try {
    await customerApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.customer-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
</style>