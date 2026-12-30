# 查看 Mangabz 源状态（仓库版本 / MyComic 已安装版本 / 最近日志）
$ErrorActionPreference = 'SilentlyContinue'
$here = $PSScriptRoot
$src = Split-Path -Parent $here
function Get-JsVersion([string]$p) {
  if (-not (Test-Path $p)) { return $null }
  $t = Get-Content $p -Raw -Encoding UTF8
  $m = [regex]::Match($t, 'version\s*=\s*"([^"]+)"')
  if ($m.Success) { return $m.Groups[1].Value } else { return '?' }
}
function Get-IdxVersion([string]$p) {
  if (-not (Test-Path $p)) { return $null }
  try { $j = Get-Content $p -Raw -Encoding UTF8 | ConvertFrom-Json; return (($j | Where-Object { $_.key -eq 'mangabz' }) | Select-Object -First 1).version } catch { return '?' }
}
Write-Host '===== Mangabz 漫画源状态 ====='
Write-Host ("仓库目录: " + $src)
Write-Host ("仓库 mangabz.js 版本: " + (Get-JsVersion (Join-Path $src 'mangabz.js')))
Write-Host ("仓库 index.json 版本: " + (Get-IdxVersion (Join-Path $src 'index.json')))
$app = Join-Path $env:APPDATA 'douyin'
$installed = Join-Path $app 'comic-sources\mangabz.js'
$iv = Get-JsVersion $installed
if ($iv) {
  Write-Host ("MyComic 已安装版本: " + $iv + "（修改时间 " + (Get-Item $installed).LastWriteTime + "）")
} else {
  Write-Host 'MyComic 已安装版本: 未检测到（可能尚未安装 Mangabz 源）'
}
$repoFile = Join-Path $app 'comic-repos.json'
if (Test-Path $repoFile) {
  $r = (Get-Content $repoFile -Raw -Encoding UTF8 | ConvertFrom-Json) | Where-Object { $_.url -match 'tx8363' } | Select-Object -First 1
  if ($r) {
    Write-Host ("MyComic 仓库记录: " + $r.name + " / 版本 " + $r.sources[0].version + " / 更新于 " + $r.updatedAt)
    Write-Host ("仓库地址: " + $r.url)
  }
}
Write-Host ''
$log = Join-Path $here 'auto-update.log'
Write-Host '===== 最近日志 ====='
if (Test-Path $log) { Get-Content $log -Tail 20 -Encoding UTF8 | ForEach-Object { Write-Host $_ } } else { Write-Host '暂无日志' }
Write-Host ''
$state = Join-Path $here '.watch-state'
$wd = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -match 'watch-update\.ps1' } | Select-Object -First 1
if ($wd) { Write-Host ("后台看门狗: 运行中 (PID " + $wd.ProcessId + ")") } else { Write-Host '后台看门狗: 未在运行（双击 静默启动看门狗.vbs 可启动，或开机自启）' }
