# 本地补丁（生产环境必需）

这些补丁修复的是**上游 main 分支仍存在的问题**，合入上游后即可删除本目录。

应用方式（在仓库根目录，按顺序）：

```bash
git apply patches/001-fix-refreshExpiry-datetime.patch
git apply patches/002-fix-xff-normalization.patch
git apply patches/003a-pnpm-workspace.patch
git apply patches/003b-npmrc.patch
```

## 001 — refreshExpiry 输出 MySQL DATETIME 格式

**文件**：`server/src/modules/auth/auth.service.js`

**问题**：`refreshExpiry()` 返回 `toISOString()`（形如 `2026-12-09T13:31:57.286Z`），
写入 MySQL `refresh_token.expires_at`（`DATETIME`）时报错：

```
Incorrect datetime value: '2026-12-09T13:31:57.286Z' for column 'expires_at'
```

表现为**登录直接 500**。SQLite 宽容，所以本地测试发现不了，只有 MySQL 会炸。

**修复**：格式化为 `YYYY-MM-DD HH:MM:SS`。

## 002 — 归一化 X-Forwarded-For

**文件**：`server/src/app.js`

**问题**：IIS + ARR 反向代理时，IPv6 客户端的 `X-Forwarded-For` 会带端口
（如 `[::1]:52640`），`express-rate-limit` 校验失败：

```
ValidationError: An invalid 'request.ip' ([::1]:51457) was detected
code: ERR_ERL_INVALID_IP_ADDRESS
```

后果不只是日志噪音——限流键失真，**登录暴力破解防护实际失效**。

**修复**：在限流中间件之前剥掉 IP 上的端口。

## 003 — pnpm 12 安装策略

**文件**：`.npmrc`、`pnpm-workspace.yaml`

**问题 1**：`ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`
（rollup 4.70.1 等包发布时间落在 pnpm 默认「最小发布年龄」窗口内，直接拒绝安装）

**问题 2**：`ERR_PNPM_IGNORED_BUILDS`（esbuild / vue-demi / better-sqlite3 的构建脚本被拦截）

**修复**：

- `.npmrc` 设 `minimum-release-age=0`
- `pnpm-workspace.yaml` 加 `allowBuilds` 白名单

> pnpm 12 的字段名是 `allowBuilds`（映射写法）；旧的 `onlyBuiltDependencies` 已废弃，
> 写在 `package.json` 的 `pnpm` 字段里也不再被读取。
