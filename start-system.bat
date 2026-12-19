@echo off
chcp 936 >nul
setlocal EnableExtensions DisableDelayedExpansion
title 研发中心北辰管理系统 - 一键启动

rem ============================================================
rem  本地一键启动：MySQL + 后端 API（同时托管已构建的前端页面）
rem  默认监听 0.0.0.0:5080（局域网内其他电脑可通过 http://<本机IP>:5080 访问）
rem  可在 local-env.bat 中配置 LISTEN_HOST（默认 0.0.0.0）与 LISTEN_PORT（默认 5080）
rem  可选参数：--no-browser 只启动服务，不打开浏览器
rem ============================================================

set "ROOT=%~dp0"
set "MYSQL_HOME=D:\TOOLS\MySQL\MySQL Server 8.0"
set "MYSQLD=%MYSQL_HOME%\bin\mysqld.exe"
set "MYSQLADMIN=%MYSQL_HOME%\bin\mysqladmin.exe"
set "MYSQL_INI=%MYSQL_HOME%\my.ini"
set "PUBLISH_DIR=%ROOT%dist\publish"
set "LOG_DIR=%ROOT%logs"
if not defined LISTEN_HOST set "LISTEN_HOST=0.0.0.0"
if not defined LISTEN_PORT set "LISTEN_PORT=5080"
set "API_PORT=%LISTEN_PORT%"
set "API_URL=http://127.0.0.1:%API_PORT%"
set "BIND_URL=http://%LISTEN_HOST%:%API_PORT%"
set "OPEN_BROWSER=1"
if /i "%~1"=="--no-browser" set "OPEN_BROWSER=0"

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%" >nul 2>&1

echo ============================================================
echo   研发中心北辰管理系统 - 本地一键启动
echo ============================================================
echo.

rem ---------- 1) MySQL ----------
echo [1/3] 检查本地 MySQL（127.0.0.1:3306）...
"%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root ping >nul 2>&1
if not errorlevel 1 (
    echo        MySQL 已在运行。
    goto :mysql_ok
)

if not exist "%MYSQLD%" (
    echo [错误] 未找到 mysqld.exe：%MYSQLD%
    goto :fail
)
if not exist "%MYSQL_INI%" (
    echo [错误] 未找到 MySQL 配置文件：%MYSQL_INI%
    goto :fail
)

echo        正在启动 MySQL...
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath $env:MYSQLD -ArgumentList ('--defaults-file=' + [char]34 + $env:MYSQL_INI + [char]34) -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:LOG_DIR 'mysql.log') -RedirectStandardError (Join-Path $env:LOG_DIR 'mysql.err.log')"

set /a MYSQL_TRY=0
:wait_mysql
"%MYSQLADMIN%" -h 127.0.0.1 -P 3306 -u root ping >nul 2>&1
if not errorlevel 1 goto :mysql_ok
set /a MYSQL_TRY+=1
if %MYSQL_TRY% GEQ 40 (
    echo [错误] MySQL 启动超时，请查看日志：D:\TOOLS\MySQL\mysql-dev.log
    goto :fail
)
ping -n 2 127.0.0.1 >nul
goto :wait_mysql

:mysql_ok

rem ---------- 2) 后端 API（托管前端静态页面） ----------
echo.
echo [2/3] 检查后端服务（%BIND_URL%）...
call :check_api
if "%API_UP%"=="1" (
    echo        后端服务已在运行。
    goto :api_ok
)

if not exist "%PUBLISH_DIR%\RdCenter.Api.dll" (
    echo [错误] 未找到发布产物：%PUBLISH_DIR%\RdCenter.Api.dll
    echo        请先在项目目录执行 scripts\build-release.ps1 重新生成 dist\publish。
    goto :fail
)
if not exist "%PUBLISH_DIR%\wwwroot\index.html" (
    echo [错误] 未找到前端构建产物：%PUBLISH_DIR%\wwwroot\index.html
    echo        请先在项目目录执行 scripts\build-release.ps1 重新生成 dist\publish。
    goto :fail
)

echo        正在启动后端服务（同时托管前端页面）...
if not exist "%ROOT%local-env.bat" (
    echo [错误] 未找到本地环境配置：%ROOT%local-env.bat
    echo        请复制 local-env.bat.example 为 local-env.bat，并填写本地数据库连接串与 JWT 密钥。
    echo        该文件包含本机开发凭据，不纳入版本控制。
    goto :fail
)
call "%ROOT%local-env.bat"
if not defined LISTEN_HOST set "LISTEN_HOST=0.0.0.0"
if not defined LISTEN_PORT set "LISTEN_PORT=5080"
set "API_PORT=%LISTEN_PORT%"
set "API_URL=http://127.0.0.1:%API_PORT%"
set "BIND_URL=http://%LISTEN_HOST%:%API_PORT%"
if not defined ConnectionStrings__Default (
    echo [错误] local-env.bat 中未设置 ConnectionStrings__Default。
    goto :fail
)
if not defined Jwt__Secret (
    echo [错误] local-env.bat 中未设置 Jwt__Secret。
    goto :fail
)

set "ASPNETCORE_ENVIRONMENT=Development"
set "ASPNETCORE_URLS=%BIND_URL%"
set "Database__AutoMigrate=true"
set "Database__SeedDemoData=true"
set "Database__BackupBeforeMigrate=true"
set "Database__BackupDirectory=%ROOT%backups"
set "Attachments__UploadDirectory=%ROOT%uploads"
set "BootstrapAdmin__Enabled=false"

call :check_api
if "%API_UP%"=="1" goto :api_ok

del /q "%LOG_DIR%\api.log" "%LOG_DIR%\api.err.log" "%LOG_DIR%\api.pid" >nul 2>&1
powershell -NoProfile -WindowStyle Hidden -Command "$p = Start-Process -FilePath 'dotnet' -ArgumentList 'RdCenter.Api.dll' -WorkingDirectory $env:PUBLISH_DIR -WindowStyle Hidden -RedirectStandardOutput (Join-Path $env:LOG_DIR 'api.log') -RedirectStandardError (Join-Path $env:LOG_DIR 'api.err.log') -PassThru; Set-Content -Path (Join-Path $env:LOG_DIR 'api.pid') -Value $p.Id"

set /a API_TRY=0
:wait_api
call :check_api
if "%API_UP%"=="1" goto :api_ok
set /a API_TRY+=1
if %API_TRY% GEQ 45 (
    echo [错误] 后端服务启动超时，请查看日志：
    echo        %LOG_DIR%\api.log
    echo        %LOG_DIR%\api.err.log
    goto :fail
)
ping -n 2 127.0.0.1 >nul
goto :wait_api

:api_ok

rem ---------- 3) 打开浏览器 ----------
echo.
if "%OPEN_BROWSER%"=="1" (
    echo [3/3] 正在打开浏览器：%API_URL%
    start "" "%API_URL%"
) else (
    echo [3/3] 已跳过打开浏览器（--no-browser）。
)
echo.
echo 系统已就绪（服务监听 %BIND_URL%）
call :print_lan_urls
echo 数据保护：升级仅执行增量迁移，迁移前自动备份到 backups\ 目录；已有成员/任务/工时/会议数据不会被清空或覆盖。
echo 附件存储：%ROOT%uploads\ 目录（升级不会删除；请与数据库备份一并保留）。
echo 演示账号（仅空库首次初始化时写入）：admin / manager / alice / hwmanager 等，密码均为 Demo@123
echo 说明：后端 API 同时托管前端页面，无需单独启动 Vite；关闭本窗口不会停止服务。
echo 停止服务：双击运行 stop-system.bat
echo.
ping -n 7 127.0.0.1 >nul
exit /b 0

:print_lan_urls
if not "%LISTEN_HOST%"=="0.0.0.0" (
    echo 访问地址：http://%LISTEN_HOST%:%API_PORT%
    exit /b 0
)
set "LAN_IP_FILE=%LOG_DIR%\lan-ips.txt"
del /q "%LAN_IP_FILE%" >nul 2>&1
powershell -NoProfile -Command "$result = @(); foreach ($ni in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) { if ($ni.OperationalStatus -ne 'Up' -or $ni.NetworkInterfaceType -eq 'Loopback') { continue }; foreach ($ua in $ni.GetIPProperties().UnicastAddresses) { if ($ua.Address.AddressFamily -ne 'InterNetwork') { continue }; $ip = $ua.Address.IPAddressToString; if ($ip.StartsWith('127.') -or $ip.StartsWith('169.254.')) { continue }; $result += $ip } }; $result | Sort-Object -Unique | Set-Content -LiteralPath $env:LAN_IP_FILE -Encoding ASCII" >nul 2>&1
if exist "%LAN_IP_FILE%" for /f "usebackq delims=" %%i in ("%LAN_IP_FILE%") do echo 局域网访问：http://%%i:%API_PORT%
if not exist "%LAN_IP_FILE%" echo 局域网访问：http://^<本机局域网IP^>:%API_PORT%
echo 本机访问：%API_URL%
exit /b 0

:check_api
set "API_UP=0"
for /f %%i in ('curl -s -m 2 -o NUL -w "%%{http_code}" "%API_URL%/api/health" 2^>nul') do set "API_CODE=%%i"
if "%API_CODE%"=="200" set "API_UP=1"
exit /b 0

:fail
echo.
echo 启动失败，请根据以上提示排查后重试。
pause
exit /b 1
