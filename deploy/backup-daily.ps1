<#
    复合面料生产管理系统 · 每日备份
    ---------------------------------------------------------------
    备份内容：
      1) MySQL 数据库 composite_fabric（mysqldump，gzip 压缩）
      2) 应用目录源码与配置（zip，排除 node_modules / dist / .git 等可重建内容）
    保留策略：默认保留 14 天，超期自动删除
    日志：C:\backup\logs\backup-yyyyMMdd.log
    由计划任务 CompositeFabric-Backup 每天 02:30 触发
#>
$ErrorActionPreference = 'Stop'

$Root        = 'C:\backup'
$AppRoot     = 'C:\Program Files (x86)\composite-fabric'
$MySqlDump   = 'C:\mysql\bin\mysqldump.exe'
$MySqlCnf    = 'C:\backup\scripts\my-backup.cnf'
$Database    = 'composite_fabric'
$KeepDays    = 14
$DbDir       = Join-Path $Root 'db'
$AppDir      = Join-Path $Root 'app'
$LogDir      = Join-Path $Root 'logs'
$Stamp       = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile     = Join-Path $LogDir ("backup-{0}.log" -f (Get-Date -Format 'yyyyMMdd'))

foreach ($d in @($DbDir, $AppDir, $LogDir)) {
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
}

function Write-Log([string]$Message) {
    $line = "{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $Message
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

function Compress-Gzip([string]$InFile, [string]$OutFile) {
    $in  = [IO.File]::OpenRead($InFile)
    $out = [IO.File]::Create($OutFile)
    $gz  = New-Object IO.Compression.GZipStream($out, [IO.Compression.CompressionMode]::Compress)
    try { $in.CopyTo($gz) } finally { $gz.Dispose(); $out.Dispose(); $in.Dispose() }
}

Write-Log "=========== 备份开始 ==========="

# ---------- 1. 数据库 ----------
$sqlFile = Join-Path $DbDir ("{0}-{1}.sql" -f $Database, $Stamp)
try {
    & $MySqlDump "--defaults-extra-file=$MySqlCnf" --single-transaction --quick `
        --routines --triggers --events --databases $Database 2>$null | Out-File -FilePath $sqlFile -Encoding utf8
    if ($LASTEXITCODE -ne 0) { throw "mysqldump 退出码 $LASTEXITCODE" }
    $sizeKb = [math]::Round((Get-Item $sqlFile).Length / 1KB, 1)
    if ($sizeKb -lt 1) { throw "备份文件异常（<1KB）" }
    $gzFile = "$sqlFile.gz"
    Compress-Gzip $sqlFile $gzFile
    Remove-Item $sqlFile -Force
    Write-Log ("数据库备份完成: {0} ({1} KB)" -f (Split-Path $gzFile -Leaf), [math]::Round((Get-Item $gzFile).Length / 1KB, 1))
} catch {
    Write-Log ("数据库备份失败: {0}" -f $_.Exception.Message)
    if (Test-Path $sqlFile) { Remove-Item $sqlFile -Force -ErrorAction SilentlyContinue }
}

# ---------- 2. 应用目录 ----------
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipFile = Join-Path $AppDir ("composite-fabric-{0}.zip" -f $Stamp)
$excludeDirs = @('node_modules', '.git', 'dist', 'data', 'backups', '.pnpm-store', '.vite', 'coverage')
$added = 0
try {
    $archive = [IO.Compression.ZipFile]::Open($zipFile, 'Create')
    try {
        $stack = New-Object System.Collections.Stack
        $stack.Push($AppRoot)
        while ($stack.Count -gt 0) {
            $dir = $stack.Pop()
            foreach ($sub in [IO.Directory]::GetDirectories($dir)) {
                if ($excludeDirs -contains (Split-Path $sub -Leaf)) { continue }
                $stack.Push($sub)
            }
            foreach ($f in [IO.Directory]::GetFiles($dir)) {
                $rel = $f.Substring($AppRoot.Length).TrimStart('\')
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $f, $rel, [IO.Compression.CompressionLevel]::Optimal)
                $added++
            }
        }
    } finally { $archive.Dispose() }
    Write-Log ("应用目录备份完成: {0} ({1} 个文件, {2} MB)" -f (Split-Path $zipFile -Leaf), $added, [math]::Round((Get-Item $zipFile).Length / 1MB, 1))
} catch {
    Write-Log ("应用目录备份失败: {0}" -f $_.Exception.Message)
    if (Test-Path $zipFile) { Remove-Item $zipFile -Force -ErrorAction SilentlyContinue }
}

# ---------- 3. 清理过期 ----------
$cutoff = (Get-Date).AddDays(-$KeepDays)
$old = @(Get-ChildItem $DbDir, $AppDir -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $cutoff })
foreach ($f in $old) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue }
Write-Log ("清理过期备份: {0} 个文件（保留 {1} 天）" -f $old.Count, $KeepDays)

# ---------- 4. 磁盘占用 ----------
$totalMb = [math]::Round((Get-ChildItem $DbDir, $AppDir -File | Measure-Object Length -Sum).Sum / 1MB, 1)
Write-Log ("当前备份总占用: {0} MB" -f $totalMb)
Write-Log "=========== 备份结束 ==========="
