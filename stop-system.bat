@echo off
chcp 936 >nul
setlocal EnableExtensions DisableDelayedExpansion
title 研发中心北辰管理系统 - 停止本地服务

set "ROOT=%~dp0"
set "LOG_DIR=%ROOT%logs"
set "MYSQL_HOME=D:\TOOLS\MySQL\MySQL Server 8.0"
set "MYSQLADMIN=%MYSQL_HOME%\bin\mysqladmin.exe"
if exist "%ROOT%local-env.bat" call "%ROOT%local-env.bat"
if not defined LISTEN_PORT set "LISTEN_PORT=5080"
set "API_PORT=%LISTEN_PORT%"

echo ============================================================
echo   研发中心北辰管理系统 - 停止本地服务
echo ============================================================
echo.

echo [1/2] 停止后端服务（端口 %API_PORT%）...
set "STOPPED=0"
if exist "%LOG_DIR%\api.pid" (
    for /f %%p in ('type "%LOG_DIR%\api.pid" 2^>nul') do (
        taskkill /PID %%p /T /F >nul 2>&1
        if not errorlevel 1 set "STOPPED=1"
    )
    del /q "%LOG_DIR%\api.pid" >nul 2>&1
)
for /f %%p in ('powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort %API_PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess)" 2^>nul') do (
    taskkill /PID %%p /T /F >nul 2>&1
    if not errorlevel 1 set "STOPPED=1"
)
if "%STOPPED%"=="1" (
    echo        后端服务已停止。
) else (
    echo        未发现正在运行的后端服务。
)

echo.
echo [2/2] 停止本地 MySQL（127.0.0.1:3306）...
"%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root ping >nul 2>&1
if errorlevel 1 (
    echo        MySQL 未在运行。
) else (
    "%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root shutdown >nul 2>&1
    if errorlevel 1 (
        echo        MySQL 停止失败，请在任务管理器中结束 mysqld.exe。
    ) else (
        echo        MySQL 已安全停止。
    )
)

echo.
echo 完成。
ping -n 5 127.0.0.1 >nul
exit /b 0
