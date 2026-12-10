<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="印染工单"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索工单号/客户"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无印染工单</div>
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
      :title="popup.id ? '编辑印染工单' : '开印染工单'"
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
          <div class="popup-hint">投入重量由系统自动归集该单元全部白胚分配，无需填写</div>
        </template>
        <!-- 编辑态：只读展示 -->
        <template v-else>
          <van-field :model-value="editUnitLabel" label="生产单元" readonly />
          <van-field :model-value="editInputWeight" label="投入重量(kg)" readonly />
        </template>

        <van-field v-model="form.supplier" label="供应商" placeholder="选填" />
        <van-field v-model="form.unit_price" label="印染单价(元/kg)" type="number" placeholder="选填" />
        <van-field v-model="form.width" label="门幅(cm)" type="number" placeholder="选填" />
        <van-field v-model="form.dyeing_date" label="印染日期" type="date" placeholder="选填" />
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
import { ref, reactive, computed } from 'vue';
import { showToast } from 'vant';
import { dyeingOrderApi, customerColorApi } from '@composite-fabric/api';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { STATUS_TEXT, STATUS_TAG } from '@/utils/format.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => dyeingOrderApi.list(params));
const saving = ref(false);

// 状态映射统一取自 utils/format.js（集中定义，杜绝各页重复且口径不一）
const statusText = (s) => STATUS_TEXT.dyeing[s] || '—';
const statusTag = (s) => STATUS_TAG.dyeing[s] || 'default';

// ---- 开单/编辑表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({
  customer_color_id: null, supplier: '', unit_price: '', width: '',
  dyeing_date: '', status: 0, remark: '',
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
const editInputWeight = ref('');

// 状态下拉
const showStatusPicker = ref(false);
const statusColumns = [
  { text: '待印染', value: 0 },
  { text: '印染中', value: 1 },
  { text: '已印染', value: 2 },
];
const statusLabel = computed(() => STATUS_TEXT.dyeing[form.status] || '—');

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
    customer_color_id: null, supplier: '', unit_price: '', width: '',
    dyeing_date: '', status: 0, remark: '',
  });
}

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
  if (units.value.length === 0) loadUnits();
}

async function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    customer_color_id: item.customer_color_id ?? null,
    supplier: item.supplier || '',
    unit_price: item.unit_price != null ? String(item.unit_price) : '',
    width: item.width != null ? String(item.width) : '',
    dyeing_date: item.dyeing_date || '',
    status: item.status ?? 0,
    remark: item.remark || '',
  });
  editUnitLabel.value = `${item.customer_name || '—'} · ${item.color_code || '—'}`;
  editInputWeight.value = item.input_weight != null ? String(item.input_weight) : '—';
  popup.visible = true;
}

async function save() {
  if (!popup.id && !form.customer_color_id) { showToast('请选择生产单元'); return; }
  saving.value = true;
  try {
    const payload = {};
    if (form.supplier !== '') payload.supplier = form.supplier || null;
    if (form.unit_price !== '') payload.unit_price = Number(form.unit_price);
    if (form.width !== '') payload.width = Number(form.width);
    if (form.dyeing_date) payload.dyeing_date = form.dyeing_date;
    if (form.remark) payload.remark = form.remark;
    if (popup.id) {
      payload.status = form.status;
      await dyeingOrderApi.update(popup.id, payload);
    } else {
      payload.customer_color_id = form.customer_color_id;
      await dyeingOrderApi.create(payload);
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
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.order-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.popup-hint { margin-top: 8px; font-size: var(--fs-xs); color: var(--m-text-tertiary); padding: 0 4px; }
</style>