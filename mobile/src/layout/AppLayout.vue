<template>
  <div class="app-layout">
    <!-- 主内容区 -->
    <div class="app-layout__content">
      <router-view />
    </div>

    <!-- 底部 TabBar（仅在 Tab 主页显示） -->
    <van-tabbar
      v-if="showTabBar"
      :modelValue="activeTab"
      route
      class="app-layout__tabbar"
      @change="onTabChange"
    >
      <van-tabbar-item
        v-for="item in tabItems"
        :key="item.key"
        :name="item.key"
        :to="{ name: item.key }"
        :icon="item.icon"
      >
        {{ item.label }}
      </van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();

const tabItems = [
  { key: 'dashboard', label: '看板', icon: 'apps-o' },
  { key: 'production', label: '生产', icon: 'orders-o' },
  { key: 'base-data', label: '数据', icon: 'records' },
  { key: 'reports', label: '报表', icon: 'chart-trending-o' },
  { key: 'profile', label: '我的', icon: 'contact' },
];

const activeTab = computed(() => {
  const path = route.path.replace(/^\//, '');
  const found = tabItems.find((t) => t.key === path);
  return found ? found.key : 'dashboard';
});

const showTabBar = computed(() => {
  const path = route.path.replace(/^\//, '');
  return tabItems.some((t) => t.key === path);
});

function onTabChange() {
  // route 模式下 Tabbar 自动跳转，此处无需处理
}
</script>

<style scoped>
.app-layout {
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.app-layout__content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
}

.app-layout__tabbar {
  flex-shrink: 0;
  box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.04);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
</style>