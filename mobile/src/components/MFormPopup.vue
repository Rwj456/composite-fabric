<template>
  <van-popup
    position="bottom"
    round
    :style="{ height: '85vh' }"
    :modelValue="visible"
    @update:modelValue="$emit('update:visible', $event)"
  >
    <div class="m-form-popup">
      <div class="m-form-popup__header">
        <span class="m-form-popup__title">{{ title }}</span>
        <van-icon name="cross" class="m-form-popup__close" @click="$emit('update:visible', false)" />
      </div>
      <div class="m-form-popup__body">
        <slot />
      </div>
      <div class="m-form-popup__footer">
        <van-button block plain @click="$emit('update:visible', false)">取消</van-button>
        <van-button
          block
          type="primary"
          :loading="saving"
          @click="$emit('submit')"
        >保存</van-button>
      </div>
    </div>
  </van-popup>
</template>

<script setup>
defineProps({
  visible: Boolean,
  title: { type: String, default: '编辑' },
  saving: Boolean,
});
defineEmits(['update:visible', 'submit']);
</script>

<style scoped>
.m-form-popup {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.m-form-popup__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-4);
  border-bottom: 1px solid var(--m-border);
  flex-shrink: 0;
}
.m-form-popup__title {
  font-size: var(--fs-lg);
  font-weight: 600;
}
.m-form-popup__close {
  font-size: 18px;
  color: var(--m-text-tertiary);
  padding: 4px;
}
.m-form-popup__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--sp-3) var(--sp-4);
}
.m-form-popup__footer {
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
  padding-bottom: calc(var(--sp-3) + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--m-border);
  flex-shrink: 0;
}
</style>