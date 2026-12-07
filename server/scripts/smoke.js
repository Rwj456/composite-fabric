/**
 * 端到端冒烟测试：以真实 HTTP 请求跑通全链路。
 *   登录 → 客户/色号/生产单元 → 白胚采购 → 按匹数分配 → 印染 → 摇绒损耗 → 报表/看板
 * 同时校验关键业务规则（超分拦截、1:1 工单、只读字段）。
 * 用法： node scripts/smoke.js [baseUrl]
 */
// 默认无参时自动起隔离测试服务器（独立测试库+端口 3100），不污染真实库；
// 传 argv[2]（外部 baseUrl）则跳过 spawn，连指定服务器。
const BASE_ARG = process.argv[2] || null;
let BASE = BASE_ARG;
let testSrv = null;

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, extra = '') {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    failures.push(name);
    console.log(`  ❌ ${name} ${extra}`);
  }
}

let token = '';

async function api(method, path, body, { auth = true, expectStatus } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (expectStatus !== undefined && res.status !== expectStatus) {
    throw new Error(`${method} ${path} 期望 HTTP ${expectStatus}，实际 ${res.status}: ${JSON.stringify(json)}`);
  }
  return { status: res.status, body: json };
}

const uniq = Date.now().toString().slice(-7);

async function main() {
  if (!BASE) {
    const { startTestServer } = await import('./testServer.js');
    testSrv = await startTestServer({ port: 3100, dbFile: './data/composite_fabric_smoke.db' });
    BASE = testSrv.apiBase;
    console.log(`（隔离测试服务器：${BASE}，测试库 composite_fabric_smoke.db，测后自动清理）`);
  }
  console.log(`\n=== 复合面料生产管理系统 · 端到端冒烟测试 ===\n目标: ${BASE}\n`);

  // ---------- 0. 健康检查 ----------
  console.log('【健康检查】');
  const health = await fetch(`${BASE.replace('/api', '')}/health`).then((r) => r.json());
  check('/health 返回 up', health?.data?.status === 'up');
  const ready = await fetch(`${BASE.replace('/api', '')}/ready`).then((r) => r.json());
  check('/ready 数据库就绪', ready?.data?.status === 'ready');

  // ---------- 1. 认证 ----------
  console.log('\n【认证与授权】');
  const badLogin = await api('POST', '/auth/login', { username: 'admin', password: 'wrong' }, { auth: false });
  check('错误密码被拒绝（401）', badLogin.status === 401, `实际 ${badLogin.status}`);

  const login = await api('POST', '/auth/login', { username: 'admin', password: 'admin123' }, { auth: false, expectStatus: 200 });
  check('admin 登录成功', login.body?.code === 0 && !!login.body?.data?.accessToken);
  token = login.body.data.accessToken;
  check('登录返回用户角色', login.body.data.user?.role === 'admin');

  const me = await api('GET', '/auth/me');
  check('/auth/me 返回当前用户', me.body?.data?.username === 'admin');

  const noAuth = await api('GET', '/customers', null, { auth: false });
  check('未携带令牌访问被拒（401）', noAuth.status === 401, `实际 ${noAuth.status}`);

  // ---------- 2. 基础数据 ----------
  console.log('\n【基础数据：客户 / 色号 / 生产单元】');
  const cust = await api('POST', '/customers', {
    code: `CUST-T${uniq}`, name: `冒烟测试客户${uniq}`, shortName: '测试', contact: '测试员',
  });
  check('新增客户成功', cust.body?.code === 0 && cust.body?.data?.id > 0);
  const customerId = cust.body.data.id;

  const dupCust = await api('POST', '/customers', { code: `CUST-T${uniq}`, name: '重复' });
  check('重复客户编码被拦截', dupCust.body?.code === 40009, `code=${dupCust.body?.code}`);

  const color = await api('POST', '/color-codes', {
    code: `TC-${uniq}`, name: '冒烟测试色', category: '测试色系',
  });
  check('新增色号成功', color.body?.code === 0);
  const colorId = color.body.data.id;

  const unit = await api('POST', '/customer-colors', {
    customerId, colorCodeId: colorId, demandRemark: '冒烟测试生产单元',
  });
  check('创建生产单元（客户+色号）成功', unit.body?.code === 0);
  const unitId = unit.body.data.id;
  check('生产单元初始状态=待生产', unit.body.data.status === 0);

  const dupUnit = await api('POST', '/customer-colors', { customerId, colorCodeId: colorId });
  check('重复生产单元被拦截', dupUnit.body?.code === 40009 || dupUnit.status === 400);

  const selector = await api('GET', '/customer-colors/selector');
  check('生产单元级联选择器可用', Array.isArray(selector.body?.data) && selector.body.data.length > 0);

  const matrix = await api('GET', '/customer-colors/matrix');
  check('客户×色号矩阵可用', Array.isArray(matrix.body?.data?.customers) && Array.isArray(matrix.body?.data?.colors));

  // ---------- 3. 白胚采购 ----------
  console.log('\n【白胚采购与总价自动计算】');
  const batch = await api('POST', '/grey-batches', {
    batchNo: `GP-T${uniq}`, supplier: '冒烟测试胚布厂',
    unitPrice: 18.5, width: 160, gramWeight: 220,
    rollCount: 20, totalWeight: 660, purchaseDate: new Date().toISOString().slice(0, 10),
  });
  check('白胚采购入库成功', batch.body?.code === 0);
  const batchId = batch.body.data.id;
  check('总价自动 = 单价 × 总重量（18.5×660=12210）', Number(batch.body.data.total_amount) === 12210, `实际 ${batch.body.data.total_amount}`);
  check('单匹重量 = 总重量 ÷ 匹数（660÷20=33）', Number(batch.body.data.unit_weight) === 33, `实际 ${batch.body.data.unit_weight}`);
  check('批次初始状态=已采购', batch.body.data.status_label === '已采购');

  // ---------- 4. 分配（核心枢纽） ----------
  console.log('\n【白胚分配（按匹数）与规则校验】');
  const alloc = await api('POST', `/grey-batches/${batchId}/allocations`, {
    customerColorId: unitId, rollCount: 12, operator: '冒烟测试',
  });
  check('按匹数分配成功', alloc.body?.code === 0);
  check('分配重量 = 单匹重量 × 匹数（33×12=396）', Number(alloc.body.data.allocatedWeight) === 396, `实际 ${alloc.body.data.allocatedWeight}`);
  check('返回剩余匹数（20-12=8）', Number(alloc.body.data.remainRollCount) === 8, `实际 ${alloc.body.data.remainRollCount}`);
  const allocId = alloc.body.data.id;

  const over = await api('POST', `/grey-batches/${batchId}/allocations`, {
    customerColorId: unitId, rollCount: 99,
  });
  check('超分被拦截（40001）', over.body?.code === 40001, `code=${over.body?.code}`);

  const batchAfter = await api('GET', `/grey-batches/${batchId}`);
  check('分批后批次状态=部分分配', batchAfter.body.data.status_label === '部分分配');
  check('已分配匹数累计正确（12）', Number(batchAfter.body.data.allocated_roll_count) === 12);

  const unitAfterAlloc = await api('GET', `/customer-colors/${unitId}`);
  check('分配后生产单元状态推进为生产中', unitAfterAlloc.body.data.status === 1);

  const allocList = await api('GET', `/grey-batches/${batchId}/allocations`);
  check('批次分配明细可查', Array.isArray(allocList.body?.data?.list) && allocList.body.data.list.length === 1);
  check('明细带出客户/色号信息', !!allocList.body.data.list[0].customer_name && !!allocList.body.data.list[0].color_code);

  // ---------- 5. 印染工单 ----------
  console.log('\n【印染工单与投入重量自动归集】');
  const dyeing = await api('POST', '/dyeing-orders', {
    customerColorId: unitId, supplier: '冒烟测试印染厂', unitPrice: 6.8, width: 158,
    inputWeight: 99999, // 恶意传入，应被忽略/拦截
  });
  check('开印染工单成功', dyeing.body?.code === 0, JSON.stringify(dyeing.body));
  const dyeingId = dyeing.body.data.id;
  check('投入重量自动归集 = 分配重量（396）', Number(dyeing.body.data.input_weight) === 396, `实际 ${dyeing.body.data.input_weight}`);
  check('投入重量被忽略（未采用客户端 99999）', Number(dyeing.body.data.input_weight) !== 99999);
  check('印染总重量 = 投入重量（A3/D7）', Number(dyeing.body.data.output_weight) === 396);
  check('印染工单号自动生成（YR 前缀）', /^YR\d{8}-\d{3}$/.test(dyeing.body.data.order_no), dyeing.body.data.order_no);

  const dyeingDup = await api('POST', '/dyeing-orders', { customerColorId: unitId, supplier: 'x' });
  check('同一生产单元重复开印染单被拦截（40010）', dyeingDup.body?.code === 40010, `code=${dyeingDup.body?.code}`);

  const allocEditBlocked = await api('PUT', `/allocations/${allocId}`, { rollCount: 5 });
  check('已被印染引用的分配不可改（40002）', allocEditBlocked.body?.code === 40002, `code=${allocEditBlocked.body?.code}`);

  const dyeingUpdate = await api('PUT', `/dyeing-orders/${dyeingId}`, {
    dyeingDate: '2026-10-08', status: 2, inputWeight: 1, // 试图改投入重量
  });
  check('印染投入重量只读被拦截（40012）', dyeingUpdate.body?.code === 40012, `code=${dyeingUpdate.body?.code}`);

  const dyeingUpdateOk = await api('PUT', `/dyeing-orders/${dyeingId}`, { dyeingDate: '2026-10-08', status: 2 });
  check('印染工单正常更新成功', dyeingUpdateOk.body?.code === 0 && dyeingUpdateOk.body.data.status_label === '已印染');

  // ---------- 6. 摇绒与损耗 ----------
  console.log('\n【摇绒工单与损耗计算】');
  // 实时测算接口（未落库）
  const preview = await api('GET', `/brushing-orders/unit-loss/${unitId}`);
  check('实时损耗测算可查（白胚 396）', Number(preview.body?.data?.greyWeight) === 396, `实际 ${preview.body?.data?.greyWeight}`);

  const brushing = await api('POST', '/brushing-orders', {
    customerColorId: unitId, supplier: '冒烟测试摇绒厂',
    width: 155, gramWeight: 260, rollCount: 12,
    unitPrice: 3.2, outputWeight: 360.36,
    processingFee: 999999, // 恶意传入，应被忽略
    brushingDate: '2026-10-08',
  });
  check('开摇绒工单成功', brushing.body?.code === 0, JSON.stringify(brushing.body));
  const brushingId = brushing.body.data.id;

  // 期望：W_grey=396, output=360.36 → loss=35.64, rate=35.64/396=0.09
  check('损耗重量 = 396 − 360.36 = 35.64', Number(brushing.body.data.loss_weight) === 35.64, `实际 ${brushing.body.data.loss_weight}`);
  check('损耗率 = 35.64 / 396 = 0.09', Math.abs(Number(brushing.body.data.loss_rate) - 0.09) < 1e-6, `实际 ${brushing.body.data.loss_rate}`);
  check('加工费 = 3.2 × 360.36 = 1153.15', Math.abs(Number(brushing.body.data.processing_fee) - 1153.15) < 0.01, `实际 ${brushing.body.data.processing_fee}`);
  check('加工费拒绝客户端传值（未采用 999999）', Number(brushing.body.data.processing_fee) !== 999999);
  check('损耗分档 = warn（9% 落在 5%~10%）', brushing.body.data.loss_level === 'warn', `实际 ${brushing.body.data.loss_level}`);
  check('摇绒单号自动生成（YRRO 前缀）', /^YRRO\d{8}-\d{3}$/.test(brushing.body.data.order_no), brushing.body.data.order_no);

  const brushingDup = await api('POST', '/brushing-orders', { customerColorId: unitId });
  check('同一生产单元重复开摇绒单被拦截（40011）', brushingDup.body?.code === 40011, `code=${brushingDup.body?.code}`);

  const feeBlocked = await api('PUT', `/brushing-orders/${brushingId}`, { processingFee: 1 });
  check('摇绒加工费只读被拦截（40013）', feeBlocked.body?.code === 40013, `code=${feeBlocked.body?.code}`);

  // 修改摇绒后重量 → 损耗与加工费重算
  const brushRecalc = await api('PUT', `/brushing-orders/${brushingId}`, { outputWeight: 376.2, unitPrice: 3.2 });
  check('改摇绒后重量后损耗重算（396-376.2=19.8）', Math.abs(Number(brushRecalc.body.data.loss_weight) - 19.8) < 1e-6, `实际 ${brushRecalc.body.data.loss_weight}`);
  check('重算后损耗率 = 19.8/396 = 0.05', Math.abs(Number(brushRecalc.body.data.loss_rate) - 0.05) < 1e-6, `实际 ${brushRecalc.body.data.loss_rate}`);
  check('重算后加工费 = 3.2 × 376.2 = 1203.84', Math.abs(Number(brushRecalc.body.data.processing_fee) - 1203.84) < 0.01, `实际 ${brushRecalc.body.data.processing_fee}`);

  const unitDone = await api('GET', `/customer-colors/${unitId}`);
  // 业务口径（有意变更）：摇绒完成只保证单元处于「生产中」，复合完成才置「已完成」
  check('摇绒完成后生产单元状态=生产中', unitDone.body.data.status === 1, `实际 ${unitDone.body.data.status}`);

  // ---------- 7. 报表 ----------
  console.log('\n【损耗报表（三种口径）】');
  const lossUnit = await api('GET', '/dashboard/reports/loss?groupBy=unit');
  check('按生产单元损耗报表可用', lossUnit.body?.code === 0 && Array.isArray(lossUnit.body.data.list));
  check('报表含汇总（总白胚重量 > 0）', Number(lossUnit.body.data.summary.totalGreyWeight) > 0);

  const lossCust = await api('GET', '/dashboard/reports/loss?groupBy=customer');
  check('按客户损耗报表可用', lossCust.body?.code === 0 && lossCust.body.data.list.length > 0);
  check('客户报表行含 customer_name', !!lossCust.body.data.list[0].customer_name);

  const lossColor = await api('GET', '/dashboard/reports/loss?groupBy=color');
  check('按色号损耗报表可用', lossColor.body?.code === 0 && lossColor.body.data.list.length > 0);
  check('色号报表行含 color_code', !!lossColor.body.data.list[0].color_code);

  const lossFiltered = await api('GET', `/dashboard/reports/loss?groupBy=unit&customerId=${customerId}`);
  check('报表可按客户过滤', lossFiltered.body?.code === 0 && lossFiltered.body.data.list.length >= 1);

  const prod = await api('GET', '/dashboard/reports/production');
  check('产量汇总可用', prod.body?.code === 0 && Number(prod.body.data.summary.totalProcessingFee) > 0);

  // ---------- 8. 看板 ----------
  console.log('\n【首页看板】');
  const dash = await api('GET', '/dashboard/summary');
  check('看板数据可用', dash.body?.code === 0);
  check('看板含生产单元统计', dash.body.data.units.total > 0);
  check('看板含白胚库存', Number(dash.body.data.inventory.totalWeight) > 0);
  check('看板含损耗指标', dash.body.data.loss.allLossRate !== undefined);
  check('看板含最近工单', Array.isArray(dash.body.data.recent.dyeingOrders) && Array.isArray(dash.body.data.recent.brushingOrders));

  // ---------- 9. 参数校验与错误结构 ----------
  console.log('\n【输入校验与错误结构】');
  const badBody = await api('POST', '/customers', { name: '' });
  check('非法参数返回 400 与字段级 details', badBody.status === 400 && Array.isArray(badBody.body.details), JSON.stringify(badBody.body));

  const notFound = await api('GET', '/customers/99999999');
  check('不存在资源返回 404', notFound.status === 404 && notFound.body.code === 40400);

  const badPath = await api('GET', '/not-exist-endpoint');
  check('未知接口返回 404 规范结构', badPath.status === 404 && badPath.body.code === 40400);

  // ---------- 10. RBAC ----------
  console.log('\n【RBAC 权限控制】');
  const viewerLogin = await api('POST', '/auth/login', { username: 'viewer', password: 'viewer123' }, { auth: false });
  const adminToken = token;
  token = viewerLogin.body.data.accessToken;
  const viewerCreate = await api('POST', '/customers', { code: `NOPE-${uniq}`, name: '只读用户尝试' });
  check('viewer 创建客户被拒（403）', viewerCreate.status === 403, `实际 ${viewerCreate.status}`);
  const viewerRead = await api('GET', '/customers');
  check('viewer 可读取列表', viewerRead.body?.code === 0);
  token = adminToken;

  // ---------- 11. 刷新令牌 ----------
  console.log('\n【刷新令牌轮换】');
  // 刷新令牌经 httpOnly Cookie 下发（不落 localStorage、不进 URL）
  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  });
  const setCookie = loginRes.headers.get('set-cookie') || '';
  check('登录下发 httpOnly 刷新令牌 Cookie', /refresh_token=/.test(setCookie) && /HttpOnly/i.test(setCookie), setCookie.slice(0, 80));
  const cookie = setCookie.split(';')[0];

  const refreshRes = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: '{}',
  });
  const refreshed = await refreshRes.json();
  check('Cookie 刷新令牌可换取新访问令牌', refreshRes.status === 200 && !!refreshed?.data?.accessToken);

  const reuseRes = await fetch(`${BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: '{}',
  });
  check('旧刷新令牌轮换后失效（防重放）', reuseRes.status === 401, `实际 ${reuseRes.status}`);

  const logoutRes = await fetch(`${BASE}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: '{}',
  });
  check('登出接口可用', logoutRes.status === 200);

  // ---------- 成品细码单（含发货组） ----------
  console.log('\n【成品细码单：CRUD / 复制 / 发货组 / 级联删除】');
  const fsBody = {
    title: '冒烟细码单',
    sheetDate: '2026-10-21',
    note: '冒烟说明',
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
  const fsCreate = await api('POST', '/finished-sheets', fsBody);
  check('创建细码单成功', fsCreate.body?.code === 0 && fsCreate.body.data?.id > 0);
  const fsId = fsCreate.body?.data?.id;
  check('发货组落库并映射真实 id', fsCreate.body?.data?.shipGroups?.length === 2
    && Number.isFinite(fsCreate.body.data.sections[0].rolls[0].shipGroupId));
  check('作废标记落库', fsCreate.body?.data?.sections[0].rolls[2].isVoid === true);
  check('列表汇总剔除作废行', (await api('GET', '/finished-sheets')).body?.data?.list?.[0]?.rollCount === 2);

  const fsCopy = await api('POST', `/finished-sheets/${fsId}/copy`);
  check('复制细码单（连发货组与卷归属）', fsCopy.body?.code === 0
    && fsCopy.body.data.title.includes('副本')
    && fsCopy.body.data.sections[0].rolls.length === 3
    && fsCopy.body.data.sections[0].rolls[0].shipGroupId === fsCopy.body.data.shipGroups[0].id);
  await api('DELETE', `/finished-sheets/${fsCopy.body.data.id}`);

  const fsUpdate = await api('PUT', `/finished-sheets/${fsId}`, {
    ...fsBody,
    title: '冒烟细码单-改',
    shipGroups: [{ id: 'x1', name: '甲组', customerId: 1 }],
    sections: [{ name: '黑白格', sectionDate: '2026-10-21', rolls: [{ rollNo: '1', meters: 100, kilograms: 50, isVoid: false, shipGroupId: 'x1' }] }],
  });
  check('整单覆盖保存（重建从/行/组）', fsUpdate.body?.code === 0
    && fsUpdate.body.data.title === '冒烟细码单-改'
    && fsUpdate.body.data.shipGroups.length === 1
    && fsUpdate.body.data.sections[0].rolls.length === 1);

  const fsFilter = await api('GET', '/finished-sheets?customerId=1');
  check('按收货客户筛选单据', fsFilter.body?.code === 0 && fsFilter.body.data.total >= 1);
  check('校验拦截空标题', (await api('POST', '/finished-sheets', { ...fsBody, title: '' })).status === 400);

  await api('DELETE', `/finished-sheets/${fsId}`);
  const fsAfter = await api('GET', '/finished-sheets');
  check('删除后该单不再出现', fsAfter.body?.code === 0
    && !(fsAfter.body?.data?.list || []).some((x) => x.id === fsId));

  // ---------- 结果 ----------
  console.log(`\n${'='.repeat(56)}`);
  console.log(`  通过 ${pass} 项 / 失败 ${fail} 项 / 共 ${pass + fail} 项`);
  if (fail) {
    console.log(`  失败项：\n   - ${failures.join('\n   - ')}`);
  }
  if (testSrv) await testSrv.stop();
  if (fail) process.exit(1);
  console.log('  🎉 全链路冒烟测试全部通过');
  console.log(`${'='.repeat(56)}\n`);
}

main().catch(async (err) => {
  if (testSrv) await testSrv.stop().catch(() => {});
  console.error('\n💥 冒烟测试异常终止：', err.message);
  process.exit(1);
});
