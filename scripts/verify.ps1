# 一键验证：后端单元+集成测试（需本地 MySQL 运行）、前端单测、类型检查与生产构建
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

Write-Host '== 1/3 后端测试 =='
dotnet test (Join-Path $root 'backend\RdCenter.sln') --nologo
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '== 2/3 前端单元测试 =='
Push-Location (Join-Path $root 'frontend')
try {
    npm test
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    Write-Host '== 3/3 前端类型检查与生产构建 =='
    npm run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    Pop-Location
}

Write-Host '全部验证通过。'
