/**
 * useListPage — 列表页通用逻辑 composable。
 *
 * 收敛 9+ 个列表视图中完整复制的分页/搜索/加载更多逻辑：
 *   const { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search } =
 *     useListPage((params) => customerApi.list(params));
 *
 * 约定：fetcher 返回 { list, total }；keyword 非空时自动附加 keyword 参数。
 */
import { ref, onMounted } from 'vue';

/**
 * @param {(params: object) => Promise<{ list: Array, total: number }>} fetcher 列表接口
 * @param {{ pageSize?: number, auto?: boolean, extraParams?: () => object }} opts
 *   pageSize  每页条数（默认 20）
 *   auto      挂载时自动加载首页（默认 true）
 *   extraParams 额外查询参数（如状态筛选），每次 load 时调用
 */
export function useListPage(fetcher, opts = {}) {
  const { pageSize = 20, auto = true, extraParams = null } = opts;

  const keyword = ref('');
  const list = ref([]);
  const total = ref(0);
  const page = ref(1);
  const loading = ref(false);
  const loadingMore = ref(false);

  /** 加载指定页；p=1 重置列表，p>1 追加 */
  async function load(p = 1) {
    if (p === 1) loading.value = true;
    else loadingMore.value = true;
    page.value = p;
    try {
      const params = { page: p, pageSize };
      if (keyword.value) params.keyword = keyword.value;
      if (extraParams) Object.assign(params, extraParams());
      const data = await fetcher(params);
      if (p === 1) list.value = data?.list || [];
      else list.value = [...list.value, ...(data?.list || [])];
      total.value = data?.total || 0;
    } catch {
      /* 错误提示由共享 http 层全局 Toast 处理，此处静默 */
    } finally {
      loading.value = false;
      loadingMore.value = false;
    }
  }

  /** 追加下一页（防重入） */
  function loadMore() {
    if (loadingMore.value || loading.value) return;
    load(page.value + 1);
  }

  /** 搜索触发：重置到第 1 页 */
  function search() {
    load(1);
  }

  if (auto) onMounted(() => load(1));

  return { keyword, list, total, page, pageSize, loading, loadingMore, load, loadMore, search };
}

export default useListPage;