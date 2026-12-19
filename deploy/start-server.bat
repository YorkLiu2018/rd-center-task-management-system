@echo off
rem 启动研发中心北辰管理系统（读取 deploy-config.ini 的 LISTEN_HOST / LISTEN_PORT）
chcp 936 >nul
setlocal EnableExtensions DisableDelayedExpansion
title 研发中心北辰管理系统 - 启动服务
set "ROOT=%~dp0"
set "NOPAUSE="
if /i "%~1"=="--no-pause" set "NOPAUSE=1"
if not exist "%ROOT%deploy\scripts\server-control.ps1" goto :missing
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%deploy\scripts\server-control.ps1" -Action start -ConfigPath "%ROOT%deploy-config.ini" -AppDir "%ROOT%."
if errorlevel 1 goto :failed
if not defined NOPAUSE pause
exit /b 0
:missing
echo [错误] 未找到控制脚本：%ROOT%deploy\scripts\server-control.ps1
goto :failed
:failed
echo.
echo [失败] 启动服务失败，请根据上方提示排查后重试。
if not defined NOPAUSE pause
exit /b 1
