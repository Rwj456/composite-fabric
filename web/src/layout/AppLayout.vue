<template>
  <div class="layout">
    <!-- 侧边导航：按 meta.group 分组 -->
    <aside class="layout__aside" :class="{ 'is-collapsed': collapsed }">
      <div class="layout__brand">
        <div class="layout__logo">复</div>
        <div v-show="!collapsed" class="layout__brand-text">
          <strong>复合面料</strong>
          <span>生产管理系统</span>
        </div>
      </div>

      <el-scrollbar class="layout__menu-wrap">
        <el-menu
          :default-active="activePath"
          :collapse="collapsed"
          :collapse-transition="false"
          class="layout__menu"
          router
        >
          <template v-for="group in menuGroups" :key="group.name">
            <div v-if="!collapsed" class="layout__group">{{ group.name }}</div>
            <el-menu-item v-for="item in group.items" :key="item.path" :index="item.path">
              <el-icon><component :is="item.icon" /></el-icon>
              <template #title>{{ item.title }}</template>
            </el-menu-item>
          </template>
        </el-menu>
      </el-scrollbar>

      <div class="layout__footer">
        <span v-show="!collapsed" class="layout__loss-hint">损耗分档</span>
        <div class="layout__legend">
          <span class="legend-item"><i class="dot is-good" /><span v-show="!collapsed">≤5%</span></span>
          <span class="legend-item"><i class="dot is-warn" /><span v-show="!collapsed">5~10%</span></span>
          <span class="legend-item"><i class="dot is-bad" /><span v-show="!collapsed">&gt;10%</span></span>
        </div>
      </div>
    </aside>

    <!-- 主区 -->
    <div class="layout__main">
      <header class="layout__header xl-no-print">
        <div class="layout__header-left">
          <el-button text class="layout__collapse" @click="collapsed = !collapsed">
            <el-icon><component :is="collapsed ? 'Expand' : 'Fold'" /></el-icon>
          </el-button>
          <el-breadcrumb separator="/">
            <el-breadcrumb-item>{{ currentGroup }}</el-breadcrumb-item>
            <el-breadcrumb-item>{{ currentTitle }}</el-breadcrumb-item>
          </el-breadcrumb>
        </div>

        <div class="layout__header-right">
          <el-tag :type="roleTagType" size="small" effect="plain">{{ roleText }}</el-tag>
          <el-dropdown trigger="click" @command="onCommand">
            <span class="layout__user">
              <el-avatar :size="28" class="layout__avatar">{{ avatarText }}</el-avatar>
              <span class="layout__username">{{ user?.displayName || user?.username }}</span>
              <el-icon><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile" :icon="User">{{ user?.username }}</el-dropdown-item>
                <el-dropdown-item command="logout" divided :icon="SwitchButton">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="layout__content">
        <router-view v-slot="{ Component }">
          <transition name="xl-fade" mode="out-in">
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
import { User, SwitchButton } from '@element-plus/icons-vue';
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

/** 从路由表反推菜单（单一数据源）；meta.hidden 的路由（如详情编辑页）不出现在菜单 */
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
      await ElMessageBox.confirm('确认退出登录？', '提示', { type: 'warning', confirmButtonText: '退出', cancelButtonText: '取消' });
    } catch { return; }
    await auth.logout();
    router.replace({ name: 'login' });
  }
}
</script>

<style scoped>
.layout { display: flex; height: 100vh; overflow: hidden; }

/* ---------- 侧边栏 ---------- */
.layout__aside {
  width: 216px;
  flex: 0 0 216px;
  background: var(--xl-color-bg-container);
  border-right: 1px solid var(--xl-color-border);
  display: flex;
  flex-direction: column;
  transition: width var(--xl-duration-base) var(--xl-easing-standard),
              flex-basis var(--xl-duration-base) var(--xl-easing-standard);
}
.layout__aside.is-collapsed { width: 64px; flex-basis: 64px; }

.layout__brand {
  height: 56px;
  display: flex;
  align-items: center;
  gap: var(--xl-space-3);
  padding: 0 var(--xl-space-4);
  border-bottom: 1px solid var(--xl-color-border);
  flex: 0 0 56px;
  overflow: hidden;
}
.layout__logo {
  width: 32px; height: 32px; flex: 0 0 32px;
  border-radius: var(--xl-radius-md);
  background: var(--xl-color-primary-500);
  color: var(--xl-color-text-inverse);
  display: grid; place-items: center;
  font-weight: var(--xl-font-weight-semibold);
  font-size: var(--xl-font-size-lg);
}
.layout__brand-text { display: flex; flex-direction: column; white-space: nowrap; }
.layout__brand-text strong { font-size: var(--xl-font-size-base); line-height: 1.2; }
.layout__brand-text span { font-size: var(--xl-font-size-xs); color: var(--xl-color-text-secondary); }

.layout__menu-wrap { flex: 1; min-height: 0; }
.layout__menu { border: none; background: transparent; }
.layout__menu :deep(.el-menu-item) { height: 42px; line-height: 42px; margin: 2px 8px; border-radius: var(--xl-radius-sm); }
.layout__menu :deep(.el-menu-item.is-active) {
  background: var(--xl-color-primary-100);
  color: var(--xl-color-primary-700);
  font-weight: var(--xl-font-weight-medium);
}
.layout__group {
  padding: var(--xl-space-4) var(--xl-space-4) var(--xl-space-2);
  font-size: var(--xl-font-size-xs);
  color: var(--xl-color-text-secondary);
  letter-spacing: 0.04em;
}

.layout__footer {
  padding: var(--xl-space-3) var(--xl-space-4);
  border-top: 1px solid var(--xl-color-border);
  font-size: var(--xl-font-size-xs);
  color: var(--xl-color-text-secondary);
}
.layout__loss-hint { display: block; margin-bottom: var(--xl-space-1); }
.layout__legend { display: flex; align-items: center; gap: var(--xl-space-3); flex-wrap: wrap; }
.layout__legend .legend-item { display: inline-flex; align-items: center; gap: 4px; }
.layout__legend .dot { width: 8px; height: 8px; border-radius: var(--xl-radius-full); display: inline-block; flex: 0 0 8px; }
.dot.is-good { background: var(--xl-loss-good); }
.dot.is-warn { background: var(--xl-loss-warn); }
.dot.is-bad { background: var(--xl-loss-bad); }

/* ---------- 主区 ---------- */
.layout__main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.layout__header {
  height: 56px; flex: 0 0 56px;
  background: var(--xl-color-bg-container);
  border-bottom: 1px solid var(--xl-color-border);
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 var(--xl-space-4);
  gap: var(--xl-space-4);
}
.layout__header-left { display: flex; align-items: center; gap: var(--xl-space-3); min-width: 0; }
.layout__collapse { padding: 4px; }
.layout__header-right { display: flex; align-items: center; gap: var(--xl-space-3); }
.layout__user { display: flex; align-items: center; gap: var(--xl-space-2); cursor: pointer; outline: none; }
.layout__avatar { background: var(--xl-color-primary-500); color: #fff; font-size: 13px; }
.layout__username { font-size: var(--xl-font-size-sm); color: var(--xl-color-text-regular); }

.layout__content { flex: 1; min-height: 0; overflow: auto; background: var(--xl-color-bg-page); }
</style>
