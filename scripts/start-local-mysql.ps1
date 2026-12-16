# 启动 D:\TOOLS\MySQL\MySQL Server 8.0 下的本地开发实例（如已在运行则直接返回）
$ErrorActionPreference = 'Stop'
$mysqlHome = 'D:\TOOLS\MySQL\MySQL Server 8.0'
$mysqld = Join-Path $mysqlHome 'bin\mysqld.exe'
$mysqladmin = Join-Path $mysqlHome 'bin\mysqladmin.exe'
$ini = Join-Path $mysqlHome 'my.ini'

function Test-MySqlAlive {
    & $mysqladmin -h 127.0.0.1 -P 3306 -u root ping 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

if (Test-MySqlAlive) {
    Write-Host 'MySQL 已在 127.0.0.1:3306 运行。'
    exit 0
}

if (-not (Test-Path $mysqld)) { throw "未找到 mysqld：$mysqld" }
if (-not (Test-Path $ini)) { throw "未找到配置文件：$ini" }

Start-Process -FilePath $mysqld -ArgumentList @("--defaults-file=`"$ini`"") -WindowStyle Hidden
for ($i = 1; $i -le 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-MySqlAlive) {
        Write-Host 'MySQL 已启动：127.0.0.1:3306（日志 D:\TOOLS\MySQL\mysql-dev.log）'
        exit 0
    }
}
throw 'MySQL 启动超时，请查看日志：D:\TOOLS\MySQL\mysql-dev.log'
