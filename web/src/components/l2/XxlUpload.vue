<template>
  <el-upload
    :auto-upload="false"
    :show-file-list="false"
    :limit="1"
    :accept="accept"
    drag
    class="xxl-upload"
    @change="onChange"
  >
    <el-icon class="xxl-upload__icon"><UploadFilled /></el-icon>
    <div class="xxl-upload__text">
      <p class="xxl-upload__title">{{ text }}</p>
      <p class="xxl-upload__hint">{{ hint }}</p>
    </div>
  </el-upload>
</template>

<script setup>
import { UploadFilled } from '@element-plus/icons-vue';

/**
 * XxlUpload · L2 文件选择（不上传，仅取文件交给父级解析）
 * 用于色号卡导入：父级拿到 File 后自行解析文本再调用 import 接口。
 */
defineProps({
  accept: { type: String, default: '.csv,.txt,.xlsx,.xls' },
  text: { type: String, default: '点击或拖拽文件到此处' },
  hint: { type: String, default: '支持 CSV / TXT / Excel' },
});
const emit = defineEmits(['file']);

function onChange(uploadFile) {
  if (uploadFile?.raw) emit('file', uploadFile.raw);
}
</script>

<style scoped>
.xxl-upload :deep(.el-upload-dragger) { padding: var(--xl-space-5); }
.xxl-upload__icon { font-size: 36px; color: var(--xl-color-text-disabled); }
.xxl-upload__title { margin: var(--xl-space-2) 0 0; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-regular); }
.xxl-upload__hint { margin: var(--xl-space-1) 0 0; font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }
</style>
