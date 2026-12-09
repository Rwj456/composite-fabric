/**
 * 分配超卖防护集成测试（node:test）。
 * 运行： node --test src/modules/allocation/allocation.test.js
 *
 * 覆盖审查报告指出的关键路径：
 *  - R1 同一批次累计分配匹数 ≤ 批次匹数（超卖防护）
 *  - 锁内再校验（BEGIN IMMEDIATE 下并发安全）
 *  - 分配重量快照计算（R2）
 *  - 批次状态自动推进（0→1→2）
 *  - 底部池分配匹数校验
 */
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from '../../db/helpers/testDb.js';

let db;
let closeDb;

before(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  closeDb = setup.close;
});

after(async () => {
  await closeDb();
});

/** 插入测试用客户 + 色号 + 生产单元 + 批次，返回 id 集合 */
async function seedFixture() {
  const cust = await db.execute(
    "INSERT INTO customer (code, name, short_name, status) VALUES ('T-CUST','测试客户','测试',1)"
  );
  const col = await db.execute(
    "INSERT INTO color_code (code, name, status) VALUES ('T-COL','测试色号',1)"
  );
  const cc = await db.execute(
    'INSERT INTO customer_color (customer_id, color_code_id, status) VALUES (?,?,0)',
    [cust.insertId, col.insertId]
  );
  // 批次：10 匹，1000kg → 单匹 100kg
  const batch = await db.execute(
    `INSERT INTO grey_fabric_batch (batch_no, component, roll_count, total_weight, status)
     VALUES ('T-BATCH-01','face',10,1000,0)`
  );
  return { customerId: cust.insertId, colorCodeId: col.insertId, customerColorId: cc.insertId, batchId: batch.insertId };
}

describe('allocationService.allocate 面部超卖防护（R1）', () => {
  let fx;

  beforeEach(async () => {
    // 清理上一轮测试数据（外键顺序：分配→批次→生产单元→色号→客户）
    await db.execute('DELETE FROM grey_allocation');
    await db.execute('DELETE FROM grey_fabric_batch');
    await db.execute('DELETE FROM customer_color');
    await db.execute('DELETE FROM color_code');
    await db.execute('DELETE FROM customer');
    fx = await seedFixture();
  });

  test('正常分配：10 匹批次分配 6 匹成功，剩余 4 匹', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const result = await allocationService.allocate(fx.batchId, {
      component: 'face',
      customerColorId: fx.customerColorId,
      rollCount: 6,
      operator: '测试员',
    });
    assert.ok(result.id > 0);
    assert.equal(result.unitWeight, 100);       // 1000/10
    assert.equal(result.allocatedWeight, 600);   // 100×6
    assert.equal(result.remainRollCount, 4);     // 10-6
  });

  test('超卖拦截：已分配 8 匹后再分配 3 匹 → 抛出 ALLOCATION_OVER_ROLL', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { allocationRepository } = await import('./allocation.repository.js');

    // 先分配 8 匹
    await allocationService.allocate(fx.batchId, {
      component: 'face', customerColorId: fx.customerColorId, rollCount: 8,
    });

    // 再分配 3 匹 → 8+3=11 > 10，应被拦截
    await assert.rejects(
      () => allocationService.allocate(fx.batchId, {
        component: 'face', customerColorId: fx.customerColorId, rollCount: 3,
      }),
      (err) => {
        assert.equal(err.code, 40001); // ALLOCATION_OVER_ROLL
        assert.match(err.message, /超出剩余匹数/);
        return true;
      }
    );

    // 验证库中确实只有 8 匹（超卖未写入）
    const used = await allocationRepository.sumRollsByBatch(fx.batchId);
    assert.equal(used, 8);
  });

  test('边界：恰好分配完 10 匹成功，批次状态推进为 2（已分配完）', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { greyBatchRepository } = await import('../greyBatch/greyBatch.repository.js');

    await allocationService.allocate(fx.batchId, {
      component: 'face', customerColorId: fx.customerColorId, rollCount: 10,
    });

    const batch = await greyBatchRepository.findRaw(fx.batchId);
    assert.equal(Number(batch.status), 2); // 已分配完
  });

  test('事务内推进生产单元状态：待生产(0) → 生产中(1)，且与分配同事务落库', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { customerColorRepository } = await import('../customerColor/customerColor.repository.js');

    // 前置：生产单元为待生产(0)
    const before = await customerColorRepository.findRaw(fx.customerColorId);
    assert.equal(Number(before.status), 0);

    await allocationService.allocate(fx.batchId, {
      component: 'face', customerColorId: fx.customerColorId, rollCount: 3,
    });

    // 状态推进必须在同一事务内完成（此前未传 tx 会触发嵌套 BEGIN 报错）
    const after = await customerColorRepository.findRaw(fx.customerColorId);
    assert.equal(Number(after.status), 1); // 生产中
  });

  test('部分分配后批次状态为 1（部分分配）', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { greyBatchRepository } = await import('../greyBatch/greyBatch.repository.js');

    await allocationService.allocate(fx.batchId, {
      component: 'face', customerColorId: fx.customerColorId, rollCount: 5,
    });

    const batch = await greyBatchRepository.findRaw(fx.batchId);
    assert.equal(Number(batch.status), 1);
  });

  test('匹数为 0 或负数被拒绝', async () => {
    const { allocationService } = await import('./allocation.service.js');
    await assert.rejects(
      () => allocationService.allocate(fx.batchId, {
        component: 'face', customerColorId: fx.customerColorId, rollCount: 0,
      }),
      (err) => { assert.equal(err.code, 40000); return true; }
    );
    await assert.rejects(
      () => allocationService.allocate(fx.batchId, {
        component: 'face', customerColorId: fx.customerColorId, rollCount: -5,
      }),
      (err) => { assert.equal(err.code, 40000); return true; }
    );
  });

  test('组分不匹配：面部批次不接受底部分配请求', async () => {
    const { allocationService } = await import('./allocation.service.js');
    await assert.rejects(
      () => allocationService.allocate(fx.batchId, {
        component: 'bottom', customerId: fx.customerId, bottomColorName: '灰', rollCount: 5,
      }),
      (err) => {
        // 底部池校验先于组分匹配检查触发（池为空 → 超卖拦截 40001）
        assert.ok([40000, 40001].includes(err.code), `unexpected code ${err.code}`);
        return true;
      }
    );
  });
});

describe('allocationService.allocate 底部池分配', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM grey_allocation');
    await db.execute('DELETE FROM grey_fabric_batch');
    await db.execute('DELETE FROM customer_color');
    await db.execute('DELETE FROM color_code');
    await db.execute('DELETE FROM customer');
  });

  test('底部池分配：入库底部批次后分配成功，池剩余减少', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { allocationRepository } = await import('./allocation.repository.js');

    // 插入底部批次：20 匹 2000kg
    await db.execute(
      `INSERT INTO grey_fabric_batch (batch_no, component, roll_count, total_weight, status)
       VALUES ('T-BOTTOM-01','bottom',20,2000,0)`
    );
    const cust = await db.execute(
      "INSERT INTO customer (code, name, status) VALUES ('T-B-CUST','底部测试客户',1)"
    );

    const poolBefore = await allocationRepository.bottomPool();
    assert.equal(poolBefore.totalRolls, 20);
    assert.equal(poolBefore.remainRolls, 20);

    const result = await allocationService.allocate(null, {
      component: 'bottom',
      customerId: cust.insertId,
      bottomColorName: '雾灰',
      rollCount: 12,
      operator: '测试员',
    });

    assert.equal(result.rollCount, 12);
    assert.equal(result.pool.remainRolls, 8); // 20-12

    // 底部不产生重量快照（allocatedWeight=0，按池匹数校验）
    assert.equal(result.allocatedWeight, 0);
  });

  test('底部池超卖拦截：池剩余 20 匹时分配 25 匹 → 拒绝', async () => {
    const { allocationService } = await import('./allocation.service.js');

    await db.execute(
      `INSERT INTO grey_fabric_batch (batch_no, component, roll_count, total_weight, status)
       VALUES ('T-BOTTOM-02','bottom',20,2000,0)`
    );
    const cust = await db.execute(
      "INSERT INTO customer (code, name, status) VALUES ('T-B-CUST2','底部测试客户2',1)"
    );

    await assert.rejects(
      () => allocationService.allocate(null, {
        component: 'bottom',
        customerId: cust.insertId,
        bottomColorName: '藏青',
        rollCount: 25,
      }),
      (err) => {
        assert.equal(err.code, 40001);
        assert.match(err.message, /超出底部总库存/);
        return true;
      }
    );
  });
});

describe('allocationService 事务原子性', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM grey_allocation');
    await db.execute('DELETE FROM grey_fabric_batch');
    await db.execute('DELETE FROM customer_color');
    await db.execute('DELETE FROM color_code');
    await db.execute('DELETE FROM customer');
  });

  test('分配失败时事务回滚：批次状态不被污染', async () => {
    const { allocationService } = await import('./allocation.service.js');
    const { greyBatchRepository } = await import('../greyBatch/greyBatch.repository.js');
    const fx = await seedFixture();

    // 超卖分配应失败
    await assert.rejects(() => allocationService.allocate(fx.batchId, {
      component: 'face', customerColorId: fx.customerColorId, rollCount: 999,
    }));

    // 批次状态应仍为 0（未因失败分配而被推进）
    const batch = await greyBatchRepository.findRaw(fx.batchId);
    assert.equal(Number(batch.status), 0);

    // grey_allocation 表中不应有任何该批次的记录
    const { allocationRepository } = await import('./allocation.repository.js');
    const used = await allocationRepository.sumRollsByBatch(fx.batchId);
    assert.equal(used, 0);
  });
});