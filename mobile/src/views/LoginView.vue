<template>
  <div class="login">
    <div class="login__card">
      <div class="login__brand">
        <div class="login__logo">复</div>
        <h1 class="login__title">复合面料生产管理系统</h1>
        <p class="login__subtitle">白胚 · 分配 · 印染 · 摇绒 · 损耗核算</p>
      </div>

      <van-form @submit="submit">
        <van-field
          v-model="form.username"
          label="用户名"
          placeholder="请输入用户名"
          clearable
          required
        />
        <van-field
          v-model="form.password"
          label="密码"
          placeholder="请输入密码"
          type="password"
          clearable
          required
        />
        <van-button
          type="primary"
          block
          :loading="loading"
          :disabled="!form.username || !form.password"
          native-type="submit"
          style="margin-top: 16px;"
        >
          登 录
        </van-button>
      </van-form>

      <div v-if="accounts.length" class="login__hint">
        <p>演示账号</p>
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
import { showToast } from 'vant';
import { useAuthStore } from '@/stores/auth.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const loading = ref(false);
const form = reactive({ username: '', password: '' });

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
  if (!form.username || !form.password) {
    showToast('请输入用户名和密码');
    return;
  }
  loading.value = true;
  try {
    const user = await auth.login(form.username, form.password);
    showToast({ type: 'success', message: `欢迎回来，${user.displayName || user.username}` });
    router.replace(route.query.redirect || { name: 'dashboard' });
  } catch (e) {
    showToast({ type: 'fail', message: e.message || '登录失败' });
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, #e6f4ff 0%, #f5f5f5 100%);
  padding: var(--sp-4);
}
.login__card {
  width: 100%;
  max-width: 360px;
  background: var(--m-white);
  border-radius: var(--radius-lg);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
  padding: var(--sp-6) var(--sp-5) var(--sp-5);
}
.login__brand {
  text-align: center;
  margin-bottom: var(--sp-6);
}
.login__logo {
  width: 56px;
  height: 56px;
  margin: 0 auto var(--sp-3);
  border-radius: var(--radius-lg);
  background: #1677ff;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28px;
  font-weight: 600;
}
.login__title {
  margin: 0;
  font-size: var(--fs-xl);
  font-weight: 600;
}
.login__subtitle {
  margin: var(--sp-1) 0 0;
  font-size: var(--fs-sm);
  color: var(--m-text-secondary);
}
.login__hint {
  margin-top: var(--sp-5);
  padding-top: var(--sp-4);
  border-top: 1px dashed var(--m-border);
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
}
.login__hint p { margin: 0 0 var(--sp-2); }
.login__accounts {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}
.login__account {
  cursor: pointer;
  padding: 2px 4px;
  border-radius: var(--radius-sm);
}
.login__account:active { background: #f5f5f5; }
</style>