param(
    [string]$ConfigPath = '',
    [string]$AppDir = '',
    [switch]$NonInteractive,
    [switch]$SkipStart
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'RdCenterTaskManagement'
$MysqlServiceName = 'RdCenterMySQL'
$script:LogFile = ''

function Write-Log {
    param([string]$Message)
    $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Write-Host $line
    if ($script:LogFile) {
        try { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding UTF8 } catch { }
    }
}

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

function Update-IniFile {
    param([string]$Path, [hashtable]$Values, [string]$TemplatePath)
    $lines = @()
    if (Test-Path -LiteralPath $Path) {
        $lines = [System.IO.File]::ReadAllLines($Path, (New-Object System.Text.UTF8Encoding($false, $true)))
    } elseif ($TemplatePath -and (Test-Path -LiteralPath $TemplatePath)) {
        $lines = [System.IO.File]::ReadAllLines($TemplatePath, (New-Object System.Text.UTF8Encoding($false, $true)))
    }
    $seen = @{}
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $t = $lines[$i].Trim()
        if ($t -eq '' -or $t.StartsWith('#') -or $t.StartsWith(';')) { continue }
        $idx = $t.IndexOf('=')
        if ($idx -lt 1) { continue }
        $key = $t.Substring(0, $idx).Trim().ToUpperInvariant()
        if ($Values.ContainsKey($key)) {
            $lines[$i] = "$key=$($Values[$key])"
            $seen[$key] = $true
        }
    }
    foreach ($key in $Values.Keys) {
        if (-not $seen.ContainsKey($key)) { $lines += "$key=$($Values[$key])" }
    }
    [System.IO.File]::WriteAllLines($Path, $lines, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-CfgValue {
    param([hashtable]$Map, [string]$Key, [string]$Default)
    if ($Map.ContainsKey($Key) -and -not [string]::IsNullOrWhiteSpace([string]$Map[$Key])) {
        return ([string]$Map[$Key]).Trim()
    }
    return $Default
}

function Read-SecretPlain {
    param([string]$PromptText)
    $sec = Read-Host -Prompt $PromptText -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    [System.IO.File]::WriteAllText($Path, $Content, (New-Object System.Text.UTF8Encoding($false)))
}

function Read-Utf8Text {
    param([string]$Path)
    return ([System.IO.File]::ReadAllText($Path, (New-Object System.Text.UTF8Encoding($false, $true)))).TrimStart([char]0xFEFF)
}

function Invoke-Mysql {
    param(
        [string]$MysqlExe,
        [string]$HostName,
        [int]$PortNumber,
        [string]$UserName,
        [string]$Password,
        [string]$Sql
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $MysqlExe
    $psi.Arguments = "-h `"$HostName`" -P $PortNumber -u `"$UserName`" --connect-timeout=5 --default-character-set=utf8mb4"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables['MYSQL_PWD'] = $Password
    $proc = [System.Diagnostics.Process]::Start($psi)
    try {
        $proc.StandardInput.Write($Sql)
        $proc.StandardInput.Close()
        $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
        $stderrTask = $proc.StandardError.ReadToEndAsync()
        if (-not $proc.WaitForExit(30000)) {
            try { $proc.Kill() } catch { }
            throw 'mysql command timed out after 30 seconds.'
        }
        $stdout = $stdoutTask.Result
        $stderr = $stderrTask.Result
        $exitCode = $proc.ExitCode
    } catch {
        try { if (-not $proc.HasExited) { $proc.Kill() } } catch { }
        throw
    } finally {
        try { $proc.Dispose() } catch { }
    }
    if ($exitCode -ne 0) {
        throw "mysql command failed (exit code $exitCode): $stderr $stdout"
    }
    return $stdout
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

function Find-MysqlExe {
    param([string]$Configured)
    if (-not [string]::IsNullOrWhiteSpace($Configured) -and (Test-Path -LiteralPath $Configured)) { return $Configured }
    if ($env:MYSQL_EXE -and (Test-Path -LiteralPath $env:MYSQL_EXE)) { return $env:MYSQL_EXE }
    $candidates = @(
        'D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 9.0\bin\mysql.exe',
        'C:\mysql\bin\mysql.exe'
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    $cmd = Get-Command mysql.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw '未找到 mysql.exe。请安装 MySQL 8 并确保 mysql.exe 在 PATH 或默认安装目录中，或在 deploy-config.ini 中设置 MYSQL_EXE；使用 DB_MODE=embedded 时无需外部 MySQL。'
}

function Find-MysqldumpExe {
    param([string]$MysqlExe)
    if ($env:MYSQLDUMP_EXE -and (Test-Path -LiteralPath $env:MYSQLDUMP_EXE)) { return $env:MYSQLDUMP_EXE }
    if (-not [string]::IsNullOrWhiteSpace($MysqlExe)) {
        $sibling = Join-Path (Split-Path -Parent $MysqlExe) 'mysqldump.exe'
        if (Test-Path -LiteralPath $sibling) { return $sibling }
    }
    $candidates = @(
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 9.0\bin\mysqldump.exe',
        'C:\mysql\bin\mysqldump.exe'
    )
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return $c } }
    $cmd = Get-Command mysqldump.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function New-RandomPassword {
    param([int]$Length = 14)
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] $Length
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $bytes) { [void]$sb.Append($chars[$b % $chars.Length]) }
    return $sb.ToString()
}

function New-JwtSecret {
    $bytes = New-Object byte[] 48
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return [Convert]::ToBase64String($bytes)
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

function Get-ServiceState {
    param([string]$Name)
    $svc = Get-Service -Name $Name -ErrorAction SilentlyContinue
    if ($svc) { return $svc.Status.ToString() }
    return ''
}

function Start-WindowsService {
    param([string]$Name, [int]$TimeoutSec = 90)
    $state = Get-ServiceState -Name $Name
    if (-not $state) { throw "未找到 Windows 服务 $Name。" }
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

function Remove-WindowsService {
    param([string]$Name)
    $state = Get-ServiceState -Name $Name
    if (-not $state) { return }
    try { Stop-WindowsService -Name $Name -TimeoutSec 30 } catch { }
    & sc.exe delete $Name | Out-Null
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (-not (Get-Service -Name $Name -ErrorAction SilentlyContinue)) { return }
    }
}

function New-WindowsService {
    param([string]$Name, [string]$DisplayName, [string]$BinPath, [string]$Description)
    New-Service -Name $Name -BinaryPathName $BinPath -DisplayName $DisplayName -StartupType Automatic | Out-Null
    & sc.exe description $Name $Description | Out-Null
    & sc.exe failure $Name reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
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

function Stop-MysqlProcessGracefully {
    param([string]$MysqlAdminExe, [string]$RootPwdFile, [int]$MysqlPort, [string]$PidFile)
    if (-not (Test-Path -LiteralPath $PidFile)) { return }
    $proc = Get-ProcessFromPidFile -PidFile $PidFile -ProcessPattern 'mysqld*'
    if (-not $proc) {
        Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
        return
    }
    if ((Test-Path -LiteralPath $MysqlAdminExe) -and (Test-Path -LiteralPath $RootPwdFile)) {
        try {
            $rootPwd = (Read-Utf8Text -Path $RootPwdFile).Trim()
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $MysqlAdminExe
            $psi.Arguments = "-h 127.0.0.1 -P $MysqlPort -u root --connect-timeout=5 shutdown"
            $psi.UseShellExecute = $false
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.CreateNoWindow = $true
            $psi.EnvironmentVariables['MYSQL_PWD'] = $rootPwd
            $p = [System.Diagnostics.Process]::Start($psi)
            if ($p.WaitForExit(20000)) {
                for ($i = 0; $i -lt 40; $i++) {
                    Start-Sleep -Milliseconds 300
                    if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) {
                        Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
                        return
                    }
                }
            } else {
                try { $p.Kill() } catch { }
            }
        } catch { }
    }
    Stop-ProcessByPidFile -PidFile $PidFile -ProcessPattern 'mysqld*'
}

function Start-AppProcess {
    param(
        [string]$AppRoot,
        [string]$ExePath,
        [string]$ProdConfig,
        [string]$RunDir,
        [string]$LogDir,
        [string]$PidFile,
        [string]$BindUrl,
        [string]$HealthUrl
    )
    if (-not (Test-Path -LiteralPath $ExePath)) { throw "未找到程序文件：$ExePath" }
    if (-not (Test-Path -LiteralPath $ProdConfig)) { throw "未找到生产配置：$ProdConfig" }
    if (-not (Test-Path -LiteralPath $RunDir)) { New-Item -ItemType Directory -Path $RunDir -Force | Out-Null }
    if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
    $outLog = Join-Path $LogDir 'api.log'
    $errLog = Join-Path $LogDir 'api.err.log'
    Remove-Item -LiteralPath $outLog, $errLog -Force -ErrorAction SilentlyContinue
    $env:ASPNETCORE_ENVIRONMENT = 'Production'
    $env:ASPNETCORE_URLS = $BindUrl
    $p = Start-Process -FilePath $ExePath -ArgumentList @('--urls', $BindUrl) -WorkingDirectory $AppRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
    Set-Content -LiteralPath $PidFile -Value $p.Id -Encoding ASCII
    Write-Log "已启动后台进程 PID=$($p.Id)，监听 $BindUrl，等待服务就绪..."
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-Health -Url $HealthUrl) {
            Write-Log '服务健康检查通过。'
            return
        }
        if ($p.HasExited) { break }
    }
    $tail = ''
    if (Test-Path -LiteralPath $errLog) {
        $tail = (Get-Content -LiteralPath $errLog -Tail 8 -ErrorAction SilentlyContinue) -join ' | '
    }
    if (-not $p.HasExited) { try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch { } }
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    throw "服务未能在 45 秒内通过健康检查（$HealthUrl）。请查看日志：$outLog / $errLog。$tail"
}

function Wait-AppHealth {
    param([string]$HealthUrl, [int]$TimeoutSec = 90)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-Health -Url $HealthUrl) { return $true }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Start-AppRuntime {
    param(
        [string]$AppRoot,
        [string]$ExePath,
        [string]$ProdConfig,
        [string]$RunDir,
        [string]$LogDir,
        [string]$PidFile,
        [string]$BindUrl,
        [string]$HealthUrl,
        [string]$EffectiveMode
    )
    if ($EffectiveMode -eq 'service') {
        if (-not (Get-ServiceState -Name $ServiceName)) {
            $binPath = '"' + $ExePath + '"'
            New-WindowsService -Name $ServiceName -DisplayName 'RdCenter Task Management System' -BinPath $binPath -Description 'RdCenter Beichen Management System - tasks, work logs, agile board, meetings and load management'
        }
        Start-WindowsService -Name $ServiceName -TimeoutSec 90
        if (-not (Wait-AppHealth -HealthUrl $HealthUrl -TimeoutSec 90)) {
            throw "Windows 服务 $ServiceName 未能在 90 秒内通过健康检查（$HealthUrl）。"
        }
        Write-Log "Windows 服务 $ServiceName 已启动并通过健康检查。"
    } else {
        Start-AppProcess -AppRoot $AppRoot -ExePath $ExePath -ProdConfig $ProdConfig -RunDir $RunDir -LogDir $LogDir -PidFile $PidFile -BindUrl $BindUrl -HealthUrl $HealthUrl
    }
}

function Backup-ExistingDatabase {
    param(
        [string]$MysqlExe,
        [string]$HostName,
        [int]$PortNumber,
        [string]$RootUser,
        [string]$RootPassword,
        [string]$DbName,
        [string]$BackupDir
    )
    $safeName = ($DbName -replace '[^A-Za-z0-9_]', '_')
    $countSql = "SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema = '$safeName' AND table_type = 'BASE TABLE';"
    $countOut = Invoke-Mysql -MysqlExe $MysqlExe -HostName $HostName -PortNumber $PortNumber -UserName $RootUser -Password $RootPassword -Sql $countSql
    $match = [regex]::Match($countOut, '(?m)^\s*(\d+)\s*$')
    $tableCount = if ($match.Success) { [int]$match.Groups[1].Value } else { 0 }
    if ($tableCount -le 0) {
        Write-Log "数据库 $DbName 中暂无业务表，按首次部署处理（无需升级前备份）。"
        return ''
    }
    $dumpExe = Find-MysqldumpExe -MysqlExe $MysqlExe
    if (-not $dumpExe) {
        throw "数据库 $DbName 已存在 $tableCount 张表，但未找到 mysqldump.exe。为保护既有数据已中止部署；请设置环境变量 MYSQLDUMP_EXE 或使用内置 MySQL。"
    }
    if (-not (Test-Path -LiteralPath $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $file = Join-Path $BackupDir ("$safeName-before-upgrade-$stamp.sql")
    $temp = "$file.tmp"
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $dumpExe
    $psi.Arguments = "--host=`"$HostName`" --port=$PortNumber --user=`"$RootUser`" --single-transaction --no-tablespaces --triggers --set-gtid-purged=OFF --default-character-set=utf8mb4 --databases `"$DbName`""
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    if (-not [string]::IsNullOrEmpty($RootPassword)) { $psi.EnvironmentVariables['MYSQL_PWD'] = $RootPassword }
    $proc = [System.Diagnostics.Process]::Start($psi)
    $fs = [System.IO.File]::Create($temp)
    try {
        $copyTask = $proc.StandardOutput.BaseStream.CopyToAsync($fs)
        $errTask = $proc.StandardError.ReadToEndAsync()
        $exited = $proc.WaitForExit(120000)
        if (-not $exited) {
            try { $proc.Kill() } catch { }
            throw 'mysqldump timed out after 120 seconds.'
        }
        $copyTask.Wait(10000) | Out-Null
        $stderr = $errTask.Result
    } finally {
        $fs.Close()
    }
    if ($proc.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $temp) -or (Get-Item -LiteralPath $temp).Length -eq 0) {
        Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
        throw "升级前数据库备份失败（mysqldump 退出码 $($proc.ExitCode)：$stderr）。为保护数据库 $DbName 中的既有数据，部署已中止。"
    }
    Move-Item -LiteralPath $temp -Destination $file -Force
    $size = (Get-Item -LiteralPath $file).Length
    Write-Log "检测到已有数据库（$tableCount 张表），已自动备份到：$file（$size 字节），既有数据将保持保留。"
    return $file
}

function Test-MysqlInitialized {
    param([string]$DataDir)
    return (Test-Path -LiteralPath (Join-Path $DataDir 'mysql.ibd'))
}

function Write-MysqlIni {
    param([string]$Path, [string]$RuntimeDir, [string]$DataDir, [int]$Port)
    $rt = $RuntimeDir.Replace('\', '/')
    $dd = $DataDir.Replace('\', '/')
    $content = @"
[mysqld]
basedir="$rt"
datadir="$dd"
port=$Port
bind-address=127.0.0.1
character-set-server=utf8mb4
collation-server=utf8mb4_0900_ai_ci
mysqlx=0
skip-log-bin
log-error="$dd/mysql-error.log"
log_bin_trust_function_creators=1
max_connections=151
"@
    Write-Utf8NoBom -Path $Path -Content $content
}

function Initialize-EmbeddedDataDirectory {
    param([string]$MysqldExe, [string]$MyIni, [string]$DataDir, [string]$LogDir)
    if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
    $initOut = Join-Path $LogDir 'mysql-init.out.log'
    $initErr = Join-Path $LogDir 'mysql-init.err.log'
    Remove-Item -LiteralPath $initOut, $initErr -Force -ErrorAction SilentlyContinue
    Write-Log '正在初始化内置 MySQL 数据目录（首次部署约需 10-30 秒）...'
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $MysqldExe
    $psi.Arguments = "--defaults-file=`"$MyIni`" --initialize-insecure --console"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    $outTask = $proc.StandardOutput.ReadToEndAsync()
    $errTask = $proc.StandardError.ReadToEndAsync()
    if (-not $proc.WaitForExit(180000)) {
        try { $proc.Kill() } catch { }
        throw '内置 MySQL 初始化超时（180 秒）。'
    }
    $initStdout = $outTask.Result
    $initStderr = $errTask.Result
    try { Write-Utf8NoBom -Path $initOut -Content $initStdout } catch { }
    try { Write-Utf8NoBom -Path $initErr -Content $initStderr } catch { }
    if ($proc.ExitCode -ne 0) {
        $tail = ''
        $errorLog = Join-Path $DataDir 'mysql-error.log'
        if (Test-Path -LiteralPath $errorLog) { $tail = (Get-Content -LiteralPath $errorLog -Tail 8 -ErrorAction SilentlyContinue) -join ' | ' }
        throw "内置 MySQL 初始化失败（退出码 $($proc.ExitCode)）：$tail"
    }
    Write-Log '内置 MySQL 数据目录初始化完成。'
}

function Wait-MysqlReady {
    param([string]$MysqlExe, [int]$PortNumber, [string]$UserName, [string]$Password, [int]$TimeoutSec = 60)
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    $lastErr = ''
    while ((Get-Date) -lt $deadline) {
        if (Test-TcpPort -TargetHost '127.0.0.1' -Port $PortNumber -TimeoutMs 500) {
            try {
                Invoke-Mysql -MysqlExe $MysqlExe -HostName '127.0.0.1' -PortNumber $PortNumber -UserName $UserName -Password $Password -Sql 'SELECT 1;' | Out-Null
                return $true
            } catch {
                $lastErr = $_.Exception.Message
            }
        }
        Start-Sleep -Milliseconds 500
    }
    throw "MySQL（127.0.0.1:$PortNumber）未能在 $TimeoutSec 秒内就绪：$lastErr"
}

function Initialize-PortableEmbeddedMysql {
    param(
        [string]$AppRoot,
        [string]$EffectiveMode,
        [int]$MysqlPort,
        [string]$DbName,
        [string]$DbUser,
        [string]$RunDir,
        [string]$LogDir
    )
    $runtimeDir = Join-Path $AppRoot 'mysql'
    $mysqldExe = Join-Path $runtimeDir 'bin\mysqld.exe'
    $mysqlExe = Join-Path $runtimeDir 'bin\mysql.exe'
    $mysqlAdminExe = Join-Path $runtimeDir 'bin\mysqladmin.exe'
    $mysqldumpExe = Join-Path $runtimeDir 'bin\mysqldump.exe'
    foreach ($f in @($mysqldExe, $mysqlExe, $mysqlAdminExe, $mysqldumpExe)) {
        if (-not (Test-Path -LiteralPath $f)) {
            throw "当前部署包未包含内置 MySQL 运行时（缺少 $f）。请使用包含 mysql 目录的完整自包含部署包，或在 deploy-config.ini 中设置 DB_MODE=external 使用已有 MySQL。"
        }
    }
    $dataDir = Join-Path $AppRoot 'mysql-data'
    $myIni = Join-Path $AppRoot 'mysql-my.ini'
    $rootPwdFile = Join-Path $AppRoot 'mysql-root-password.txt'
    $errorLog = Join-Path $dataDir 'mysql-error.log'
    $mysqlPidFile = Join-Path $RunDir 'mysql.pid'

    # Stop any previous embedded MySQL instance (service or background process)
    if (Get-ServiceState -Name $MysqlServiceName) {
        try { Stop-WindowsService -Name $MysqlServiceName -TimeoutSec 60 } catch { Write-Log "[警告] 停止旧 MySQL 服务失败：$($_.Exception.Message)" }
    }
    Stop-MysqlProcessGracefully -MysqlAdminExe $mysqlAdminExe -RootPwdFile $rootPwdFile -MysqlPort $MysqlPort -PidFile $mysqlPidFile

    $fresh = -not (Test-MysqlInitialized -DataDir $dataDir)
    if ($fresh) {
        if (Test-Path -LiteralPath $dataDir) {
            Write-Log '未检测到已初始化的内置 MySQL 数据，清空未完成的数据目录后重新初始化...'
            Remove-Item -LiteralPath $dataDir -Recurse -Force
        }
        New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
    } else {
        Write-Log "检测到已有内置 MySQL 数据目录：$dataDir（数据将保持保留）。"
    }
    Write-MysqlIni -Path $myIni -RuntimeDir $runtimeDir -DataDir $dataDir -Port $MysqlPort

    if ($fresh) {
        Initialize-EmbeddedDataDirectory -MysqldExe $mysqldExe -MyIni $myIni -DataDir $dataDir -LogDir $LogDir
    }

    if ($EffectiveMode -eq 'service') {
        Remove-WindowsService -Name $MysqlServiceName
        $binPath = '"' + $mysqldExe + '" --defaults-file="' + $myIni + '"'
        New-WindowsService -Name $MysqlServiceName -DisplayName 'RdCenter MySQL 8.0 (Task Management)' -BinPath $binPath -Description 'Embedded MySQL 8.0 server for RdCenter Task Management'
        Start-WindowsService -Name $MysqlServiceName -TimeoutSec 90
    } else {
        if (-not (Test-Path -LiteralPath $RunDir)) { New-Item -ItemType Directory -Path $RunDir -Force | Out-Null }
        if (-not (Test-Path -LiteralPath $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
        $outLog = Join-Path $LogDir 'mysql.log'
        $errLog = Join-Path $LogDir 'mysql.err.log'
        Remove-Item -LiteralPath $outLog, $errLog -Force -ErrorAction SilentlyContinue
        $p = Start-Process -FilePath $mysqldExe -ArgumentList @("--defaults-file=`"$myIni`"") -WorkingDirectory $AppRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
        Set-Content -LiteralPath $mysqlPidFile -Value $p.Id -Encoding ASCII
        Write-Log "已启动内置 MySQL 后台进程 PID=$($p.Id)，端口 127.0.0.1:$MysqlPort，等待就绪..."
    }

    $recoverRoot = $false
    if ($fresh) {
        $newRootPwd = New-RandomPassword -Length 18
        $currentRootPwd = ''
    } elseif (Test-Path -LiteralPath $rootPwdFile) {
        $currentRootPwd = (Read-Utf8Text -Path $rootPwdFile).Trim()
        if ([string]::IsNullOrEmpty($currentRootPwd)) { throw "内置 MySQL root 密码文件为空：$rootPwdFile" }
        $newRootPwd = $currentRootPwd
    } else {
        Write-Log "警告：检测到已初始化的内置 MySQL 数据但缺少 root 密码文件，尝试以空密码完成初始化恢复..."
        $recoverRoot = $true
        $newRootPwd = New-RandomPassword -Length 18
        $currentRootPwd = ''
    }

    try {
        Wait-MysqlReady -MysqlExe $mysqlExe -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -TimeoutSec 60 | Out-Null
    } catch {
        if ($recoverRoot) { throw "内置 MySQL 缺少 root 密码文件（$rootPwdFile），且无法以空密码连接以自动恢复：$($_.Exception.Message)" }
        throw
    }
    Write-Log "内置 MySQL 已就绪（127.0.0.1:$MysqlPort）。"

    if ($fresh -or $recoverRoot) {
        $escapedRoot = $newRootPwd.Replace("'", "''")
        $sql = "ALTER USER 'root'@'localhost' IDENTIFIED BY '$escapedRoot'; FLUSH PRIVILEGES;"
        Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password '' -Sql $sql | Out-Null
        Write-Utf8NoBom -Path $rootPwdFile -Content $newRootPwd
        $currentRootPwd = $newRootPwd
        Write-Log "已设置内置 MySQL root 密码并保存到：$rootPwdFile"
    }

    $backupDir = Join-Path $AppRoot 'backups'
    $backupFile = Backup-ExistingDatabase -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -RootUser 'root' -RootPassword $currentRootPwd -DbName $DbName -BackupDir $backupDir

    $appPwd = New-RandomPassword -Length 20
    $escapedPwd = $appPwd.Replace("'", "''")
    $sql = @"
CREATE DATABASE IF NOT EXISTS ``$DbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$DbUser'@'%' IDENTIFIED BY '$escapedPwd';
CREATE USER IF NOT EXISTS '$DbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
ALTER USER '$DbUser'@'%' IDENTIFIED BY '$escapedPwd';
ALTER USER '$DbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'%';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'localhost';
FLUSH PRIVILEGES;
"@
    Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -Sql $sql | Out-Null
    Write-Log '内置 MySQL 数据库与应用账号已初始化/更新（仅增量授权，不会删除数据库或表）。'
    try {
        Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -Sql 'SET GLOBAL log_bin_trust_function_creators = 1;' | Out-Null
    } catch {
        Write-Log "[警告] 未能设置 log_bin_trust_function_creators：$($_.Exception.Message)"
    }
    Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName $DbUser -Password $appPwd -Sql 'SELECT 1;' | Out-Null
    Write-Log '内置 MySQL 应用数据库账号连接验证通过。'

    return @{
        DbMode = 'embedded'
        DbHost = '127.0.0.1'
        DbPort = $MysqlPort
        DbName = $DbName
        DbUser = $DbUser
        DbPassword = $appPwd
        RootUser = 'root'
        RootPassword = $currentRootPwd
        MysqldumpPath = $mysqldumpExe
        BackupFile = $backupFile
        DataDir = $dataDir
        MyIni = $myIni
        RootPwdFile = $rootPwdFile
    }
}

function Initialize-PortableExternalMysql {
    param(
        [hashtable]$Vals,
        [string]$ConfiguredMysqlExe,
        [string]$DbHost,
        [int]$DbPort,
        [string]$DbName,
        [string]$DbUser,
        [string]$DbPassword,
        [string]$RootUser,
        [string]$RootPassword,
        [string]$BackupDir
    )
    $mysqlExe = Find-MysqlExe -Configured $ConfiguredMysqlExe
    Write-Log "使用 MySQL 客户端：$mysqlExe"
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $RootUser -Password $RootPassword -Sql 'SELECT 1;' | Out-Null
    $backupFile = Backup-ExistingDatabase -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -RootUser $RootUser -RootPassword $RootPassword -DbName $DbName -BackupDir $BackupDir
    $escapedPwd = $DbPassword.Replace("'", "''")
    $sql = @"
CREATE DATABASE IF NOT EXISTS ``$DbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$DbUser'@'%' IDENTIFIED BY '$escapedPwd';
CREATE USER IF NOT EXISTS '$DbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
ALTER USER '$DbUser'@'%' IDENTIFIED BY '$escapedPwd';
ALTER USER '$DbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'%';
GRANT ALL PRIVILEGES ON ``$DbName``.* TO '$DbUser'@'localhost';
FLUSH PRIVILEGES;
"@
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $RootUser -Password $RootPassword -Sql $sql | Out-Null
    Write-Log '数据库与应用账号已初始化/更新（仅增量授权，不会删除数据库或表）。'
    try {
        Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $RootUser -Password $RootPassword -Sql 'SET GLOBAL log_bin_trust_function_creators = 1;' | Out-Null
        Write-Log '已启用 log_bin_trust_function_creators（工时触发器需要）。'
    } catch {
        Write-Log "[警告] 未能设置 log_bin_trust_function_creators（可能缺少权限）：$($_.Exception.Message)"
    }
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $DbUser -Password $DbPassword -Sql 'SELECT 1;' | Out-Null
    Write-Log '应用数据库账号连接验证通过。'
    $dumpExe = Find-MysqldumpExe -MysqlExe $mysqlExe
    return @{
        DbMode = 'external'
        DbHost = $DbHost
        DbPort = $DbPort
        DbName = $DbName
        DbUser = $DbUser
        DbPassword = $DbPassword
        RootUser = $RootUser
        RootPassword = $RootPassword
        MysqldumpPath = if ($dumpExe) { $dumpExe } else { '' }
        BackupFile = $backupFile
        DataDir = ''
        MyIni = ''
        RootPwdFile = ''
    }
}

# ---------------- 主流程 ----------------
$appRoot = Resolve-AppRoot -Given $AppDir
$logDir = Join-Path $appRoot 'logs'
if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
$script:LogFile = Join-Path $logDir 'deploy.log'
if ([string]::IsNullOrWhiteSpace($ConfigPath)) { $ConfigPath = Join-Path $appRoot 'deploy-config.ini' }
$templatePath = Join-Path $appRoot 'deploy-config.example.ini'
$freshConfig = $false
if (-not (Test-Path -LiteralPath $ConfigPath)) {
    if (-not (Test-Path -LiteralPath $templatePath)) {
        throw "未找到部署配置文件 $ConfigPath，也未找到模板 $templatePath。"
    }
    Copy-Item -LiteralPath $templatePath -Destination $ConfigPath -Force
    $freshConfig = $true
}

$cfg = Read-IniFile -Path $ConfigPath
$defaults = @{
    DB_MODE = 'embedded'
    MYSQL_PORT = '3307'
    LISTEN_HOST = '0.0.0.0'
    LISTEN_PORT = '5080'
    DB_HOST = '127.0.0.1'
    DB_PORT = '3306'
    DB_NAME = 'rd_center_tasks'
    DB_USER = 'rd_app'
    DB_PASSWORD = ''
    DB_ROOT_USER = 'root'
    DB_ROOT_PASSWORD = ''
    ADMIN_USER = 'admin'
    ADMIN_NAME = '系统管理员'
    ADMIN_PASSWORD = ''
    DEPLOY_MODE = 'auto'
    MYSQL_EXE = ''
}
$vals = @{}
foreach ($k in $defaults.Keys) {
    $vals[$k] = Get-CfgValue -Map $cfg -Key $k -Default $defaults[$k]
}
$updates = @{}
$prodPath = Join-Path $appRoot 'appsettings.Production.json'
$markerPath = Join-Path $appRoot 'deployment-mode.txt'
$existingConfigExists = Test-Path -LiteralPath $prodPath

# Determine database mode with backward compatibility:
# - explicit DB_MODE in deploy-config.ini
# - else existing deployment marker file
# - else existing appsettings.Production.json implies legacy external deployment
# - else fresh install defaults to embedded MySQL
$rawDbMode = ''
if ($cfg.ContainsKey('DB_MODE') -and -not [string]::IsNullOrWhiteSpace([string]$cfg['DB_MODE'])) {
    $rawDbMode = ([string]$cfg['DB_MODE']).Trim().ToLowerInvariant()
}
$existingMode = ''
if ($existingConfigExists) {
    if (Test-Path -LiteralPath $markerPath) {
        $existingMode = (Read-Utf8Text -Path $markerPath).Trim().ToLowerInvariant()
        if ($existingMode -notin @('embedded', 'external')) { $existingMode = 'external' }
    } else {
        $existingMode = 'external'
    }
}
if ($rawDbMode -in @('embedded', 'external')) {
    $dbMode = $rawDbMode
} elseif ($existingConfigExists) {
    $dbMode = $existingMode
    if (-not $rawDbMode) { $updates['DB_MODE'] = $dbMode }
} else {
    $dbMode = 'embedded'
    if (-not $rawDbMode) { $updates['DB_MODE'] = $dbMode }
}
$vals['DB_MODE'] = $dbMode

if (-not $NonInteractive) {
    Write-Host ''
    Write-Host '================ 交互式部署配置（直接回车使用方括号内默认值）================'
    Write-Host ("数据库模式：{0}" -f $(if ($dbMode -eq 'embedded') { '内置 MySQL 8.0（无需预先安装 MySQL）' } else { '使用已有 MySQL 8.0+' }))
    $hostInput = Read-Host "监听地址 LISTEN_HOST（0.0.0.0 表示监听所有网卡，局域网可访问）[$($vals['LISTEN_HOST'])]"
    if (-not [string]::IsNullOrWhiteSpace($hostInput)) { $vals['LISTEN_HOST'] = $hostInput.Trim(); $updates['LISTEN_HOST'] = $vals['LISTEN_HOST'] }
    $portInput = Read-Host "服务监听端口 LISTEN_PORT [$($vals['LISTEN_PORT'])]"
    if (-not [string]::IsNullOrWhiteSpace($portInput)) { $vals['LISTEN_PORT'] = $portInput.Trim(); $updates['LISTEN_PORT'] = $vals['LISTEN_PORT'] }
    if ($dbMode -eq 'embedded') {
        $mysqlPortInput = Read-Host "内置 MySQL 端口 MYSQL_PORT（仅监听本机 127.0.0.1）[$($vals['MYSQL_PORT'])]"
        if (-not [string]::IsNullOrWhiteSpace($mysqlPortInput)) { $vals['MYSQL_PORT'] = $mysqlPortInput.Trim(); $updates['MYSQL_PORT'] = $vals['MYSQL_PORT'] }
    } else {
        if ($freshConfig -or [string]::IsNullOrWhiteSpace($vals['DB_PASSWORD'])) {
            $pwdInput = Read-SecretPlain "请输入 MySQL 应用账号 $($vals['DB_USER']) 的密码（不会显示，例如 RdCenter@2026!）"
            if ([string]::IsNullOrWhiteSpace($pwdInput)) { throw 'MySQL 应用账号密码不能为空。' }
            $vals['DB_PASSWORD'] = $pwdInput
            $updates['DB_PASSWORD'] = $pwdInput
        }
        if ($freshConfig) {
            $rootPwdInput = Read-SecretPlain "请输入 MySQL 管理员账号 $($vals['DB_ROOT_USER']) 的密码（未设置密码直接回车）"
            $vals['DB_ROOT_PASSWORD'] = $rootPwdInput
            $updates['DB_ROOT_PASSWORD'] = $rootPwdInput
        }
    }
    if ($updates.Count -gt 0) {
        Update-IniFile -Path $ConfigPath -Values $updates -TemplatePath $templatePath
        Write-Log "已将本次配置保存到：$ConfigPath（含敏感信息，请妥善保管）。"
    }
    Write-Host '==========================================================================='
}

if ($dbMode -notin @('embedded', 'external')) { throw "DB_MODE 配置无效：$dbMode（可填 embedded 或 external）" }
if ($existingConfigExists -and $dbMode -ne $existingMode) {
    throw "检测到既有部署使用 '$existingMode' 数据库模式（appsettings.Production.json 已存在）。升级请保持相同数据库模式以保留既有数据；如确需切换模式，请先手动迁移数据库并移除 appsettings.Production.json 与 deployment-mode.txt 后重试。"
}

$listenHost = $vals['LISTEN_HOST'].Trim()
if ($listenHost -notmatch '^[A-Za-z0-9.\-]+$') { throw "LISTEN_HOST 配置无效：$listenHost（示例：0.0.0.0 或 192.168.1.10）" }
$listenPort = 0
if (-not [int]::TryParse($vals['LISTEN_PORT'], [ref]$listenPort) -or $listenPort -lt 1 -or $listenPort -gt 65535) {
    throw "LISTEN_PORT 配置无效：$($vals['LISTEN_PORT'])（应为 1-65535 的整数）"
}
$mysqlPort = 3307
if (-not [int]::TryParse($vals['MYSQL_PORT'], [ref]$mysqlPort) -or $mysqlPort -lt 1 -or $mysqlPort -gt 65535) {
    throw "MYSQL_PORT 配置无效：$($vals['MYSQL_PORT'])（应为 1-65535 的整数）"
}
$dbHost = $vals['DB_HOST'].Trim()
$dbPort = 0
if (-not [int]::TryParse($vals['DB_PORT'], [ref]$dbPort) -or $dbPort -lt 1 -or $dbPort -gt 65535) {
    throw "DB_PORT 配置无效：$($vals['DB_PORT'])（应为 1-65535 的整数）"
}
$dbName = $vals['DB_NAME'].Trim()
$dbUser = $vals['DB_USER'].Trim()
$dbPassword = $vals['DB_PASSWORD']
$rootUser = $vals['DB_ROOT_USER'].Trim()
$rootPassword = $vals['DB_ROOT_PASSWORD']
$adminUser = $vals['ADMIN_USER'].Trim()
$adminName = $vals['ADMIN_NAME'].Trim()
$adminPassword = $vals['ADMIN_PASSWORD']

if ($dbName -notmatch '^[A-Za-z0-9_]+$') { throw 'DB_NAME 只能包含字母、数字和下划线。' }
if ($dbUser -notmatch '^[A-Za-z0-9_]+$') { throw 'DB_USER 只能包含字母、数字和下划线。' }
if ($dbMode -eq 'external') {
    if ([string]::IsNullOrWhiteSpace($dbHost)) { throw 'DB_HOST 不能为空。' }
    if ([string]::IsNullOrWhiteSpace($dbPassword)) {
        throw 'DB_PASSWORD 为空：请在 deploy-config.ini 中填写 MySQL 应用账号密码，或不带 --silent 以交互方式运行 deploy.bat。'
    }
    if ($dbPassword -match ';|\x27|"|[\r\n]') { throw 'DB_PASSWORD 不能包含分号、单引号、双引号或换行。' }
    if ([string]::IsNullOrWhiteSpace($rootUser)) { throw 'DB_ROOT_USER 不能为空。' }
}
if ($adminUser.Length -lt 3 -or $adminUser.Length -gt 32 -or $adminUser -notmatch '^[A-Za-z0-9_.\-]+$') {
    throw 'ADMIN_USER 应为 3-32 位字母、数字、点、下划线或连字符。'
}
if ([string]::IsNullOrWhiteSpace($adminName) -or $adminName.Length -gt 64) { throw 'ADMIN_NAME 不能为空且不超过 64 个字符。' }
$adminGenerated = $false
if ([string]::IsNullOrWhiteSpace($adminPassword)) {
    $adminPassword = New-RandomPassword -Length 14
    $adminGenerated = $true
}
if ($adminPassword.Length -lt 8 -or $adminPassword.Length -gt 72) { throw 'ADMIN_PASSWORD 长度需为 8-72 个字符。' }
$modeSetting = $vals['DEPLOY_MODE'].ToLowerInvariant()
if ($modeSetting -notin @('auto', 'service', 'process')) { throw "DEPLOY_MODE 配置无效：$modeSetting（可填 auto / service / process）" }

Write-Log '============================================================'
Write-Log '研发中心北辰管理系统 - 局域网部署开始'
Write-Log "目标监听地址：http://${listenHost}:${listenPort}；数据库模式：$dbMode；数据库：$dbName；部署模式设置：$modeSetting"
if ($dbMode -eq 'embedded') { Write-Log "内置 MySQL：仅监听 127.0.0.1:$mysqlPort，运行时目录：$(Join-Path $appRoot 'mysql')" }

$elevated = Test-IsElevated
if ($modeSetting -eq 'service' -and -not $elevated) {
    throw 'DEPLOY_MODE=service 需要管理员权限：请右键 deploy.bat 选择“以管理员身份运行”，或将 deploy-config.ini 中 DEPLOY_MODE 改为 process。'
}
$effectiveMode = if ($modeSetting -eq 'auto') { if ($elevated) { 'service' } else { 'process' } } else { $modeSetting }
if ($modeSetting -eq 'auto' -and -not $elevated) {
    Write-Log '当前未以管理员身份运行：自动使用后台进程模式（无需管理员权限）。如需注册开机自启 Windows 服务并自动放行防火墙，请右键以管理员身份运行 deploy.bat。'
}

$runDir = Join-Path $appRoot 'run'
$pidFile = Join-Path $runDir 'api.pid'
if (-not (Test-Path -LiteralPath $runDir)) { New-Item -ItemType Directory -Path $runDir -Force | Out-Null }

# Stop existing application instance before reconfiguring (service or background process)
if (Get-ServiceState -Name $ServiceName) {
    try { Stop-WindowsService -Name $ServiceName -TimeoutSec 45 } catch { Write-Log "[警告] 停止旧应用服务失败：$($_.Exception.Message)" }
}
Stop-ProcessByPidFile -PidFile $pidFile -ProcessPattern 'RdCenter.Api*'

$backupDir = Join-Path $appRoot 'backups'
if (-not (Test-Path -LiteralPath $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }

if ($dbMode -eq 'embedded') {
    $db = Initialize-PortableEmbeddedMysql -AppRoot $appRoot -EffectiveMode $effectiveMode -MysqlPort $mysqlPort -DbName $dbName -DbUser $dbUser -RunDir $runDir -LogDir $logDir
} else {
    $db = Initialize-PortableExternalMysql -Vals $vals -ConfiguredMysqlExe $vals['MYSQL_EXE'] -DbHost $dbHost -DbPort $dbPort -DbName $dbName -DbUser $dbUser -DbPassword $dbPassword -RootUser $rootUser -RootPassword $rootPassword -BackupDir $backupDir
}

# Preserve existing JWT secret / upload directory on upgrade when possible
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$jwtSecret = ''
$existingUploadDir = ''
$existingBackupDir = ''
$bootstrapWasEnabled = $true
if ($existingConfigExists) {
    try {
        Copy-Item -LiteralPath $prodPath -Destination (Join-Path $backupDir ("appsettings.Production-before-upgrade-$stamp.json")) -Force
        $oldCfg = (Read-Utf8Text -Path $prodPath) | ConvertFrom-Json
        if ($oldCfg.Jwt -and $oldCfg.Jwt.Secret -and ([string]$oldCfg.Jwt.Secret).Length -ge 32) {
            $jwtSecret = [string]$oldCfg.Jwt.Secret
            Write-Log '检测到既有生产配置：保留原 JWT 密钥，避免已登录会话失效。'
        }
        if ($oldCfg.Attachments -and -not [string]::IsNullOrWhiteSpace([string]$oldCfg.Attachments.UploadDirectory)) {
            $existingUploadDir = [string]$oldCfg.Attachments.UploadDirectory
        }
        if ($oldCfg.Database -and -not [string]::IsNullOrWhiteSpace([string]$oldCfg.Database.BackupDirectory)) {
            $existingBackupDir = [string]$oldCfg.Database.BackupDirectory
        }
        if ($oldCfg.BootstrapAdmin -and ($oldCfg.BootstrapAdmin.PSObject.Properties.Name -contains 'Enabled')) {
            $bootstrapWasEnabled = [bool]$oldCfg.BootstrapAdmin.Enabled
        } else {
            $bootstrapWasEnabled = $false
        }
        Write-Log '已备份原 appsettings.Production.json。'
    } catch {
        Write-Log "[警告] 读取既有生产配置失败，将重新生成：$($_.Exception.Message)"
    }
}
if ([string]::IsNullOrWhiteSpace($jwtSecret)) { $jwtSecret = New-JwtSecret }
$uploadDir = if (-not [string]::IsNullOrWhiteSpace($existingUploadDir)) { $existingUploadDir } else { Join-Path $appRoot 'uploads' }
$backupDirFinal = if (-not [string]::IsNullOrWhiteSpace($existingBackupDir)) { $existingBackupDir } else { $backupDir }
if (-not (Test-Path -LiteralPath $uploadDir)) { New-Item -ItemType Directory -Path $uploadDir -Force | Out-Null }
if (-not (Test-Path -LiteralPath $backupDirFinal)) { New-Item -ItemType Directory -Path $backupDirFinal -Force | Out-Null }
$bootstrapEnabled = if (-not $existingConfigExists) { $true } else { $bootstrapWasEnabled }
$connString = "Server=$($db.DbHost);Port=$($db.DbPort);Database=$($db.DbName);User=$($db.DbUser);Password=$($db.DbPassword);MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;"
$production = [ordered]@{
    Urls = "http://${listenHost}:$listenPort"
    ConnectionStrings = [ordered]@{ Default = $connString }
    Jwt = [ordered]@{
        Issuer = 'RdCenter.TaskManagement'
        Audience = 'RdCenter.TaskManagement.Client'
        Secret = $jwtSecret
        ExpiresMinutes = 480
    }
    App = [ordered]@{ TimeZone = 'Asia/Shanghai' }
    Board = [ordered]@{
        BackgroundRefreshEnabled = $true
        RefreshIntervalSeconds = 60
        CompletedLookbackDays = 14
    }
    Cache = [ordered]@{ Provider = 'None'; ConnectionString = ''; TtlSeconds = 300; KeyPrefix = 'rdcenter:board:' }
    Attachments = [ordered]@{
        UploadDirectory = $uploadDir
        MaxFileSizeBytes = 20971520
        MaxPerEntity = 20
    }
    Database = [ordered]@{
        AutoMigrate = $true
        SeedDemoData = $false
        BackupBeforeMigrate = $true
        AllowMigrateWithoutBackup = $false
        BackupDirectory = $backupDirFinal
        MysqldumpPath = [string]$db.MysqldumpPath
        BackupRetention = 20
    }
    BootstrapAdmin = [ordered]@{
        Enabled = $bootstrapEnabled
        Username = $adminUser
        Name = $adminName
        Password = if ($bootstrapEnabled) { $adminPassword } else { '' }
        DepartmentName = '研发中心'
    }
    Cors = [ordered]@{ AllowedOrigins = @() }
    Logging = [ordered]@{
        LogLevel = [ordered]@{
            Default = 'Information'
            'Microsoft.AspNetCore' = 'Warning'
            'Microsoft.EntityFrameworkCore.Database.Command' = 'Warning'
        }
    }
    AllowedHosts = '*'
}
Write-Utf8NoBom -Path $prodPath -Content ($production | ConvertTo-Json -Depth 10)
Write-Utf8NoBom -Path $markerPath -Content $dbMode
Write-Log "已写入生产配置：$prodPath（Urls=http://${listenHost}:$listenPort，数据库模式=$dbMode）"

$exePath = Join-Path $appRoot 'RdCenter.Api.exe'
$localHostName = Get-LocalHostForHealth -ListenHost $listenHost
$healthUrl = "http://${localHostName}:${listenPort}/api/health"
$bindUrl = "http://${listenHost}:${listenPort}"

if ($SkipStart) {
    Write-Log '已按 -SkipStart 跳过应用启动步骤；可稍后运行 start-server.bat 启动服务。'
    exit 0
}

# Windows firewall (when running elevated, automatically allow inbound app port)
if ($elevated) {
    try {
        & netsh.exe advfirewall firewall delete rule name="RdCenter Task Management" | Out-Null
        & netsh.exe advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=$listenPort | Out-Null
        if ($LASTEXITCODE -eq 0) {
            Write-Log "已添加 Windows 防火墙入站规则：TCP $listenPort。"
        } else {
            Write-Log "[警告] 防火墙规则添加失败（netsh 退出码 $LASTEXITCODE），请手动放行 TCP $listenPort。"
        }
    } catch {
        Write-Log "[警告] 防火墙规则添加失败：$($_.Exception.Message)"
    }
} else {
    Write-Log "[提示] 当前未以管理员身份运行，未修改 Windows 防火墙。若局域网其他电脑打不开页面，请以管理员身份运行 deploy.bat，或以管理员身份执行："
    Write-Log "       netsh advfirewall firewall add rule name=`"RdCenter Task Management`" dir=in action=allow protocol=TCP localport=$listenPort"
}

function Disable-BootstrapAdminAfterStart {
    try {
        $json = (Read-Utf8Text -Path $prodPath) | ConvertFrom-Json
        if ($json.BootstrapAdmin -and $json.BootstrapAdmin.Enabled) {
            $json.BootstrapAdmin.Enabled = $false
            $json.BootstrapAdmin.Password = ''
            Write-Utf8NoBom -Path $prodPath -Content ($json | ConvertTo-Json -Depth 10)
            Write-Log '首次管理员已初始化，已关闭引导管理员配置并重启服务。'
            return $true
        }
    } catch {
        Write-Log "[警告] 关闭引导管理员配置失败：$($_.Exception.Message)"
    }
    return $false
}

if ($effectiveMode -eq 'service') {
    Write-Log "部署模式：Windows 服务（应用服务 $ServiceName，内置 MySQL 服务 $MysqlServiceName（如启用）），开机自动启动。"
    if (Get-ServiceState -Name $ServiceName) { Remove-WindowsService -Name $ServiceName }
} else {
    Write-Log '部署模式：后台进程模式（由 start-server.bat / stop-server.bat 管理）。'
}

Start-AppRuntime -AppRoot $appRoot -ExePath $exePath -ProdConfig $prodPath -RunDir $runDir -LogDir $logDir -PidFile $pidFile -BindUrl $bindUrl -HealthUrl $healthUrl -EffectiveMode $effectiveMode

if (Disable-BootstrapAdminAfterStart) {
    if ($effectiveMode -eq 'service') {
        try { Stop-WindowsService -Name $ServiceName -TimeoutSec 60 } catch { Write-Log "[警告] 重启前停止服务失败：$($_.Exception.Message)" }
    } else {
        Stop-ProcessByPidFile -PidFile $pidFile -ProcessPattern 'RdCenter.Api*'
        Start-Sleep -Milliseconds 500
    }
    Start-AppRuntime -AppRoot $appRoot -ExePath $exePath -ProdConfig $prodPath -RunDir $runDir -LogDir $logDir -PidFile $pidFile -BindUrl $bindUrl -HealthUrl $healthUrl -EffectiveMode $effectiveMode
}

$version = Get-HealthVersion -LocalHostName $localHostName -Port $listenPort
Write-Log '============================================================'
Write-Log '部署完成'
Write-Log "监听地址：$bindUrl（0.0.0.0 表示监听所有网卡，局域网内其他电脑可访问）"
$lanUrls = Get-LanUrls -ListenHost $listenHost -Port $listenPort
foreach ($u in $lanUrls) { Write-Log "访问地址：$u" }
if ($listenHost -eq '0.0.0.0' -or $listenHost -eq '*' -or $listenHost -eq '+') {
    Write-Log "本机访问：http://127.0.0.1:$listenPort"
}
if ($version) { Write-Log "系统版本：$version" }
if ($dbMode -eq 'embedded') {
    $mysqlModeText = if ($effectiveMode -eq 'service') { 'Windows 服务 RdCenterMySQL' } else { '后台进程' }
    Write-Log "内置 MySQL：$mysqlModeText，监听 127.0.0.1:$mysqlPort"
    Write-Log "MySQL 数据目录：$($db.DataDir)；root 密码文件：$($db.RootPwdFile)；配置文件：$($db.MyIni)"
} else {
    Write-Log "外部 MySQL：$($db.DbHost):$($db.DbPort)，数据库：$($db.DbName)"
}
if ($bootstrapEnabled) {
    Write-Log "首次管理员账号：$adminUser（姓名：$adminName）"
    Write-Log "首次管理员初始密码：$adminPassword"
    if ($adminGenerated) { Write-Log '（初始密码为自动生成，请立即登录并在「成员管理」中修改密码后妥善保存。）' }
    Write-Log '（仅当数据库中没有管理员时生效；如已有成员数据，原管理员账号和密码保持不变。）'
} else {
    Write-Log '检测到既有部署：管理员账号与密码保持不变。'
}
if ($backupFile) { Write-Log "数据库升级前备份：$backupFile" }
Write-Log "数据目录：$uploadDir（附件）、$backupDirFinal（备份）"
Write-Log '日常管理：start-server.bat 启动服务 / stop-server.bat 停止服务 / status-server.bat 查看状态'
if (-not $elevated) {
    Write-Log "提示：当前为普通权限后台进程模式；服务器重启后请运行 start-server.bat，或以管理员身份运行 deploy.bat 注册开机自启 Windows 服务。"
}
Write-Log '============================================================'
exit 0
