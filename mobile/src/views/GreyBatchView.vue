<template>
  <div class="m-page">
    <van-nav-bar
      left-text="返回"
      left-arrow
      @click-left="$router.back()"
      title="白胚采购"
    >
      <template #right>
        <van-icon v-if="auth.canWrite" name="plus" size="20" @click="openCreate" />
      </template>
    </van-nav-bar>

    <div class="m-page-body">
      <van-search
        v-model="keyword"
        placeholder="搜索批次号/供应商"
        @search="search"
        @clear="search"
        @blur="search"
        style="margin-bottom: 12px;"
      />

      <div v-if="loading && list.length === 0" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
      <div v-else-if="list.length === 0" class="m-empty">暂无白胚批次</div>
      <div v-else>
        <van-cell
          v-for="item in list"
          :key="item.id"
          :title="item.batch_no"
          :label="`${item.supplier_name || '—'} · ${item.machine_name || '未指定机台'}`"
          class="batch-cell"
          @click="openDetail(item)"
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
      :title="popup.id ? '编辑批次' : '新增采购批次'"
      :saving="saving"
      @submit="save"
    >
      <van-cell-group inset>
        <van-field v-model="form.batch_no" label="批次号" placeholder="如 BP20261208-01" required />
        <van-field
          v-model="componentLabel"
          is-link
          readonly
          label="用途"
          placeholder="选择用途"
          @click="showComponentPicker = true"
        />
        <van-field
          v-model="form.supplier"
          is-link
          readonly
          label="供应商"
          placeholder="选择供应商"
          @click="showSupplierPicker = true"
        />
        <van-field v-model="form.purchase_date" label="采购日期" type="date" placeholder="选填" />
        <van-field
          v-model="machineLabel"
          is-link
          readonly
          label="来源机台"
          placeholder="选填"
          @click="showMachinePicker = true"
        />
        <van-field v-model="form.width" label="门幅(cm)" type="number" placeholder="选填" />
        <van-field v-model="form.gram_weight" label="克重(g/m²)" type="number" placeholder="选填" />
        <van-field v-model="form.roll_count" label="匹数" type="digit" placeholder="必填" required />
        <van-field v-model="form.unit_price" label="单价(元/kg)" type="number" placeholder="选填" />
        <van-field v-model="form.total_weight" label="总重量(kg)" type="number" placeholder="必填" required />
        <van-field v-model="form.total_amount" label="总价(元)" type="number" placeholder="默认=单价×总重量" />
        <van-field v-model="form.remark" label="备注" type="textarea" placeholder="选填" rows="2" />
      </van-cell-group>
      <div class="popup-preview">
        <span>单匹重量：{{ preview.unitWeight }} kg/匹</span>
        <span>总价：{{ preview.amount }} 元</span>
      </div>
    </MFormPopup>

    <!-- 用途选择器 -->
    <van-popup v-model:show="showComponentPicker" position="bottom" round>
      <van-picker
        :columns="componentColumns"
        @confirm="onComponentConfirm"
        @cancel="showComponentPicker = false"
        @click-cancel="showComponentPicker = false"
      />
    </van-popup>

    <!-- 机台选择器 -->
    <van-popup v-model:show="showMachinePicker" position="bottom" round>
      <van-picker
        :columns="machineColumns"
        @confirm="onMachineConfirm"
        @cancel="showMachinePicker = false"
        @click-cancel="showMachinePicker = false"
      />
    </van-popup>

    <!-- 供应商选择器 -->
    <van-popup v-model:show="showSupplierPicker" position="bottom" round>
      <van-picker
        :columns="supplierColumns"
        @confirm="onSupplierConfirm"
        @cancel="showSupplierPicker = false"
        @click-cancel="showSupplierPicker = false"
      />
    </van-popup>

    <!-- 分配明细弹窗 -->
    <van-popup v-model:show="detail.visible" position="bottom" round :style="{ height: '70vh' }">
      <div class="detail-popup">
        <div class="detail-popup__header">
          <span class="detail-popup__title">{{ detail.batch?.batch_no }} · 分配明细</span>
          <van-icon name="cross" @click="detail.visible = false" />
        </div>
        <div class="detail-popup__body">
          <div v-if="detail.loading" class="m-empty"><van-loading type="spinner" /> 加载中...</div>
          <div v-else-if="detail.list.length === 0" class="m-empty">暂无分配记录</div>
          <div v-else>
            <van-cell
              v-for="alloc in detail.list"
              :key="alloc.id"
              :title="`${alloc.customer_name || '—'} · ${alloc.color_code || alloc.color_name || '—'}`"
              :label="`分配 ${alloc.roll_count} 匹 / ${fmtWeight(alloc.allocated_weight)} kg`"
            >
              <template #right-icon>
                <van-tag
                  v-if="auth.canWrite && alloc.remain_roll_count !== 0"
                  type="danger"
                  plain
                  @click="revokeAllocation(alloc)"
                >撤销</van-tag>
              </template>
            </van-cell>
          </div>
          <van-button
            v-if="auth.canWrite && detail.batch && detail.batch.remain_roll_count > 0"
            block
            type="primary"
            style="margin-top: 12px;"
            @click="openAllocate(detail.batch)"
          >
            发起分配
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- 分配表单弹窗 -->
    <MFormPopup
      v-model:visible="allocPopup.visible"
      title="白胚分配"
      :saving="allocSaving"
      @submit="submitAllocate"
    >
      <van-cell-group inset>
        <van-field
          v-model="allocForm.unitLabel"
          is-link
          readonly
          label="生产单元"
          placeholder="选择客户+色号"
          @click="showUnitPicker = true"
        />
        <van-field v-model="allocForm.roll_count" label="分配匹数" type="digit" placeholder="必填" required />
        <van-field v-model="allocForm.allocated_weight" label="分配重量(kg)" type="number" placeholder="选填，不填按单匹重推算" />
      </van-cell-group>
      <div class="popup-hint">批次剩余：{{ detail.batch?.remain_roll_count }} 匹 / {{ fmtWeight(detail.batch?.remain_weight) }} kg</div>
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
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { showToast } from 'vant';
import { greyBatchApi, allocationApi, machineApi, customerColorApi, supplierApi } from '@composite-fabric/api';
import { fmtWeight } from '@/utils/format.js';
import { useAuthStore } from '@/stores/auth.js';
import { useListPage } from '@/composables/useListPage.js';
import { confirmAction } from '@/composables/useConfirm.js';
import MFormPopup from '@/components/MFormPopup.vue';

const auth = useAuthStore();
const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
  useListPage((params) => greyBatchApi.list(params));
const saving = ref(false);

// ---- 新增/编辑表单 ----
const popup = reactive({ visible: false, id: null });
const form = reactive({
  batch_no: '', component: 'face', supplier: '', purchase_date: '',
  machine_id: null, width: '', gram_weight: '', roll_count: '',
  unit_price: '', total_weight: '', total_amount: '', remark: '',
});

const showComponentPicker = ref(false);
const showMachinePicker = ref(false);
const showSupplierPicker = ref(false);
const machines = ref([]);
const suppliers = ref([]);
const componentColumns = [
  { text: '面部', value: 'face' },
  { text: '底部', value: 'bottom' },
];
const machineColumns = computed(() => [
  { text: '不指定', value: null },
  ...machines.value.map((m) => ({ text: m.name, value: m.id })),
]);
const supplierColumns = computed(() => [
  { text: '请选择', value: '' },
  ...suppliers.value.map((s) => ({ text: s.name, value: s.name })),
]);
const componentLabel = computed(() => form.component === 'bottom' ? '底部' : '面部');
const machineLabel = computed(() => {
  if (!form.machine_id) return '不指定';
  const m = machines.value.find((x) => x.id === form.machine_id);
  return m ? m.name : '不指定';
});

// 实时预览
const preview = computed(() => {
  const w = Number(form.total_weight) || 0;
  const r = Number(form.roll_count) || 0;
  const p = Number(form.unit_price) || 0;
  return {
    unitWeight: r > 0 ? (w / r).toFixed(2) : '—',
    amount: form.total_amount !== '' ? Number(form.total_amount).toFixed(2) : (p * w).toFixed(2),
  };
});

function onComponentConfirm({ selectedOptions }) {
  form.component = selectedOptions[0]?.value ?? 'face';
  showComponentPicker.value = false;
}
function onMachineConfirm({ selectedOptions }) {
  form.machine_id = selectedOptions[0]?.value ?? null;
  showMachinePicker.value = false;
}
function onSupplierConfirm({ selectedOptions }) {
  form.supplier = selectedOptions[0]?.value ?? '';
  showSupplierPicker.value = false;
}

function resetForm() {
  Object.assign(form, {
    batch_no: '', component: 'face', supplier: '', purchase_date: '',
    machine_id: null, width: '', gram_weight: '', roll_count: '',
    unit_price: '', total_weight: '', total_amount: '', remark: '',
  });
}

function statusTag(label) {
  if (!label) return 'default';
  if (label.includes('已分配') || label.includes('完成')) return 'success';
  if (label.includes('部分')) return 'warning';
  if (label.includes('待')) return 'warning';
  return 'default';
}

function openCreate() {
  popup.id = null;
  resetForm();
  popup.visible = true;
}

function openEdit(item) {
  popup.id = item.id;
  Object.assign(form, {
    batch_no: item.batch_no || '',
    component: item.component || 'face',
    supplier: item.supplier || '',
    purchase_date: item.purchase_date || item.grey_date || '',
    machine_id: item.machine_id ?? null,
    width: item.width != null ? String(item.width) : '',
    gram_weight: item.gram_weight != null ? String(item.gram_weight) : '',
    roll_count: item.roll_count != null ? String(item.roll_count) : '',
    unit_price: item.unit_price != null ? String(item.unit_price) : '',
    total_weight: item.total_weight != null ? String(item.total_weight) : '',
    total_amount: item.total_amount != null ? String(item.total_amount) : '',
    remark: item.remark || '',
  });
  popup.visible = true;
}

async function save() {
  if (!form.batch_no) { showToast('请填写批次号'); return; }
  if (!form.roll_count || Number(form.roll_count) <= 0) { showToast('请填写匹数'); return; }
  if (!form.total_weight || Number(form.total_weight) <= 0) { showToast('请填写总重量'); return; }
  saving.value = true;
  try {
    const payload = {
      batch_no: form.batch_no,
      component: form.component,
      supplier: form.supplier || null,
      roll_count: Number(form.roll_count),
      total_weight: Number(form.total_weight),
    };
    if (form.purchase_date) payload.purchase_date = form.purchase_date;
    if (form.machine_id) payload.machine_id = form.machine_id;
    if (form.width !== '') payload.width = Number(form.width);
    if (form.gram_weight !== '') payload.gram_weight = Number(form.gram_weight);
    if (form.unit_price !== '') payload.unit_price = Number(form.unit_price);
    if (form.total_amount !== '') payload.total_amount = Number(form.total_amount);
    if (form.remark) payload.remark = form.remark;
    if (popup.id) await greyBatchApi.update(popup.id, payload);
    else await greyBatchApi.create(payload);
    showToast({ type: 'success', message: '保存成功' });
    popup.visible = false;
    load(1);
  } catch { /* 全局 Toast */ }
  finally { saving.value = false; }
}

async function remove(item) {
  if (!await confirmAction({ title: '确认删除', message: `确定删除批次「${item.batch_no}」？此操作不可恢复。` })) return;
  try {
    await greyBatchApi.remove(item.id);
    showToast({ type: 'success', message: '已删除' });
    load(page.value);
  } catch { /* 全局 Toast */ }
}

// ---- 分配明细 ----
const detail = reactive({ visible: false, loading: false, batch: null, list: [] });

async function openDetail(item) {
  detail.visible = true;
  detail.loading = true;
  detail.batch = item;
  detail.list = [];
  try {
    const data = await greyBatchApi.listAllocations(item.id);
    detail.list = data.list || [];
    if (data.batch) detail.batch = { ...item, ...data.batch };
  } catch { /* 全局 Toast */ }
  finally { detail.loading = false; }
}

// ---- 分配表单 ----
const allocPopup = reactive({ visible: false });
const allocSaving = ref(false);
const allocForm = reactive({ customer_color_id: null, unitLabel: '', roll_count: '', allocated_weight: '' });
const showUnitPicker = ref(false);
const units = ref([]);
const unitColumns = computed(() => units.value.map((u) => ({ text: u.label || `${u.customerName} · ${u.colorCode}`, value: u.id })));

function onUnitConfirm({ selectedOptions }) {
  const opt = selectedOptions[0];
  allocForm.customer_color_id = opt?.value ?? null;
  allocForm.unitLabel = opt?.text ?? '';
  showUnitPicker.value = false;
}

function openAllocate(batch) {
  allocForm.customer_color_id = null;
  allocForm.unitLabel = '';
  allocForm.roll_count = '';
  allocForm.allocated_weight = '';
  allocPopup.visible = true;
  if (units.value.length === 0) loadUnits();
}

async function submitAllocate() {
  if (!allocForm.customer_color_id) { showToast('请选择生产单元'); return; }
  if (!allocForm.roll_count || Number(allocForm.roll_count) <= 0) { showToast('请填写分配匹数'); return; }
  allocSaving.value = true;
  try {
    const payload = {
      customer_color_id: allocForm.customer_color_id,
      roll_count: Number(allocForm.roll_count),
    };
    if (allocForm.allocated_weight !== '') payload.allocated_weight = Number(allocForm.allocated_weight);
    await greyBatchApi.allocate(detail.batch.id, payload);
    showToast({ type: 'success', message: '分配成功' });
    allocPopup.visible = false;
    openDetail(detail.batch); // 刷新明细
    load(page.value);
  } catch { /* 全局 Toast */ }
  finally { allocSaving.value = false; }
}

async function revokeAllocation(alloc) {
  if (!await confirmAction({ title: '确认撤销', message: `确定撤销该条分配（${alloc.roll_count} 匹）？` })) return;
  try {
    await allocationApi.remove(alloc.id);
    showToast({ type: 'success', message: '已撤销' });
    openDetail(detail.batch);
    load(page.value);
  } catch { /* 全局 Toast */ }
}

async function loadUnits() {
  try { units.value = await customerColorApi.selector() || []; }
  catch { /* 下拉加载失败不阻断 */ }
}

async function loadMachines() {
  try { machines.value = await machineApi.options() || []; }
  catch { /* 下拉加载失败不阻断 */ }
}

async function loadSuppliers() {
  try { suppliers.value = await supplierApi.options('grey') || []; }
  catch { /* 下拉加载失败不阻断 */ }
}

onMounted(() => { loadMachines(); loadSuppliers(); });
</script>

<style scoped>
.m-page { padding: 0; min-height: 100vh; background: var(--m-bg); }
.m-page-body { padding: var(--sp-3); }
.batch-cell { margin-bottom: 8px; border-radius: 8px; background: var(--m-white); }
.cell-actions { display: flex; gap: 6px; align-items: center; }
.popup-preview { display: flex; gap: 16px; margin-top: 12px; padding: 10px 12px; background: #f7f8fa; border-radius: 8px; font-size: var(--fs-sm); color: var(--m-text-secondary); }
.popup-hint { margin-top: 12px; font-size: var(--fs-xs); color: var(--m-text-tertiary); padding: 0 4px; }
.detail-popup { display: flex; flex-direction: column; height: 100%; }
.detail-popup__header { display: flex; align-items: center; justify-content: space-between; padding: 16px; border-bottom: 1px solid var(--m-border); flex-shrink: 0; }
.detail-popup__title { font-size: var(--fs-lg); font-weight: 600; }
.detail-popup__body { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 16px; }
</style>