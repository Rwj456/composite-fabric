/**
 * 看板服务层：首页统计卡片。
 * 所有统计在 SQL 聚合，避免 N+1。
 */
import { getDb } from '../../db/index.js';
import { round, toNum0 } from '../../utils/http.js';
import { lossLevel } from '../../utils/calc.js';
import config from '../../config/index.js';

export const dashboardService = {
  async summary() {
    const db = getDb();

    // 生产单元状态分布
    const unitRows = await db.query(
      'SELECT status, COUNT(*) AS n FROM customer_color GROUP BY status'
    );
    const unitByStatus = { pending: 0, inProgress: 0, done: 0 };
    for (const r of unitRows) {
      const n = Number(r.n);
      if (Number(r.status) === 0) unitByStatus.pending = n;
      else if (Number(r.status) === 1) unitByStatus.inProgress = n;
      else if (Number(r.status) === 2) unitByStatus.done = n;
    }
    const totalUnits = unitByStatus.pending + unitByStatus.inProgress + unitByStatus.done;

    // 白胚库存
    const inv = await db.queryOne(
      `SELECT COALESCE(SUM(b.roll_count),0) AS total_rolls,
              COALESCE(SUM(b.total_weight),0) AS total_weight,
              COALESCE(SUM(a.allocated_rolls),0) AS allocated_rolls,
              COALESCE(SUM(a.allocated_weight),0) AS allocated_weight
       FROM grey_fabric_batch b
       LEFT JOIN (SELECT grey_batch_id, SUM(roll_count) AS allocated_rolls, SUM(allocated_weight) AS allocated_weight
                  FROM grey_allocation GROUP BY grey_batch_id) a ON a.grey_batch_id = b.id`
    );

    // 待完成工单：未完成的印染 / 摇绒
    const dyePending = await db.queryOne('SELECT COUNT(*) AS n FROM dyeing_order WHERE status < 2');
    const brushPending = await db.queryOne('SELECT COUNT(*) AS n FROM brushing_order WHERE status < 2');

    // 本月损耗率（按摇绒日期落在本月）
    const now = new Date();
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const monthLoss = await db.queryOne(
      `SELECT COALESCE(SUM(v.grey_weight),0) AS grey, COALESCE(SUM(v.brush_weight),0) AS brush
       FROM v_production_loss v
       JOIN brushing_order bo ON bo.customer_color_id = v.customer_color_id
       WHERE bo.brushing_date >= ? AND bo.status = 2`,
      [monthStart]
    );
    const mGrey = toNum0(monthLoss.grey);
    const mBrush = toNum0(monthLoss.brush);
    const monthLossRate = mGrey > 0 ? round((mGrey - mBrush) / mGrey, 4) : null;

    // 全局累计损耗率
    const allLoss = await db.queryOne(
      `SELECT COALESCE(SUM(grey_weight),0) AS grey, COALESCE(SUM(brush_weight),0) AS brush FROM v_production_loss`
    );
    const aGrey = toNum0(allLoss.grey);
    const aBrush = toNum0(allLoss.brush);
    const allLossRate = aGrey > 0 ? round((aGrey - aBrush) / aGrey, 4) : null;

    // 损耗分布统计（供快捷卡片）
    const lossDist = await db.query(
      `SELECT loss_rate FROM v_production_loss WHERE loss_rate IS NOT NULL`
    );
    let goodCount = 0; let warnCount = 0; let badCount = 0;
    for (const r of lossDist) {
      const lv = lossLevel(Number(r.loss_rate), config.loss);
      if (lv === 'good') goodCount++;
      else if (lv === 'warn') warnCount++;
      else badCount++;
    }

    // 最近工单动态（各取 5 条）
    const recentDyeing = await db.query(
      `SELECT do2.id, do2.order_no, do2.input_weight, do2.status, do2.created_at,
              c.name AS customer_name, col.code AS color_code
       FROM dyeing_order do2
       JOIN customer_color cc ON cc.id = do2.customer_color_id
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id
       ORDER BY do2.id DESC LIMIT 5`
    );
    const recentBrushing = await db.query(
      `SELECT bo.id, bo.order_no, bo.output_weight, bo.loss_weight, bo.loss_rate, bo.status, bo.created_at,
              c.name AS customer_name, col.code AS color_code
       FROM brushing_order bo
       JOIN customer_color cc ON cc.id = bo.customer_color_id
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id
       ORDER BY bo.id DESC LIMIT 5`
    );

    return {
      units: {
        total: totalUnits,
        pending: unitByStatus.pending,
        inProgress: unitByStatus.inProgress,
        done: unitByStatus.done,
      },
      inventory: {
        totalRolls: toNum0(inv.total_rolls),
        totalWeight: round(inv.total_weight, 3),
        allocatedRolls: toNum0(inv.allocated_rolls),
        allocatedWeight: round(inv.allocated_weight, 3),
        remainRolls: toNum0(inv.total_rolls) - toNum0(inv.allocated_rolls),
        remainWeight: round(toNum0(inv.total_weight) - toNum0(inv.allocated_weight), 3),
      },
      pendingOrders: {
        dyeing: toNum0(dyePending.n),
        brushing: toNum0(brushPending.n),
        total: toNum0(dyePending.n) + toNum0(brushPending.n),
      },
      loss: {
        monthLossRate,
        monthLossRatePercent: monthLossRate === null ? null : round(monthLossRate * 100, 2),
        monthLossLevel: lossLevel(monthLossRate, config.loss),
        allLossRate,
        allLossRatePercent: allLossRate === null ? null : round(allLossRate * 100, 2),
        allLossLevel: lossLevel(allLossRate, config.loss),
        distribution: { good: goodCount, warn: warnCount, bad: badCount },
      },
      recent: { dyeingOrders: recentDyeing, brushingOrders: recentBrushing },
    };
  },
};

export default dashboardService;
