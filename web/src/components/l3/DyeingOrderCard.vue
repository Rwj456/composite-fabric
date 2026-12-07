<template>
  <div class="dyeing-card">
    <div class="dyeing-card__head">
      <div class="dyeing-card__no">
        <span class="label">工单号</span>
        <span class="value">{{ order?.order_no || '新建印染工单' }}</span>
      </div>
      <XxlTag v-if="order" :content="order.status_label" :type="statusType" />
    </div>

    <div class="dyeing-card__unit">
      <span class="label">生产单元</span>
      <span class="value" :class="{ 'is-placeholder': !unitLabel }">
        {{ unitLabel || '请选择生产单元（客户 + 色号）' }}
      </span>
    </div>

    <!-- 投入重量只读：由后端归集该单元全部白胚分配重量（A3/R4） -->
    <div class="dyeing-card__readonly">
      <span class="label">投入白胚重量</span>
      <XxlNumber
        :model-value="inputWeight"
        kind="weight"
        readonly
      />
      <span class="unit">kg</span>
      <XxlTooltip content="系统自动归集该生产单元全部白胚分配重量，不可手工修改">
        <el-icon class="hint-icon"><InfoFilled /></el-icon>
      </XxlTooltip>
    </div>
    <div class="dyeing-card__note">印染总重量恒等于投入重量（A3 口径）</div>

    <el-form v-if="!order" :model="form" label-width="96px" :disabled="disabled" class="dyeing-card__form">
      <el-row :gutter="16">
        <el-col :span="12">
          <XxlFormItem label="供应商">
            <XxlSelect v-model="form.supplier" :options="supplierOptions" filterable allow-create placeholder="选择或输入" />
          </XxlFormItem>
        </el-col>
        <el-col :span="12">
          <XxlFormItem label="印染单价">
            <XxlNumber v-model="form.unitPrice" kind="money" :precision="2" :min="0" placeholder="元/kg" />
          </XxlFormItem>
        </el-col>
        <el-col :span="12">
          <XxlFormItem label="门幅(cm)">
            <XxlNumber v-model="form.width" :precision="1" :min="0" />
          </XxlFormItem>
        </el-col>
        <el-col :span="12">
          <XxlFormItem label="印染日期">
            <XxlDatePicker v-model="form.dyeingDate" />
          </XxlFormItem>
        </el-col>
        <el-col :span="24">
          <XxlFormItem label="备注">
            <XxlInput v-model="form.remark" placeholder="选填" />
          </XxlFormItem>
        </el-col>
      </el-row>
    </el-form>

    <XxlDescriptions
      v-else
      :column="2"
      :items="detailItems"
    />

    <!-- 表单自带页脚：仅当父级未接管提交（standalone 模式）时渲染，避免与弹窗页脚重复 -->
    <div v-if="!order && standalone" class="dyeing-card__footer">
      <XxlButton @click="$emit('cancel')">取消</XxlButton>
      <XxlButton type="primary" :loading="loading" :disabled="disabled || !unitId" @click="submit">
        开印染工单
      </XxlButton>
    </div>
  </div>
</template>

<script setup>
import { reactive, computed, watch, onMounted } from 'vue';
import { InfoFilled } from '@element-plus/icons-vue';
import {
  XxlTag, XxlButton, XxlFormItem, XxlSelect, XxlNumber, XxlInput,
  XxlDatePicker, XxlTooltip, XxlDescriptions,
} from '@/components/index.js';
import { statusTagType, fmtWeight, fmtMoney } from '@/utils/format.js';

/**
 * DyeingOrderCard · L3 印染工单卡片
 * 关键：投入重量为只读（后端归集），前端不可编辑也不提交该字段。
 */
const props = defineProps({
  /** 编辑/详情模式传工单对象 */
  order: { type: Object, default: null },
  /** 新建模式下已选生产单元的显示名 */
  unitLabel: { type: String, default: '' },
  /** 新建模式下的生产单元 id（为空则禁用提交） */
  unitId: { type: [Number, String, null], default: null },
  /** 投入重量：新建时由父级用 unit-loss 接口预取 */
  inputWeight: { type: [Number, String], default: null },
  suppliers: { type: Array, default: () => [] },
  loading: Boolean,
  disabled: Boolean,
  /** 是否显示自带页脚（嵌入弹窗时应关闭，由弹窗 footer 接管） */
  standalone: { type: Boolean, default: false },
});
const emit = defineEmits(['submit', 'cancel', 'change-unit']);

const form = reactive({
  supplier: '', unitPrice: undefined, width: undefined, dyeingDate: '', remark: '',
});

const supplierOptions = computed(() => props.suppliers.map((s) => ({ label: s, value: s })));
const statusType = computed(() => statusTagType(props.order?.status_label));

const detailItems = computed(() => {
  const o = props.order || {};
  return [
    { label: '供应商', value: o.supplier || '—' },
    { label: '印染单价', value: o.unit_price, num: true, kind: 'money', suffix: ' 元/kg' },
    { label: '门幅', value: o.width, num: true, kind: 'raw', suffix: ' cm' },
    { label: '投入重量', value: o.input_weight, num: true, kind: 'weight', suffix: ' kg' },
    { label: '印染总重量', value: o.output_weight ?? o.input_weight, num: true, kind: 'weight', suffix: ' kg' },
    { label: '印染日期', value: o.dyeing_date || '—' },
  ];
});

/** 收集表单值（供父级弹窗的确认按钮直接调用） */
function collect() {
  return {
    supplier: form.supplier || null,
    unitPrice: form.unitPrice === undefined ? null : Number(form.unitPrice),
    width: form.width === undefined ? null : Number(form.width),
    dyeingDate: form.dyeingDate || null,
    remark: form.remark || null,
  };
}

function submit() {
  emit('submit', collect());
}

function fill(record) {
  form.supplier = record?.supplier ?? '';
  form.unitPrice = record?.unit_price ?? undefined;
  form.width = record?.width ?? undefined;
  form.dyeingDate = record?.dyeing_date ?? new Date().toISOString().slice(0, 10);
  form.remark = record?.remark ?? '';
}

defineExpose({ fill, collect, submit });
onMounted(() => fill(null));
watch(() => props.order, (o) => fill(o));
</script>

<style scoped>
.dyeing-card { display: flex; flex-direction: column; gap: var(--xl-space-4); }
.dyeing-card__head { display: flex; align-items: center; justify-content: space-between; }
.dyeing-card__no .label, .dyeing-card__unit .label { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); margin-right: var(--xl-space-2); }
.dyeing-card__no .value { font-weight: var(--xl-font-weight-semibold); font-size: var(--xl-font-size-base); }
.dyeing-card__unit .value { font-weight: var(--xl-font-weight-medium); }
.dyeing-card__unit .value.is-placeholder { color: var(--xl-color-text-disabled); font-weight: var(--xl-font-weight-regular); }

.dyeing-card__readonly {
  display: flex; align-items: center; gap: var(--xl-space-2);
  padding: var(--xl-space-3) var(--xl-space-4);
  background: var(--xl-color-bg-hover);
  border-radius: var(--xl-radius-md);
  width: fit-content;
}
.dyeing-card__readonly .label { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }
.dyeing-card__readonly .unit { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
.dyeing-card__readonly :deep(.xl-readonly-value) { font-size: var(--xl-font-size-lg); font-weight: var(--xl-font-weight-semibold); color: var(--xl-color-text-primary); }
.hint-icon { color: var(--xl-color-text-secondary); cursor: help; }
.dyeing-card__note { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-disabled); }

.dyeing-card__footer {
  display: flex; justify-content: flex-end; gap: var(--xl-space-2);
  padding-top: var(--xl-space-4); border-top: 1px solid var(--xl-color-border);
}
</style>
