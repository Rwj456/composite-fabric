<template>
  <div class="layout">
    <!-- 侧边导航 -->
    <aside class="layout-sidebar" :class="{ 'is-collapsed': collapsed }">
      <!-- 品牌区 -->
      <div class="sidebar-brand">
        <div class="brand-logo">
          <span class="logo-icon">复</span>
        </div>
        <div v-show="!collapsed" class="brand-text">
          <strong class="brand-title">复合面料</strong>
          <span class="brand-subtitle">生产管理系统</span>
        </div>
      </div>

      <!-- 导航菜单 -->
      <el-scrollbar class="sidebar-nav">
        <el-menu
          :default-active="activePath"
          :collapse="collapsed"
          :collapse-transition="false"
          class="nav-menu"
          router
        >
          <template v-for="group in menuGroups" :key="group.name">
            <div v-if="!collapsed" class="nav-group-label">{{ group.name }}</div>
            <el-menu-item 
              v-for="item in group.items" 
              :key="item.path" 
              :index="item.path"
              class="nav-item"
            >
              <el-icon class="nav-icon"><component :is="item.icon" /></el-icon>
              <template #title>{{ item.title }}</template>
            </el-menu-item>
          </template>
        </el-menu>
      </el-scrollbar>

      <!-- 底部图例 -->
      <div class="sidebar-footer">
        <div v-show="!collapsed" class="footer-hint">损耗分档</div>
        <div class="footer-legend">
          <span class="legend-item">
            <i class="legend-dot good" />
            <span v-show="!collapsed" class="legend-text">≤5%</span>
          </span>
          <span class="legend-item">
            <i class="legend-dot warn" />
            <span v-show="!collapsed" class="legend-text">5~10%</span>
          </span>
          <span class="legend-item">
            <i class="legend-dot bad" />
            <span v-show="!collapsed" class="legend-text">&gt;10%</span>
          </span>
        </div>
      </div>
    </aside>

    <!-- 主内容区 -->
    <div class="layout-main">
      <!-- 顶部栏 -->
      <header class="layout-header">
        <div class="header-left">
          <button class="collapse-btn" @click="collapsed = !collapsed">
            <el-icon>
              <component :is="collapsed ? 'Expand' : 'Fold'" />
            </el-icon>
          </button>
          <el-breadcrumb separator="/" class="breadcrumb">
            <el-breadcrumb-item>{{ currentGroup }}</el-breadcrumb-item>
            <el-breadcrumb-item>{{ currentTitle }}</el-breadcrumb-item>
          </el-breadcrumb>
        </div>

        <div class="header-right">
          <el-tag :type="roleTagType" size="small" effect="light" class="role-tag">
            {{ roleText }}
          </el-tag>
          
          <el-dropdown trigger="click" @command="onCommand" class="user-dropdown">
            <span class="user-trigger">
              <el-avatar :size="32" class="user-avatar">{{ avatarText }}</el-avatar>
              <span class="user-name">{{ user?.displayName || user?.username }}</span>
              <el-icon class="dropdown-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile" :icon="User">
                  {{ user?.username }}
                </el-dropdown-item>
                <el-dropdown-item command="logout" divided :icon="SwitchButton">
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <!-- 页面内容 -->
      <main class="layout-content">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessageBox } from 'element-plus';
import { User, SwitchButton, ArrowDown } from '@element-plus/icons-vue';
import { useAuthStore } from '@/stores/auth.js';
import { routes } from '@/router/index.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const collapsed = ref(false);

const user = computed(() => auth.user);
const avatarText = computed(() => (user.value?.displayName || user.value?.username || '?').slice(0, 1));

const ROLE_TEXT = { admin: '管理员', operator: '操作员', viewer: '只读' };
const ROLE_TAG = { admin: 'danger', operator: 'primary', viewer: 'info' };
const roleText = computed(() => ROLE_TEXT[auth.role] || auth.role);
const roleTagType = computed(() => ROLE_TAG[auth.role] || 'info');

const activePath = computed(() => route.path);
const currentTitle = computed(() => route.meta.title || '');
const currentGroup = computed(() => route.meta.group || '');

/** 从路由表反推菜单 */
const menuGroups = computed(() => {
  const layoutRoute = routes.find((r) => r.path === '/');
  const groups = [];
  for (const child of layoutRoute?.children || []) {
    if (child.meta?.hidden) continue;
    const groupName = child.meta?.group || '其他';
    let g = groups.find((x) => x.name === groupName);
    if (!g) { g = { name: groupName, items: [] }; groups.push(g); }
    g.items.push({
      path: `/${child.path}`,
      title: child.meta?.title || child.name,
      icon: child.meta?.icon || 'Document',
    });
  }
  return groups;
});

async function onCommand(cmd) {
  if (cmd === 'logout') {
    try {
      await ElMessageBox.confirm('确认退出登录？', '提示', { 
        type: 'warning', 
        confirmButtonText: '退出', 
        cancelButtonText: '取消' 
      });
    } catch { return; }
    await auth.logout();
    router.replace({ name: 'login' });
  }
}
</script>

<style scoped>
.layout {
  display: flex;
  height: 100vh;
  overflow: hidden;
  background: var(--color-bg);
}

/* ---------- 侧边栏 ---------- */
.layout-sidebar {
  width: var(--sidebar-width);
  flex: 0 0 var(--sidebar-width);
  background: var(--sidebar-bg);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  transition: width var(--duration-slow) var(--ease-out),
              flex-basis var(--duration-slow) var(--ease-out);
}

.layout-sidebar.is-collapsed {
  width: var(--sidebar-width-collapsed);
  flex-basis: var(--sidebar-width-collapsed);
}

/* 品牌区 */
.sidebar-brand {
  height: var(--header-height);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--color-border-light);
  flex: 0 0 var(--header-height);
  overflow: hidden;
}

.brand-logo {
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  border-radius: var(--radius-md);
  background: linear-gradient(135deg, var(--blue-500), var(--blue-600));
  display: grid;
  place-items: center;
  box-shadow: var(--shadow-primary);
}

.logo-icon {
  color: white;
  font-weight: var(--font-weight-bold);
  font-size: var(--font-size-lg);
}

.brand-text {
  display: flex;
  flex-direction: column;
  white-space: nowrap;
  animation: slideIn 0.3s var(--ease-out);
}

.brand-title {
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  line-height: 1.2;
  color: var(--color-text);
}

.brand-subtitle {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  margin-top: 2px;
}

/* 导航区 */
.sidebar-nav {
  flex: 1;
  min-height: 0;
  padding: var(--space-3) 0;
}

.nav-menu {
  border: none;
  background: transparent;
}

.nav-menu :deep(.el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 2px var(--space-3);
  border-radius: var(--radius-sm);
  padding-left: var(--space-3) !important;
  transition: all var(--duration-fast) var(--ease-out);
}

.nav-menu :deep(.el-menu-item:hover) {
  background: var(--color-surface-hover);
}

.nav-menu :deep(.el-menu-item.is-active) {
  background: var(--color-primary-light);
  color: var(--color-primary);
  font-weight: var(--font-weight-medium);
}

.nav-menu :deep(.el-menu-item.is-active::before) {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  background: var(--color-primary);
  border-radius: 0 var(--radius-full) var(--radius-full) 0;
}

.nav-group-label {
  padding: var(--space-4) var(--space-4) var(--space-2);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.nav-icon {
  font-size: 18px;
  margin-right: var(--space-2);
}

/* 底部图例 */
.sidebar-footer {
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--color-border-light);
  font-size: var(--font-size-xs);
}

.footer-hint {
  color: var(--color-text-muted);
  margin-bottom: var(--space-2);
  font-weight: var(--font-weight-medium);
}

.footer-legend {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  display: inline-block;
  flex: 0 0 8px;
}

.legend-dot.good { background: var(--loss-good); }
.legend-dot.warn { background: var(--loss-warn); }
.legend-dot.bad { background: var(--loss-bad); }

.legend-text {
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
  font-size: 11px;
}

/* ---------- 主内容区 ---------- */
.layout-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* 顶部栏 */
.layout-header {
  height: var(--header-height);
  flex: 0 0 var(--header-height);
  background: var(--header-bg);
  backdrop-filter: blur(var(--header-blur));
  -webkit-backdrop-filter: blur(var(--header-blur));
  border-bottom: 1px solid var(--color-border-light);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-5);
  gap: var(--space-4);
  position: sticky;
  top: 0;
  z-index: 100;
}

.header-left {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.collapse-btn {
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border: none;
  background: transparent;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--color-text-secondary);
  transition: all var(--duration-fast);
}

.collapse-btn:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.breadcrumb {
  font-size: var(--font-size-sm);
}

.header-right {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.role-tag {
  font-weight: var(--font-weight-medium);
}

.user-dropdown {
  outline: none;
}

.user-trigger {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
  transition: background var(--duration-fast);
}

.user-trigger:hover {
  background: var(--color-surface-hover);
}

.user-avatar {
  background: linear-gradient(135deg, var(--blue-500), var(--blue-600));
  color: white;
  font-weight: var(--font-weight-medium);
  font-size: var(--font-size-sm);
}

.user-name {
  font-size: var(--font-size-sm);
  color: var(--color-text);
  font-weight: var(--font-weight-medium);
}

.dropdown-arrow {
  font-size: 12px;
  color: var(--color-text-muted);
  transition: transform var(--duration-fast);
}

.user-trigger:hover .dropdown-arrow {
  transform: translateY(2px);
}

/* 页面内容 */
.layout-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: var(--color-bg);
}
</style>