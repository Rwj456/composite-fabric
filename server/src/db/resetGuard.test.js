/**
 * reset 安全闸单元测试（node:test）。
 * 运行： node --test src/db/resetGuard.test.js
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { confirmReset } from './resetGuard.js';

describe('confirmReset', () => {
  test('带 --yes 时直接放行', async () => {
    const r = await confirmReset({ argv: ['node', 'migrate.js', '--reset', '--yes'], isTTY: false });
    assert.equal(r.ok, true);
  });

  test('无 --yes 且非 TTY 时拒绝（防脚本误触发）', async () => {
    const r = await confirmReset({ argv: ['node', 'migrate.js', '--reset'], isTTY: false });
    assert.equal(r.ok, false);
    assert.match(r.reason, /--yes/);
  });

  test('TTY 下输入确认短语 reset 放行', async () => {
    const r = await confirmReset({
      argv: ['node', 'migrate.js', '--reset'], isTTY: true,
      ask: async () => 'reset',
    });
    assert.equal(r.ok, true);
  });

  test('TTY 下输入错误短语拒绝', async () => {
    const r = await confirmReset({
      argv: ['node', 'migrate.js', '--reset'], isTTY: true,
      ask: async () => 'yes',
    });
    assert.equal(r.ok, false);
    assert.match(r.reason, /确认短语/);
  });

  test('TTY 下用户取消（空输入）拒绝', async () => {
    const r = await confirmReset({
      argv: ['node', 'migrate.js', '--reset'], isTTY: true,
      ask: async () => '',
    });
    assert.equal(r.ok, false);
  });
});
