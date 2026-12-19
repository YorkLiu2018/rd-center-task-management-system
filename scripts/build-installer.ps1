# Build the Windows installer (self-contained payload + Inno Setup).
# Usage: powershell -File scripts\build-installer.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$isccCandidates = @(@(
    $env:ISCC_EXE,
    'D:\TOOLS\InnoSetup6\ISCC.exe',
    'D:\TOOLS\InnoSetup\ISCC.exe',
    'D:\TOOLS\InnoSetup-6.7.4\ISCC.exe',
    'C:\Program Files (x86)\Inno Setup 6\ISCC.exe',
    'C:\Program Files\Inno Setup 6\ISCC.exe'
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) })
if (-not $isccCandidates -or $isccCandidates.Count -eq 0) {
    throw 'ISCC.exe (Inno Setup compiler) was not found. Install Inno Setup 6 and set ISCC_EXE or install it to D:\TOOLS\InnoSetup6.'
}
$iscc = $isccCandidates[0]

$versionFile = Join-Path $root 'VERSION'
$appVersion = if (Test-Path -LiteralPath $versionFile) { (Get-Content -LiteralPath $versionFile -Raw).Trim() } else { '' }
if ([string]::IsNullOrWhiteSpace($appVersion)) { throw 'VERSION file is missing or empty.' }

$issPath = Join-Path $root 'installer\RdCenterTaskManagement.iss'
$issText = [System.IO.File]::ReadAllText($issPath)
$issUpdated = [regex]::Replace($issText, '(?m)^#define MyAppVersion ".*"$', ('#define MyAppVersion "' + $appVersion + '"'))
if ($issUpdated -ne $issText) {
    [System.IO.File]::WriteAllText($issPath, $issUpdated, (New-Object System.Text.UTF8Encoding($true)))
    Write-Host "Synced installer version to $appVersion"
}

Push-Location $root
try {
    Write-Host '[1/6] Building frontend...'
    Push-Location (Join-Path $root 'frontend')
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Frontend build failed with exit code $LASTEXITCODE" }
    } finally { Pop-Location }

    Write-Host '[2/6] Copying frontend dist to API wwwroot...'
    $wwwroot = Join-Path $root 'backend\src\RdCenter.Api\wwwroot'
    if (Test-Path -LiteralPath $wwwroot) { Remove-Item -LiteralPath $wwwroot -Recurse -Force }
    New-Item -ItemType Directory -Path $wwwroot | Out-Null
    Copy-Item -Path (Join-Path $root 'frontend\dist\*') -Destination $wwwroot -Recurse -Force

    Write-Host '[3/6] Publishing self-contained Windows payload...'
    $payload = Join-Path $root 'dist\installer-app'
    if (Test-Path -LiteralPath $payload) { Remove-Item -LiteralPath $payload -Recurse -Force }
    dotnet publish (Join-Path $root 'backend\src\RdCenter.Api\RdCenter.Api.csproj') -c Release -r win-x64 --self-contained true -o $payload --nologo
    if ($LASTEXITCODE -ne 0) { throw "dotnet publish failed with exit code $LASTEXITCODE" }

    Write-Host '[4/6] Preparing bundled MySQL 8.0 runtime...'
    & (Join-Path $PSScriptRoot 'prepare-mysql-runtime.ps1')
    $mysqlRuntime = Join-Path $root 'dist\mysql-runtime'
    $mysqlDest = Join-Path $payload 'mysql'
    if (Test-Path -LiteralPath $mysqlDest) { Remove-Item -LiteralPath $mysqlDest -Recurse -Force }
    New-Item -ItemType Directory -Path $mysqlDest -Force | Out-Null
    Copy-Item -Path (Join-Path $mysqlRuntime '*') -Destination $mysqlDest -Recurse -Force

    Write-Host '[5/6] Copying LAN deployment kit and building self-contained LAN zip...'
    $deployRoot = Join-Path $root 'deploy'
    $deployScriptsDest = Join-Path $payload 'deploy\scripts'
    New-Item -ItemType Directory -Path $deployScriptsDest -Force | Out-Null
    Copy-Item -Path (Join-Path $deployRoot '*.bat') -Destination $payload -Force
    Copy-Item -Path (Join-Path $deployRoot 'deploy-config.example.ini') -Destination $payload -Force
    Copy-Item -Path (Join-Path $deployRoot 'README-LAN-DEPLOY.txt') -Destination $payload -Force
    Copy-Item -Path (Join-Path $deployRoot 'scripts\*.ps1') -Destination $deployScriptsDest -Force
    $lanZip = Join-Path $root 'dist\rd-center-task-management-lan-win-x64.zip'
    if (Test-Path -LiteralPath $lanZip) { Remove-Item -LiteralPath $lanZip -Force }
    Compress-Archive -Path (Join-Path $payload '*') -DestinationPath $lanZip -Force

    Write-Host '[6/6] Compiling installer with Inno Setup...'
    & $iscc (Join-Path $root 'installer\RdCenterTaskManagement.iss')
    if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }
    Write-Host "LAN package built: dist\rd-center-task-management-lan-win-x64.zip"
    Write-Host "Installer built: dist\RdCenterTaskManagement-Setup-$appVersion.exe"
} finally {
    Pop-Location
}
