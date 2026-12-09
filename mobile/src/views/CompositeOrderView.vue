<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="复合工单"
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
      <div v-else-if="list.length === 0" class="m-empty">暂无复合工单</div>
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
      :title="popup.id ? '编辑复合工单' : '开复合工单'"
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
          <div v-if="unitInfo" class="popup-hint">
            投入（摇绒后重量）：{{ unitInfo.brushWeight }} kg
            <template v-if="!unitInfo.hasBrushing"> · ⚠ 该单元暂无摇绒记录</template>
          </div>

          <!-- 底部投入（从扎染库存出账） -->
          <van-field
            v-model="bottomLabel"
            is-link
            readonly
            label="底部色名"
            placeholder="选择底部色名（必填）"
            required
            @click="showBottomPicker = true"
          />
          <van-field v-model="form.bottom_rolls_used" label="使用底部匹数" type="digit" placeholder="必填" required />
          <van-field v-model="form.bottom_input_weight" label="底部投入重量(kg)" type="number" placeholder="必填" required />
        </template>
        <!-- 编辑态：只读展示 -->
        <template v-else>
          <van-field :model-value="editUnitLabel" label="生产单元" readonly />
          <van-field :model-value="editBrushWeight" label="投入(kg)" readonly />
        </template>

        <van-field v-model="form.supplier" label="供应商" placeholder="选填" />
        <van-field v-model="form.process_type" label="工艺类型" placeholder="选填" />
        <van-field v-model="form.width" label="门幅(cm)" type="number" placeholder="选填" />
        <van-field v-model="form.gram_weight" label="克重(g/m²)" type="number" placeholder="选填" />
        <van-field v-model="form.meter_count" label="码长(m)" type="number" placeholder="选填" />
        <van-field v-model="form.output_weight" label="复合后重量(kg)" type="number" placeholder="产出（选填）" />
        <van-field v-model="form.output_roll_count" label="复合后匹数" type="digit" placeholder="产出（选填）" />
        <van-field v-model="form.unit_price" label="复合单价(元/kg)" type="number" placeholder="选填" />
        <van-field v-model="form.material_cost" label="材料成本(元)" type="number" placeholder="选填" />
        <van-field v-model="form.composite_date" label="复合日期" type="date" placeholder="选填" />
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

    <!-- 底部色名选择器 -->
    <van-popup v-model:show="showBottomPicker" position="bottom" round>
      <van-picker
        :columns="bottomColumns"
        @confirm="onBottomConfirm"
        @cancel="showBottomPicker = false"
        @click-cancel="showBottomPicker = false"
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
import { compositeOrderApi } from '@composite-fabric/api';
import { customerColorApi } from '@composite-fabric/api';
import { tiedyeOrderApi } from '@composite-fabric/api';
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

const STATUS_MAP = { 0: '待复合', 1: '复合中', 2: '已复合' };
const TAG_MAP = { 0: 'warning', 1: 'warning', 2: 'success' };
const statusText = (s) => STATUS_MAP[s] || '—';
const statusTag = (s) => TAG_MAP[s] || 'default';

// ---- 开单/编辑表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({
  customer_color_id: null,
  bottom_color_name: '', bottom_rolls_used: '', bottom_input_weight: '',
  supplier: '', process_type: '', width: '', gram_weight: '', meter_count: '',
  output_weight: '', output_roll_count: '', unit_price: '', material_cost: '',
  composite_date: '', status: 0, remark: '',
});

// 生产单元下拉
const units = ref([]);
const showUnitPicker = ref(false);
const unitColumns = computed(() => units.value.map((u) => ({ text: u.label || `${u.customerName} · ${u.colorCode}`, value: u.id })));
const unitLabel = computed(() => {
  const u = units.value.find((x) => x.id === form.customer_color_id);
  return u ? (u.label || `${u.customerName} · ${u.colorCode}`) : '';
});

// 复合基数据（选中单元后拉取）
const unitInfo = ref(null);

// 底部色名下拉（扎染库存）
const bottomOptions = ref([]);
const showBottomPicker = ref(false);
const bottomColumns = computed(() => bottomOptions.value.map((b) => ({
  text: `${b.colorName}（库存 ${b.stockRolls} 匹）`,
  value: b.colorName,
})));
const bottomLabel = computed(() => form.bottom_color_name || '');

// 编辑态只读展示
const editUnitLabel = ref('');
const editBrushWeight = ref('');

// 状态下拉
const showStatusPicker = ref(false);
const statusColumns = [
  { text: '待复合', value: 0 },
  { text: '复合中', value: 1 },
  { text: '已复合', value: 2 },
];
const statusLabel = computed(() => STATUS_MAP[form.status] || '—');

function onUnitConfirm({ selectedOptions }) {
  form.customer_color_id = selectedOptions[0]?.value ?? null;
  showUnitPicker.value = false;
  if (form.customer_color_id) loadUnitInfo(form.customer_color_id);
}
function onBottomConfirm({ selectedOptions }) {
  form.bottom_color_name = selectedOptions[0]?.value ?? '';
  showBottomPicker.value = false;
}
function onStatusConfirm({ selectedOptions }) {
  form.status = selectedOptions[0]?.value ?? 0;
  showStatusPicker.value = false;
}

function resetForm() {
  Object.assign(form, {
    customer_color_id: null,
    bottom_color_name: '', bottom_rolls_used: '', bottom_input_weight: '',
    supplier: '', process_type: '', width: '', gram_weight: '', meter_count: '',
    output_weight: '', output_roll_count: '', unit_price: '', material_cost: '',
    composite_date: '', status: 0, remark: '',
  });
  unitInfo.value = null;
  bottomOptions.value = [];
}

async function load(p = 1) {
  if (p === 1) loading.value = true;
  else loadingMore.value = true;
  page.value = p;
  try {
    const params = { page: p, pageSize };
    if (keyword.value) params.keyword = keyword.value;
    const data = await compositeOrderApi.list(params);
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
    bottom_color_name: item.bottom_color_name || '',
    bottom_rolls_used: '', bottom_input_weight: '',
    supplier: item.supplier || '',
    process_type: item.process_type || '',
    width: item.width != null ? String(item.width) : '',
    gram_weight: item.gram_weight != null ? String(item.gram_weight) : '',
    meter_count: item.meter_count != null ? String(item.meter_count) : '',
    output_weight: item.output_weight != null ? String(item.output_weight) : '',
    output_roll_count: item.output_roll_count != null ? String(item.output_roll_count) : '',
    unit_price: item.unit_price != null ? String(item.unit_price) : '',
    material_cost: item.material_cost != null ? String(item.material_cost) : '',
    composite_date: item.composite_date || '',
    status: item.status ?? 0,
    remark: item.remark || '',
  });
  editUnitLabel.value = `${item.customer_name || '—'} · ${item.color_code || '—'}`;
  editBrushWeight.value = item.brush_weight != null ? String(item.brush_weight) : '—';
  popup.visible = true;
}

async function save() {
  if (!popup.id) {
    if (!form.customer_color_id) { showToast('请选择生产单元'); return; }
    if (!form.bottom_color_name) { showToast('请选择底部色名'); return; }
    if (!form.bottom_rolls_used || Number(form.bottom_rolls_used) <= 0) { showToast('请填写使用底部匹数'); return; }
    if (!form.bottom_input_weight || Number(form.bottom_input_weight) <= 0) { showToast('请填写底部投入重量'); return; }
  }
  saving.value = true;
  try {
    const payload = {};
    if (form.supplier !== '') payload.supplier = form.supplier || null;
    if (form.process_type) payload.process_type = form.process_type;
    if (form.width !== '') payload.width = Number(form.width);
    if (form.gram_weight !== '') payload.gram_weight = Number(form.gram_weight);
    if (form.meter_count !== '') payload.meter_count = Number(form.meter_count);
    if (form.output_weight !== '') payload.output_weight = Number(form.output_weight);
    if (form.output_roll_count !== '') payload.output_roll_count = Number(form.output_roll_count);
    if (form.unit_price !== '') payload.unit_price = Number(form.unit_price);
    if (form.material_cost !== '') payload.material_cost = Number(form.material_cost);
    if (form.composite_date) payload.composite_date = form.composite_date;
    if (form.remark) payload.remark = form.remark;
    if (popup.id) {
      payload.status = form.status;
      await compositeOrderApi.update(popup.id, payload);
    } else {
      payload.customer_color_id = form.customer_color_id;
      payload.bottom_color_name = form.bottom_color_name;
      payload.bottom_rolls_used = Number(form.bottom_rolls_used);
      payload.bottom_input_weight = Number(form.bottom_input_weight);
      await compositeOrderApi.create(payload);
    }
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(popup.id ? page.value : 1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function loadUnitInfo(customerColorId) {
  try {
    unitInfo.value = await compositeOrderApi.unitInfo(customerColorId);
    // 拉取该客户的底部色名库存选项
    const customerId = units.value.find((u) => u.id === customerColorId)?.customerId;
    if (customerId) {
      bottomOptions.value = await tiedyeOrderApi.bottomOptions(customerId) || [];
    }
  } catch { unitInfo.value = null; }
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