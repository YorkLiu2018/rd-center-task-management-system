param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('start', 'stop', 'status')]
    [string]$Action,
    [string]$ConfigPath = '',
    [string]$AppDir = ''
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'RdCenterTaskManagement'
$MysqlServiceName = 'RdCenterMySQL'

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

function Read-Utf8Text {
    param([string]$Path)
    return ([System.IO.File]::ReadAllText($Path, (New-Object System.Text.UTF8Encoding($false, $true)))).TrimStart([char]0xFEFF)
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

function Invoke-HttpGetText {
    param([string]$Url, [int]$TimeoutMs = 2500)
    try {
        $request = [System.Net.HttpWebRequest]::Create($Url)
        $request.Method = 'GET'
        $request.Proxy = $null
        $request.Timeout = $TimeoutMs
        $request.ReadWriteTimeout = $TimeoutMs
        $request.KeepAlive = $false
        $response = $request.GetResponse()
        try {
            $stream = $response.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
            try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
        } finally {
            $response.Close()
        }
    } catch {
        return $null
    }
}

function Test-Health {
    param([string]$Url)
    $text = Invoke-HttpGetText -Url $Url -TimeoutMs 2500
    if ($null -eq $text) { return $false }
    return ($text -match '"status"\s*:\s*"ok"')
}

function Get-HealthVersion {
    param([string]$LocalHostName, [int]$Port)
    $text = Invoke-HttpGetText -Url "http://${LocalHostName}:$Port/api/system/contact" -TimeoutMs 2500
    if ($null -eq $text) { return '' }
    try {
        $json = $text | ConvertFrom-Json
        if ($json.version) { return [string]$json.version }
    } catch { }
    return ''
}

function Test-TcpPort {
    param([string]$TargetHost, [int]$Port, [int]$TimeoutMs = 600)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($TargetHost, $Port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch {
        return $false
    } finally {
        try { $client.Close() } catch { }
    }
}

function Get-ServiceState {
    param([string]$Name)
    $svc = Get-Service -Name $Name -ErrorAction SilentlyContinue
    if ($svc) { return $svc.Status.ToString() }
    return ''
}

function Start-WindowsService {
    param([string]$Name, [int]$TimeoutSec = 90)
    $state = Get-ServiceState -Name $Name
    if (-not $state) {
        throw "未找到 Windows 服务 $Name。请右键以管理员身份运行 deploy.bat 完成部署，或将 deploy-config.ini 中 DEPLOY_MODE 改为 process。"
    }
    if ($state -eq 'Running') { return }
    & sc.exe start $Name | Out-Null
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $state = Get-ServiceState -Name $Name
        if ($state -eq 'Running') { return }
    }
    throw "Windows 服务 $Name 未能在 $TimeoutSec 秒内进入 Running 状态（当前：$state）。"
}

function Stop-WindowsService {
    param([string]$Name, [int]$TimeoutSec = 60)
    $state = Get-ServiceState -Name $Name
    if (-not $state -or $state -eq 'Stopped') { return }
    & sc.exe stop $Name | Out-Null
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $state = Get-ServiceState -Name $Name
        if (-not $state -or $state -eq 'Stopped') { return }
    }
    throw "Windows 服务 $Name 未能在 $TimeoutSec 秒内停止（当前：$state）。"
}

function Get-ProcessFromPidFile {
    param([string]$PidFile, [string]$ProcessPattern = 'RdCenter.Api*')
    if (-not (Test-Path -LiteralPath $PidFile)) { return $null }
    $raw = Get-Content -LiteralPath $PidFile -Raw -ErrorAction SilentlyContinue
    if (-not $raw) { return $null }
    $procId = 0
    if (-not [int]::TryParse($raw.Trim(), [ref]$procId)) { return $null }
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($proc -and ($proc.ProcessName -like $ProcessPattern)) { return $proc }
    return $null
}

function Stop-ProcessByPidFile {
    param([string]$PidFile, [string]$ProcessPattern = 'RdCenter.Api*')
    $proc = Get-ProcessFromPidFile -PidFile $PidFile -ProcessPattern $ProcessPattern
    if ($proc) {
        try { & taskkill.exe /PID $proc.Id /T /F 2>$null | Out-Null } catch { }
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 300
            if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) { break }
        }
    }
    if (Test-Path -LiteralPath $PidFile) {
        Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    }
}

function Wait-MysqlPort {
    param([int]$Port, [int]$TimeoutSec = 60)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-TcpPort -TargetHost '127.0.0.1' -Port $Port -TimeoutMs 500) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Start-EmbeddedMysql {
    if (-not (Test-Path -LiteralPath $script:MysqldExe)) {
        throw "未找到内置 MySQL 程序：$($script:MysqldExe)。请确认使用完整部署包。"
    }
    if (-not (Test-Path -LiteralPath $script:MyIni)) {
        throw "未找到内置 MySQL 配置：$($script:MyIni)。请先运行 deploy.bat 完成部署。"
    }
    if ($script:EffectiveMode -eq 'service') {
        Start-WindowsService -Name $MysqlServiceName -TimeoutSec 90
        if (-not (Wait-MysqlPort -Port $script:MysqlPort -TimeoutSec 60)) {
            throw "内置 MySQL 服务（$MysqlServiceName）未能在 60 秒内监听 127.0.0.1:$($script:MysqlPort)。"
        }
        Write-Host "内置 MySQL 服务已就绪（127.0.0.1:$($script:MysqlPort)）。"
    } else {
        if (Test-TcpPort -TargetHost '127.0.0.1' -Port $script:MysqlPort) {
            Write-Host "内置 MySQL 已在运行（127.0.0.1:$($script:MysqlPort)）。"
            return
        }
        $existing = Get-ProcessFromPidFile -PidFile $script:MysqlPidFile -ProcessPattern 'mysqld*'
        if ($existing) {
            if (Wait-MysqlPort -Port $script:MysqlPort -TimeoutSec 10) {
                Write-Host "内置 MySQL 已在运行（PID $($existing.Id)）。"
                return
            }
            throw "检测到内置 MySQL 进程 PID=$($existing.Id) 但端口 $($script:MysqlPort) 未就绪；请运行 stop-server.bat 后重试，或查看日志目录 $($script:LogDir)。"
        }
        if (-not (Test-Path -LiteralPath $script:RunDir)) { New-Item -ItemType Directory -Path $script:RunDir -Force | Out-Null }
        if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Path $script:LogDir -Force | Out-Null }
        $outLog = Join-Path $script:LogDir 'mysql.log'
        $errLog = Join-Path $script:LogDir 'mysql.err.log'
        Remove-Item -LiteralPath $outLog, $errLog -Force -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $script:MysqldExe -ArgumentList @("--defaults-file=`"$($script:MyIni)`"") -WorkingDirectory $script:AppRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
        Set-Content -LiteralPath $script:MysqlPidFile -Value $p.Id -Encoding ASCII
        Write-Host "已启动内置 MySQL 后台进程 PID=$($p.Id)，等待就绪（127.0.0.1:$($script:MysqlPort)）..."
        if (-not (Wait-MysqlPort -Port $script:MysqlPort -TimeoutSec 60)) {
            if (-not $p.HasExited) { try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { } }
            Remove-Item -LiteralPath $script:MysqlPidFile -Force -ErrorAction SilentlyContinue
            throw "内置 MySQL 未能在 60 秒内就绪。请查看日志：$($script:MysqlDataDir)\mysql-error.log / $errLog"
        }
        Write-Host '内置 MySQL 已就绪。'
    }
}

function Stop-EmbeddedMysql {
    if ($script:EffectiveMode -eq 'service') {
        $state = Get-ServiceState -Name $MysqlServiceName
        if ($state) {
            $wasRunning = ($state -ne 'Stopped')
            try { Stop-WindowsService -Name $MysqlServiceName -TimeoutSec 60 } catch { Write-Host ("警告：停止内置 MySQL 服务失败：" + $_.Exception.Message) }
            return $wasRunning
        }
        return $false
    }
    if (-not (Test-Path -LiteralPath $script:MysqlPidFile)) {
        return (Test-TcpPort -TargetHost '127.0.0.1' -Port $script:MysqlPort)
    }
    $proc = Get-ProcessFromPidFile -PidFile $script:MysqlPidFile -ProcessPattern 'mysqld*'
    if (-not $proc) {
        Remove-Item -LiteralPath $script:MysqlPidFile -Force -ErrorAction SilentlyContinue
        return $false
    }
    if ((Test-Path -LiteralPath $script:MysqlAdminExe) -and (Test-Path -LiteralPath $script:MysqlRootPwdFile)) {
        try {
            $rootPwd = (Read-Utf8Text -Path $script:MysqlRootPwdFile).Trim()
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $script:MysqlAdminExe
            $psi.Arguments = "-h 127.0.0.1 -P $($script:MysqlPort) -u root --connect-timeout=5 shutdown"
            $psi.UseShellExecute = $false
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.CreateNoWindow = $true
            $psi.EnvironmentVariables['MYSQL_PWD'] = $rootPwd
            $adm = [System.Diagnostics.Process]::Start($psi)
            if ($adm.WaitForExit(20000)) {
                for ($i = 0; $i -lt 40; $i++) {
                    Start-Sleep -Milliseconds 300
                    if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) {
                        Remove-Item -LiteralPath $script:MysqlPidFile -Force -ErrorAction SilentlyContinue
                        return $true
                    }
                }
            } else {
                try { $adm.Kill() } catch { }
            }
        } catch { }
    }
    Stop-ProcessByPidFile -PidFile $script:MysqlPidFile -ProcessPattern 'mysqld*'
    return $true
}

function Show-Status {
    $modeText = if ($script:EffectiveMode -eq 'service') { 'Windows 服务（开机自动启动）' } else { '后台进程（由 start-server.bat / stop-server.bat 管理）' }
    Write-Host "运行模式：$modeText"
    Write-Host "监听地址：$($script:BindUrl)（0.0.0.0 表示监听本机所有网卡，局域网内其他电脑可访问）"
    $lanUrls = Get-LanUrls -ListenHost $script:ListenHost -Port $script:Port
    Write-Host '访问地址：'
    foreach ($u in $lanUrls) { Write-Host "  $u" }
    if (($script:ListenHost -eq '0.0.0.0' -or $script:ListenHost -eq '*' -or $script:ListenHost -eq '+')) {
        $localUrl = "http://127.0.0.1:$($script:Port)"
        $hasLocal = $false
        foreach ($u in $lanUrls) { if ($u -eq $localUrl) { $hasLocal = $true } }
        if (-not $hasLocal) { Write-Host "  $localUrl（本机）" }
    }
    if ($script:DbMode -eq 'embedded') {
        $mysqlAlive = Test-TcpPort -TargetHost '127.0.0.1' -Port $script:MysqlPort
        if ($script:EffectiveMode -eq 'service') {
            $mState = Get-ServiceState -Name $MysqlServiceName
            $mStateText = if ($mState) { $mState } else { '未注册' }
            Write-Host "内置 MySQL：Windows 服务 $MysqlServiceName（$mStateText），监听 127.0.0.1:$($script:MysqlPort)（$(if ($mysqlAlive) { '端口正常' } else { '端口未就绪' })）"
        } else {
            $mProc = Get-ProcessFromPidFile -PidFile $script:MysqlPidFile -ProcessPattern 'mysqld*'
            if ($mProc) {
                Write-Host "内置 MySQL：后台进程运行中（PID $($mProc.Id)），监听 127.0.0.1:$($script:MysqlPort)（$(if ($mysqlAlive) { '端口正常' } else { '端口未就绪' })）"
            } else {
                Write-Host "内置 MySQL：后台进程未运行，监听 127.0.0.1:$($script:MysqlPort)（$(if ($mysqlAlive) { '端口被其他进程占用' } else { '未启动' })）"
            }
        }
        Write-Host "MySQL 数据目录：$($script:MysqlDataDir)"
    } else {
        Write-Host '数据库：外部 MySQL（由 deploy-config.ini 中 DB_HOST / DB_PORT 指定）'
    }
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if ($svc) { Write-Host ("应用 Windows 服务 {0}：{1}" -f $ServiceName, $svc.Status) }
    $proc = Get-ProcessFromPidFile -PidFile $script:PidFile
    if ($proc) { Write-Host ("应用后台进程：运行中（PID " + $proc.Id + "）") }
    if (Test-Health -Url $script:HealthUrl) {
        $ver = Get-HealthVersion -LocalHostName $script:LocalHostName -Port $script:Port
        $verText = if ($ver) { "，版本 $ver" } else { '' }
        Write-Host "健康检查：正常（$($script:HealthUrl)$verText）"
    } else {
        Write-Host "健康检查：未通过（$($script:HealthUrl)）"
    }
    Write-Host "生产配置：$($script:ProdConfig)"
    Write-Host "日志目录：$($script:LogDir)"
}

function Stop-ProcessApp {
    $proc = Get-ProcessFromPidFile -PidFile $script:PidFile -ProcessPattern 'RdCenter.Api*'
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
    if (-not (Test-Path -LiteralPath $script:ExePath)) { throw "未找到程序文件：$($script:ExePath)" }
    if (-not (Test-Path -LiteralPath $script:ProdConfig)) {
        throw "未找到生产配置：$($script:ProdConfig)。请先运行 deploy.bat 完成部署。"
    }
    if (Test-Health -Url $script:HealthUrl) {
        Write-Host "服务已在运行（$($script:BindUrl)）。"
        return
    }
    $existing = Get-ProcessFromPidFile -PidFile $script:PidFile -ProcessPattern 'RdCenter.Api*'
    if ($existing) {
        throw "检测到后台进程 PID=$($existing.Id) 但健康检查未通过；请先运行 stop-server.bat 后重试，或查看日志目录 $($script:LogDir)。"
    }
    if (-not (Test-Path -LiteralPath $script:RunDir)) { New-Item -ItemType Directory -Path $script:RunDir -Force | Out-Null }
    if (-not (Test-Path -LiteralPath $script:LogDir)) { New-Item -ItemType Directory -Path $script:LogDir -Force | Out-Null }
    $outLog = Join-Path $script:LogDir 'api.log'
    $errLog = Join-Path $script:LogDir 'api.err.log'
    Remove-Item -LiteralPath $outLog, $errLog -Force -ErrorAction SilentlyContinue
    $env:ASPNETCORE_ENVIRONMENT = 'Production'
    $env:ASPNETCORE_URLS = $script:BindUrl
    $p = Start-Process -FilePath $script:ExePath -ArgumentList @('--urls', $script:BindUrl) -WorkingDirectory $script:AppRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Set-Content -LiteralPath $script:PidFile -Value $p.Id -Encoding ASCII
    Write-Host "已启动后台进程 PID=$($p.Id)，等待服务就绪（$($script:BindUrl)）..."
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-Health -Url $script:HealthUrl) {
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
    throw "服务未能在 45 秒内通过健康检查（$($script:HealthUrl)）。请查看日志：$outLog / $errLog。$tail"
}

function Start-ServiceApp {
    $svc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if (-not $svc) {
        throw "未找到 Windows 服务 $ServiceName。请右键以管理员身份运行 deploy.bat 完成部署，或将 deploy-config.ini 中 DEPLOY_MODE 改为 process。"
    }
    if (Test-Path -LiteralPath $script:ProdConfig) {
        try {
            $json = (Read-Utf8Text -Path $script:ProdConfig) | ConvertFrom-Json
            if ($json.Urls -and ([string]$json.Urls).Trim() -ne $script:BindUrl) {
                Write-Host ("提示：deploy-config.ini 监听地址为 {0}，appsettings.Production.json 中为 {1}；如需修改监听地址/端口，请右键以管理员身份重新运行 deploy.bat。" -f $script:BindUrl, $json.Urls)
            }
        } catch { }
    }
    Start-WindowsService -Name $ServiceName -TimeoutSec 90
    Write-Host "正在等待服务就绪（$($script:BindUrl)）..."
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-Health -Url $script:HealthUrl) {
            Write-Host '服务已就绪。'
            return
        }
    }
    throw "Windows 服务 $ServiceName 未能在 45 秒内通过健康检查（$($script:HealthUrl)）。请查看日志目录 $($script:LogDir)。"
}

$appRoot = Resolve-AppRoot -Given $AppDir
if ([string]::IsNullOrWhiteSpace($ConfigPath)) { $ConfigPath = Join-Path $appRoot 'deploy-config.ini' }
if (-not (Test-Path -LiteralPath $ConfigPath)) {
    throw "未找到部署配置文件：$ConfigPath。请先双击 deploy.bat 完成初始化部署。"
}
$cfg = Read-IniFile -Path $ConfigPath
$script:AppRoot = $appRoot
$listenHost = Get-CfgValue -Map $cfg -Key 'LISTEN_HOST' -Default '0.0.0.0'
$portText = Get-CfgValue -Map $cfg -Key 'LISTEN_PORT' -Default '5080'
$port = 0
if (-not [int]::TryParse($portText, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
    throw "LISTEN_PORT 配置无效：$portText（应为 1-65535 的整数）"
}
if ($listenHost -notmatch '^[A-Za-z0-9.\-]+$') {
    throw "LISTEN_HOST 配置无效：$listenHost（示例：0.0.0.0 或 192.168.1.10）"
}
$mysqlPortText = Get-CfgValue -Map $cfg -Key 'MYSQL_PORT' -Default '3307'
$script:MysqlPort = 3307
if (-not [int]::TryParse($mysqlPortText, [ref]$script:MysqlPort) -or $script:MysqlPort -lt 1 -or $script:MysqlPort -gt 65535) {
    throw "MYSQL_PORT 配置无效：$mysqlPortText（应为 1-65535 的整数）"
}
$script:ProdConfig = Join-Path $appRoot 'appsettings.Production.json'
$markerPath = Join-Path $appRoot 'deployment-mode.txt'
$script:DbMode = ''
if ($cfg.ContainsKey('DB_MODE') -and -not [string]::IsNullOrWhiteSpace([string]$cfg['DB_MODE'])) {
    $script:DbMode = ([string]$cfg['DB_MODE']).Trim().ToLowerInvariant()
} elseif (Test-Path -LiteralPath $markerPath) {
    $script:DbMode = (Read-Utf8Text -Path $markerPath).Trim().ToLowerInvariant()
} elseif (Test-Path -LiteralPath $script:ProdConfig) {
    $script:DbMode = 'external'
} else {
    $script:DbMode = 'embedded'
}
if ($script:DbMode -notin @('embedded', 'external')) { $script:DbMode = 'external' }

$modeSetting = (Get-CfgValue -Map $cfg -Key 'DEPLOY_MODE' -Default 'auto').ToLowerInvariant()
$service = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
$script:EffectiveMode = 'process'
if ($modeSetting -eq 'service') {
    $script:EffectiveMode = 'service'
} elseif ($modeSetting -eq 'auto' -and $service) {
    $script:EffectiveMode = 'service'
} elseif ($modeSetting -eq 'process') {
    $script:EffectiveMode = 'process'
} elseif ($modeSetting -eq 'auto') {
    $script:EffectiveMode = 'process'
} else {
    throw "DEPLOY_MODE 配置无效：$modeSetting（可填 auto / service / process）"
}

$script:ListenHost = $listenHost
$script:Port = $port
$script:BindUrl = "http://${listenHost}:${port}"
$script:LocalHostName = Get-LocalHostForHealth -ListenHost $listenHost
$script:HealthUrl = "http://$($script:LocalHostName):${port}/api/health"
$script:LogDir = Join-Path $appRoot 'logs'
$script:RunDir = Join-Path $appRoot 'run'
$script:PidFile = Join-Path $script:RunDir 'api.pid'
$script:ExePath = Join-Path $appRoot 'RdCenter.Api.exe'
$script:MysqldExe = Join-Path $appRoot 'mysql\bin\mysqld.exe'
$script:MysqlAdminExe = Join-Path $appRoot 'mysql\bin\mysqladmin.exe'
$script:MysqlDataDir = Join-Path $appRoot 'mysql-data'
$script:MyIni = Join-Path $appRoot 'mysql-my.ini'
$script:MysqlRootPwdFile = Join-Path $appRoot 'mysql-root-password.txt'
$script:MysqlPidFile = Join-Path $script:RunDir 'mysql.pid'

switch ($Action) {
    'start' {
        if ($script:DbMode -eq 'embedded') { Start-EmbeddedMysql }
        if ($script:EffectiveMode -eq 'service') { Start-ServiceApp } else { Start-ProcessApp }
        Write-Host ''
        Show-Status
    }
    'stop' {
        $appStopped = $false
        if ($script:EffectiveMode -eq 'service') {
            $appState = Get-ServiceState -Name $ServiceName
            if ($appState -and $appState -ne 'Stopped') {
                try { Stop-WindowsService -Name $ServiceName -TimeoutSec 60; $appStopped = $true } catch { Write-Host ("警告：停止应用服务失败：" + $_.Exception.Message) }
            }
        } else {
            $appStopped = Stop-ProcessApp
        }
        $mysqlStopped = $false
        if ($script:DbMode -eq 'embedded') {
            $mysqlStopped = Stop-EmbeddedMysql
        }
        if ($appStopped -or $mysqlStopped) {
            Write-Host '服务已停止。'
        } else {
            Write-Host '未发现正在运行的服务。'
        }
        if (Test-Health -Url $script:HealthUrl) {
            Write-Host "警告：仍检测到 $($script:HealthUrl) 可访问，可能由其他进程占用端口 $port，请检查。"
        }
    }
    'status' {
        Show-Status
    }
}
