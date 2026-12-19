param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('start', 'stop', 'status')]
    [string]$Action,
    [string]$ConfigPath = '',
    [string]$AppDir = ''
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'RdCenterTaskManagement'

function Resolve-AppRoot {
    param([string]$Given)
    if (-not [string]::IsNullOrWhiteSpace($Given)) {
        return (Resolve-Path -LiteralPath $Given).Path
    }
    if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
        $parent = Split-Path -Parent $PSScriptRoot
        $grand = Split-Path -Parent $parent
        if ($grand) { return $grand }
    }
    return (Get-Location).Path
}

function Read-IniFile {
    param([string]$Path)
    $map = @{}
    if (-not (Test-Path -LiteralPath $Path)) { return $map }
    $text = ''
    try {
        $text = [System.IO.File]::ReadAllText($Path, (New-Object System.Text.UTF8Encoding($false, $true)))
    } catch {
        $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::Default)
    }
    $text = $text.TrimStart([char]0xFEFF)
    foreach ($line in ($text -split "`r?`n")) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#') -or $t.StartsWith(';')) { continue }
        $idx = $t.IndexOf('=')
        if ($idx -lt 1) { continue }
        $map[$t.Substring(0, $idx).Trim().ToUpperInvariant()] = $t.Substring($idx + 1).Trim()
    }
    return $map
}

function Get-CfgValue {
    param([hashtable]$Map, [string]$Key, [string]$Default)
    if ($Map.ContainsKey($Key) -and -not [string]::IsNullOrWhiteSpace([string]$Map[$Key])) {
        return ([string]$Map[$Key]).Trim()
    }
    return $Default
}

function Test-IsElevated {
    try {
        $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = New-Object System.Security.Principal.WindowsPrincipal($id)
        return $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch {
        return $false
    }
}

function Get-LocalHostForHealth {
    param([string]$ListenHost)
    $h = $ListenHost.Trim()
    if ($h -eq '0.0.0.0' -or $h -eq '*' -or $h -eq '+' -or $h -eq 'localhost') { return '127.0.0.1' }
    return $h
}

function Get-LanUrls {
    param([string]$ListenHost, [int]$Port)
    $urls = New-Object System.Collections.Generic.List[string]
    $h = $ListenHost.Trim()
    if ($h -eq '0.0.0.0' -or $h -eq '*' -or $h -eq '+') {
        $seen = @{}
        try {
            foreach ($ni in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
                if ($ni.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
                if ($ni.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }
                foreach ($ua in $ni.GetIPProperties().UnicastAddresses) {
                    if ($ua.Address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) { continue }
                    $ip = $ua.Address.IPAddressToString
                    if ($ip.StartsWith('127.') -or $ip.StartsWith('169.254.')) { continue }
                    if (-not $seen.ContainsKey($ip)) {
                        $seen[$ip] = $true
                        [void]$urls.Add("http://${ip}:$Port")
                    }
                }
            }
        } catch { }
    }
    if ($urls.Count -eq 0) {
        if ($h -eq '0.0.0.0' -or $h -eq '*' -or $h -eq '+') {
            [void]$urls.Add("http://127.0.0.1:$Port")
        } else {
            [void]$urls.Add("http://${h}:$Port")
        }
    }
    return $urls
}

function Test-Health {
    param([string]$Url)
    try {
        $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

function Get-HealthVersion {
    param([string]$LocalHostName, [int]$Port)
    try {
        $resp = Invoke-WebRequest -Uri "http://${LocalHostName}:$Port/api/system/contact" -UseBasicParsing -TimeoutSec 3
        $json = $resp.Content | ConvertFrom-Json
        if ($json.version) { return [string]$json.version }
    } catch { }
    return ''
}

function Get-ProcessFromPidFile {
    param([string]$PidFile)
    if (-not (Test-Path -LiteralPath $PidFile)) { return $null }
    $raw = Get-Content -LiteralPath $PidFile -Raw -ErrorAction SilentlyContinue
    if (-not $raw) { return $null }
    $procId = 0
    if (-not [int]::TryParse($raw.Trim(), [ref]$procId)) { return $null }
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($proc -and ($proc.ProcessName -like 'RdCenter.Api*')) { return $proc }
    return $null
}

function Show-Status {
    param([string]$ListenHost, [int]$Port, [string]$EffectiveMode)
    $bindUrl = "http://${ListenHost}:${Port}"
    $localHostName = Get-LocalHostForHealth -ListenHost $ListenHost
    $healthUrl = "http://${localHostName}:${Port}/api/health"
    $modeText = if ($EffectiveMode -eq 'service') { 'Windows 服务（开机自动启动）' } else { '后台进程（由 start-server.bat / stop-server.bat 管理）' }
    Write-Host "运行模式：$modeText"
    Write-Host "监听地址：$bindUrl（0.0.0.0 表示监听本机所有网卡，局域网内其他电脑可访问）"
    $lanUrls = Get-LanUrls -ListenHost $ListenHost -Port $Port
    Write-Host '访问地址：'
    foreach ($u in $lanUrls) { Write-Host "  $u" }
    if (($ListenHost -eq '0.0.0.0' -or $ListenHost -eq '*' -or $ListenHost -eq '+')) {
        $localUrl = "http://127.0.0.1:$Port"
        $hasLocal = $false
        foreach ($u in $lanUrls) { if ($u -eq $localUrl) { $hasLocal = $true } }
        if (-not $hasLocal) { Write-Host "  $localUrl（本机）" }
    }
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if ($svc) { Write-Host ("Windows 服务 {0}：{1}" -f $ServiceName, $svc.Status) }
    $proc = Get-ProcessFromPidFile -PidFile $script:PidFile
    if ($proc) { Write-Host ("后台进程：运行中（PID " + $proc.Id + "）") }
    if (Test-Health -Url $healthUrl) {
        $ver = Get-HealthVersion -LocalHostName $localHostName -Port $Port
        $verText = if ($ver) { "，版本 $ver" } else { '' }
        Write-Host "健康检查：正常（$healthUrl$verText）"
    } else {
        Write-Host "健康检查：未通过（$healthUrl）"
    }
    Write-Host "生产配置：$script:ProdConfig"
    Write-Host "日志目录：$script:LogDir"
}

$appRoot = Resolve-AppRoot -Given $AppDir
if ([string]::IsNullOrWhiteSpace($ConfigPath)) { $ConfigPath = Join-Path $appRoot 'deploy-config.ini' }
if (-not (Test-Path -LiteralPath $ConfigPath)) {
    throw "未找到部署配置文件：$ConfigPath。请先双击 deploy.bat 完成初始化部署。"
}
$cfg = Read-IniFile -Path $ConfigPath
$listenHost = Get-CfgValue -Map $cfg -Key 'LISTEN_HOST' -Default '0.0.0.0'
$portText = Get-CfgValue -Map $cfg -Key 'LISTEN_PORT' -Default '5080'
$port = 0
if (-not [int]::TryParse($portText, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
    throw "LISTEN_PORT 配置无效：$portText（应为 1-65535 的整数）"
}
if ($listenHost -notmatch '^[A-Za-z0-9.\-]+$') {
    throw "LISTEN_HOST 配置无效：$listenHost（示例：0.0.0.0 或 192.168.1.10）"
}
$modeSetting = (Get-CfgValue -Map $cfg -Key 'DEPLOY_MODE' -Default 'auto').ToLowerInvariant()
$service = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
$effectiveMode = 'process'
if ($modeSetting -eq 'service') {
    $effectiveMode = 'service'
} elseif ($modeSetting -eq 'auto' -and $service) {
    $effectiveMode = 'service'
} elseif ($modeSetting -eq 'process') {
    $effectiveMode = 'process'
} elseif ($modeSetting -eq 'auto') {
    # 管理员身份且未注册服务（如尚未完成服务安装）：按后台进程控制
    $effectiveMode = 'process'
} else {
    throw "DEPLOY_MODE 配置无效：$modeSetting（可填 auto / service / process）"
}

$script:ProdConfig = Join-Path $appRoot 'appsettings.Production.json'
$script:LogDir = Join-Path $appRoot 'logs'
$script:RunDir = Join-Path $appRoot 'run'
$script:PidFile = Join-Path $script:RunDir 'api.pid'
$exePath = Join-Path $appRoot 'RdCenter.Api.exe'
$bindUrl = "http://${listenHost}:${port}"
$localHostName = Get-LocalHostForHealth -ListenHost $listenHost
$healthUrl = "http://${localHostName}:${port}/api/health"

function Stop-ProcessApp {
    $proc = Get-ProcessFromPidFile -PidFile $script:PidFile
    if ($proc) {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 300
            if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) { break }
        }
    }
    if (Test-Path -LiteralPath $script:PidFile) {
        Remove-Item -LiteralPath $script:PidFile -Force -ErrorAction SilentlyContinue
    }
    return ($null -ne $proc)
}

function Start-ProcessApp {
    if (-not (Test-Path -LiteralPath $exePath)) { throw "未找到程序文件：$exePath" }
    if (-not (Test-Path -LiteralPath $script:ProdConfig)) {
        throw "未找到生产配置：$($script:ProdConfig)。请先运行 deploy.bat 完成部署。"
    }
    if (Test-Health -Url $healthUrl) {
        Write-Host "服务已在运行（$bindUrl）。"
        return
    }
    $existing = Get-ProcessFromPidFile -PidFile $script:PidFile
    if ($existing) {
        throw "检测到后台进程 PID=$($existing.Id) 但健康检查未通过；请先运行 stop-server.bat 后重试，或查看日志目录 $($script:LogDir)。"
    }
    if (-not (Test-Path -LiteralPath $script:RunDir)) { New-Item -ItemType Directory -Path $script:RunDir -Force | Out-Null }
    if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Path $script:LogDir -Force | Out-Null }
    $outLog = Join-Path $script:LogDir 'api.log'
    $errLog = Join-Path $script:LogDir 'api.err.log'
    Remove-Item -LiteralPath $outLog, $errLog -Force -ErrorAction SilentlyContinue
    $env:ASPNETCORE_ENVIRONMENT = 'Production'
    $env:ASPNETCORE_URLS = $bindUrl
    $p = Start-Process -FilePath $exePath -ArgumentList @('--urls', $bindUrl) -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Set-Content -LiteralPath $script:PidFile -Value $p.Id -Encoding ASCII
    Write-Host "已启动后台进程 PID=$($p.Id)，等待服务就绪（$bindUrl）..."
    for ($i = 0; $i -lt 75; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Health -Url $healthUrl) {
            Write-Host '服务已就绪。'
            return
        }
        if ($p.HasExited) { break }
    }
    $tail = ''
    if (Test-Path -LiteralPath $errLog) {
        $tail = (Get-Content -LiteralPath $errLog -Tail 8 -ErrorAction SilentlyContinue) -join ' | '
    }
    if (-not $p.HasExited) { try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { } }
    Remove-Item -LiteralPath $script:PidFile -Force -ErrorAction SilentlyContinue
    throw "服务未能在 75 秒内通过健康检查（$healthUrl）。请查看日志：$outLog / $errLog。$tail"
}

function Start-ServiceApp {
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if (-not $svc) {
        throw "未找到 Windows 服务 $ServiceName。请右键以管理员身份运行 deploy.bat 完成部署，或将 deploy-config.ini 中 DEPLOY_MODE 改为 process。"
    }
    if (Test-Path -LiteralPath $script:ProdConfig) {
        try {
            $json = Get-Content -LiteralPath $script:ProdConfig -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($json.Urls -and ([string]$json.Urls).Trim() -ne $bindUrl) {
                Write-Host ("提示：deploy-config.ini 监听地址为 {0}，appsettings.Production.json 中为 {1}；如需修改监听地址/端口，请右键以管理员身份重新运行 deploy.bat。" -f $bindUrl, $json.Urls)
            }
        } catch { }
    }
    if ($svc.Status.ToString() -ne 'Running') {
        Start-Service -Name $ServiceName
    }
    Write-Host "正在等待服务就绪（$bindUrl）..."
    for ($i = 0; $i -lt 75; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Health -Url $healthUrl) {
            Write-Host '服务已就绪。'
            return
        }
    }
    throw "Windows 服务 $ServiceName 未能在 75 秒内通过健康检查（$healthUrl）。请查看日志目录 $($script:LogDir)。"
}

function Stop-ServiceApp {
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if (-not $svc) { return $false }
    if ($svc.Status.ToString() -eq 'Stopped') { return $false }
    Stop-Service -Name $ServiceName -Force -ErrorAction Stop
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        $svc.Refresh()
        if ($svc.Status.ToString() -eq 'Stopped') { break }
    }
    return $true
}

switch ($Action) {
    'start' {
        if ($effectiveMode -eq 'service') { Start-ServiceApp } else { Start-ProcessApp }
        Write-Host ''
        Show-Status -ListenHost $listenHost -Port $port -EffectiveMode $effectiveMode
    }
    'stop' {
        if ($effectiveMode -eq 'service') {
            $stopped = Stop-ServiceApp
        } else {
            $stopped = Stop-ProcessApp
        }
        if ($stopped) {
            Write-Host '服务已停止。'
        } else {
            Write-Host '未发现正在运行的服务。'
        }
        if (Test-Health -Url $healthUrl) {
            Write-Host "警告：仍检测到 $healthUrl 可访问，可能由其他进程占用端口 $port，请检查。"
        }
    }
    'status' {
        Show-Status -ListenHost $listenHost -Port $port -EffectiveMode $effectiveMode
    }
}
