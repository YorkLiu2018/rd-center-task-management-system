# 一键构建可部署产物：前端 dist -> API wwwroot -> dotnet publish -> zip
param([switch]$SkipNpmInstall)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root 'frontend'
$apiProject = Join-Path $root 'backend\src\RdCenter.Api\RdCenter.Api.csproj'
$apiDir = Join-Path $root 'backend\src\RdCenter.Api'
$wwwroot = Join-Path $apiDir 'wwwroot'
$publishDir = Join-Path $root 'dist\publish'
$zipPath = Join-Path $root 'dist\rd-center-task-management.zip'

Write-Host '[1/6] 构建前端（tsc + vite build）...'
Push-Location $frontend
try {
    if (-not $SkipNpmInstall) {
        npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'npm ci 失败' }
    } else {
        Write-Host '      已跳过 npm ci（-SkipNpmInstall），直接使用现有 node_modules 构建。'
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw '前端构建失败' }
}
finally {
    Pop-Location
}

Write-Host '[2/6] 复制前端产物到 API wwwroot ...'
if (Test-Path $wwwroot) { Remove-Item $wwwroot -Recurse -Force }
New-Item -ItemType Directory -Path $wwwroot -Force | Out-Null
Copy-Item -Path (Join-Path $frontend 'dist\*') -Destination $wwwroot -Recurse -Force

Write-Host '[3/6] 发布 ASP.NET Core 后端（Release，框架依赖）...'
if (Test-Path $publishDir) { Remove-Item $publishDir -Recurse -Force }
New-Item -ItemType Directory -Path $publishDir -Force | Out-Null
dotnet publish $apiProject -c Release -o $publishDir --nologo
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish 失败' }

# 确保 IIS 的 ASP.NET Core Module 配置存在（SDK 通常会生成，此处兜底）
$webConfig = Join-Path $publishDir 'web.config'
if (-not (Test-Path $webConfig)) {
    @'
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <location path="." inheritInChildApplications="false">
    <system.webServer>
      <handlers>
        <add name="aspNetCore" path="*" verb="*" modules="AspNetCoreModuleV2" resourceType="Unspecified" />
      </handlers>
      <aspNetCore processPath="dotnet" arguments=".\RdCenter.Api.dll" stdoutLogEnabled="false" stdoutLogFile=".\logs\stdout" hostingModel="inprocess" />
    </system.webServer>
  </location>
</configuration>
'@ | Set-Content -Path $webConfig -Encoding UTF8
}

Write-Host '[4/6] 准备内置 MySQL 8.0 运行时并复制到发布目录...'
& (Join-Path $PSScriptRoot 'prepare-mysql-runtime.ps1')
$mysqlRuntime = Join-Path $root 'dist\mysql-runtime'
$mysqlDest = Join-Path $publishDir 'mysql'
if (Test-Path -LiteralPath $mysqlDest) { Remove-Item -LiteralPath $mysqlDest -Recurse -Force }
New-Item -ItemType Directory -Path $mysqlDest -Force | Out-Null
Copy-Item -Path (Join-Path $mysqlRuntime '*') -Destination $mysqlDest -Recurse -Force

Write-Host '[5/6] 复制局域网部署脚本（deploy.bat / start-server.bat / stop-server.bat / status-server.bat）...'
$deployRoot = Join-Path $root 'deploy'
$deployScriptsDest = Join-Path $publishDir 'deploy\scripts'
New-Item -ItemType Directory -Path $deployScriptsDest -Force | Out-Null
Copy-Item -Path (Join-Path $deployRoot '*.bat') -Destination $publishDir -Force
Copy-Item -Path (Join-Path $deployRoot 'deploy-config.example.ini') -Destination $publishDir -Force
Copy-Item -Path (Join-Path $deployRoot 'README-LAN-DEPLOY.txt') -Destination $publishDir -Force
Copy-Item -Path (Join-Path $deployRoot 'scripts\*.ps1') -Destination $deployScriptsDest -Force

Write-Host '[6/6] 打包 zip ...'
New-Item -ItemType Directory -Path (Join-Path $root 'dist') -Force | Out-Null
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Compress-Archive -Path (Join-Path $publishDir '*') -DestinationPath $zipPath -Force

Write-Host "发布完成：$publishDir"
Write-Host "部署压缩包：$zipPath"
