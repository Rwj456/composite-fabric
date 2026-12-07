<template>
  <el-dialog
    :model-value="modelValue"
    :title="title"
    :width="width"
    :top="top"
    :close-on-click-modal="false"
    :destroy-on-close="destroyOnClose"
    append-to-body
    @update:model-value="onVisible"
    @closed="$emit('closed')"
  >
    <div class="xxl-modal__body"><slot /></div>

    <template #footer>
      <slot name="footer">
        <XxlButton @click="onCancel">{{ cancelText }}</XxlButton>
        <XxlButton
          :type="type === 'danger' ? 'danger' : 'primary'"
          :loading="loading"
          :disabled="confirmDisabled"
          @click="onConfirm"
        >{{ confirmText }}</XxlButton>
      </slot>
    </template>
  </el-dialog>
</template>

<script setup>
import { ElMessageBox } from 'element-plus';
import XxlButton from '../l1/XxlButton.vue';

/**
 * XxlModal · L2 弹窗
 * - type='danger'：确认前先弹二次确认（防误删）
 * - 默认禁止点击遮罩关闭，避免表单误丢
 */
const props = defineProps({
  modelValue: Boolean,
  title: { type: String, default: '' },
  width: { type: [String, Number], default: '560px' },
  top: { type: String, default: '8vh' },
  type: { type: String, default: 'default' },   // default | danger
  loading: Boolean,
  confirmText: { type: String, default: '确定' },
  cancelText: { type: String, default: '取消' },
  confirmDisabled: Boolean,
  destroyOnClose: { type: Boolean, default: true },
  /** danger 模式的二次确认文案 */
  dangerText: { type: String, default: '该操作不可撤销，确认继续？' },
});
const emit = defineEmits(['update:modelValue', 'confirm', 'cancel', 'closed']);

function onVisible(v) { emit('update:modelValue', v); }

function onCancel() {
  emit('cancel');
  emit('update:modelValue', false);
}

async function onConfirm() {
  if (props.type === 'danger') {
    try {
      await ElMessageBox.confirm(props.dangerText, '危险操作确认', {
        type: 'warning',
        confirmButtonText: '确认执行',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      });
    } catch {
      return; // 用户取消
    }
  }
  emit('confirm');
}
</script>

<style scoped>
.xxl-modal__body { max-height: 62vh; overflow: auto; padding-right: 4px; }
</style>
