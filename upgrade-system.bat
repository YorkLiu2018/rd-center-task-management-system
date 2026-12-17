@echo off
chcp 936 >nul
setlocal EnableExtensions
title 研发中心北辰管理系统 - 安全升级（保留数据）
set "ROOT=%~dp0"
if not exist "%ROOT%local-env.bat" (
    echo [错误] 未找到本地环境配置：%ROOT%local-env.bat
    echo        请先复制 local-env.bat.example 为 local-env.bat 并填写本地数据库连接串与 JWT 密钥。
    pause
    exit /b 1
)
call "%ROOT%local-env.bat"
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\upgrade-local.ps1" %*
if errorlevel 1 (
    echo.
    echo [失败] 升级未完成，请查看上方错误信息。数据库备份位于 %ROOT%backups\ 目录，请勿删除。
    pause
    exit /b 1
)
echo.
echo 升级完成：上一版本的成员、任务、工时、项目、会议纪要等数据已保留。
pause
exit /b 0
