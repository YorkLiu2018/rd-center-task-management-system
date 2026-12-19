# 准备可随安装包 / 自包含部署包分发的最小 MySQL 8.0 运行时（Windows x64）。
# 来源：本机已安装的 MySQL 8.0 Server 目录（默认 D:\TOOLS\MySQL\MySQL Server 8.0，可用 -Source 或环境变量 MYSQL_SOURCE 指定）。
# 输出：dist\mysql-runtime（仅保留 mysqld / mysql / mysqldump / mysqladmin、必要运行库、字符集与英文错误信息）。
param(
    [string]$Source = '',
    [string]$Destination = ''
)

$ErrorActionPreference = 'Stop'
if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $root = Split-Path -Parent $PSScriptRoot
} elseif (Test-Path -LiteralPath (Join-Path (Get-Location).Path 'VERSION')) {
    $root = (Get-Location).Path
} else {
    $root = Split-Path -Parent (Get-Location).Path
}
if ([string]::IsNullOrWhiteSpace($Destination)) { $Destination = Join-Path $root 'dist\mysql-runtime' }
if ([string]::IsNullOrWhiteSpace($Source)) {
    $candidates = @(@(
        $env:MYSQL_SOURCE,
        'D:\TOOLS\MySQL\MySQL Server 8.0',
        'C:\Program Files\MySQL\MySQL Server 8.0',
        'C:\Program Files\MySQL\MySQL Server 8.4'
    ) | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'bin\mysqld.exe')) })
    if (-not $candidates -or $candidates.Count -eq 0) {
        throw '未找到可用的 MySQL 8 安装目录（需要包含 bin\mysqld.exe）。请安装 MySQL 8 或通过 -Source / MYSQL_SOURCE 指定目录。'
    }
    $Source = $candidates[0]
}
$sourceBin = Join-Path $Source 'bin'
$sourceShare = Join-Path $Source 'share'
foreach ($required in @('mysqld.exe', 'mysql.exe', 'mysqldump.exe', 'mysqladmin.exe')) {
    if (-not (Test-Path -LiteralPath (Join-Path $sourceBin $required))) {
        throw "MySQL 安装目录缺少文件：$sourceBin\$required"
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $sourceShare 'english\errmsg.sys'))) {
    throw "MySQL 安装目录缺少文件：$sourceShare\english\errmsg.sys"
}

if (Test-Path -LiteralPath $Destination) { Remove-Item -LiteralPath $Destination -Recurse -Force }
$destBin = Join-Path $Destination 'bin'
$destCharsets = Join-Path $Destination 'share\charsets'
$destEnglish = Join-Path $Destination 'share\english'
$destPlugin = Join-Path $Destination 'lib\plugin'
New-Item -ItemType Directory -Path $destBin, $destCharsets, $destEnglish, $destPlugin -Force | Out-Null

$files = @(
    'mysqld.exe', 'mysql.exe', 'mysqldump.exe', 'mysqladmin.exe'
)
foreach ($name in $files) {
    Copy-Item -LiteralPath (Join-Path $sourceBin $name) -Destination $destBin -Force
}

# 必要运行库（按本机 MySQL 目录中实际存在的文件复制）
$dllPatterns = @(
    'libcrypto*.dll', 'libssl*.dll', 'libprotobuf-lite.dll', 'libmecab.dll',
    'vcruntime140*.dll', 'msvcp140*.dll', 'concrt140.dll'
)
$dllCount = 0
foreach ($pattern in $dllPatterns) {
    Get-ChildItem -LiteralPath $sourceBin -Filter $pattern -File -ErrorAction SilentlyContinue | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $destBin -Force
        $dllCount++
    }
}
# 目标机可能未安装 Visual C++ 运行库：从本机 System32 一并带上（app-local）
$sys32 = Join-Path $env:SystemRoot 'System32'
foreach ($name in @('vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll', 'msvcp140_1.dll', 'concrt140.dll')) {
    $target = Join-Path $destBin $name
    if (-not (Test-Path -LiteralPath $target)) {
        $candidate = Join-Path $sys32 $name
        if (Test-Path -LiteralPath $candidate) { Copy-Item -LiteralPath $candidate -Destination $destBin -Force }
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $destBin 'libcrypto-1_1-x64.dll')) -and -not (Get-ChildItem -LiteralPath $destBin -Filter 'libcrypto*.dll' -ErrorAction SilentlyContinue)) {
    throw "未在 $sourceBin 找到 MySQL 所需的 libcrypto DLL（请确认 MySQL 8.0 x64 安装完整）。"
}

Copy-Item -Path (Join-Path $sourceShare 'charsets\*') -Destination $destCharsets -Recurse -Force
Copy-Item -LiteralPath (Join-Path $sourceShare 'english\errmsg.sys') -Destination $destEnglish -Force
$sourcePlugin = Join-Path $Source 'lib\plugin'
if (Test-Path -LiteralPath $sourcePlugin) {
    Copy-Item -Path (Join-Path $sourcePlugin '*') -Destination $destPlugin -Recurse -Force
}
if (Test-Path -LiteralPath (Join-Path $Source 'LICENSE')) {
    Copy-Item -LiteralPath (Join-Path $Source 'LICENSE') -Destination (Join-Path $Destination 'LICENSE') -Force
}

$sizeBytes = (Get-ChildItem -LiteralPath $Destination -Recurse -File | Measure-Object -Property Length -Sum).Sum
$fileCount = (Get-ChildItem -LiteralPath $Destination -Recurse -File).Count
Write-Host ("MySQL 运行时已准备：{0}（{1} 个文件，{2:N1} MB）" -f $Destination, $fileCount, ($sizeBytes / 1MB))
