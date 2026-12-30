@echo off
rem 双击查看：当前版本、本机 MyComic 已安装源、最近日志
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0show-status.ps1"
pause
