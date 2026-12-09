<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="摇绒工单"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索工单号/客户"
        @search="load(1)"
        @clear="load(1)"
        @blur="load(1)"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无摇绒工单</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.order_no"
          :label="`${item.customer_name || '—'} · ${item.color_code || '—'}`"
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
      :title="popup.id ? '编辑摇绒工单' : '开摇绒工单'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <!-- 开单态：选择生产单元 -->
        <template v-if="!popup.id">
          <van-field
            v-model="unitLabel"
            is-link
            readonly
            label="生产单元"
            placeholder="选择客户+色号"
            required
            @click="showUnitPicker = true"
          />
          <div class="popup-hint">损耗分母 = 该单元白胚总重量，由系统自动计算</div>
        </template>
        <!-- 编辑态：只读展示 -->
        <template v-else>
          <van-field :model-value="editUnitLabel" label="生产单元" readonly />
          <van-field :model-value="editGreyWeight" label="白胚重量(kg)" readonly />
        </template>

        <van-field v-model="form.supplier" label="供应商" placeholder="选填" />
        <van-field v-model="form.width" label="门幅(cm)" type="number" placeholder="选填" />
        <van-field v-model="form.gram_weight" label="克重(g/m²)" type="number" placeholder="选填" />
        <van-field v-model="form.roll_count" label="匹数" type="digit" placeholder="选填" />
        <van-field v-model="form.output_weight" label="摇绒后重量(kg)" type="number" placeholder="必填（产出）" required />
        <van-field v-model="form.unit_price" label="摇绒单价(元/kg)" type="number" placeholder="选填" />
        <van-field v-model="form.brushing_date" label="摇绒日期" type="date" placeholder="选填" />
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

    <!-- 生产单元选择器 -->
    <van-popup v-model:show="showUnitPicker" position="bottom" round>
      <van-picker
        :columns="unitColumns"
        @confirm="onUnitConfirm"
        @cancel="showUnitPicker = false"
        @click-cancel="showUnitPicker = false"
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
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { brushingOrderApi } from '@composite-fabric/api';
import { customerColorApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const keyword = ref('');
const loading = ref(false);
const loadingMore = ref(false);
const saving = ref(false);
const list = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;

const STATUS_MAP = { 0: '待摇绒', 1: '摇绒中', 2: '已完成' };
const TAG_MAP = { 0: 'warning', 1: 'warning', 2: 'success' };
const statusText = (s) => STATUS_MAP[s] || '—';
const statusTag = (s) => TAG_MAP[s] || 'default';

// ---- 开单/编辑表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({
  customer_color_id: null, supplier: '', width: '', gram_weight: '',
  roll_count: '', output_weight: '', unit_price: '', brushing_date: '',
  status: 0, remark: '',
});

// 生产单元下拉
const units = ref([]);
const showUnitPicker = ref(false);
const unitColumns = computed(() => units.value.map((u) => ({ text: u.label || `${u.customerName} · ${u.colorCode}`, value: u.id })));
const unitLabel = computed(() => {
  const u = units.value.find((x) => x.id === form.customer_color_id);
  return u ? (u.label || `${u.customerName} · ${u.colorCode}`) : '';
});

// 编辑态只读展示
const editUnitLabel = ref('');
const editGreyWeight = ref('');

// 状态下拉
const showStatusPicker = ref(false);
const statusColumns = [
  { text: '待摇绒', value: 0 },
  { text: '摇绒中', value: 1 },
  { text: '已完成', value: 2 },
];
const statusLabel = computed(() => STATUS_MAP[form.status] || '—');

function onUnitConfirm({ selectedOptions }) {
  form.customer_color_id = selectedOptions[0]?.value ?? null;
  showUnitPicker.value = false;
}
function onStatusConfirm({ selectedOptions }) {
  form.status = selectedOptions[0]?.value ?? 0;
  showStatusPicker.value = false;
}

function resetForm() {
  Object.assign(form, {
    customer_color_id: null, supplier: '', width: '', gram_weight: '',
    roll_count: '', output_weight: '', unit_price: '', brushing_date: '',
    status: 0, remark: '',
  });
}

async function load(p = 1) {
  if (p === 1) loading.value = true;
  else loadingMore.value = true;
  page.value = p;
  try {
    const params = { page: p, pageSize };
    if (keyword.value) params.keyword = keyword.value;
    const data = await brushingOrderApi.list(params);
    if (p === 1) list.value = data.list || [];
    else list.value = [...list.value, ...(data.list || [])];
    total.value = data.total || 0;
  } catch { /* 全局 Toast */ }
  finally { loading.value = false; loadingMore.value = false; }
}

function loadMore() { if (!loadingMore.value) load(page.value + 1); }

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
  if (units.value.length === 0) loadUnits();
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    customer_color_id: item.customer_color_id ?? null,
    supplier: item.supplier || '',
    width: item.width != null ? String(item.width) : '',
    gram_weight: item.gram_weight != null ? String(item.gram_weight) : '',
    roll_count: item.roll_count != null ? String(item.roll_count) : '',
    output_weight: item.output_weight != null ? String(item.output_weight) : '',
    unit_price: item.unit_price != null ? String(item.unit_price) : '',
    brushing_date: item.brushing_date || '',
    status: item.status ?? 0,
    remark: item.remark || '',
  });
  editUnitLabel.value = `${item.customer_name || '—'} · ${item.color_code || '—'}`;
  editGreyWeight.value = item.grey_weight != null ? String(item.grey_weight) : '—';
  popup.visible = true;
}

async function save() {
  if (!popup.id && !form.customer_color_id) { showToast('请选择生产单元'); return; }
  if (!form.output_weight && Number(form.output_weight) <= 0) { showToast('请填写摇绒后重量'); return; }
  saving.value = true;
  try {
    const payload = {};
    if (form.supplier !== '') payload.supplier = form.supplier || null;
    if (form.width !== '') payload.width = Number(form.width);
    if (form.gram_weight !== '') payload.gram_weight = Number(form.gram_weight);
    if (form.roll_count !== '') payload.roll_count = Number(form.roll_count);
    if (form.output_weight !== '') payload.output_weight = Number(form.output_weight);
    if (form.unit_price !== '') payload.unit_price = Number(form.unit_price);
    if (form.brushing_date) payload.brushing_date = form.brushing_date;
    if (form.remark) payload.remark = form.remark;
    if (popup.id) {
      payload.status = form.status;
      await brushingOrderApi.update(popup.id, payload);
    } else {
      payload.customer_color_id = form.customer_color_id;
      await brushingOrderApi.create(payload);
    }
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(popup.id ? page.value : 1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function loadUnits() {
  try { units.value = await customerColorApi.selector() || []; }
  catch { /* 下拉加载失败不阻断 */ }
}

onMounted(() => load(1));
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.order-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.popup-hint { margin-top: 8px; font-size: var(--fs-xs); color: var(--m-text-tertiary); padding: 0 4px; }
</style>