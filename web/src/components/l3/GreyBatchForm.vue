<template>
  <div class="grey-form">
    <el-form ref="formRef" :model="form" :rules="rules" label-width="96px" :disabled="disabled">
      <el-row :gutter="16">
        <el-col :span="8">
          <XxlFormItem label="批次号" prop="batchNo" required>
            <XxlInput v-model="form.batchNo" placeholder="如 BP20261008-01" :readonly="disabled" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="用途" prop="component" hint="面部按单匹重量分配；底部按重量分配，不记单匹重量">
            <XxlSelect
              v-model="form.component"
              :options="[
                { label: '面部', value: 'face' },
                { label: '底部', value: 'bottom' },
              ]"
              :disabled="disabled"
            />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="供应商" prop="supplier">
            <XxlSelect
              v-model="form.supplier"
              :options="supplierOptions"
              filterable
              allow-create
              placeholder="选择或输入供应商"
            />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="采购日期" prop="purchaseDate">
            <XxlDatePicker v-model="form.purchaseDate" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="机台" prop="machineId" hint="选填：该批布的来源机台，可在「机台管理」中维护">
            <XxlSelect
              v-model="form.machineId"
              :options="machineOptions"
              placeholder="选择来源机台（选填）"
            />
          </XxlFormItem>
        </el-col>

        <el-col :span="8">
          <XxlFormItem label="门幅(cm)" prop="width">
            <XxlNumber v-model="form.width" :kind="'weight'" :precision="1" :min="0" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="克重(g/m²)" prop="gramWeight">
            <XxlNumber v-model="form.gramWeight" :precision="1" :min="0" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="匹数" prop="rollCount" required>
            <XxlNumber v-model="form.rollCount" kind="int" :precision="0" :min="0" :step="1" />
          </XxlFormItem>
        </el-col>

        <el-col :span="8">
          <XxlFormItem label="单价(元/kg)" prop="unitPrice">
            <XxlNumber v-model="form.unitPrice" kind="money" :precision="2" :min="0" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem label="总重量(kg)" prop="totalWeight" required>
            <XxlNumber v-model="form.totalWeight" kind="weight" :precision="3" :min="0" />
          </XxlFormItem>
        </el-col>
        <el-col :span="8">
          <XxlFormItem
            label="总价(元)"
            prop="totalAmount"
            hint="默认 = 单价 × 总重量，可手工覆盖"
          >
            <div class="grey-form__amount">
              <XxlNumber v-model="form.totalAmount" kind="money" :precision="2" :min="0" />
              <XxlButton
                v-if="amountOverridden"
                size="small"
                text
                type="primary"
                @click="resetAmount"
              >按单价重算</XxlButton>
            </div>
          </XxlFormItem>
        </el-col>

        <el-col :span="24">
          <XxlFormItem label="备注" prop="remark">
            <XxlInput v-model="form.remark" type="textarea" :rows="2" placeholder="选填" />
          </XxlFormItem>
        </el-col>
      </el-row>

      <!-- 实时预览：把口径显性化给操作员（底部不记单匹重量，仅显示总价） -->
      <div class="grey-form__preview">
        <div v-if="form.component !== 'bottom'" class="preview-item">
          <span class="preview-item__label">单匹重量</span>
          <span class="xl-num preview-item__value">{{ fmtWeight(preview.unitWeight) }}</span>
          <span class="preview-item__unit">kg/匹</span>
          <span class="preview-item__formula">总重量 ÷ 匹数</span>
        </div>
        <div class="preview-item">
          <span class="preview-item__label">总价</span>
          <span class="xl-num preview-item__value">{{ fmtMoney(preview.amount) }}</span>
          <span class="preview-item__unit">元</span>
          <span class="preview-item__formula">单价 × 总重量</span>
        </div>
        <div v-if="form.component === 'bottom'" class="preview-item">
          <span class="preview-item__label">分配口径</span>
          <span class="preview-item__formula">底部批次不记单匹重量，分配时直接录入匹数 + 重量</span>
        </div>
      </div>
    </el-form>

    <div class="grey-form__footer">
      <XxlButton @click="$emit('cancel')">取消</XxlButton>
      <XxlButton type="primary" :loading="loading" :disabled="disabled" @click="submit">
        {{ submitText }}
      </XxlButton>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted } from 'vue';
import {
  XxlFormItem, XxlInput, XxlSelect, XxlDatePicker, XxlNumber,
} from '@/components/index.js';
import XxlButton from '../l1/XxlButton.vue';
import { greyBatchApi } from '@composite-fabric/api';
import { machineApi } from '@composite-fabric/api';
import { calcUnitWeight, calcTotalAmount, fmtWeight, fmtMoney, num } from '@/utils/format.js';

/**
 * GreyBatchForm · L3 白胚采购表单
 * 口径（A1/A2）：
 *   总价 = 单价 × 总重量（自动算，用户手改后标记为"已覆盖"，不再自动同步）
 *   单匹重量 = 总重量 ÷ 匹数（实时预览，供分配环节推算）
 */
const props = defineProps({
  /** 编辑时传入原记录，新增传 null */
  record: { type: Object, default: null },
  suppliers: { type: Array, default: () => [] },
  loading: Boolean,
  disabled: Boolean,
  submitText: { type: String, default: '保存' },
});
const emit = defineEmits(['submit', 'cancel']);

const formRef = ref(null);

const blank = () => ({
  batchNo: '',
  component: 'face',
  supplier: '',
  machineId: undefined,
  purchaseDate: new Date().toISOString().slice(0, 10),
  width: undefined,
  gramWeight: undefined,
  rollCount: undefined,
  unitPrice: undefined,
  totalWeight: undefined,
  totalAmount: undefined,
  remark: '',
});

const form = reactive(blank());
const amountTouched = ref(false);

const supplierOptions = computed(() => props.suppliers.map((s) => ({ label: s, value: s })));

/** 机台下拉（内部资产字典，选填；表单挂载时拉取启用项，弹窗每次打开均为最新） */
const machineOptions = ref([]);
onMounted(async () => {
  try {
    machineOptions.value = (await machineApi.options()).map((m) => ({ label: m.name, value: m.id }));
  } catch { /* 下拉加载失败不阻断表单 */ }
});

const rules = {
  batchNo: [{ required: true, message: '请输入批次号', trigger: 'blur' }],
  rollCount: [{ required: true, type: 'number', message: '请输入匹数', trigger: 'change' }],
  totalWeight: [{ required: true, type: 'number', message: '请输入总重量', trigger: 'change' }],
};

/** 用户是否手工改过总价 */
const amountOverridden = computed(
  () => amountTouched.value && Math.abs(num(form.totalAmount) - autoAmount.value) > 0.005
);

const autoAmount = computed(() => calcTotalAmount(form.unitPrice, form.totalWeight));

const preview = computed(() => ({
  unitWeight: calcUnitWeight(form.totalWeight, form.rollCount),
  amount: form.totalAmount ?? autoAmount.value,
}));

/** 单价/重量变化 → 未手工覆盖则同步总价 */
watch([() => form.unitPrice, () => form.totalWeight], () => {
  if (!amountTouched.value) form.totalAmount = autoAmount.value;
});

// 用户编辑总价输入框即视为覆盖
watch(() => form.totalAmount, (v, old) => {
  if (v !== undefined && v !== old && Math.abs(num(v) - autoAmount.value) > 0.005) {
    amountTouched.value = true;
  }
});

function resetAmount() {
  amountTouched.value = false;
  form.totalAmount = autoAmount.value;
}

function fill(record) {
  Object.assign(form, blank());
  amountTouched.value = false;
  if (record) {
    Object.assign(form, {
      batchNo: record.batch_no ?? record.batchNo ?? '',
      component: record.component ?? 'face',
      supplier: record.supplier ?? '',
      machineId: record.machine_id ?? record.machineId ?? undefined,
      purchaseDate: record.purchase_date ?? record.purchaseDate ?? '',
      width: record.width ?? undefined,
      gramWeight: record.gram_weight ?? record.gramWeight ?? undefined,
      rollCount: record.roll_count ?? record.rollCount ?? undefined,
      unitPrice: record.unit_price ?? record.unitPrice ?? undefined,
      totalWeight: record.total_weight ?? record.totalWeight ?? undefined,
      totalAmount: record.total_amount ?? record.totalAmount ?? undefined,
      remark: record.remark ?? '',
    });
    // 编辑态下若总价与公式不符，视为已覆盖
    if (Math.abs(num(form.totalAmount) - calcTotalAmount(form.unitPrice, form.totalWeight)) > 0.005) {
      amountTouched.value = true;
    }
  }
  formRef.value?.clearValidate();
}

function submit() {
  formRef.value?.validate((valid) => {
    if (!valid) return;
    emit('submit', { ...form, _amountOverridden: amountTouched.value });
  });
}

defineExpose({ fill, resetAmount });
onMounted(() => fill(props.record));
watch(() => props.record, (r) => fill(r));
</script>

<style scoped>
.grey-form__amount { display: flex; align-items: center; gap: var(--xl-space-2); }
.grey-form__preview {
  display: flex; gap: var(--xl-space-8); flex-wrap: wrap;
  margin-top: var(--xl-space-2);
  padding: var(--xl-space-3) var(--xl-space-4);
  background: var(--xl-color-bg-hover);
  border-radius: var(--xl-radius-md);
}
.preview-item { display: flex; align-items: baseline; gap: var(--xl-space-2); }
.preview-item__label { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.preview-item__value { font-size: var(--xl-font-size-lg); font-weight: var(--xl-font-weight-semibold); }
.preview-item__unit { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.preview-item__formula { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-disabled); }
.grey-form__footer {
  display: flex; justify-content: flex-end; gap: var(--xl-space-2);
  margin-top: var(--xl-space-5); padding-top: var(--xl-space-4);
  border-top: 1px solid var(--xl-color-border);
}
</style>
