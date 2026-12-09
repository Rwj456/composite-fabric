<template>
  <div class="login">
    <div class="login__card">
      <div class="login__brand">
        <div class="login__logo">复</div>
        <h1 class="login__title">复合面料生产管理系统</h1>
        <p class="login__subtitle">白胚 · 分配 · 印染 · 摇绒 · 损耗核算</p>
      </div>

      <el-form ref="formRef" :model="form" :rules="rules" size="large" @submit.prevent="submit">
        <XxlFormItem prop="username">
          <XxlInput v-model="form.username" placeholder="用户名" clearable @enter="submit">
            <template #prefix><el-icon><User /></el-icon></template>
          </XxlInput>
        </XxlFormItem>
        <XxlFormItem prop="password">
          <XxlInput
            v-model="form.password"
            type="password"
            show-password
            placeholder="密码"
            @enter="submit"
          >
            <template #prefix><el-icon><Lock /></el-icon></template>
          </XxlInput>
        </XxlFormItem>

        <XxlButton type="primary" class="login__submit" size="large" :loading="loading" @click="submit">
          登 录
        </XxlButton>
      </el-form>

      <div v-if="accounts.length" class="login__hint">
        <p>演示账号（开发种子数据）</p>
        <div class="login__accounts">
          <span v-for="a in accounts" :key="a.u" class="login__account" @click="pick(a)">
            <b>{{ a.u }}</b> / {{ a.p }} · {{ a.r }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { User, Lock } from '@element-plus/icons-vue';
import { XxlFormItem, XxlInput, XxlButton } from '@/components/index.js';
import { useAuthStore } from '@/stores/auth.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const formRef = ref(null);
const loading = ref(false);
const form = reactive({ username: '', password: '' });

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

// 种子账号（仅开发环境展示，便于演示；生产构建不渲染）
const accounts = import.meta.env.DEV
  ? [
      { u: 'admin', p: 'admin123', r: '管理员' },
      { u: 'operator', p: 'operator123', r: '操作员' },
      { u: 'viewer', p: 'viewer123', r: '只读' },
    ]
  : [];

function pick(a) {
  form.username = a.u;
  form.password = a.p;
}

async function submit() {
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  loading.value = true;
  try {
    const user = await auth.login(form.username, form.password);
    ElMessage.success(`欢迎回来，${user.displayName || user.username}`);
    router.replace(route.query.redirect || { name: 'dashboard' });
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login {
  min-height: 100vh; display: grid; place-items: center;
  background:
    radial-gradient(1000px 500px at 15% 0%, var(--xl-color-primary-100), transparent 60%),
    var(--xl-color-bg-page);
  padding: var(--xl-space-6);
}
.login__card {
  width: 100%; max-width: 400px;
  background: var(--xl-color-bg-container);
  border: 1px solid var(--xl-color-border);
  border-radius: var(--xl-radius-lg);
  box-shadow: var(--xl-shadow-lg);
  padding: var(--xl-space-10) var(--xl-space-8) var(--xl-space-8);
}
.login__brand { text-align: center; margin-bottom: var(--xl-space-8); }
.login__logo {
  width: 56px; height: 56px; margin: 0 auto var(--xl-space-4);
  border-radius: var(--xl-radius-lg);
  background: var(--xl-color-primary-500);
  color: #fff; display: grid; place-items: center;
  font-size: var(--xl-font-size-2xl); font-weight: var(--xl-font-weight-semibold);
}
.login__title { margin: 0; font-size: var(--xl-font-size-xl); font-weight: var(--xl-font-weight-semibold); }
.login__subtitle { margin: var(--xl-space-2) 0 0; font-size: var(--xl-font-size-sm); color: var(--xl-color-text-secondary); }

.login__submit { width: 100%; margin-top: var(--xl-space-2); }

.login__hint {
  margin-top: var(--xl-space-6); padding-top: var(--xl-space-4);
  border-top: 1px dashed var(--xl-color-border);
  font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary);
}
.login__hint p { margin: 0 0 var(--xl-space-2); }
.login__accounts { display: flex; flex-direction: column; gap: var(--xl-space-1); }
.login__account { cursor: pointer; padding: 2px 4px; border-radius: var(--xl-radius-sm); }
.login__account:hover { background: var(--xl-color-bg-hover); color: var(--xl-color-primary-600); }
</style>
