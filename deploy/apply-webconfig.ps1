# 构建后把 IIS 配置复制到产物目录（vite build 会清空 dist）
$app = "C:\Program Files (x86)\composite-fabric"
Copy-Item "$app\deploy\web.config"        "$app\web\dist\web.config"    -Force
Copy-Item "$app\deploy\mobile-web.config" "$app\mobile\dist\web.config" -Force
icacls "$app\web\dist"    /grant "IUSR:(OI)(CI)RX" /T | Out-Null
icacls "$app\mobile\dist" /grant "IUSR:(OI)(CI)RX" /T | Out-Null
Write-Host "web.config 已应用到 dist"
