# 运行后端单元测试（Windows 生产机，无需编译 better-sqlite3）
#
# 上游测试用 SQLite 临时库；默认驱动 better-sqlite3 需要 MSVC 编译，
# 这台机器没装 VS Build Tools，因此改用 Node 22 内置的 node:sqlite（零编译）。
#
# 用法： powershell -ExecutionPolicy Bypass -File deploy\run-tests.ps1
$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $PSScriptRoot
$env:PATH = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
$env:DB_CLIENT = "sqlite"
$env:SQLITE_DRIVER = "node"
$env:NODE_ENV = "test"

Push-Location "$app\server"
try {
    node --test --test-reporter=spec `
        "src/db/resetGuard.test.js" `
        "src/utils/calc.test.js" `
        "src/modules/auth/auth.test.js" `
        "src/modules/allocation/allocation.test.js" `
        "src/modules/finishedSheet/finishedSheet.test.js"
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}
Write-Host "退出码: $code"
exit $code
