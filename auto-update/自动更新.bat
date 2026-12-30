@echo off
rem Mangabz 漫画源自动更新入口（双击运行，或由任务计划 / 启动项调用）
rem 把本目录里的 mangabz.js / index.json 同步到 GitHub，并刷新 jsDelivr CDN。
chcp 65001 >nul
setlocal
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js，请先安装 Node.js 18 或更高版本。
  echo 日志：%~dp0auto-update.log
  pause
  exit /b 1
)
node "%~dp0auto-update.mjs" %*
set EXITCODE=%ERRORLEVEL%
if not "%NO_PAUSE%"=="1" pause
exit /b %EXITCODE%
