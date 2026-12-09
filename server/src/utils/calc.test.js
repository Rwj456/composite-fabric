/**
 * 业务计算纯函数单元测试（node:test）。
 * 运行： node --test src/utils/calc.test.js
 *
 * 覆盖审查报告指出的零测试关键路径：损耗计算边界、加工费、分档阈值。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcUnitWeight, calcAllocatedWeight, calcLoss,
  calcProcessingFee, calcTotalAmount, lossLevel,
} from './calc.js';

describe('calcUnitWeight 单匹重量 = 总重量 ÷ 匹数', () => {
  test('正常计算保留 4 位', () => {
    assert.equal(calcUnitWeight(1000, 30), 33.3333);
  });

  test('匹数为 0 返回 0（防除零）', () => {
    assert.equal(calcUnitWeight(1000, 0), 0);
  });

  test('总重量为 0 返回 0', () => {
    assert.equal(calcUnitWeight(0, 30), 0);
  });

  test('null/undefined 安全', () => {
    assert.equal(calcUnitWeight(null, 10), 0);
    assert.equal(calcUnitWeight(100, undefined), 0);
  });
});

describe('calcAllocatedWeight 分配重量 = 单匹重量 × 匹数', () => {
  test('正常计算保留 3 位', () => {
    // 33.3333 × 15 = 499.9995 → round 3 位 = 500（浮点舍入到整数）
    assert.equal(calcAllocatedWeight(33.3333, 15), 500);
  });

  test('0 匹返回 0', () => {
    assert.equal(calcAllocatedWeight(33.3333, 0), 0);
  });

  test('浮点尾差被 round 消除', () => {
    // 0.1 * 3 在 IEEE754 下是 0.30000000000000004，round 后应为 0.3
    assert.equal(calcAllocatedWeight(0.1, 3), 0.3);
  });
});

describe('calcLoss 损耗重量与损耗率（R5 口径）', () => {
  test('正常损耗：1000 → 950，损耗 50，率 5%', () => {
    const r = calcLoss(1000, 950);
    assert.equal(r.lossWeight, 50);
    assert.equal(r.lossRate, 0.05);
  });

  test('零投入：greyWeight=0 时 lossRate 为 null（防除零）', () => {
    const r = calcLoss(0, 0);
    assert.equal(r.lossWeight, 0);
    assert.equal(r.lossRate, null);
  });

  test('负损耗（产出 > 投入）：lossWeight 为负，率为负', () => {
    const r = calcLoss(100, 120);
    assert.equal(r.lossWeight, -20);
    assert.equal(r.lossRate, -0.2);
  });

  test('null 安全：全部按 0 处理', () => {
    const r = calcLoss(null, undefined);
    assert.equal(r.lossWeight, 0);
    assert.equal(r.lossRate, null);
  });

  test('舍入口径：重量 3 位、率 4 位', () => {
    // 333.3333 - 300.1111 = 33.2222 → round 3 位 = 33.222
    // 率 = 33.2222 / 333.3333 = 0.09966... → round 4 位 = 0.0997
    const r = calcLoss(333.3333, 300.1111);
    assert.equal(r.lossWeight, 33.222);
    assert.equal(r.lossRate, 0.0997);
  });
});

describe('calcProcessingFee 加工费 = 单价 × 产出重量（A4）', () => {
  test('正常计算保留 2 位', () => {
    assert.equal(calcProcessingFee(2.5, 100), 250);
  });

  test('单价为 null 返回 null（未定价不猜算）', () => {
    assert.equal(calcProcessingFee(null, 100), null);
  });

  test('产出为 0 返回 0', () => {
    assert.equal(calcProcessingFee(2.5, 0), 0);
  });
});

describe('calcTotalAmount 白胚总价 = 单价 × 总重量', () => {
  test('正常计算', () => {
    assert.equal(calcTotalAmount(17.2, 966), 16615.2);
  });

  test('单价为 null 返回 null', () => {
    assert.equal(calcTotalAmount(null, 966), null);
  });
});

describe('lossLevel 损耗分档（阈值 good=0.05 warn=0.1）', () => {
  const th = { good: 0.05, warn: 0.1 };

  test('≤5% 为 good', () => {
    assert.equal(lossLevel(0.03, th), 'good');
    assert.equal(lossLevel(0.05, th), 'good');
  });

  test('5%~10% 为 warn', () => {
    assert.equal(lossLevel(0.07, th), 'warn');
    assert.equal(lossLevel(0.1, th), 'warn');
  });

  test('>10% 为 bad', () => {
    assert.equal(lossLevel(0.15, th), 'bad');
  });

  test('负损耗（产出异常偏多）归 bad', () => {
    assert.equal(lossLevel(-0.2, th), 'bad');
  });

  test('null 返回 null', () => {
    assert.equal(lossLevel(null, th), null);
  });
});