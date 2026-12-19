# 本地一键升级：备份数据库 -> 停止旧 API -> 构建新版本 -> 启动（执行增量迁移）-> 校验数据数量未减少。
# 绝不执行任何清空/重置数据库的操作；已有成员、任务、工时、项目、会议纪要等数据全部保留。
param(
    [switch]$SkipBuild,
    [switch]$NoRestart,
    [int]$Retention = 20
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Get-ConnectionString {
    if (-not [string]::IsNullOrWhiteSpace($env:ConnectionStrings__Default)) { return $env:ConnectionStrings__Default }
    $localConfig = Join-Path $root 'backend\src\RdCenter.Api\appsettings.Local.json'
    if (Test-Path -LiteralPath $localConfig) {
        $json = Get-Content -LiteralPath $localConfig -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($json.ConnectionStrings -and $json.ConnectionStrings.Default) { return [string]$json.ConnectionStrings.Default }
    }
    throw '未找到数据库连接串：请先通过 upgrade-system.bat 运行（会加载 local-env.bat），或配置 local-env.bat / appsettings.Local.json。'
}

function Get-ConnPart {
    param($Builder, [string[]]$Names)
    foreach ($key in $Builder.Keys) {
        foreach ($name in $Names) {
            if ([string]::Equals([string]$key, $name, [System.StringComparison]::OrdinalIgnoreCase)) { return [string]$Builder[$key] }
        }
    }
    return ''
}

function Resolve-Mysql {
    $candidates = @(
        $env:MYSQL_EXE,
        'D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 9.0\bin\mysql.exe',
        'C:\mysql\bin\mysql.exe'
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    if ($candidates -and $candidates.Count -gt 0) { return $candidates[0] }
    $cmd = Get-Command mysql.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw '未找到 mysql.exe，无法统计升级前后数据。'
}

$conn = Get-ConnectionString
$builder = New-Object System.Data.Common.DbConnectionStringBuilder
$builder.ConnectionString = $conn
$dbHost = Get-ConnPart $builder @('Server', 'Host', 'Data Source', 'Address')
if ([string]::IsNullOrWhiteSpace($dbHost)) { $dbHost = '127.0.0.1' }
$dbPort = Get-ConnPart $builder @('Port')
if ([string]::IsNullOrWhiteSpace($dbPort)) { $dbPort = '3306' }
$dbName = Get-ConnPart $builder @('Database', 'Initial Catalog')
$dbUser = Get-ConnPart $builder @('User ID', 'User', 'Username', 'Uid')
$dbPassword = Get-ConnPart $builder @('Password', 'Pwd')
if ([string]::IsNullOrWhiteSpace($dbName)) { throw '连接串中缺少数据库名。' }

$mysqlExe = Resolve-Mysql
function Invoke-MysqlScalar {
    param([string]$Sql)
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $mysqlExe
    $psi.Arguments = "-h `"$dbHost`" -P $dbPort -u `"$dbUser`" -N -B --default-character-set=utf8mb4 -e `"$($Sql.Replace('"', '\"'))`" `"$dbName`""
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    if (-not [string]::IsNullOrEmpty($dbPassword)) { $psi.EnvironmentVariables['MYSQL_PWD'] = $dbPassword }
    $p = [System.Diagnostics.Process]::Start($psi)
    $out = $p.StandardOutput.ReadToEnd()
    $err = $p.StandardError.ReadToEnd()
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "查询数据库失败：$err" }
    return $out.Trim()
}

function Get-DataCounts {
    $result = [ordered]@{}
    foreach ($table in @('users', 'tasks', 'work_logs', 'projects', 'meeting_minutes', 'departments', 'sections')) {
        try {
            $value = Invoke-MysqlScalar -Sql "SELECT COUNT(*) FROM ``$table``"
            $result[$table] = [int64](($value -split "`n" | Select-Object -Last 1).Trim())
        } catch {
            $result[$table] = [int64]0
        }
    }
    return $result
}

function Format-Counts {
    param($Counts)
    return "成员 $($Counts.users)、任务 $($Counts.tasks)、工时 $($Counts.work_logs)、项目 $($Counts.projects)、会议纪要 $($Counts.meeting_minutes)、部门 $($Counts.departments)、科室 $($Counts.sections)"
}

# 0) 确保本地 MySQL 运行
& (Join-Path $PSScriptRoot 'start-local-mysql.ps1')

# 1) 升级前备份（失败即中止，不做任何后续操作）
Write-Host '[1/5] 升级前自动备份数据库...'
$backupDir = Join-Path $root 'backups'
$backupPath = & (Join-Path $PSScriptRoot 'backup-database.ps1') -ConnectionString $conn -BackupDirectory $backupDir -Retention $Retention -Reason 'before-upgrade'
if (-not (Test-Path -LiteralPath $backupPath)) { throw '数据库备份未生成，已中止升级。' }
Write-Host "      备份文件：$backupPath"

$before = Get-DataCounts
Write-Host "[2/5] 升级前数据：$(Format-Counts $before)"

# 2) 仅停止本地 API（不停止 MySQL，不使用重置脚本）
if (-not $NoRestart) {
    $pidFile = Join-Path $root 'logs\api.pid'
    if (Test-Path -LiteralPath $pidFile) {
        $apiPid = 0
        $rawPid = (Get-Content -LiteralPath $pidFile -Raw).Trim()
        if ([int]::TryParse($rawPid, [ref]$apiPid)) {
            $proc = Get-Process -Id $apiPid -ErrorAction SilentlyContinue
            if ($proc -and ($proc.ProcessName -eq 'dotnet' -or $proc.ProcessName -like 'RdCenter.Api*')) {
                Write-Host "      停止旧 API 进程 PID=$apiPid ..."
                Stop-Process -Id $apiPid -Force -ErrorAction SilentlyContinue
                Start-Sleep -Milliseconds 900
            }
        }
    }
}

# 3) 构建新版本（保留 dist\publish 的发布目录结构）
if (-not $SkipBuild) {
    Write-Host '[3/5] 构建新版本（前端构建 + 后端发布，不触碰数据库）...'
    & (Join-Path $PSScriptRoot 'build-release.ps1') -SkipNpmInstall
} else {
    Write-Host '[3/5] 已跳过构建（-SkipBuild），使用现有 dist\publish。'
}

# 4) 启动新版本（start-system 会加载 local-env.bat 并执行增量迁移；Database__SeedDemoData 仅在空库生效）
if (-not $NoRestart) {
    Write-Host '[4/5] 启动新版本（自动执行增量迁移，已有数据保持不变）...'
    $listenPort = 5080
    $localEnvPath = Join-Path $root 'local-env.bat'
    if (Test-Path -LiteralPath $localEnvPath) {
        $envText = [System.IO.File]::ReadAllText($localEnvPath)
        $portMatch = [regex]::Match($envText, '(?im)^\s*set\s+"?LISTEN_PORT=(\d+)')
        if ($portMatch.Success) { $listenPort = [int]$portMatch.Groups[1].Value }
    }
    if ($env:LISTEN_PORT -match '^\d+$') { $listenPort = [int]$env:LISTEN_PORT }
    $bat = Join-Path $root 'start-system.bat'
    $p = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', "`"$bat`" --no-browser") -Wait -PassThru -WindowStyle Hidden
    $healthy = $false
    for ($i = 0; $i -lt 60; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$listenPort/api/health" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) { $healthy = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (-not $healthy) { throw "新版本启动后健康检查未通过。数据库备份位于：$backupPath" }
} else {
    Write-Host '[4/5] 已跳过重启（-NoRestart）；未执行迁移，可稍后手动启动系统完成升级。'
}

# 5) 升级后校验：所有核心表记录数不得少于升级前
$after = Get-DataCounts
Write-Host "[5/5] 升级后数据：$(Format-Counts $after)"
$regressions = @()
foreach ($key in $before.Keys) {
    if ($after[$key] -lt $before[$key]) {
        $regressions += "${key}: $($before[$key]) -> $($after[$key])"
    }
}
if ($regressions.Count -gt 0) {
    throw ("数据数量校验未通过：" + ($regressions -join '；') + "。请立即使用备份恢复：mysql -u $dbUser -p < `"$backupPath`"")
}
Write-Host '升级完成：既有数据全部保留并通过前后数量校验。'
Write-Host "数据库备份文件：$backupPath"
Write-Host "本机登录地址：http://127.0.0.1:$listenPort"
Write-Host "局域网访问：http://<本机局域网IP>:$listenPort（默认监听 0.0.0.0）"
