<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="白胚分配"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <!-- 底部池概览 -->
      <div class="m-card" style="margin-bottom: 12px;">
        <div class="m-card__title">底部总量池</div>
        <div class="pool-grid">
          <div class="pool-item">
            <span class="pool-item__value">{{ fmtWeight(pool.remainWeight) }}</span>
            <span class="pool-item__label">剩余(kg)</span>
          </div>
          <div class="pool-item">
            <span class="pool-item__value">{{ fmtWeight(pool.allocatedWeight) }}</span>
            <span class="pool-item__label">已分配(kg)</span>
          </div>
          <div class="pool-item">
            <span class="pool-item__value">{{ fmtWeight(pool.totalWeight) }}</span>
            <span class="pool-item__label">总量(kg)</span>
          </div>
        </div>
      </div>

      <van-search
        v-model="keyword"
        placeholder="搜索分配记录"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无分配记录</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="`${item.customer_name || '—'} · ${item.color_code || item.color_name || '—'}`"
          :label="item.batch_no ? `批次: ${item.batch_no}` : '底部池分配'"
          class="alloc-cell"
        >
          <template #right-icon>
            <div class="cell-actions" @click.stop>
              <van-tag :type="item.component === 'bottom' ? 'primary' : 'success'" plain>
                {{ item.component === 'bottom' ? '底部' : '面部' }}
              </van-tag>
              <template v-if="auth.canWrite">
                <van-tag type="primary" plain @click="openEdit(item)">编辑</van-tag>
                <van-tag type="danger" plain @click="remove(item)">撤销</van-tag>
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

    <!-- 分配表单弹窗 -->
    <MFormPopup
      v-model:visible="popup.visible"
      :title="popup.id ? '修改分配' : '底部池分配'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <!-- 编辑态：只改匹数 -->
        <template v-if="popup.id">
          <van-field v-model="form.roll_count" label="分配匹数" type="digit" placeholder="必填" required />
        </template>
        <!-- 新增态：底部池分配 -->
        <template v-else>
          <van-field
            v-model="customerLabel"
            is-link
            readonly
            label="客户"
            placeholder="选择客户"
            @click="showCustomerPicker = true"
          />
          <van-field v-model="form.bottom_color_name" label="底部色名" placeholder="如 灰色（必填）" required />
          <van-field v-model="form.roll_count" label="分配匹数" type="digit" placeholder="必填" required />
          <van-field v-model="form.allocated_weight" label="分配重量(kg)" type="number" placeholder="必填" required />
        </template>
        <van-field v-model="form.operator" label="操作人" placeholder="选填" />
      </van-cell-group>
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
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { allocationApi, customerApi } from '@composite-fabric/api';
import { fmtWeight } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => allocationApi.list(params));
const saving = ref(false);
const pool = reactive({ remainWeight: 0, allocatedWeight: 0, totalWeight: 0 });

// ---- 分配表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({ customer_id: null, bottom_color_name: '', roll_count: '', allocated_weight: '', operator: '' });

const customers = ref([]);
const showCustomerPicker = ref(false);
const customerColumns = computed(() => customers.value.map((c) => ({ text: c.name, value: c.id })));
const customerLabel = computed(() => {
  const c = customers.value.find((x) => x.id === form.customer_id);
  return c ? c.name : '';
});

function onCustomerConfirm({ selectedOptions }) {
  form.customer_id = selectedOptions[0]?.value ?? null;
  showCustomerPicker.value = false;
}

function resetForm() {
  Object.assign(form, { customer_id: null, bottom_color_name: '', roll_count: '', allocated_weight: '', operator: '' });
}

async function loadPool() {
  try {
    const data = await allocationApi.bottomPool();
    Object.assign(pool, data);
  } catch { /* 全局 Toast */ }
}

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
  if (customers.value.length === 0) loadCustomers();
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    customer_id: item.customer_id ?? null,
    bottom_color_name: item.color_name || '',
    roll_count: item.roll_count != null ? String(item.roll_count) : '',
    allocated_weight: item.allocated_weight != null ? String(item.allocated_weight) : '',
    operator: item.operator || '',
  });
  popup.visible = true;
}

async function save() {
  if (!form.roll_count || Number(form.roll_count) <= 0) { showToast('请填写分配匹数'); return; }
  saving.value = true;
  try {
    if (popup.id) {
      // 编辑：仅改匹数
      await allocationApi.update(popup.id, { roll_count: Number(form.roll_count), operator: form.operator || null });
    } else {
      // 新增：底部池分配
      if (!form.customer_id) { showToast('请选择客户'); saving.value = false; return; }
      if (!form.bottom_color_name) { showToast('请填写底部色名'); saving.value = false; return; }
      if (!form.allocated_weight || Number(form.allocated_weight) <= 0) { showToast('请填写分配重量'); saving.value = false; return; }
      await allocationApi.create({
        component: 'bottom',
        customer_id: form.customer_id,
        bottom_color_name: form.bottom_color_name,
        roll_count: Number(form.roll_count),
        allocated_weight: Number(form.allocated_weight),
        operator: form.operator || null,
      });
    }
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    loadPool();
    load(1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认撤销', message: `确定撤销该条分配（${item.roll_count} 匹）？` })) return;
  try {
    await allocationApi.remove(item.id);
    showToast({ type: 'success', message: '已撤销' });
    loadPool();
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function loadCustomers() {
  try { customers.value = await customerApi.options() || []; }
  catch { /* 下拉加载失败不阻断 */ }
}

onMounted(() => { loadPool(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.m-card__title { font-size: var(--fs-lg); font-weight: 600; margin-bottom: var(--sp-3); }
.pool-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--sp-2); text-align: center; }
.pool-item__value { display: block; font-family: var(--font-mono); font-size: var(--fs-xl); font-weight: 600; }
.pool-item__label { display: block; font-size: var(--fs-xs); color: var(--m-text-tertiary); margin-top: 2px; }
.alloc-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
</style>