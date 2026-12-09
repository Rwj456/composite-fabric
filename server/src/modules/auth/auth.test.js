/**
 * 认证服务集成测试（node:test）。
 * 运行： node --test src/modules/auth/auth.test.js
 *
 * 覆盖审查报告指出的关键路径：
 *  - 登录成功/失败（用户不存在、密码错误、账号停用）
 *  - refresh 轮换：旧令牌用后吊销，重放被拒（TOKEN_EXPIRED）
 *  - 并发 refresh 竞态：同一令牌两次刷新，至多一次成功
 *  - logout 吊销令牌
 */
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { setupTestDb } from '../../db/helpers/testDb.js';

let db;
let closeDb;
let authService;

before(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  closeDb = setup.close;
  ({ authService } = await import('./auth.service.js'));
});

after(async () => {
  await closeDb();
});

/** 插入测试用户，返回用户行 */
async function seedUser(username = 'testuser', password = 'test1234', role = 'operator', status = 1) {
  const hash = bcrypt.hashSync(password, 10);
  const r = await db.execute(
    'INSERT INTO app_user (username, password_hash, display_name, role, status) VALUES (?,?,?,?,?)',
    [username, hash, `测试-${username}`, role, status]
  );
  return r.insertId;
}

describe('authService.login', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM refresh_token');
    await db.execute('DELETE FROM app_user');
  });

  test('正确凭据登录成功，返回 accessToken + refreshToken + user', async () => {
    await seedUser('alice', 'pass1234', 'admin');
    const result = await authService.login('alice', 'pass1234');
    assert.ok(result.accessToken, '应有 accessToken');
    assert.ok(result.refreshToken, '应有 refreshToken');
    assert.equal(result.user.username, 'alice');
    assert.equal(result.user.role, 'admin');
  });

  test('密码错误被拒（统一文案，不暴露用户是否存在）', async () => {
    await seedUser('bob', 'pass1234');
    await assert.rejects(
      () => authService.login('bob', 'wrongpass'),
      (err) => {
        assert.equal(err.code, 40100); // UNAUTHORIZED
        assert.match(err.message, /用户名或密码错误/);
        return true;
      }
    );
  });

  test('用户不存在被拒（与密码错误同文案）', async () => {
    await assert.rejects(
      () => authService.login('nonexistent', 'anypass'),
      (err) => {
        assert.equal(err.code, 40100);
        assert.match(err.message, /用户名或密码错误/);
        return true;
      }
    );
  });

  test('账号停用被拒', async () => {
    await seedUser('carol', 'pass1234', 'operator', 0); // status=0
    await assert.rejects(
      () => authService.login('carol', 'pass1234'),
      (err) => { assert.equal(err.code, 40100); return true; }
    );
  });

  test('登录成功后 refresh_token 表有记录', async () => {
    await seedUser('dave', 'pass1234');
    await authService.login('dave', 'pass1234');
    const rows = await db.query('SELECT * FROM refresh_token');
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].revoked), 0);
  });
});

describe('authService.refresh 轮换与重放防护', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM refresh_token');
    await db.execute('DELETE FROM app_user');
  });

  test('刷新成功：返回新令牌对，旧令牌被吊销', async () => {
    await seedUser('eve', 'pass1234');
    const login = await authService.login('eve', 'pass1234');

    const refreshed = await authService.refresh(login.refreshToken);
    assert.ok(refreshed.accessToken);
    assert.ok(refreshed.refreshToken);
    assert.notEqual(refreshed.refreshToken, login.refreshToken, '应签发新刷新令牌');

    // 旧令牌应已吊销
    const rows = await db.query('SELECT revoked FROM refresh_token ORDER BY id');
    const oldToken = rows.find((r) => Number(r.revoked) === 1);
    assert.ok(oldToken, '旧令牌应被标记 revoked');
  });

  test('旧令牌重放被拒（TOKEN_EXPIRED 40101）', async () => {
    await seedUser('frank', 'pass1234');
    const login = await authService.login('frank', 'pass1234');

    // 第一次刷新成功
    await authService.refresh(login.refreshToken);

    // 用同一旧令牌再次刷新 → 应被拒
    await assert.rejects(
      () => authService.refresh(login.refreshToken),
      (err) => {
        assert.equal(err.code, 40101); // TOKEN_EXPIRED
        assert.match(err.message, /失效|过期/);
        return true;
      }
    );
  });

  test('并发刷新竞态：同一令牌两个并发请求，至多一个成功', async () => {
    await seedUser('grace', 'pass1234');
    const login = await authService.login('grace', 'pass1234');

    // 同时发起两个 refresh（模拟并发）
    const results = await Promise.allSettled([
      authService.refresh(login.refreshToken),
      authService.refresh(login.refreshToken),
    ]);

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r) => r.status === 'rejected');

    // 至多一个成功（另一个因令牌已吊销被拒）
    assert.ok(succeeded.length <= 1, `至多 1 个成功，实际 ${succeeded.length}`);
    if (failed.length > 0) {
      assert.equal(failed[0].reason.code, 40101);
    }
  });

  test('无效令牌（签名错误）被拒', async () => {
    await assert.rejects(
      () => authService.refresh('not.a.valid.jwt.token'),
      (err) => { assert.equal(err.code, 40100); return true; }
    );
  });

  test('空令牌被拒', async () => {
    await assert.rejects(
      () => authService.refresh(''),
      (err) => { assert.equal(err.code, 40100); return true; }
    );
  });

  test('access 类型的令牌不能当 refresh 用', async () => {
    await seedUser('heidi', 'pass1234');
    const login = await authService.login('heidi', 'pass1234');
    // 用 accessToken 当 refreshToken 传
    await assert.rejects(
      () => authService.refresh(login.accessToken),
      (err) => {
        assert.equal(err.code, 40100);
        assert.match(err.message, /类型不正确|无效/);
        return true;
      }
    );
  });
});

describe('authService.logout', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM refresh_token');
    await db.execute('DELETE FROM app_user');
  });

  test('登出后令牌被吊销，不能再刷新', async () => {
    await seedUser('ivan', 'pass1234');
    const login = await authService.login('ivan', 'pass1234');

    await authService.logout(login.refreshToken);

    await assert.rejects(
      () => authService.refresh(login.refreshToken),
      (err) => { assert.equal(err.code, 40101); return true; }
    );
  });

  test('空令牌登出安全返回', async () => {
    const result = await authService.logout('');
    assert.equal(result, true);
  });
});

describe('authService.me', () => {
  beforeEach(async () => {
    await db.execute('DELETE FROM refresh_token');
    await db.execute('DELETE FROM app_user');
  });

  test('按 userId 返回用户 DTO', async () => {
    const id = await seedUser('judy', 'pass1234', 'viewer');
    const user = await authService.me(id);
    assert.equal(user.username, 'judy');
    assert.equal(user.role, 'viewer');
  });

  test('不存在的 userId 抛 UnauthorizedError', async () => {
    await assert.rejects(
      () => authService.me(99999),
      (err) => { assert.equal(err.code, 40100); return true; }
    );
  });
});