param(
    [Parameter(Mandatory = $true)][string]$ConfigPath
)

$ErrorActionPreference = 'Stop'

function Write-Log {
    param([string]$Message)
    $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Write-Host $line
    if ($script:LogFile) {
        try { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding UTF8 } catch { }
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
    throw 'mysql.exe was not found. Please install MySQL 8 and ensure mysql.exe is in PATH or the default installation folder.'
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Protect-ConfigFile {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        try {
            & icacls.exe $Path '/inheritance:r' '/grant:r' '*S-1-5-18:(R)' '*S-1-5-32-544:(F)' | Out-Null
        } catch {
            Write-Log ("WARN: could not tighten ACL for config: " + $_.Exception.Message)
        }
    }
}

function Read-ConfigText {
    param([string]$Path)
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $utf8 = New-Object System.Text.UTF8Encoding($false, $true)
    try {
        $text = $utf8.GetString($bytes)
    } catch {
        $cp = [System.Globalization.CultureInfo]::CurrentCulture.TextInfo.ANSICodePage
        $text = [System.Text.Encoding]::GetEncoding($cp).GetString($bytes)
    }
    return $text.TrimStart([char]0xFEFF)
}

$serviceName = 'RdCenterTaskManagement'
$script:LogFile = ''

try {
    if (-not (Test-Path -LiteralPath $ConfigPath)) { throw "Config file not found: $ConfigPath" }
    $cfg = Read-ConfigText -Path $ConfigPath | ConvertFrom-Json

    $appDir = [string]$cfg.InstallDir
    $port = [int]$cfg.Port
    $dbHost = [string]$cfg.DbHost
    $dbPort = [int]$cfg.DbPort
    $dbName = [string]$cfg.DbName
    $dbUser = [string]$cfg.DbUser
    $dbPassword = [string]$cfg.DbPassword
    $rootUser = [string]$cfg.DbRootUser
    $rootPassword = [string]$cfg.DbRootPassword
    $adminUser = [string]$cfg.AdminUsername
    $adminName = [string]$cfg.AdminName
    $adminPassword = [string]$cfg.AdminPassword

    $script:LogFile = Join-Path $appDir 'install.log'
    Write-Log "Starting environment setup for RdCenter Task Management (port $port, database $dbName on $dbHost`:$dbPort)"

    if (-not (Test-Path -LiteralPath $appDir)) { throw "Install directory not found: $appDir" }
    $exePath = Join-Path $appDir 'RdCenter.Api.exe'
    if (-not (Test-Path -LiteralPath $exePath)) { throw "Application executable not found: $exePath" }

    if ($dbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Database name may contain only letters, digits and underscore.' }
    if ($dbUser -notmatch '^[A-Za-z0-9_]+$') { throw 'Database user may contain only letters, digits and underscore.' }
    if ([string]::IsNullOrWhiteSpace($dbPassword) -or $dbPassword -match '[;''"\r\n]') { throw 'Database password is empty or contains unsupported characters (semicolon, quotes, newline).' }
    if ([string]::IsNullOrWhiteSpace($rootUser)) { throw 'MySQL administrator user is required.' }
    if ([string]::IsNullOrWhiteSpace($adminUser) -or $adminUser.Length -lt 3 -or $adminUser.Length -gt 32) { throw 'Administrator username must be 3-32 characters.' }
    if ([string]::IsNullOrWhiteSpace($adminName) -or $adminName.Length -gt 64) { throw 'Administrator display name is required (max 64 characters).' }
    if ([string]::IsNullOrEmpty($adminPassword) -or $adminPassword.Length -lt 8 -or $adminPassword.Length -gt 72) { throw 'Administrator password must be 8-72 characters.' }

    # 1) Locate MySQL client and initialize database / app account / trigger privilege
    $mysqlExe = Find-MysqlExe
    Write-Log "Using mysql client: $mysqlExe"
    $escapedPwd = $dbPassword.Replace("'", "''")
    $sql = @"
CREATE DATABASE IF NOT EXISTS ``$dbName`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$dbUser'@'%' IDENTIFIED BY '$escapedPwd';
CREATE USER IF NOT EXISTS '$dbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
ALTER USER '$dbUser'@'%' IDENTIFIED BY '$escapedPwd';
ALTER USER '$dbUser'@'localhost' IDENTIFIED BY '$escapedPwd';
GRANT ALL PRIVILEGES ON ``$dbName``.* TO '$dbUser'@'%';
GRANT ALL PRIVILEGES ON ``$dbName``.* TO '$dbUser'@'localhost';
SET GLOBAL log_bin_trust_function_creators = 1;
FLUSH PRIVILEGES;
"@
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $rootUser -Password $rootPassword -Sql $sql | Out-Null
    Write-Log "Database and application account initialized."

    # Verify application account can connect
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $dbHost -PortNumber $dbPort -UserName $dbUser -Password $dbPassword -Sql 'SELECT 1;' | Out-Null
    Write-Log "Application database account connectivity verified."

    # 2) Generate JWT secret (48 random bytes) and write appsettings.Production.json
    $jwtBytes = New-Object byte[] 48
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($jwtBytes)
    $rng.Dispose()
    $jwtSecret = [Convert]::ToBase64String($jwtBytes)

    $connString = "Server=$dbHost;Port=$dbPort;Database=$dbName;User=$dbUser;Password=$dbPassword;MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;"
    $production = [ordered]@{
        Urls = "http://0.0.0.0:$port"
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
        Database = [ordered]@{ AutoMigrate = $true; SeedDemoData = $false }
        BootstrapAdmin = [ordered]@{
            Enabled = $true
            Username = $adminUser
            Name = $adminName
            Password = $adminPassword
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
    $prodPath = Join-Path $appDir 'appsettings.Production.json'
    Write-Utf8NoBom -Path $prodPath -Content ($production | ConvertTo-Json -Depth 10)
    Protect-ConfigFile -Path $prodPath
    Write-Log "Wrote production configuration."

    # 3) (Re)create Windows service
    $existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($existing) {
        Write-Log "Existing service found; stopping and removing before re-creating..."
        try { Stop-Service -Name $serviceName -Force -ErrorAction SilentlyContinue } catch { }
        Start-Sleep -Seconds 2
        & sc.exe delete $serviceName | Out-Null
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (-not (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) { break }
        }
    }

    $binPath = '"' + $exePath + '"'
    New-Service -Name $serviceName -BinaryPathName $binPath -DisplayName 'RdCenter Task Management System' -StartupType Automatic | Out-Null
    & sc.exe description $serviceName 'RdCenter Beichen Management System - tasks, work logs, agile board, meetings and load management' | Out-Null
    & sc.exe failure $serviceName reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
    Write-Log "Windows service registered: $serviceName"

    # 4) Firewall rule (idempotent)
    try {
        & netsh.exe advfirewall firewall delete rule name="RdCenter Task Management" | Out-Null
        & netsh.exe advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=$port | Out-Null
        Write-Log "Firewall rule added for TCP port $port."
    } catch {
        Write-Log ("WARN: firewall rule was not configured: " + $_.Exception.Message)
    }

    # 5) Start service and wait for health
    Start-Service -Name $serviceName
    $healthUrl = "http://localhost:$port/api/health"
    $healthy = $false
    for ($i = 0; $i -lt 75; $i++) {
        Start-Sleep -Seconds 1
        try {
            $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 3
            if ($resp.StatusCode -eq 200 -and $resp.Content -match '"status":"ok"') {
                $healthy = $true
                break
            }
        } catch { }
    }
    if (-not $healthy) {
        $svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
        $status = if ($svc) { $svc.Status.ToString() } else { 'NotFound' }
        throw "Service did not become healthy at $healthUrl (service status: $status). Check MySQL connectivity and permissions."
    }
    Write-Log "Service is healthy at $healthUrl; initial admin account has been provisioned."

    # 6) Disable bootstrap admin after first successful start, then restart once
    $prod = Get-Content -LiteralPath $prodPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($prod.BootstrapAdmin -and $prod.BootstrapAdmin.Enabled) {
        $prod.BootstrapAdmin.Enabled = $false
        Write-Utf8NoBom -Path $prodPath -Content ($prod | ConvertTo-Json -Depth 10)
        Protect-ConfigFile -Path $prodPath
        Restart-Service -Name $serviceName -Force
        $healthy = $false
        for ($i = 0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 1
            try {
                $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 3
                if ($resp.StatusCode -eq 200) { $healthy = $true; break }
            } catch { }
        }
        if (-not $healthy) { throw "Service did not become healthy after restarting with bootstrap admin disabled." }
        Write-Log "Bootstrap admin disabled; service restarted and healthy."
    }

    Write-Log "SETUP_OK"
    exit 0
}
catch {
    Write-Log ("ERROR: " + $_.Exception.Message)
    exit 1
}
finally {
    if ($ConfigPath -and (Test-Path -LiteralPath $ConfigPath)) {
        try { Remove-Item -LiteralPath $ConfigPath -Force -ErrorAction SilentlyContinue } catch { }
    }
}
