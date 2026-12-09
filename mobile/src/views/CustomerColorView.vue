<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="生产单元"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索客户/色号"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无生产单元</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="`${item.customer_name} · ${item.color_code}`"
          :label="item.demand_remark || '—'"
          class="unit-cell"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag :type="statusTag(item.status_label)" plain>{{ item.status_label || '—' }}</van-tag>
              <template v-if="auth.canWrite">
                <van-tag type="primary" plain @click="openEdit(item)">编辑</van-tag>
                <van-tag v-if="auth.isAdmin" type="danger" plain @click="remove(item)">删除</van-tag>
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
      :title="popup.id ? '编辑生产单元' : '新增生产单元'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field
          v-model="customerLabel"
          is-link
          readonly
          label="客户"
          placeholder="选择客户"
          @click="showCustomerPicker = true"
        />
        <van-field
          v-model="colorLabel"
          is-link
          readonly
          label="色号"
          placeholder="选择色号"
          @click="showColorPicker = true"
        />
        <van-field v-model="form.demand_remark" label="需求备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
      <div v-if="!popup.id" class="popup-hint">提示：客户+色号组合唯一，重复会提示已存在</div>
    </MFormPopup>

    <!-- 客户选择器 -->
    <van-popup v-model:show="showCustomerPicker" position="bottom" round>
      <van-picker
        :columns="customerColumns"
        @confirm="onCustomerConfirm"
        @cancel="showCustomerPicker = false"
        @click-cancel="showCustomerPicker = false"
      />
    </van-popup>

    <!-- 色号选择器 -->
    <van-popup v-model:show="showColorPicker" position="bottom" round>
      <van-picker
        :columns="colorColumns"
        @confirm="onColorConfirm"
        @cancel="showColorPicker = false"
        @click-cancel="showColorPicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { customerColorApi, customerApi, colorCodeApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => customerColorApi.list(params));
const saving = ref(false);

const popup = reactive({ visible: false, id: null });
const form = reactive({ customer_id: null, color_code_id: null, demand_remark: '' });

// 客户/色号下拉
const customers = ref([]);
const colors = ref([]);
const showCustomerPicker = ref(false);
const showColorPicker = ref(false);

const customerColumns = computed(() => customers.value.map((c) => ({ text: c.name, value: c.id })));
const colorColumns = computed(() => colors.value.map((c) => ({ text: `${c.code}${c.name ? ' · ' + c.name : ''}`, value: c.id })));
const customerLabel = computed(() => {
  const c = customers.value.find((x) => x.id === form.customer_id);
  return c ? c.name : '';
});
const colorLabel = computed(() => {
  const c = colors.value.find((x) => x.id === form.color_code_id);
  return c ? `${c.code}${c.name ? ' · ' + c.name : ''}` : '';
});

function onCustomerConfirm({ selectedOptions }) {
  form.customer_id = selectedOptions[0]?.value ?? null;
  showCustomerPicker.value = false;
}
function onColorConfirm({ selectedOptions }) {
  form.color_code_id = selectedOptions[0]?.value ?? null;
  showColorPicker.value = false;
}

function statusTag(label) {
  if (!label) return 'default';
  if (label.includes('完成') || label.includes('已')) return 'success';
  if (label.includes('中') || label.includes('进行')) return 'warning';
  return 'default';
}

function openCreate() {
  popup.id = null;
  Object.assign(form, { customer_id: null, color_code_id: null, demand_remark: '' });
  popup.visible = true;
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    customer_id: item.customer_id ?? null,
    color_code_id: item.color_code_id ?? null,
    demand_remark: item.demand_remark || '',
  });
  popup.visible = true;
}

async function save() {
  if (popup.id) {
    // 编辑：仅可改备注与状态
    saving.value = true;
    try {
      await customerColorApi.update(popup.id, { demand_remark: form.demand_remark || null });
      showToast({ type: 'success', message: '保存成功' });
      popup.visible = false;
      load(page.value);
    } catch { /* 全局 Toast */ }
    finally { saving.value = false; }
    return;
  }
  // 新增：客户+色号必填
  if (!form.customer_id || !form.color_code_id) {
    showToast('请选择客户和色号');
    return;
  }
  saving.value = true;
  try {
    await customerColorApi.create({
      customer_id: form.customer_id,
      color_code_id: form.color_code_id,
      demand_remark: form.demand_remark || null,
    });
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认删除', message: `确定删除「${item.customer_name} · ${item.color_code}」？此操作不可恢复。` })) return;
  try {
    await customerColorApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function loadOptions() {
  try {
    const [cs, cos] = await Promise.all([customerApi.options(), colorCodeApi.options()]);
    customers.value = cs || [];
    colors.value = cos || [];
  } catch { /* 下拉加载失败不阻断 */ }
}

onMounted(() => { loadOptions(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.unit-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
.popup-hint { margin-top: 12px; font-size: var(--fs-xs); color: var(--m-text-tertiary); padding: 0 4px; }
</style>