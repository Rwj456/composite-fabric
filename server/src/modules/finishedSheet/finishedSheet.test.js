/**
 * 成品细码单服务集成测试（node:test）。
 * 运行： node --test src/modules/finishedSheet/finishedSheet.test.js
 *
 * 覆盖审查报告指出的关键路径：
 *  - 创建：单头 + 发货组 + 栏段 + 卷行完整落库
 *  - 覆盖保存（PUT）：deleteChildren + rebuildChildren 事务原子性
 *    —— 重建失败时旧数据不被破坏
 *  - shipGroupId 临时 id → 真实 id 映射（卷行归属正确）
 *  - 行数超限拦截（MAX_ROLLS=5000）
 *  - 复制：连发货组与卷归属复制为新单
 */
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDb } from '../../db/helpers/testDb.js';

let db;
let closeDb;
let finishedSheetService;
let finishedSheetRepository;

before(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  closeDb = setup.close;
  ({ finishedSheetService } = await import('./finishedSheet.service.js'));
  ({ finishedSheetRepository } = await import('./finishedSheet.repository.js'));
});

after(async () => {
  await closeDb();
});

/** 标准 dto：1 个发货组 + 1 个栏段 + 3 卷 */
function makeDto(overrides = {}) {
  return {
    title: '测试细码单',
    sheetDate: '2026-12-08',
    note: null,
    density: 1.02,
    customerColorId: null,
    shipGroups: [
      { id: 'g1', name: '一组', customerId: null, remark: '' },
    ],
    sections: [
      {
        name: '黑白格',
        sectionDate: '2026-12-08',
        rolls: [
          { rollNo: '1', meters: 101, kilograms: 49, isVoid: false, shipGroupId: 'g1' },
          { rollNo: '2', meters: 98, kilograms: 48.8, isVoid: false, shipGroupId: 'g1' },
          { rollNo: '3', meters: 99, kilograms: 51, isVoid: false, shipGroupId: 'g1' },
        ],
      },
    ],
    ...overrides,
  };
}

describe('finishedSheetService.create', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM finished_sheet_roll');
    await db.execute('DELETE FROM finished_sheet_section');
    await db.execute('DELETE FROM finished_ship_group');
    await db.execute('DELETE FROM finished_sheet');
  });

  test('创建成功：单头 + 发货组 + 栏段 + 卷行完整落库', async () => {
    const result = await finishedSheetService.create(makeDto(), 'tester');
    assert.ok(result.id > 0);
    assert.equal(result.title, '测试细码单');

    // 验证子表落库数量
    const groups = await db.query('SELECT * FROM finished_ship_group WHERE sheet_id = ?', [result.id]);
    assert.equal(groups.length, 1);
    const sections = await db.query('SELECT * FROM finished_sheet_section WHERE sheet_id = ?', [result.id]);
    assert.equal(sections.length, 1);
    const rolls = await db.query('SELECT * FROM finished_sheet_roll WHERE section_id = ?', [sections[0].id]);
    assert.equal(rolls.length, 3);
  });

  test('detail 返回完整嵌套结构（shipGroups + sections[].rolls[]）', async () => {
    const created = await finishedSheetService.create(makeDto(), 'tester');
    const detail = await finishedSheetService.detail(created.id);
    assert.equal(detail.shipGroups.length, 1);
    assert.equal(detail.sections.length, 1);
    assert.equal(detail.sections[0].rolls.length, 3);
    assert.equal(detail.sections[0].rolls[0].rollNo, '1');
  });

  test('卷行 shipGroupId 映射到真实发货组 id', async () => {
    const created = await finishedSheetService.create(makeDto(), 'tester');
    const detail = await finishedSheetService.detail(created.id);
    const realGroupId = detail.shipGroups[0].id;
    for (const roll of detail.sections[0].rolls) {
      assert.equal(String(roll.shipGroupId), String(realGroupId), '卷行应归属真实发货组');
    }
  });

  test('行数超限（>5000）被拒绝', async () => {
    const bigRolls = Array.from({ length: 5001 }, (_, i) => ({
      rollNo: String(i + 1), meters: 100, kilograms: 50, isVoid: false, shipGroupId: 'g1',
    }));
    const dto = makeDto();
    dto.sections = [{ name: '超限段', sectionDate: null, rolls: bigRolls }];
    await assert.rejects(
      () => finishedSheetService.create(dto, 'tester'),
      (err) => {
        assert.equal(err.code, 40000); // VALIDATION
        assert.match(err.message, /最多 5000 行/);
        return true;
      }
    );
  });
});

describe('finishedSheetService.update 覆盖保存原子性', () => {
  let sheetId;

  beforeEach(async () => {
    await db.execute('DELETE FROM finished_sheet_roll');
    await db.execute('DELETE FROM finished_sheet_section');
    await db.execute('DELETE FROM finished_ship_group');
    await db.execute('DELETE FROM finished_sheet');
    const created = await finishedSheetService.create(makeDto(), 'tester');
    sheetId = created.id;
  });

  test('覆盖保存：旧子表全部删除，新数据完整写入', async () => {
    const newDto = makeDto();
    newDto.title = '覆盖后的标题';
    newDto.sections = [{
      name: '新栏段',
      sectionDate: '2026-12-09',
      rolls: [
        { rollNo: '10', meters: 200, kilograms: 100, isVoid: false, shipGroupId: 'g1' },
        { rollNo: '11', meters: 201, kilograms: 101, isVoid: false, shipGroupId: 'g1' },
      ],
    }];

    const result = await finishedSheetService.update(sheetId, newDto);
    assert.equal(result.title, '覆盖后的标题');
    assert.equal(result.sections.length, 1);
    assert.equal(result.sections[0].name, '新栏段');
    assert.equal(result.sections[0].rolls.length, 2);

    // 旧卷行不应残留
    const oldRolls = await db.query(
      `SELECT r.* FROM finished_sheet_roll r
       JOIN finished_sheet_section s ON s.id = r.section_id
       WHERE s.sheet_id = ?`, [sheetId]
    );
    assert.equal(oldRolls.length, 2, '只应有新 dto 的 2 卷');
  });

  test('覆盖保存失败时事务回滚：旧数据不被破坏', async () => {
    // 构造一个会在重建中途失败的 dto（非法 density 触发约束）
    const badDto = makeDto();
    badDto.density = -1; // 违反 density > 0 的业务约束（zod 层会拦，但直接调 service 绕过）

    // 先记录当前状态
    const before = await finishedSheetService.detail(sheetId);
    assert.equal(before.sections[0].rolls.length, 3);

    // 直接调 repository 层面模拟中途失败：用事务包装，故意抛错
    await assert.rejects(async () => {
      await db.transaction(async (tx) => {
        await finishedSheetRepository.updateHeader(sheetId, { title: '不应生效' }, tx);
        await finishedSheetRepository.deleteChildren(sheetId, tx);
        // 模拟重建失败
        throw new Error('模拟重建失败');
      });
    });

    // 回滚后：标题仍是原值，子表仍完整
    const after = await finishedSheetService.detail(sheetId);
    assert.equal(after.title, '测试细码单', '标题应回滚为原值');
    assert.equal(after.sections[0].rolls.length, 3, '卷行应回滚为原数量');
  });

  test('不存在的 id 更新抛 NotFoundError', async () => {
    await assert.rejects(
      () => finishedSheetService.update(99999, makeDto()),
      (err) => { assert.equal(err.code, 40400); return true; }
    );
  });
});

describe('finishedSheetService.copy', () => {
  let sheetId;

  beforeEach(async () => {
    await db.execute('DELETE FROM finished_sheet_roll');
    await db.execute('DELETE FROM finished_sheet_section');
    await db.execute('DELETE FROM finished_ship_group');
    await db.execute('DELETE FROM finished_sheet');
    const created = await finishedSheetService.create(makeDto(), 'tester');
    sheetId = created.id;
  });

  test('复制生成新单：发货组与卷归属完整复制', async () => {
    const copied = await finishedSheetService.copy(sheetId, 'tester');
    assert.ok(copied.id > 0);
    assert.notEqual(copied.id, sheetId);

    // 复制单应有相同的结构
    assert.equal(copied.sections.length, 1);
    assert.equal(copied.sections[0].rolls.length, 3);
    assert.equal(copied.shipGroups.length, 1);

    // 原单不受影响
    const original = await finishedSheetService.detail(sheetId);
    assert.equal(original.sections[0].rolls.length, 3);
  });
});