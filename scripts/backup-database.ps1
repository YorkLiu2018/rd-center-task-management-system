# 备份数据库（mysqldump）：升级/迁移前保护已有数据。
# 用法：powershell -File scripts\backup-database.ps1 [-ConnectionString "..."] [-BackupDirectory "..."] [-Reason "before-upgrade"]
param(
    [string]$ConnectionString = '',
    [string]$BackupDirectory = '',
    [int]$Retention = 20,
    [string]$MysqldumpPath = '',
    [string]$Reason = 'manual'
)

$ErrorActionPreference = 'Stop'

function Get-ConnectionString {
    param([string]$Value)
    if (-not [string]::IsNullOrWhiteSpace($Value)) { return $Value }
    if (-not [string]::IsNullOrWhiteSpace($env:ConnectionStrings__Default)) { return $env:ConnectionStrings__Default }
    $localConfig = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend\src\RdCenter.Api\appsettings.Local.json'
    if (Test-Path -LiteralPath $localConfig) {
        $json = Get-Content -LiteralPath $localConfig -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($json.ConnectionStrings -and $json.ConnectionStrings.Default) { return [string]$json.ConnectionStrings.Default }
    }
    throw '未提供数据库连接串：请设置环境变量 ConnectionStrings__Default 或传入 -ConnectionString。'
}

function Resolve-Mysqldump {
    param([string]$Value)
    if (-not [string]::IsNullOrWhiteSpace($Value) -and (Test-Path -LiteralPath $Value)) { return $Value }
    if (-not [string]::IsNullOrWhiteSpace($env:MYSQLDUMP_EXE) -and (Test-Path -LiteralPath $env:MYSQLDUMP_EXE)) { return $env:MYSQLDUMP_EXE }
    $candidates = @(
        'D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 9.0\bin\mysqldump.exe',
        'C:\mysql\bin\mysqldump.exe'
    )
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return $c } }
    $cmd = Get-Command mysqldump.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw '未找到 mysqldump.exe，请安装 MySQL 客户端工具或设置环境变量 MYSQLDUMP_EXE。'
}

function Quote-Arg {
    param([string]$Value)
    if ($Value -match '[\s"]') { return '"' + ($Value -replace '"', '\"') + '"' }
    return $Value
}

$conn = Get-ConnectionString -Value $ConnectionString
$builder = New-Object System.Data.Common.DbConnectionStringBuilder
$builder.ConnectionString = $conn
function Get-ConnValue {
    param([string[]]$Names)
    foreach ($key in $builder.Keys) {
        foreach ($name in $Names) {
            if ([string]::Equals([string]$key, $name, [System.StringComparison]::OrdinalIgnoreCase)) {
                return [string]$builder[$key]
            }
        }
    }
    return $null
}
$hostName = Get-ConnValue @('Server', 'Host', 'Data Source', 'Address')
if ([string]::IsNullOrWhiteSpace($hostName)) { $hostName = '127.0.0.1' }
$portNumber = Get-ConnValue @('Port')
if ([string]::IsNullOrWhiteSpace($portNumber)) { $portNumber = '3306' }
$dbName = Get-ConnValue @('Database', 'Initial Catalog')
$userName = Get-ConnValue @('User ID', 'User', 'Username', 'Uid')
$password = Get-ConnValue @('Password', 'Pwd')
if ([string]::IsNullOrWhiteSpace($dbName)) { throw '连接串中缺少数据库名。' }

$dumpExe = Resolve-Mysqldump -Value $MysqldumpPath
if ([string]::IsNullOrWhiteSpace($BackupDirectory)) {
    $BackupDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) 'backups'
}
New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$safeDb = $dbName -replace '[^A-Za-z0-9_-]', '_'
$file = Join-Path $BackupDirectory ("$safeDb-$Reason-$stamp.sql")
$temp = "$file.tmp"

$arguments = @(
    "--host=$hostName",
    "--port=$portNumber",
    "--user=$userName",
    '--single-transaction',
    '--no-tablespaces',
    '--triggers',
    '--set-gtid-purged=OFF',
    '--default-character-set=utf8mb4',
    '--databases',
    $dbName
) | ForEach-Object { Quote-Arg $_ }
$argLine = $arguments -join ' '

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $dumpExe
$psi.Arguments = $argLine
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
if (-not [string]::IsNullOrEmpty($password)) {
    $psi.EnvironmentVariables['MYSQL_PWD'] = $password
}

$process = [System.Diagnostics.Process]::Start($psi)
$fs = [System.IO.File]::Create($temp)
try {
    $copyTask = $process.StandardOutput.BaseStream.CopyToAsync($fs)
    $errTask = $process.StandardError.ReadToEndAsync()
    $process.WaitForExit()
    $copyTask.Wait()
} finally {
    $fs.Close()
}
$stderr = $errTask.Result
if ($process.ExitCode -ne 0) {
    Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
    throw "mysqldump 执行失败（退出码 $($process.ExitCode)）：$stderr"
}
if (-not (Test-Path -LiteralPath $temp) -or (Get-Item -LiteralPath $temp).Length -eq 0) {
    Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
    throw 'mysqldump 输出为空，备份失败。'
}
if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
Move-Item -LiteralPath $temp -Destination $file
$info = Get-Item -LiteralPath $file
if ($info.Length -lt 200) {
    throw "备份文件过小（$($info.Length) 字节），已中止。"
}

# 仅保留最近 Retention 份备份
try {
    Get-ChildItem -LiteralPath $BackupDirectory -Filter '*.sql' -File |
        Sort-Object LastWriteTimeUtc -Descending |
        Select-Object -Skip ([Math]::Max(1, $Retention)) |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
} catch { }

Write-Host "数据库已备份：$file（$($info.Length) 字节）"
Write-Output $file
