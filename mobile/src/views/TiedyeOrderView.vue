<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="扎染工单"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索客户/色名"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无扎染工单</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="`${item.customer_name || '—'} · ${item.color_name || '—'}`"
          :label="item.order_no || '—'"
          class="order-cell"
          @click="openEdit(item)"
        >
          <template #right-icon>
            <van-tag :type="statusTag(item.status)" plain>{{ statusText(item.status) }}</van-tag>
          </template>
        </van-cell>

        <div v-if="total > pageSize" class="m-load-more" @click="loadMore">
          <span v-if="loadingMore"><van-loading type="spinner" /> 加载中...</span>
          <span v-else>加载更多（{{ list.length }}/{{ total }}）</span>
        </div>
      </div>
    </div>

    <!-- 开单/编辑弹窗 -->
    <MFormPopup
      v-model:visible="popup.visible"
      :title="popup.id ? '编辑扎染工单' : '开扎染工单'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <!-- 开单态：客户 + 色名 -->
        <template v-if="!popup.id">
          <van-field
            v-model="customerLabel"
            is-link
            readonly
            label="客户"
            placeholder="选择客户"
            required
            @click="showCustomerPicker = true"
          />
          <van-field
            v-model="form.color_name"
            label="底部色名"
            placeholder="如 灰色（必填）"
            required
          />
          <van-field v-model="form.input_roll_count" label="投入匹数" type="digit" placeholder="必填" required />
          <div class="popup-hint">投入重量由系统按池平均单匹重自动推算，无需填写</div>
        </template>
        <!-- 编辑态：只读展示 -->
        <template v-else>
          <van-field :model-value="editHeadLabel" label="客户 · 色名" readonly />
          <van-field :model-value="editInputLabel" label="投入匹数" readonly />
        </template>

        <van-field v-model="form.supplier" label="供应商" placeholder="选填" />
        <van-field v-model="form.width" label="门幅(cm)" type="number" placeholder="选填" />
        <van-field v-model="form.gram_weight" label="克重(g/m²)" type="number" placeholder="选填" />
        <van-field v-model="form.output_roll_count" label="产出匹数" type="digit" placeholder="扎染后匹数（选填）" />
        <van-field v-model="form.output_weight" label="产出重量(kg)" type="number" placeholder="扎染后重量（选填）" />
        <van-field v-model="form.unit_price" label="扎染单价(元/kg)" type="number" placeholder="选填" />
        <van-field v-model="form.tie_dye_date" label="扎染日期" type="date" placeholder="选填" />
        <van-field
          v-if="popup.id"
          v-model="statusLabel"
          is-link
          readonly
          label="状态"
          @click="showStatusPicker = true"
        />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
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

    <!-- 状态选择器 -->
    <van-popup v-model:show="showStatusPicker" position="bottom" round>
      <van-picker
        :columns="statusColumns"
        @confirm="onStatusConfirm"
        @cancel="showStatusPicker = false"
        @click-cancel="showStatusPicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue';
import { showToast } from 'vant';
import { tiedyeOrderApi, customerApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { STATUS_TEXT, STATUS_TAG } from '@/utils/format.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => tiedyeOrderApi.list(params));
const saving = ref(false);

// 状态映射统一取自 utils/format.js（集中定义，杜绝各页重复且口径不一）
const statusText = (s) => STATUS_TEXT.tiedye[s] || '—';
const statusTag = (s) => STATUS_TAG.tiedye[s] || 'default';

// ---- 开单/编辑表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({
  customer_id: null, color_name: '', input_roll_count: '',
  supplier: '', width: '', gram_weight: '',
  output_roll_count: '', output_weight: '', unit_price: '',
  tie_dye_date: '', status: 0, remark: '',
});

// 客户下拉
const customers = ref([]);
const showCustomerPicker = ref(false);
const customerColumns = computed(() => customers.value.map((c) => ({ text: c.name, value: c.id })));
const customerLabel = computed(() => {
  const c = customers.value.find((x) => x.id === form.customer_id);
  return c ? c.name : '';
});

// 编辑态只读展示
const editHeadLabel = ref('');
const editInputLabel = ref('');

// 状态下拉
const showStatusPicker = ref(false);
const statusColumns = [
  { text: '待扎染', value: 0 },
  { text: '扎染中', value: 1 },
  { text: '已扎染', value: 2 },
];
const statusLabel = computed(() => statusText(form.status));

function onCustomerConfirm({ selectedOptions }) {
  form.customer_id = selectedOptions[0]?.value ?? null;
  showCustomerPicker.value = false;
}
function onStatusConfirm({ selectedOptions }) {
  form.status = selectedOptions[0]?.value ?? 0;
  showStatusPicker.value = false;
}

function resetForm() {
  Object.assign(form, {
    customer_id: null, color_name: '', input_roll_count: '',
    supplier: '', width: '', gram_weight: '',
    output_roll_count: '', output_weight: '', unit_price: '',
    tie_dye_date: '', status: 0, remark: '',
  });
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
    color_name: item.color_name || '',
    input_roll_count: item.input_roll_count != null ? String(item.input_roll_count) : '',
    supplier: item.supplier || '',
    width: item.width != null ? String(item.width) : '',
    gram_weight: item.gram_weight != null ? String(item.gram_weight) : '',
    output_roll_count: item.output_roll_count != null ? String(item.output_roll_count) : '',
    output_weight: item.output_weight != null ? String(item.output_weight) : '',
    unit_price: item.unit_price != null ? String(item.unit_price) : '',
    tie_dye_date: item.tie_dye_date || '',
    status: item.status ?? 0,
    remark: item.remark || '',
  });
  editHeadLabel.value = `${item.customer_name || '—'} · ${item.color_name || '—'}`;
  editInputLabel.value = item.input_roll_count != null ? String(item.input_roll_count) : '—';
  popup.visible = true;
}

async function save() {
  if (!popup.id) {
    if (!form.customer_id) { showToast('请选择客户'); return; }
    if (!form.color_name) { showToast('请填写底部色名'); return; }
    if (!form.input_roll_count || Number(form.input_roll_count) <= 0) { showToast('请填写投入匹数'); return; }
  }
  saving.value = true;
  try {
    const payload = {};
    if (form.supplier !== '') payload.supplier = form.supplier || null;
    if (form.width !== '') payload.width = Number(form.width);
    if (form.gram_weight !== '') payload.gram_weight = Number(form.gram_weight);
    if (form.output_roll_count !== '') payload.output_roll_count = Number(form.output_roll_count);
    if (form.output_weight !== '') payload.output_weight = Number(form.output_weight);
    if (form.unit_price !== '') payload.unit_price = Number(form.unit_price);
    if (form.tie_dye_date) payload.tie_dye_date = form.tie_dye_date;
    if (form.remark) payload.remark = form.remark;
    if (popup.id) {
      payload.status = form.status;
      await tiedyeOrderApi.update(popup.id, payload);
    } else {
      payload.customer_id = form.customer_id;
      payload.color_name = form.color_name;
      payload.input_roll_count = Number(form.input_roll_count);
      await tiedyeOrderApi.create(payload);
    }
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(popup.id ? page.value : 1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function loadCustomers() {
  try { customers.value = await customerApi.options() || []; }
  catch { /* 下拉加载失败不阻断 */ }
}
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.order-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.popup-hint { margin-top: 8px; font-size: var(--fs-xs); color: var(--m-text-tertiary); padding: 0 4px; }
</style>