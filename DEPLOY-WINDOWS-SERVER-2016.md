# Windows Server 2016 部署操作手册（第 6 步起）

本文只包含部署方案的**第 6 步及以后**。开始前请确认已完成前 5 步：

1. 已安装 IIS、URL Rewrite 2.1、ARR 3.0，并启用 ARR Proxy。
2. 已安装 Node.js 22 x64 和 pnpm 9。
3. 已安装 MySQL 8，并能用 root 登录。
4. 已准备好域名和 HTTPS 证书（PFX）。
5. 已在同一个 PowerShell 会话中设置好下列变量。

如果打开了新的 PowerShell 窗口，请先重新设置变量：

```powershell
$APP_DIR  = "D:\composite-fabric"
$DOMAIN   = "example.com"
$REPO_URL = "https://github.com/Rwj456/composite-fabric.git"

$DB_NAME = "composite_fabric"
$DB_USER = "cfapp"
$DB_ROOT_PASS = "你的MySQL root密码"
$MYSQL = "C:\mysql\bin\mysql.exe"

# 下面三个值使用第 5 步生成的随机串；如已丢失可重新生成并同步更新 server\.env
function New-HexSecret {
  param([int]$Bytes = 32)
  $buf = New-Object byte[] $Bytes
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  $rng.GetBytes($buf)
  ($buf | ForEach-Object { $_.ToString("x2") }) -join ''
}

$DB_PASS        = New-HexSecret 24
$ACCESS_SECRET  = New-HexSecret 32
$REFRESH_SECRET = New-HexSecret 32
```

> 如果使用 MySQL Installer 默认路径，把 `$MYSQL` 改为：
>
> ```powershell
> $MYSQL = "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe"
> ```

---

## 6. 放置项目代码

### 6.1 使用 Git 仓库

```powershell
New-Item -ItemType Directory -Force $APP_DIR | Out-Null
cd $APP_DIR
git clone $REPO_URL .
```

> 如果仓库是私有仓库，`git clone` 时会要求输入 GitHub 账号和 Personal Access Token（PAT），PAT 需要 `repo` 读取权限。

### 6.2 或从开发机复制

在服务器上执行，把 UNC 路径改成你的实际共享路径：

```powershell
robocopy \\dev-machine\composite-fabric $APP_DIR /E `
  /XD node_modules .git server\data server\backups `
  /XF server\.env web\.env.local
```

> 不要复制开发机上的 `server\.env`，其中包含开发配置和默认密钥。

---

## 7. 创建生产环境 `server\.env`

```powershell
@"
NODE_ENV=production
PORT=3000

DB_CLIENT=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=$DB_USER
DB_PASSWORD=$DB_PASS
DB_NAME=$DB_NAME
DB_POOL_MIN=2
DB_POOL_MAX=10

JWT_ACCESS_SECRET=$ACCESS_SECRET
JWT_REFRESH_SECRET=$REFRESH_SECRET
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d

CORS_ORIGINS=https://$DOMAIN

LOSS_RATE_GOOD=0.05
LOSS_RATE_WARN=0.10
"@ | Set-Content "$APP_DIR\server\.env" -Encoding ASCII
```

如果同时使用 `example.com` 和 `www.example.com`，改成：

```env
CORS_ORIGINS=https://example.com,https://www.example.com
```

生产配置约束来自 `server/src/config/index.js:35`：

- `NODE_ENV=production` 时禁止 `DB_CLIENT=sqlite`。
- `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET` 至少 16 位。
- `JWT_ACCESS_SECRET` 不能包含 `change_me`。
- `CORS_ORIGINS` 不能是 `*`。
- 刷新 Cookie 在生产环境带 `Secure`，所以必须启用 HTTPS。

---

## 8. 安装后端依赖并执行迁移

```powershell
cd "$APP_DIR\server"

pnpm install --frozen-lockfile

# 建表；不要使用 --reset
pnpm migrate
```

如果是全新环境且需要演示账号，再执行：

```powershell
pnpm seed
```

种子账号定义见 `server/src/db/seed.js:20`：

| 账号 | 密码 | 角色 |
|---|---|---|
| `admin` | `admin123` | 管理员 |
| `operator` | `operator123` | 操作员 |
| `viewer` | `viewer123` | 只读 |

正式上线前请修改默认密码。当前代码没有修改密码接口，可直接改库：

```powershell
cd "$APP_DIR\server"

$NEW_HASH = node -e "console.log(require('bcryptjs').hashSync('你的新密码', 10))"

& $MYSQL -h 127.0.0.1 -u $DB_USER "-p$DB_PASS" $DB_NAME `
  -e "UPDATE app_user SET password_hash='$NEW_HASH' WHERE username='admin';"

& $MYSQL -h 127.0.0.1 -u $DB_USER "-p$DB_PASS" $DB_NAME `
  -e "DELETE FROM app_user WHERE username IN ('operator','viewer');"
```

---

## 9. 构建前端

```powershell
@"
VITE_API_BASE_URL=/api
"@ | Set-Content "$APP_DIR\web\.env.local" -Encoding ASCII

cd "$APP_DIR\web"

pnpm install --frozen-lockfile
pnpm build
```

构建产物：

```text
D:\composite-fabric\web\dist
```

`VITE_API_BASE_URL` 是构建时变量，修改后必须重新执行 `pnpm build`。

---

## 10. 用 NSSM 把 Node 后端注册为 Windows 服务

假设 NSSM 已解压到 `C:\tools\nssm`。

```powershell
New-Item -ItemType Directory -Force C:\logs\composite-fabric | Out-Null

$nssm = "C:\tools\nssm\win64\nssm.exe"
$node = "C:\Program Files\nodejs\node.exe"

& $nssm install composite-fabric $node "$APP_DIR\server\src\index.js"

& $nssm set composite-fabric AppDirectory "$APP_DIR\server"
& $nssm set composite-fabric AppEnvironmentExtra "NODE_ENV=production"
& $nssm set composite-fabric AppStdout "C:\logs\composite-fabric\stdout.log"
& $nssm set composite-fabric AppStderr "C:\logs\composite-fabric\stderr.log"
& $nssm set composite-fabric Start SERVICE_AUTO_START

& $nssm start composite-fabric
```

查看服务状态和日志：

```powershell
Get-Service composite-fabric
Get-Content C:\logs\composite-fabric\stderr.log -Tail 100
```

健康检查：

```powershell
Invoke-WebRequest http://127.0.0.1:3000/health -UseBasicParsing
Invoke-WebRequest http://127.0.0.1:3000/ready -UseBasicParsing
```

`/ready` 会真正 ping MySQL。

> 不要在 Windows 防火墙中开放 3000 端口。IIS 通过 `127.0.0.1:3000` 本地代理即可。

---

## 11. 创建 IIS 站点

```powershell
Import-Module WebAdministration

$siteName = "composite-fabric"
$sitePath = "$APP_DIR\web\dist"

if (-not (Test-Path "IIS:\AppPools\$siteName")) {
  New-WebAppPool -Name $siteName
}

Set-ItemProperty "IIS:\AppPools\$siteName" -Name managedRuntimeVersion -Value ""

if (Test-Path "IIS:\Sites\$siteName") {
  Stop-Website -Name $siteName -ErrorAction SilentlyContinue
  Remove-Website -Name $siteName
}

New-Website -Name $siteName `
  -Port 80 `
  -HostHeader $DOMAIN `
  -PhysicalPath $sitePath

Set-ItemProperty "IIS:\Sites\$siteName" -Name applicationPool -Value $siteName

Stop-Website "Default Web Site" -ErrorAction SilentlyContinue
Start-Website $siteName
```

---

## 12. 写入并保存 `web.config`

`web.config` 负责三件事：

1. HTTP 跳转 HTTPS。
2. `/api/*` 反向代理到 Node 服务。
3. Vue 路由回退到 `index.html`。

为了避免每次 `pnpm build` 后手工重写，先生成一个可复用脚本：

```powershell
New-Item -ItemType Directory -Force C:\scripts | Out-Null

@'
param([string]$AppDir = "D:\composite-fabric")

$webConfig = @"
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <requestFiltering>
      <requestLimits maxAllowedContentLength="5242880" />
    </requestFiltering>

    <rewrite>
      <rules>
        <rule name="Redirect to HTTPS" stopProcessing="true">
          <match url=".*" />
          <conditions>
            <add input="{HTTPS}" pattern="^OFF$" />
          </conditions>
          <action type="Redirect" url="https://{HTTP_HOST}/{R:0}" redirectType="Permanent" />
        </rule>

        <rule name="API Proxy" stopProcessing="true">
          <match url="^api/(.*)$" />
          <action type="Rewrite" url="http://127.0.0.1:3000/api/{R:1}" appendQueryString="true" />
        </rule>

        <rule name="SPA Fallback" stopProcessing="true">
          <match url=".*" />
          <conditions>
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
"@

Set-Content -Path (Join-Path $AppDir "web\dist\web.config") -Value $webConfig -Encoding UTF8
'@ | Set-Content C:\scripts\write-webconfig.ps1 -Encoding UTF8

powershell -NoProfile -ExecutionPolicy Bypass -File C:\scripts\write-webconfig.ps1 -AppDir $APP_DIR
```

规则顺序很重要：`API Proxy` 必须在 `SPA Fallback` 前面。

---

## 13. 配置 HTTPS 证书

如果已有 PFX 证书：

```powershell
$pfxPath = "C:\certs\example.com.pfx"
$pfxPass = Read-Host "请输入 PFX 密码" -AsSecureString

$cert = Import-PfxCertificate `
  -FilePath $pfxPath `
  -CertStoreLocation Cert:\LocalMachine\My `
  -Password $pfxPass

New-WebBinding -Name $siteName -Protocol https -Port 443 -HostHeader $DOMAIN

$binding = Get-WebBinding -Name $siteName -Protocol https -HostHeader $DOMAIN
$binding.AddSslCertificate($cert.Thumbprint, "My")

iisreset /restart
```

如果没有证书，可用 win-acme 申请 Let's Encrypt 证书。拿到证书前不要正式对外使用，因为生产刷新 Cookie 带 `Secure`。

---

## 14. 验证部署

```powershell
# 后端本机健康检查
Invoke-WebRequest http://127.0.0.1:3000/health -UseBasicParsing
Invoke-WebRequest http://127.0.0.1:3000/ready -UseBasicParsing

# 前端首页
Invoke-WebRequest "https://$DOMAIN/" -UseBasicParsing

# 登录接口
$body = @{
  username = "admin"
  password = "admin123"
} | ConvertTo-Json

$resp = Invoke-WebRequest `
  -Uri "https://$DOMAIN/api/auth/login" `
  -Method Post `
  -ContentType "application/json" `
  -Body $body `
  -UseBasicParsing

$resp.StatusCode
$resp.Headers["Set-Cookie"]
```

如果已修改 admin 密码，请替换 `password` 的值。

`Set-Cookie` 应包含：

```text
refresh_token=...; Path=/api/auth; HttpOnly; Secure; SameSite=Lax
```

---

## 15. MySQL 备份计划任务

现有 `npm run backup` 是 SQLite 专用，见 `server/scripts/backup.js:7`，生产 MySQL 不要依赖它。

### 15.1 创建 MySQL 客户端配置

```powershell
@"
[client]
user=$DB_USER
password=$DB_PASS
"@ | Set-Content C:\mysql\my-client.ini -Encoding ASCII

icacls C:\mysql\my-client.ini /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F"
```

### 15.2 创建备份脚本

```powershell
New-Item -ItemType Directory -Force C:\scripts | Out-Null
New-Item -ItemType Directory -Force C:\backups\composite-fabric | Out-Null

@'
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$out = "C:\backups\composite-fabric\db_$stamp.sql"

& "C:\mysql\bin\mysqldump.exe" `
  --defaults-file="C:\mysql\my-client.ini" `
  --single-transaction `
  --routines `
  --triggers `
  --set-gtid-purged=OFF `
  --result-file="$out" `
  composite_fabric

Get-ChildItem "C:\backups\composite-fabric\db_*.sql" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 30 |
  Remove-Item -Force
'@ | Set-Content C:\scripts\backup-composite-fabric.ps1 -Encoding UTF8
```

### 15.3 注册每天 02:00 的备份任务

```powershell
$action = New-ScheduledTaskAction `
  -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File C:\scripts\backup-composite-fabric.ps1"

$trigger = New-ScheduledTaskTrigger -Daily -At 2am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable

Register-ScheduledTask `
  -TaskName "CompositeFabric-Backup" `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -User "SYSTEM" `
  -Force
```

### 15.4 恢复示例

```powershell
Stop-Service composite-fabric

& C:\mysql\bin\mysql.exe `
  --defaults-file=C:\mysql\my-client.ini `
  -e "source C:/backups/composite-fabric/db_YYYYMMDD-HHMMSS.sql" `
  composite_fabric

Start-Service composite-fabric
```

---

## 16. 后续更新发布

```powershell
cd $APP_DIR
git pull

cd "$APP_DIR\server"
pnpm install --frozen-lockfile
pnpm migrate

cd "$APP_DIR\web"
pnpm install --frozen-lockfile
pnpm build

# pnpm build 会清空并重建 web\dist，需要重新写入 web.config
powershell -NoProfile -ExecutionPolicy Bypass -File C:\scripts\write-webconfig.ps1 -AppDir $APP_DIR

Restart-Service composite-fabric
iisreset /restart
```

---

## 17. 严禁事项与排错

### 17.1 严禁执行

```powershell
cd "$APP_DIR\server"
pnpm reset
```

`README.md:61` 已记录该命令会删除全部业务数据。生产环境只执行 `pnpm migrate`。

### 17.2 常见故障

| 现象 | 检查点 |
|---|---|
| 502.3 / 502.5 | Node 服务未启动；检查 `Invoke-WebRequest http://127.0.0.1:3000/health` |
| 前端首页正常、API 404 | `web.config` 是否被 `pnpm build` 清掉；`API Proxy` 是否在 `SPA Fallback` 前 |
| 前端路由 404 | `SPA Fallback` 规则是否生效 |
| 登录成功但刷新失败 | HTTPS 证书是否生效；`Set-Cookie` 是否有 `Secure`；不要改写 `Set-Cookie` |
| CORS 报错 | `CORS_ORIGINS` 必须精确等于 `https://你的域名` |
| 上传报 413 | `maxAllowedContentLength` 当前 5 MB；后端 `express.json` 限制 2 MB |
| Node 服务反复停止 | 查看 `C:\logs\composite-fabric\stderr.log`，通常是 `.env` 校验失败或 MySQL 连不上 |

---

## 18. 关于现有 SQLite 数据

以上是**全新部署**。当前代码没有 SQLite → MySQL 的业务数据迁移工具，迁移文件只负责建表结构。

如果你需要把现有 `server\data\composite_fabric.db` 里的真实数据带到服务器 MySQL，请先不要执行 `pnpm seed`，需要单独编写带行数校验的 SQLite → MySQL 数据迁移脚本。
