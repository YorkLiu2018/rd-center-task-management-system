@echo off
rem 研发中心北辰管理系统 - 局域网一键部署（默认监听 0.0.0.0:5080）
rem 用法：双击运行（建议右键以管理员身份运行）；静默模式：deploy.bat --silent --no-pause
chcp 936 >nul
setlocal EnableExtensions DisableDelayedExpansion
title 研发中心北辰管理系统 - 局域网一键部署
set "ROOT=%~dp0"
set "SILENT="
set "NOPAUSE="
if not "%~1"=="" for %%A in (%*) do (
    if /i "%%~A"=="--silent" set "SILENT=1"
    if /i "%%~A"=="--no-pause" set "NOPAUSE=1"
)
echo ============================================================
echo   研发中心北辰管理系统 - 局域网一键部署（默认 0.0.0.0:5080）
echo ============================================================
echo.
if not exist "%ROOT%deploy\scripts\deploy-portable.ps1" goto :missing
if defined SILENT (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%deploy\scripts\deploy-portable.ps1" -ConfigPath "%ROOT%deploy-config.ini" -AppDir "%ROOT%." -NonInteractive
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%deploy\scripts\deploy-portable.ps1" -ConfigPath "%ROOT%deploy-config.ini" -AppDir "%ROOT%."
)
if errorlevel 1 goto :failed
echo.
echo 部署完成。可使用 start-server.bat 启动、stop-server.bat 停止、status-server.bat 查看状态。
if not defined NOPAUSE pause
exit /b 0
:missing
echo [错误] 未找到部署脚本：%ROOT%deploy\scripts\deploy-portable.ps1
goto :failed
:failed
echo.
echo [失败] 部署未完成，请根据上方提示排查后重试。
if not defined NOPAUSE pause
exit /b 1
