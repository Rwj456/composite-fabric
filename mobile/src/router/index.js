/**
 * 移动端路由表。
 * meta.title 用于页面标题；meta.tab 标记底部导航；meta.public 免登录。
 */
import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth.js';

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: () => import('@/layout/AppLayout.vue'),
    redirect: '/dashboard',
    children: [
      /* ---- Tab 页面 ---- */
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { title: '看板', tab: true, tabIcon: 'Applicate' },
      },
      {
        path: 'production',
        name: 'production',
        component: () => import('@/views/ProductionCenterView.vue'),
        meta: { title: '生产', tab: true, tabIcon: 'UnorderedList' },
      },
      {
        path: 'base-data',
        name: 'base-data',
        component: () => import('@/views/BaseDataView.vue'),
        meta: { title: '数据', tab: true, tabIcon: 'Appstore' },
      },
      {
        path: 'reports',
        name: 'reports',
        component: () => import('@/views/ReportsView.vue'),
        meta: { title: '报表', tab: true, tabIcon: 'FileText' },
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('@/views/ProfileView.vue'),
        meta: { title: '我的', tab: true, tabIcon: 'User' },
      },

      /* ---- 子页面（不在 Tab 中） ---- */
      // 基础数据
      { path: 'customers', name: 'customers', component: () => import('@/views/CustomerView.vue'), meta: { title: '客户管理' } },
      { path: 'suppliers', name: 'suppliers', component: () => import('@/views/SupplierView.vue'), meta: { title: '供应商管理' } },
      { path: 'machines', name: 'machines', component: () => import('@/views/MachineView.vue'), meta: { title: '机台管理' } },
      { path: 'color-codes', name: 'color-codes', component: () => import('@/views/ColorCodeView.vue'), meta: { title: '色号管理' } },
      { path: 'customer-colors', name: 'customer-colors', component: () => import('@/views/CustomerColorView.vue'), meta: { title: '生产单元' } },
      // 白胚管理
      { path: 'grey-batches', name: 'grey-batches', component: () => import('@/views/GreyBatchView.vue'), meta: { title: '白胚采购' } },
      { path: 'allocations', name: 'allocations', component: () => import('@/views/AllocationView.vue'), meta: { title: '白胚分配' } },
      // 生产工单
      { path: 'dyeing-orders', name: 'dyeing-orders', component: () => import('@/views/DyeingOrderView.vue'), meta: { title: '印染工单' } },
      { path: 'tiedye-orders', name: 'tiedye-orders', component: () => import('@/views/TiedyeOrderView.vue'), meta: { title: '扎染工单' } },
      { path: 'brushing-orders', name: 'brushing-orders', component: () => import('@/views/BrushingOrderView.vue'), meta: { title: '摇绒工单' } },
      { path: 'composite-orders', name: 'composite-orders', component: () => import('@/views/CompositeOrderView.vue'), meta: { title: '复合工单' } },
      { path: 'finished-sheets', name: 'finished-sheets', component: () => import('@/views/FinishedSheetListView.vue'), meta: { title: '成品细码单' } },
      { path: 'finished-sheets/new', name: 'finished-sheet-new', component: () => import('@/views/FinishedSheetEditView.vue'), meta: { title: '新建细码单', writeOnly: true } },
      { path: 'finished-sheets/:id', name: 'finished-sheet-edit', component: () => import('@/views/FinishedSheetEditView.vue'), meta: { title: '细码单录入', writeOnly: true } },
      // 报表
      { path: 'reports/loss', name: 'loss-report', component: () => import('@/views/LossReportView.vue'), meta: { title: '损耗报表' } },
      { path: 'reports/production', name: 'production-report', component: () => import('@/views/ProductionReportView.vue'), meta: { title: '产量报表' } },
      { path: 'product-stock', name: 'product-stock', component: () => import('@/views/ProductStockView.vue'), meta: { title: '成品库存' } },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.ready) await auth.restore();

  if (to.meta.public) {
    return auth.isLoggedIn ? { name: 'dashboard' } : true;
  }
  if (!auth.isLoggedIn) {
    return { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} };
  }
  // 写操作页面（录入/编辑）仅 operator/admin 可进入；viewer 只读浏览
  if (to.meta.writeOnly && !auth.canWrite) {
    return { name: 'dashboard' };
  }
  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · 复合面料移动端` : '复合面料移动端';
});

export { routes };
export default router;