# Mangabz 漫画源自动更新 · 看门狗（隐藏运行，检测文件变化即执行 auto-update.mjs）
# 日志：auto-update/auto-update.log（由 auto-update.mjs 自己写入，UTF-8）
$ErrorActionPreference = 'SilentlyContinue'
$PSScriptRootPath = $PSScriptRoot
$root = Split-Path -Parent $PSScriptRootPath
$log = Join-Path $PSScriptRootPath 'auto-update.log'
function Write-Log([string]$msg) {
  $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] [watch] $msg"
  Add-Content -Path $log -Value $line -Encoding UTF8
}
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  foreach ($c in @("$env:ProgramFiles\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe", "$env:LOCALAPPDATA\nodejs\node.exe")) {
    if (Test-Path $c) { $node = $c; break }
  }
}
if (-not $node) { Write-Log '找不到 node.exe，看门狗退出'; exit 1 }
$script = Join-Path $PSScriptRootPath 'auto-update.mjs'
$tracked = @('mangabz.js', 'index.json', 'README.md')
function Get-Fingerprint {
  $parts = @()
  foreach ($f in $tracked) {
    $p = Join-Path $root $f
    if (Test-Path $p) {
      $item = Get-Item $p
      $parts += "$f|$($item.Length)|$($item.LastWriteTimeUtc.Ticks)"
    } else { $parts += "$f|missing" }
  }
  $item = Get-Item $script
  $parts += "auto-update.mjs|$($item.Length)|$($item.LastWriteTimeUtc.Ticks)"
  return ($parts -join ';')
}
$stateFile = Join-Path $PSScriptRootPath '.watch-state'
$last = if (Test-Path $stateFile) { (Get-Content $stateFile -Raw).Trim() } else { '' }
$firstRun = -not (Test-Path $stateFile)
Write-Log '看门狗已启动'
while ($true) {
  try {
    $current = Get-Fingerprint
    if ($current -ne $last) {
      if ($firstRun) {
        # 首次启动只记录状态，不立即推送（避免每次开机都产生一次提交）
        Set-Content -Path $stateFile -Value $current -Encoding UTF8
        $last = $current
        $firstRun = $false
        Write-Log '已记录初始文件状态，等待后续变化'
      } else {
        Write-Log '检测到文件变化，运行自动更新...'
        # node 自己会把日志写入 auto-update.log，这里不再捕获 stdout，避免编码乱码
        & $node $script *> $null
        $code = $LASTEXITCODE
        if ($code -eq 0) {
          $fp = Get-Fingerprint
          Set-Content -Path $stateFile -Value $fp -Encoding UTF8
          $last = $fp
          Write-Log '自动更新执行完成'
        } else {
          Write-Log "自动更新失败（退出码 $code），下次变化时重试"
        }
      }
    }
  } catch {
    Write-Log ("看门狗异常：" + $_.Exception.Message)
  }
  Start-Sleep -Seconds 5
}
