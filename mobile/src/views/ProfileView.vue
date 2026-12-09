<template>
  <div class="m-page">
    <div class="m-page-header">
      <h2 class="m-page-title">我的</h2>
    </div>

    <!-- 用户信息卡 -->
    <div class="profile-card">
      <div class="profile-card__avatar">{{ avatarText }}</div>
      <div class="profile-card__info">
        <div class="profile-card__name">{{ user?.displayName || user?.username || '—' }}</div>
        <div class="profile-card__role">
          <van-tag :type="roleTagType" plain>{{ roleText }}</van-tag>
          <span class="profile-card__username">@{{ user?.username }}</span>
        </div>
      </div>
    </div>

    <!-- 功能列表 -->
    <van-cell-group inset style="margin-bottom: 12px;">
      <van-cell title="客户管理" is-link @click="$router.push({ name: 'customers' })" />
      <van-cell title="供应商管理" is-link @click="$router.push({ name: 'suppliers' })" />
      <van-cell title="机台管理" is-link @click="$router.push({ name: 'machines' })" />
    </van-cell-group>

    <!-- 退出按钮 -->
    <van-button
      block
      plain
      type="danger"
      style="margin-top: 24px;"
      @click="handleLogout"
    >
      退出登录
    </van-button>

    <div class="profile-footer">复合面料生产管理系统 · 移动端 v1.0.0</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog } from 'vant';
import { useAuthStore } from '@/stores/auth.js';

const router = useRouter();
const auth = useAuthStore();

const user = computed(() => auth.user);
const avatarText = computed(() => (user.value?.displayName || user.value?.username || '?').slice(0, 1));
const roleText = computed(() => ({ admin: '管理员', operator: '操作员', viewer: '只读' }[auth.role] || auth.role));
const roleTagType = computed(() => ({ admin: 'danger', operator: 'primary', viewer: 'default' }[auth.role] || 'default'));

async function handleLogout() {
  try {
    await showConfirmDialog({ title: '确认退出', message: '确定要退出登录吗？' });
  } catch { return; }
  await auth.logout();
  router.replace({ name: 'login' });
}
</script>

<style scoped>
.m-page {
  padding: var(--sp-4);
  padding-bottom: calc(50px + var(--sp-4));
}

.profile-card {
  display: flex;
  align-items: center;
  gap: var(--sp-4);
  background: linear-gradient(135deg, #1677ff, #4096ff);
  border-radius: var(--radius-lg);
  padding: var(--sp-5);
  margin-bottom: var(--sp-4);
  color: #fff;
}
.profile-card__avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.25);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 600;
  flex-shrink: 0;
}
.profile-card__info { flex: 1; }
.profile-card__name { font-size: var(--fs-xl); font-weight: 600; }
.profile-card__role { display: flex; align-items: center; gap: var(--sp-2); margin-top: var(--sp-1); }
.profile-card__username { font-size: var(--fs-xs); opacity: 0.8; }

.profile-footer {
  text-align: center;
  margin-top: var(--sp-6);
  font-size: var(--fs-xs);
  color: var(--m-text-tertiary);
}
</style>