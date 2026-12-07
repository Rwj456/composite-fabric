# 复合面料生产管理系统

按《复合面料生产管理系统-设计稿》实现的全栈系统。核心业务链路：

```
客户 ─┐
      ├─► customer_color（生产单元）─► 白胚分配 ─► 印染 ─► 摇绒 ─►〔复合·预留〕
色号 ─┘
```

**生产单元 = 客户 + 色号**，是白胚分配与损耗核算的基本单位。

## 环境要求

| 项 | 版本 |
|---|---|
| Node.js | ≥ 18（开发验证于 v22.13） |
| 包管理器 | pnpm（推荐）或 npm |
| 数据库 | 开发用 SQLite（零配置，已内置）；生产可切 MySQL 8 |

## 目录结构

```
composite-fabric/
├── server/          后端 Node + Express（分层：控制器 → 服务 → 仓储）
│   ├── src/
│   │   ├── config/         环境变量集中校验（启动即失败）
│   │   ├── db/             连接池 + 迁移（SQLite/MySQL 双方言）+ 种子
│   │   ├── middlewares/    认证、校验、限流、错误处理、请求上下文
│   │   ├── modules/        10 个业务模块（按功能组织）
│   │   └── utils/          错误体系、日志、计算口径、响应封装
│   └── scripts/smoke.js    73 项全链路冒烟测试
└── web/             前端 Vue3 + Vite + Element Plus
    ├── src/
    │   ├── styles/         设计令牌（--xl-*）+ 全局样式
    │   ├── api/            类型化 API 客户端（401 自动刷新、错误映射）
    │   ├── components/     三层组件：l1 基础 → l2 复合 → l3 业务
    │   ├── stores/         Pinia（会话状态）
    │   ├── router/         路由 + 登录守卫
    │   ├── layout/         应用外壳（侧边导航 + 面包屑）
    │   └── views/          10 个页面
    └── scripts/verify-frontend.mjs   73 项前端集成验证
```

## 快速开始

> 包管理器使用 **pnpm**（两个子项目都带 `pnpm-lock.yaml`）。用 npm 安装亦可，但需注意原生模块构建脚本的差异。

### 后端

```bash
cd server
pnpm install                     # 安装依赖
cp .env.example .env             # 按需修改；密钥只放这里，勿提交
npm run reset                    # 建表 + 写入种子数据（⚠️ 危险：会清空全部业务数据，见下方警示）
npm start                        # → http://localhost:3000
npm run smoke                    # 冒烟测试（独立测试库，不污染真实数据）
npm run backup                   # 一键备份数据库
```

> ### ⚠️ 危险操作警示：`npm run reset`
>
> `npm run reset` 会**删除全部数据表并重建**（色号、客户、白胚、印染、摇绒、细码单等全部业务数据），再写入演示种子数据。**曾于 2026-10-21 因误执行导致真实数据全部丢失**。安全闸机制：
>
> - 非交互环境（脚本/管道）必须显式 `node src/db/migrate.js --reset --yes`，否则直接拒绝；
> - 交互执行需输入确认短语 `reset`；
> - 确认后、删表前会**强制自动备份**到 `server/backups/`，备份失败则拒绝 reset。
>
> 清库前请务必先 `npm run backup`！误删恢复步骤见「备份与恢复」。

## 备份与恢复

```bash
npm run backup              # 备份到 server/backups/<时间戳>/（保留最近 30 份）
npm run backup -- 50        # 本次保留最近 50 份
KEEP_N=10 npm run backup    # 同上（环境变量方式）
```

- 备份内容：`composite_fabric.db` + `-wal` + `-shm` 三文件，副本经 `wal_checkpoint(TRUNCATE)` 压实并校验表行数与源一致。
- **恢复步骤**：停掉后端 → 用备份目录里的文件覆盖 `server/data/` 同名文件 → 重启后端。
- 历史遗留的测试垃圾数据（TC-\* 测试色、冒烟测试\* 等）用 `node scripts/clean-test-data.js --dry-run` 预览、`node scripts/clean-test-data.js` 清理（清理前自动备份，按外键依赖序子先行）。
- 数据抢救场景：`node scripts/carve-sqlite.js` 可对主库空闲页/WAL 做 SQLite record 级雕刻（只读，输出候选行清单）。

## 测试隔离

`npm run smoke` 与 `web/scripts/verify-frontend.mjs` **默认自动拉起独立测试服务器**（独立测试库 `composite_fabric_smoke.db` / `composite_fabric_verify.db` + 独立端口 3100/3101），测完自动关闭并删除测试库文件——**不会向真实库写入任何测试数据**。

- 需要连指定服务器时：`npm run smoke -- http://localhost:3000/api` 或 `BASE=http://localhost:5173 node scripts/verify-frontend.mjs`。

#### SQLite 驱动选择（重要）

数据层默认用 `better-sqlite3`，它带原生二进制；但也支持 **`node:sqlite`（Node ≥ 22.5 内置，零依赖零编译）**。通过 `.env` 切换：

```bash
SQLITE_DRIVER=better-sqlite3   # 默认，性能更好
SQLITE_DRIVER=node             # 零编译，适合装不上 C++ 工具链的环境
```

**什么情况下需要改成 `node`？** 若 `pnpm install` 出现下面这类错误，说明本机编译不了原生模块：

```
prebuild-install warn install No prebuilt binaries found (target=24.x runtime=node ...)
gyp ERR! find VS You need to install the latest version of Visual Studio
```

常见成因有两种：**① Node 版本太新**（如 v24），`better-sqlite3@11` 没有对应预编译包；**② 缺 Visual Studio C++ 构建工具**。此时有两条路：

| 方案 | 做法 | 适用 |
|---|---|---|
| **A. 换零编译驱动（推荐，最快）** | `.env` 里设 `SQLITE_DRIVER=node` | 任何环境，无需装编译器 |
| B. 补齐编译环境 | 装 VS Build Tools（勾选「使用 C++ 的桌面开发」，约 3-6 GB）；或把 Node 降到 22 | 想用 better-sqlite3 的高性能 |

> `better-sqlite3` 已声明为 **optionalDependencies**，装不上也**不会中断 `pnpm install`**，不影响其余依赖。
> 两种驱动的接口与事务行为完全一致（均通过 73 项冒烟测试），业务代码无需改动。

### 前端

```bash
cd web
pnpm install                     # 含 xlsx（SheetJS，用于色号卡 Excel 解析）
cp .env.example .env.local
pnpm dev                         # → http://localhost:5173（/api 代理到 3000）
node scripts/verify-frontend.mjs # 73 项集成验证
pnpm build                       # 生产构建
```

> 前端跑起来前请确保后端已在 3000 端口启动，否则登录会失败（`/api` 代理目标不存在）。

### 演示账号

| 账号 | 密码 | 角色 | 权限 |
|---|---|---|---|
| `admin` | `admin123` | 管理员 | 全部，含物理删除 |
| `operator` | `operator123` | 操作员 | 业务读写 |
| `viewer` | `viewer123` | 只读 | 仅查询 |

## 业务口径（已确认项）

| 编号 | 口径 | 说明 |
|---|---|---|
| A1 | 白胚单价 | 元/kg；总价 = 单价 × 总重量（自动算，可手工覆盖） |
| A2 | 单匹重量 | 批次总重量 ÷ 批次总匹数 |
| A3 | 印染总重量 | 恒等于投入重量；投入重量由系统自动归集该单元全部白胚分配重量 |
| A4 | 摇绒计价 | 加工费 = 摇绒单价 × **摇绒后**总重量 |
| A5 | 唯一性 | 每生产单元最多 1 张印染工单 + 1 张摇绒工单 |
| A6 | 复合段 | **按用户选择预留不实现** |

### 损耗计算

```
损耗率 = (该生产单元白胚总重量 − 摇绒后总重量) ÷ 该生产单元白胚总重量
```

**分档（全站统一，禁止各处硬编码）**：

| 区间 | 档位 | 颜色 |
|---|---|---|
| ≤ 5% | `good` | 绿 `--xl-loss-good` |
| 5% ~ 10% | `warn` | 黄 `--xl-loss-warn` |
| > 10% 或 < 0 | `bad` | 红 `--xl-loss-bad` |

### 数字规范

- 重量 **3 位小数**、金额 **2 位小数**、比率 **4 位小数**（展示为百分比保留 2 位）
- 全部使用等宽字体 + 右对齐 + `tabular-nums`（工具类 `.xl-num`）

## 前端设计系统

### 令牌三级结构

`primitive → semantic → component`。**业务代码只允许引用 semantic/component 级**，禁止直接用 `--xl-blue-500` 这类原始值。

### 三层组件结构

上层可组合下层，**下层不得反向依赖上层**。

| 层 | 组件 |
|---|---|
| L1 基础 | `XxlButton` `XxlInput` `XxlNumber` `XxlSelect` `XxlDatePicker` `XxlTag` `XxlTooltip` `XxlBadge` `XxlIcon` `XxlDivider` `XxlNumCell` |
| L2 复合 | `XxlSearchBar` `XxlDataTable` `XxlFormItem` `XxlModal` `XxlStatCard` `XxlSteps` `XxlDescriptions` `XxlEmpty` `XxlUpload` `XxlPanel` |
| L3 业务 | `ProductionUnitPicker` `GreyBatchForm` `GreyAllocationPanel` `DyeingOrderCard` `BrushingLossPanel` `LossSummaryTable` `CustomerColorMatrix` |

## 接口约定

统一响应体：

```json
{ "code": 0, "message": "ok", "data": {} }
```

分页响应 `data`：`{ list, total, page, pageSize }`

### 错误码

| 码 | 含义 |
|---|---|
| 40001 | 分配超限 |
| 40002 | 已被下游引用，不可改删 |
| 40009 | 唯一键冲突 |
| 40010 | 该单元已有印染工单 |
| 40011 | 该单元已有摇绒工单 |
| 40012 | 投入重量只读（禁止手工传） |
| 40013 | 加工费只读 |
| 401 / 403 | 未登录 / 无权限 |
| 42900 | 限流 |

## 认证与权限

- **访问令牌**：JWT，15 分钟，Bearer 头，**仅存内存**（不落 localStorage，防 XSS）
- **刷新令牌**：7 天，httpOnly Cookie，服务端哈希存库，支持**轮换与吊销**——旧令牌重放会被拒绝
- **前端 401 流程**：自动静默刷新一次并重放原请求（并发去重），失败则清会话跳登录
- **RBAC**：`admin` / `operator` / `viewer`；写操作需 operator，物理删除需 admin

## 生产切换（SQLite → MySQL）

只改环境变量，代码与 SQL 无需改动：

```env
DB_CLIENT=mysql
DB_HOST=...
DB_PORT=3306
DB_USER=...
DB_PASSWORD=...
DB_NAME=composite_fabric
```

迁移文件已提供双方言：`001_init.sqlite.sql` / `001_init.mysql.sql`。

## 验证状态

| 项 | 结果 |
|---|---|
| 后端全链路冒烟 | **73 / 73 通过** |
| 前端集成验证 | **73 / 73 通过** |
| 前端生产构建 | 通过（无警告） |
| UI 渲染（11 页截图） | 全部正常，无控制台异常 |
| 端到端业务闭环 | 建客户 → 挂接单元 → 采购 → 分配 → 印染 → 摇绒 → 报表，全通 |
| 超限校验 | 提示 + 禁用提交 + 预览红态，改回合法值后恢复 |
| 色号卡导入（Excel） | 真实上传 `.xlsx`（含标题行/数值色号/空行/缺列）→ 识别 4 条 → 新增 4、更新 0，`source_file` 正确落库 |
| 色号卡导入（文本粘贴） | 带标题行的 CSV 文本解析出 2 条，表头正确识别 |
| 色号卡导入（幂等） | 同文件二次导入 `created:0, updated:4`，总数不变 |

## 色号卡文件导入

设计稿要求「色号管理（支持色号卡文件导入）」，实现于 `web/src/utils/colorCardParser.js` + `web/src/views/ColorCodeView.vue`：

| 输入类型 | 处理方式 |
|---|---|
| `.xlsx` / `.xls` | SheetJS `XLSX.read` 二进制解析，自动取行数最多的工作表 |
| `.csv` / `.txt` / 粘贴文本 | 按探测到的分隔符解析（支持引号包裹与 `""` 转义） |

**容错设计**（均为实测覆盖的真实缺陷修复）：

- **标题行不误判表头**：色号卡首行常是「2026 秋冬色号卡」这类大标题，其中「色号卡」会命中「色号」别名。`isLikelyHeader()` 要求表头行「非空单元格 ≥2、单格长度 ≤20、命中 `code` 且至少有 `name`/`category` 伴生列」，并向下探测前 8 行。
- **分隔符不只看首行**：首行带空格会把整份文件误判为空格分隔。`detectDelimiter()` 取前 12 行，候选 `Tab / ; / , / ，`，要求至少 2 行含该分隔符，按「命中行数 ×10 + 出现次数众数」打分取最高。
- **列顺序自适应**：表头别名覆盖「色号/色号卡/编号/code」「色名/颜色名称/名称/品名/name」「色系/分类/类别/系列/category」；未识别到表头时退化为「第一列是色号」。
- **类型归一**：数值型色号（如 `230420`）统一转字符串，空列转 `null`；重复表头行自动跳过。

**幂等性**：按 `code` 判重，已存在则**更新**而非新建。实测重复导入同一文件返回 `created:0, updated:4`，总数不变。`source_file` 记录导入来源文件名（对应设计稿 `color_code.source_file` 字段）。

**UI 为两步式弹窗**：未解析态（上传 / 粘贴 + 下载 Excel 模板）→ 已解析态（前 50 条预览 + 表头识别状态标签 + 「重新选择」）→ 结果态（新增/更新/跳过/失败计数 + 错误行明细）。

## 遗留事项

1. **复合段**：按 A6 决定预留，路由/组件未实现
2. **日报/月报**：当前报表支持按单元/客户/色号聚合，未做时间维度趋势图
3. **生产加固**：上线前建议补充 HTTPS、Redis 限流、日志采集与告警
