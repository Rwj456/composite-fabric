/**
 * 路由表。
 * meta.title 用于面包屑与页面标题；meta.public 免登录；meta.writeOnly 仅 operator/admin 可进入。
 */
import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth.js';

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', public: true, blank: true },
  },
  {
    path: '/',
    component: () => import('@/layout/AppLayout.vue'),
    redirect: '/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { title: '生产看板', icon: 'Odometer', group: '概览' },
      },
      {
        path: 'customers',
        name: 'customers',
        component: () => import('@/views/CustomerView.vue'),
        meta: { title: '客户管理', icon: 'User', group: '基础数据' },
      },
      {
        path: 'suppliers',
        name: 'suppliers',
        component: () => import('@/views/SupplierView.vue'),
        meta: { title: '供应商管理', icon: 'Van', group: '基础数据' },
      },
      {
        path: 'machines',
        name: 'machines',
        component: () => import('@/views/MachineView.vue'),
        meta: { title: '机台管理', icon: 'Cpu', group: '基础数据' },
      },
      {
        path: 'color-codes',
        name: 'color-codes',
        component: () => import('@/views/ColorCodeView.vue'),
        meta: { title: '色号管理', icon: 'Collection', group: '基础数据' },
      },
      {
        path: 'customer-colors',
        name: 'customer-colors',
        component: () => import('@/views/CustomerColorView.vue'),
        meta: { title: '生产单元', icon: 'Grid', group: '基础数据' },
      },
      {
        path: 'grey-batches',
        name: 'grey-batches',
        component: () => import('@/views/GreyBatchView.vue'),
        meta: { title: '白胚采购', icon: 'Box', group: '白胚管理' },
      },
      {
        path: 'allocations',
        name: 'allocations',
        component: () => import('@/views/AllocationView.vue'),
        meta: { title: '白胚分配', icon: 'Share', group: '白胚管理' },
      },
      {
        path: 'dyeing-orders',
        name: 'dyeing-orders',
        component: () => import('@/views/DyeingOrderView.vue'),
        meta: { title: '印染工单', icon: 'MagicStick', group: '生产管理' },
      },
      {
        path: 'tiedye-orders',
        name: 'tiedye-orders',
        component: () => import('@/views/TiedyeOrderView.vue'),
        meta: { title: '扎染工单', icon: 'Opportunity', group: '生产管理' },
      },
      {
        path: 'brushing-orders',
        name: 'brushing-orders',
        component: () => import('@/views/BrushingOrderView.vue'),
        meta: { title: '摇绒工单', icon: 'Brush', group: '生产管理' },
      },
      {
        path: 'composite-orders',
        name: 'composite-orders',
        component: () => import('@/views/CompositeOrderView.vue'),
        meta: { title: '复合工单', icon: 'CopyDocument', group: '生产管理' },
      },
      {
        path: 'finished-sheets',
        name: 'finished-sheets',
        component: () => import('@/views/FinishedSheetListView.vue'),
        meta: { title: '成品细码单', icon: 'Tickets', group: '生产管理' },
      },
      {
        path: 'finished-sheets/:id',
        name: 'finished-sheet-edit',
        component: () => import('@/views/FinishedSheetEditView.vue'),
        meta: { title: '细码单录入', hidden: true, writeOnly: true },
      },
      {
        path: 'reports/loss',
        name: 'loss-report',
        component: () => import('@/views/LossReportView.vue'),
        meta: { title: '损耗报表', icon: 'TrendCharts', group: '统计报表' },
      },
      {
        path: 'product-stock',
        name: 'product-stock',
        component: () => import('@/views/ProductStockView.vue'),
        meta: { title: '成品库存', icon: 'Box', group: '统计报表' },
      },
      {
        path: 'reports/production',
        name: 'production-report',
        component: () => import('@/views/ProductionReportView.vue'),
        meta: { title: '产量报表', icon: 'DataLine', group: '统计报表' },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({
  history: createWebHistory(),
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
  document.title = to.meta.title ? `${to.meta.title} · 复合面料生产管理系统` : '复合面料生产管理系统';
});

/** 供侧边菜单复用（单一数据源，避免菜单与路由两处维护） */
export { routes };
export default router;
