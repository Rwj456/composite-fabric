/**
 * 前端集成验证脚本（Node，走 Vite dev server 代理，模拟浏览器行为）。
 * 目的：验证前端 API 客户端所依赖的每个端点都可用、字段名与视图映射一致。
 * 运行：node scripts/verify-frontend.mjs
 */
// 默认无 BASE 时自动起隔离测试服务器（独立测试库+端口 3101），不污染真实库；
// 设置 BASE 环境变量则连指定地址（如 http://localhost:5173 走 Vite 代理）。
const BASE_ENV = process.env.BASE || null;
let BASE = BASE_ENV;
let testSrv = null;

let pass = 0; let fail = 0; const failures = [];
let accessToken = '';

function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; failures.push(`${name} ${extra}`); console.log(`  ✗ ${name} ${extra}`); }
}

async function call(method, path, { body, token, raw } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}

async function main() {
  if (!BASE) {
    const { startTestServer } = await import('../../server/scripts/testServer.js');
    testSrv = await startTestServer({ port: 3101, dbFile: './data/composite_fabric_verify.db' });
    BASE = testSrv.baseUrl;
    console.log(`（隔离测试服务器：${BASE}，测试库 composite_fabric_verify.db，测后自动清理）`);
  }
  console.log('\n=== 复合面料生产管理系统 · 前端集成验证 ===\n');

  // ---------- 1. 认证 ----------
  console.log('[1] 认证链路');
  const login = await call('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' } });
  check('登录成功 (code=0)', login.code === 0, JSON.stringify(login).slice(0, 120));
  check('返回 accessToken', Boolean(login.data?.accessToken));
  check('返回 user.role=admin', login.data?.user?.role === 'admin');
  accessToken = login.data?.accessToken;

  const me = await call('GET', '/api/auth/me', { token: accessToken });
  check('GET /auth/me 可用', me.code === 0 && me.data?.username === 'admin');

  const noAuth = await call('GET', '/api/dashboard/summary');
  check('未带令牌返回 401', noAuth.status === 401 || noAuth.code === 401);

  // ---------- 2. 看板 ----------
  console.log('\n[2] 看板 /dashboard/summary');
  const dash = await call('GET', '/api/dashboard/summary', { token: accessToken });
  const d = dash.data || {};
  check('units.total 存在', typeof d.units?.total === 'number');
  check('inventory.remainWeight 存在', typeof d.inventory?.remainWeight === 'number');
  check('pendingOrders.total 存在', typeof d.pendingOrders?.total === 'number');
  check('loss.monthLossLevel 存在', typeof d.loss?.monthLossLevel === 'string');
  check('loss.distribution.good 存在', typeof d.loss?.distribution?.good === 'number');
  check('recent.dyeingOrders 是数组', Array.isArray(d.recent?.dyeingOrders));
  check('recent.brushingOrders 是数组', Array.isArray(d.recent?.brushingOrders));

  // ---------- 3. 客户 ----------
  console.log('\n[3] 客户 /customers');
  const cust = await call('GET', '/api/customers?page=1&pageSize=10', { token: accessToken });
  check('列表返回 list/total', Array.isArray(cust.data?.list) && typeof cust.data?.total === 'number');
  const custOpts = await call('GET', '/api/customers/options', { token: accessToken });
  check('options 返回数组', Array.isArray(custOpts.data));
  check('options 项含 id/code/name', custOpts.data?.[0] && 'id' in custOpts.data[0] && 'code' in custOpts.data[0]);

  // ---------- 4. 色号 ----------
  console.log('\n[4] 色号 /color-codes');
  const col = await call('GET', '/api/color-codes?page=1&pageSize=10', { token: accessToken });
  check('列表返回 list/total', Array.isArray(col.data?.list));
  check('项含 unit_count 字段', col.data?.list?.[0] === undefined || 'unit_count' in col.data.list[0]);
  const cats = await call('GET', '/api/color-codes/categories', { token: accessToken });
  check('categories 返回数组', Array.isArray(cats.data));

  // ---------- 5. 生产单元 ----------
  console.log('\n[5] 生产单元 /customer-colors');
  const cc = await call('GET', '/api/customer-colors?page=1&pageSize=5', { token: accessToken });
  check('列表返回 list/total', Array.isArray(cc.data?.list));
  const unit = cc.data?.list?.[0] || {};
  check('decorate 含 status_label', 'status_label' in unit, `keys=${Object.keys(unit).slice(0, 8)}`);
  check('decorate 含 loss_level', 'loss_level' in unit);
  check('decorate 含 grey_weight', 'grey_weight' in unit);

  const sel = await call('GET', '/api/customer-colors/selector', { token: accessToken });
  check('selector 返回数组', Array.isArray(sel.data));
  check('selector 项为 camelCase', sel.data?.[0] && 'customerId' in sel.data[0] && 'label' in sel.data[0]);

  const mx = await call('GET', '/api/customer-colors/matrix', { token: accessToken });
  check('matrix.customers 是数组', Array.isArray(mx.data?.customers));
  check('matrix.colors 是数组', Array.isArray(mx.data?.colors));
  check('matrix.cells 是对象映射', mx.data?.cells && typeof mx.data.cells === 'object' && !Array.isArray(mx.data.cells));

  // ---------- 6. 白胚采购 ----------
  console.log('\n[6] 白胚采购 /grey-batches');
  const gb = await call('GET', '/api/grey-batches?page=1&pageSize=10', { token: accessToken });
  check('列表返回 list/total', Array.isArray(gb.data?.list));
  const batch = gb.data?.list?.[0] || {};
  for (const f of ['batch_no', 'unit_price', 'total_weight', 'unit_weight', 'remain_roll_count', 'status_label', 'allocation_count']) {
    check(`批次字段 ${f} 存在`, f in batch);
  }
  const inv = await call('GET', '/api/grey-batches/inventory', { token: accessToken });
  check('inventory camelCase 字段', typeof inv.data?.remainWeight === 'number' && typeof inv.data?.batchCount === 'number');
  const sup = await call('GET', '/api/grey-batches/suppliers', { token: accessToken });
  check('suppliers 返回数组', Array.isArray(sup.data));
  const allocOfBatch = await call('GET', `/api/grey-batches/${batch.id}/allocations`, { token: accessToken });
  check('批次分配明细返回 { batch, list }', Array.isArray(allocOfBatch.data?.list) && !!allocOfBatch.data?.batch);
  check('批次汇总为 camelCase（remainRollCount）', 'remainRollCount' in (allocOfBatch.data?.batch || {}));

  // ---------- 7. 印染 ----------
  console.log('\n[7] 印染 /dyeing-orders');
  const dye = await call('GET', '/api/dyeing-orders?page=1&pageSize=10', { token: accessToken });
  check('列表返回 list/total', Array.isArray(dye.data?.list));
  const drow = dye.data?.list?.[0] || {};
  for (const f of ['order_no', 'status_label', 'input_weight', 'output_weight']) {
    check(`印染字段 ${f} 存在`, f in drow);
  }
  check('output_weight === input_weight（A3）', drow.output_weight === drow.input_weight);

  // ---------- 8. 摇绒 + 损耗 ----------
  console.log('\n[8] 摇绒 /brushing-orders');
  const br = await call('GET', '/api/brushing-orders?page=1&pageSize=10', { token: accessToken });
  check('列表返回 list/total', Array.isArray(br.data?.list));
  const brow = br.data?.list?.[0] || {};
  for (const f of ['order_no', 'grey_weight', 'output_weight', 'loss_weight', 'loss_rate', 'loss_level', 'processing_fee']) {
    check(`摇绒字段 ${f} 存在`, f in brow);
  }
  // 校验损耗口径一致性
  if (brow.grey_weight) {
    const expect = (brow.grey_weight - brow.output_weight) / brow.grey_weight;
    check('损耗率口径正确', Math.abs(expect - brow.loss_rate) < 0.0002,
      `got ${brow.loss_rate} expect ${expect.toFixed(4)}`);
  }
  if (brow.unit_price && brow.output_weight) {
    check('加工费 = 单价 × 摇绒后重量',
      Math.abs(brow.unit_price * brow.output_weight - brow.processing_fee) < 0.02,
      `got ${brow.processing_fee}`);
  }
  const unitLoss = await call('GET', `/api/brushing-orders/unit-loss/${unit.id}`, { token: accessToken });
  check('unit-loss 返回 greyWeight', 'greyWeight' in (unitLoss.data || {}));
  check('unit-loss 返回 hasBrushing', 'hasBrushing' in (unitLoss.data || {}));

  // ---------- 9. 报表 ----------
  console.log('\n[9] 报表 /dashboard/reports/*');
  for (const g of ['unit', 'customer', 'color']) {
    const r = await call('GET', `/api/dashboard/reports/loss?groupBy=${g}`, { token: accessToken });
    check(`损耗报表 groupBy=${g}`, r.code === 0 && Array.isArray(r.data?.list));
    check(`  汇总含 avgLossRate`, 'avgLossRate' in (r.data?.summary || {}));
  }
  const lossRows = await call('GET', '/api/dashboard/reports/loss?groupBy=unit', { token: accessToken });
  const lr = lossRows.data?.list?.[0] || {};
  check('损耗行含 loss_level（分档）', 'loss_level' in lr);
  check('损耗行含 loss_rate_percent', 'loss_rate_percent' in lr);
  check('损耗行含 unitLabel（unit 分组）', 'unitLabel' in lr);

  const prod = await call('GET', '/api/dashboard/reports/production', { token: accessToken });
  check('产量报表返回 summary', 'totalProcessingFee' in (prod.data?.summary || {}));

  // ---------- 10. RBAC ----------
  console.log('\n[10] RBAC 权限边界');
  const viewerLogin = await call('POST', '/api/auth/login', { body: { username: 'viewer', password: 'viewer123' } });
  check('viewer 可登录', viewerLogin.code === 0);
  const viewerToken = viewerLogin.data?.accessToken;
  const forbidden = await call('POST', '/api/customers', {
    token: viewerToken,
    body: { code: `RBACTEST${Date.now()}`, name: '权限测试' },
  });
  check('viewer 写操作被拒 (403)', forbidden.status === 403 || forbidden.code === 403);

  // ---------- 11. 错误映射 ----------
  console.log('\n[11] 错误规范');
  const notFound = await call('GET', '/api/grey-batches/999999', { token: accessToken });
  check('不存在资源返回规范错误体', notFound.code !== 0 && typeof notFound.message === 'string');

  // ---------- 12. 刷新令牌 ----------
  console.log('\n[12] 刷新令牌（Cookie 轮换）');
  const loginRes = await call('POST', '/api/auth/login', { body: { username: 'admin', password: 'admin123' }, raw: true });
  // Node 18/20 无 getSetCookie，回退到 get('set-cookie')
  const rawCookies = loginRes.headers.getSetCookie?.()
    ?? (loginRes.headers.get('set-cookie') ? [loginRes.headers.get('set-cookie')] : []);
  const cookieHeader = rawCookies.map((c) => c.split(';')[0]).join('; ');
  check('登录下发 refresh Cookie', cookieHeader.includes('refresh_token'), cookieHeader.slice(0, 60));
  const refreshRes = await fetch(`${BASE}/api/auth/refresh`, {
    method: 'POST', headers: { Cookie: cookieHeader },
  });
  const refreshJson = await refreshRes.json();
  check('Cookie 刷新成功', refreshJson.code === 0 && Boolean(refreshJson.data?.accessToken));
  // 旧令牌重放应失败（已轮换）
  const replay = await fetch(`${BASE}/api/auth/refresh`, {
    method: 'POST', headers: { Cookie: cookieHeader },
  });
  const replayJson = await replay.json();
  check('旧刷新令牌重放被拒（防重放）', replayJson.code !== 0);

  // ---------- 13. 成品细码单 ----------
  console.log('\n[13] 成品细码单（含发货组与按客户筛选）');
  const fsBody = {
    title: '前端验证细码单',
    sheetDate: '2026-10-21',
    note: '验证说明',
    density: 1.02,
    shipGroups: [
      { id: 'g1', name: '组1', customerId: 1 },
      { id: 'g2', name: '组2', customerId: null },
    ],
    sections: [{
      name: '黑白格',
      sectionDate: '2026-10-21',
      rolls: [
        { rollNo: '1', meters: 101, kilograms: 49, isVoid: false, shipGroupId: 'g1' },
        { rollNo: '2', meters: 98, kilograms: 48.8, isVoid: false, shipGroupId: 'g2' },
        { rollNo: '3', meters: 99, kilograms: 51, isVoid: true, shipGroupId: null },
      ],
    }],
  };
  const fsCreate = await call('POST', '/api/finished-sheets', { body: fsBody, token: accessToken });
  check('创建细码单 (code=0)', fsCreate.code === 0 && fsCreate.data?.id > 0, JSON.stringify(fsCreate).slice(0, 120));
  const fsId = fsCreate.data?.id;
  check('发货组映射真实 id', fsCreate.data?.shipGroups?.length === 2 && Number.isFinite(fsCreate.data.sections[0].rolls[0].shipGroupId));
  check('作废行落库', fsCreate.data?.sections[0].rolls[2].isVoid === true);

  const fsDetail = await call('GET', `/api/finished-sheets/${fsId}`, { token: accessToken });
  check('详情三层结构（单头/组/栏段卷行）', fsDetail.code === 0
    && fsDetail.data.title === '前端验证细码单'
    && Array.isArray(fsDetail.data.shipGroups)
    && Array.isArray(fsDetail.data.sections?.[0]?.rolls));

  const fsCopy = await call('POST', `/api/finished-sheets/${fsId}/copy`, { token: accessToken });
  check('复制含发货组与卷归属', fsCopy.code === 0 && fsCopy.data.title.includes('副本')
    && fsCopy.data.sections[0].rolls[0].shipGroupId === fsCopy.data.shipGroups[0].id);
  await call('DELETE', `/api/finished-sheets/${fsCopy.data.id}`, { token: accessToken });

  const fsList = await call('GET', '/api/finished-sheets?customerId=1', { token: accessToken });
  check('按客户筛选列表', fsList.code === 0 && fsList.data.total >= 1);
  check('列表含汇总统计', typeof fsList.data.list[0].totalMeters === 'number' && typeof fsList.data.list[0].rollCount === 'number');

  const fsUpdate = await call('PUT', `/api/finished-sheets/${fsId}`, {
    token: accessToken,
    body: {
      ...fsBody,
      title: '前端验证细码单-改',
      shipGroups: [{ id: 'x1', name: '甲组', customerId: 1 }],
      sections: [{ name: '黑白格', sectionDate: '2026-10-21', rolls: [{ rollNo: '1', meters: 100, kilograms: 50, isVoid: false, shipGroupId: 'x1' }] }],
    },
  });
  check('整单覆盖保存', fsUpdate.code === 0 && fsUpdate.data.shipGroups.length === 1 && fsUpdate.data.sections[0].rolls.length === 1);

  await call('DELETE', `/api/finished-sheets/${fsId}`, { token: accessToken });
  const fsGone = await call('GET', '/api/finished-sheets', { token: accessToken });
  check('级联删除后该单不再出现', !(fsGone.data.list || []).some((x) => x.id === fsId));

  console.log(`\n=== 结果：${pass} 通过 / ${fail} 失败 ===`);
  if (failures.length) {
    console.log('\n失败项：');
    failures.forEach((f) => console.log(`  - ${f}`));
  }
  if (testSrv) await testSrv.stop();
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => {
  if (testSrv) await testSrv.stop().catch(() => {});
  console.error('脚本异常：', e);
  process.exit(1);
});
