param(
    [string]$ConfigPath = '',
    [string]$AppDir = '',
    [switch]$NonInteractive,
    [switch]$SkipStart
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'RdCenterTaskManagement'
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
    $psi.Arguments = "-h `"$HostName`" -P $PortNumber -u `"$UserName`" --default-character-set=utf8mb4"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables['MYSQL_PWD'] = $Password
    $proc = [System.Diagnostics.Process]::Start($psi)
    $proc.StandardInput.Write($Sql)
    $proc.StandardInput.Close()
    $stderrTask = $proc.StandardError.ReadToEndAsync()
    $stdout = $proc.StandardOutput.ReadToEnd()
    $stderr = $stderrTask.Result
    $proc.WaitForExit()
    if ($proc.ExitCode -ne 0) {
        throw "mysql command failed (exit code $($proc.ExitCode)): $stderr $stdout"
    }
    return $stdout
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
    throw '未找到 mysql.exe。请安装 MySQL 8 并确保 mysql.exe 在 PATH 或默认安装目录中，或在 deploy-config.ini 中设置 MYSQL_EXE。'
}

function Find-MysqldumpExe {
    param([string]$MysqlExe)
    if ($env:MYSQLDUMP_EXE -and (Test-Path -LiteralPath $env:MYSQLDUMP_EXE)) { return $env:MYSQLDUMP_EXE }
    $sibling = Join-Path (Split-Path -Parent $MysqlExe) 'mysqldump.exe'
    if (Test-Path -LiteralPath $sibling) { return $sibling }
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

function Stop-ProcessByPidFile {
    param([string]$PidFile)
    $proc = Get-ProcessFromPidFile -PidFile $PidFile
    if ($proc) {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 300
            if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) { break }
        }
    }
    if (Test-Path -LiteralPath $PidFile) {
        Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    }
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
    for ($i = 0; $i -lt 75; $i++) {
        Start-Sleep -Seconds 1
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
    throw "服务未能在 75 秒内通过健康检查（$HealthUrl）。请查看日志：$outLog / $errLog。$tail"
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    [System.IO.File]::WriteAllText($Path, $Content, (New-Object System.Text.UTF8Encoding($false)))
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
        throw "数据库 $DbName 已存在 $tableCount 张表，但未找到 mysqldump.exe。为保护既有数据已中止部署；请安装 MySQL 客户端工具或设置环境变量 MYSQLDUMP_EXE。"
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
        $proc.WaitForExit()
        $copyTask.Wait()
    } finally {
        $fs.Close()
    }
    $stderr = $errTask.Result
    if ($proc.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $temp) -or (Get-Item -LiteralPath $temp).Length -eq 0) {
        Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
        throw "升级前数据库备份失败（mysqldump 退出码 $($proc.ExitCode)：$stderr）。为保护数据库 $DbName 中的既有数据，部署已中止。"
    }
    Move-Item -LiteralPath $temp -Destination $file -Force
    $size = (Get-Item -LiteralPath $file).Length
    Write-Log "检测到已有数据库（$tableCount 张表），已自动备份到：$file（$size 字节），既有数据将保持保留。"
    return $file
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

if (-not $NonInteractive) {
    Write-Host ''
    Write-Host '================ 交互式部署配置（直接回车使用方括号内默认值）================'
    $hostInput = Read-Host "监听地址 LISTEN_HOST（0.0.0.0 表示监听所有网卡，局域网可访问）[$($vals['LISTEN_HOST'])]"
    if (-not [string]::IsNullOrWhiteSpace($hostInput)) { $vals['LISTEN_HOST'] = $hostInput.Trim(); $updates['LISTEN_HOST'] = $vals['LISTEN_HOST'] }
    $portInput = Read-Host "服务监听端口 LISTEN_PORT [$($vals['LISTEN_PORT'])]"
    if (-not [string]::IsNullOrWhiteSpace($portInput)) { $vals['LISTEN_PORT'] = $portInput.Trim(); $updates['LISTEN_PORT'] = $vals['LISTEN_PORT'] }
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
    if ($updates.Count -gt 0) {
        Update-IniFile -Path $ConfigPath -Values $updates -TemplatePath $templatePath
        Write-Log "已将本次配置保存到：$ConfigPath（含敏感信息，请妥善保管）。"
    }
    Write-Host '==========================================================================='
}

$listenHost = $vals['LISTEN_HOST'].Trim()
if ($listenHost -notmatch '^[A-Za-z0-9.\-]+$') { throw "LISTEN_HOST 配置无效：$listenHost（示例：0.0.0.0 或 192.168.1.10）" }
$listenPort = 0
if (-not [int]::TryParse($vals['LISTEN_PORT'], [ref]$listenPort) -or $listenPort -lt 1 -or $listenPort -gt 65535) {
    throw "LISTEN_PORT 配置无效：$($vals['LISTEN_PORT'])（应为 1-65535 的整数）"
}
$dbHost = $vals['DB_HOST'].Trim()
if ([string]::IsNullOrWhiteSpace($dbHost)) { throw 'DB_HOST 不能为空。' }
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
if ([string]::IsNullOrWhiteSpace($dbPassword)) {
    throw 'DB_PASSWORD 为空：请在 deploy-config.ini 中填写 MySQL 应用账号密码，或不带 --silent 以交互方式运行 deploy.bat。'
}
if ($dbPassword -match ';|\x27|"|[\r\n]') { throw 'DB_PASSWORD 不能包含分号、单引号、双引号或换行。' }
if ([string]::IsNullOrWhiteSpace($rootUser)) { throw 'DB_ROOT_USER 不能为空。' }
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
Write-Log "目标监听地址：http://${listenHost}:${listenPort}；数据库：$dbName @ $dbHost`:$dbPort；部署模式设置：$modeSetting"

$elevated = Test-IsElevated
if ($modeSetting -eq 'service' -and -not $elevated) {
    throw 'DEPLOY_MODE=service 需要管理员权限：请右键 deploy.bat 选择“以管理员身份运行”，或将 deploy-config.ini 中 DEPLOY_MODE 改为 process。'
}
$effectiveMode = if ($modeSetting -eq 'auto') { if ($elevated) { 'service' } else { 'process' } } else { $modeSetting }
if ($modeSetting -eq 'auto' -and -not $elevated) {
    Write-Log '当前未以管理员身份运行：自动使用后台进程模式（无需管理员权限）。如需注册开机自启 Windows 服务并自动放行防火墙，请右键以管理员身份运行 deploy.bat。'
}

$mysqlExe = Find-MysqlExe -Configured $vals['MYSQL_EXE']
Write-Log "使用 MySQL 客户端：$mysqlExe"

# 1) 验证 MySQL 管理员连接（交互模式下可重试输入 root 密码）
$rootOk = $false
$maxAttempts = if ($NonInteractive) { 1 } else { 3 }
for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    try {
        Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $rootUser -Password $rootPassword -Sql 'SELECT 1;' | Out-Null
        $rootOk = $true
        break
    } catch {
        $lastErr = $_.Exception.Message
        if ($NonInteractive -or $attempt -ge $maxAttempts) { break }
        Write-Host "[警告] 无法使用管理员账号 $rootUser 连接 MySQL（$dbHost`:$dbPort）：$lastErr"
        $rootPassword = Read-SecretPlain "请重新输入 MySQL 管理员账号 $rootUser 的密码（未设置密码直接回车）"
        $vals['DB_ROOT_PASSWORD'] = $rootPassword
        Update-IniFile -Path $ConfigPath -Values @{ DB_ROOT_PASSWORD = $rootPassword } -TemplatePath $templatePath
    }
}
if (-not $rootOk) {
    throw "无法连接 MySQL 管理员账号（$rootUser @ $dbHost`:$dbPort）：$lastErr"
}

# 2) 升级前备份（已有表时强制备份，失败即中止）
$backupDir = Join-Path $appRoot 'backups'
if (-not (Test-Path -LiteralPath $backupDir)) { New-Item -ItemType Directory -Path $backupDir -Force | Out-Null }
$backupFile = Backup-ExistingDatabase -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -RootUser $rootUser -RootPassword $rootPassword -DbName $dbName -BackupDir $backupDir

# 3) 创建数据库、应用账号并授权
$escapedPwd = $dbPassword.Replace("'", "''")
$initSql = @"
CREATE DATABASE IF NOT EXISTS ``$dbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$dbUser'@'%' IDENTIFIED BY '$escapedPwd';
CREATE USER IF NOT EXISTS '$dbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
ALTER USER '$dbUser'@'%' IDENTIFIED BY '$escapedPwd';
ALTER USER '$dbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
GRANT ALL PRIVILEGES ON ``$dbName``.* TO '$dbUser'@'%';
GRANT ALL PRIVILEGES ON ``$dbName``.* TO '$dbUser'@'localhost';
FLUSH PRIVILEGES;
"@
Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $rootUser -Password $rootPassword -Sql $initSql | Out-Null
Write-Log '数据库与应用账号已初始化/更新（仅增量授权，不会删除数据库或表）。'
try {
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $rootUser -Password $rootPassword -Sql 'SET GLOBAL log_bin_trust_function_creators = 1;' | Out-Null
    Write-Log '已启用 log_bin_trust_function_creators（工时触发器需要）。'
} catch {
    Write-Log "[警告] 未能设置 log_bin_trust_function_creators（可能缺少权限）：$($_.Exception.Message)"
    Write-Log '       若后续迁移创建工时触发器失败，请在 MySQL 中执行：SET GLOBAL log_bin_trust_function_creators = 1;'
}
Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $dbUser -Password $dbPassword -Sql 'SELECT 1;' | Out-Null
Write-Log '应用数据库账号连接验证通过。'

# 4) 生成/更新 appsettings.Production.json（保留既有 JWT 密钥与附件目录）
$prodPath = Join-Path $appRoot 'appsettings.Production.json'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$jwtSecret = ''
$existingUploadDir = ''
$existingBackupDir = ''
$bootstrapWasEnabled = $true
$existingConfigExists = Test-Path -LiteralPath $prodPath
if ($existingConfigExists) {
    try {
        Copy-Item -LiteralPath $prodPath -Destination (Join-Path $backupDir ("appsettings.Production-before-upgrade-$stamp.json")) -Force
        $oldText = [System.IO.File]::ReadAllText($prodPath, (New-Object System.Text.UTF8Encoding($false, $true)))
        $oldText = $oldText.TrimStart([char]0xFEFF)
        $oldCfg = $oldText | ConvertFrom-Json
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
$connString = "Server=$dbHost;Port=$dbPort;Database=$dbName;User=$dbUser;Password=$dbPassword;MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;"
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
if ($effectiveMode -eq 'service') {
    try {
        & icacls.exe $prodPath '/inheritance:r' '/grant:r' '*S-1-5-18:(R)' '*S-1-5-32-544:(F)' | Out-Null
    } catch { }
}
Write-Log "已写入生产配置：$prodPath（Urls=http://${listenHost}:$listenPort）"

$exePath = Join-Path $appRoot 'RdCenter.Api.exe'
$runDir = Join-Path $appRoot 'run'
$pidFile = Join-Path $runDir 'api.pid'
$localHostName = Get-LocalHostForHealth -ListenHost $listenHost
$healthUrl = "http://${localHostName}:${listenPort}/api/health"
$bindUrl = "http://${listenHost}:${listenPort}"

if ($SkipStart) {
    Write-Log '已按 -SkipStart 跳过启动步骤；可稍后运行 start-server.bat 启动服务。'
    exit 0
}

# 5) Windows 防火墙（有管理员权限时自动放行入站端口）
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
        $json = Get-Content -LiteralPath $prodPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($json.BootstrapAdmin -and $json.BootstrapAdmin.Enabled) {
            $json.BootstrapAdmin.Enabled = $false
            $json.BootstrapAdmin.Password = ''
            Write-Utf8NoBom -Path $prodPath -Content ($json | ConvertTo-Json -Depth 10)
            if ($effectiveMode -eq 'service') {
                try {
                    & icacls.exe $prodPath '/inheritance:r' '/grant:r' '*S-1-5-18:(R)' '*S-1-5-32-544:(F)' | Out-Null
                } catch { }
            }
            Write-Log '首次管理员已初始化，已关闭引导管理员配置并重启服务。'
            return $true
        }
    } catch {
        Write-Log "[警告] 关闭引导管理员配置失败：$($_.Exception.Message)"
    }
    return $false
}

function Wait-HealthReady {
    for ($i = 0; $i -lt 75; $i++) {
        Start-Sleep -Seconds 1
        if (Test-Health -Url $healthUrl) { return $true }
    }
    return $false
}

if ($effectiveMode -eq 'service') {
    Write-Log "部署模式：Windows 服务（$ServiceName），开机自动启动。"
    $existingSvc = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
    if ($existingSvc) {
        Write-Log "检测到已有服务 $ServiceName，正在停止并重建..."
        try { Stop-Service -Name $ServiceName -Force -ErrorAction SilentlyContinue } catch { }
        Start-Sleep -Seconds 2
        & sc.exe delete $ServiceName | Out-Null
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (-not (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue)) { break }
        }
    }
    $binPath = '"' + $exePath + '"'
    New-Service -Name $ServiceName -BinaryPathName $binPath -DisplayName 'RdCenter Task Management System' -StartupType Automatic | Out-Null
    & sc.exe description $ServiceName 'RdCenter Beichen Management System - tasks, work logs, agile board, meetings and load management' | Out-Null
    & sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
    Start-Service -Name $ServiceName
    if (-not (Wait-HealthReady)) {
        throw "Windows 服务未能通过健康检查（$healthUrl）。请查看日志目录 $logDir 与 Windows 事件查看器。"
    }
    if (Disable-BootstrapAdminAfterStart) {
        Restart-Service -Name $ServiceName -Force
        if (-not (Wait-HealthReady)) { throw "关闭引导管理员后服务未能通过健康检查（$healthUrl）。" }
    }
} else {
    Write-Log '部署模式：后台进程模式（由 start-server.bat / stop-server.bat 管理）。'
    Stop-ProcessByPidFile -PidFile $pidFile
    Start-AppProcess -AppRoot $appRoot -ExePath $exePath -ProdConfig $prodPath -RunDir $runDir -LogDir $logDir -PidFile $pidFile -BindUrl $bindUrl -HealthUrl $healthUrl
    if (Disable-BootstrapAdminAfterStart) {
        Stop-ProcessByPidFile -PidFile $pidFile
        Start-Sleep -Milliseconds 500
        Start-AppProcess -AppRoot $appRoot -ExePath $exePath -ProdConfig $prodPath -RunDir $runDir -LogDir $logDir -PidFile $pidFile -BindUrl $bindUrl -HealthUrl $healthUrl
    }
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
