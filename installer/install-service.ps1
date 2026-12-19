param(
    [Parameter(Mandatory = $true)][string]$ConfigPath
)

$ErrorActionPreference = 'Stop'
$ServiceName = 'RdCenterTaskManagement'
$MysqlServiceName = 'RdCenterMySQL'
$script:LogFile = ''
$script:ProgramDataRoot = ''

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
            throw "mysql command timed out after 30 seconds."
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
    param([int]$Length = 16)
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

function Write-Utf8NoBom {
    param([string]$Path, [string]$Content)
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Read-Utf8Text {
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

function Protect-File {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        try {
            & icacls.exe $Path '/inheritance:r' '/grant:r' '*S-1-5-18:(F)' '*S-1-5-32-544:(F)' | Out-Null
        } catch {
            Write-Log ("WARN: could not tighten ACL for file: " + $_.Exception.Message)
        }
    }
}

function Protect-Directory {
    param([string]$Path)
    if (Test-Path -LiteralPath $Path) {
        try {
            & icacls.exe $Path '/inheritance:r' '/grant:r' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
        } catch {
            Write-Log ("WARN: could not tighten ACL for directory: " + $_.Exception.Message)
        }
    }
}

function Get-ProgramDataRoot {
    $base = $env:ProgramData
    if ([string]::IsNullOrWhiteSpace($base)) { $base = 'C:\ProgramData' }
    $dir = Join-Path $base 'RdCenterTaskManagement'
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    return $dir
}

function Get-BackupDirectory {
    $dir = Join-Path $script:ProgramDataRoot 'backups'
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Protect-Directory -Path $dir
    return $dir
}

function Get-UploadDirectory {
    param([string]$ExistingPath = '')
    $dir = $ExistingPath
    if ([string]::IsNullOrWhiteSpace($dir)) {
        $dir = Join-Path $script:ProgramDataRoot 'uploads'
    }
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Protect-Directory -Path $dir
    return $dir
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
    if (-not $state) { throw "Windows service '$Name' was not found." }
    if ($state -eq 'Running') { return }
    Write-Log "Starting Windows service $Name..."
    & sc.exe start $Name | Out-Null
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $state = Get-ServiceState -Name $Name
        if ($state -eq 'Running') {
            Write-Log "Windows service $Name is running."
            return
        }
    }
    throw "Windows service '$Name' did not reach Running state within $TimeoutSec seconds (current state: $state)."
}

function Stop-WindowsService {
    param([string]$Name, [int]$TimeoutSec = 60)
    $state = Get-ServiceState -Name $Name
    if (-not $state -or $state -eq 'Stopped') { return }
    Write-Log "Stopping Windows service $Name..."
    & sc.exe stop $Name | Out-Null
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $state = Get-ServiceState -Name $Name
        if (-not $state -or $state -eq 'Stopped') {
            Write-Log "Windows service $Name is stopped."
            return
        }
    }
    throw "Windows service '$Name' did not stop within $TimeoutSec seconds (current state: $state)."
}

function Remove-WindowsService {
    param([string]$Name)
    $state = Get-ServiceState -Name $Name
    if (-not $state) { return }
    try { Stop-WindowsService -Name $Name -TimeoutSec 30 } catch {
        Write-Log ("WARN: could not stop service ${Name}: " + $_.Exception.Message)
    }
    & sc.exe delete $Name | Out-Null
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (-not (Get-Service -Name $Name -ErrorAction SilentlyContinue)) {
            Write-Log "Existing Windows service $Name removed."
            return
        }
    }
    Write-Log "WARN: service $Name still present after delete request."
}

function New-WindowsService {
    param([string]$Name, [string]$DisplayName, [string]$BinPath, [string]$Description)
    New-Service -Name $Name -BinaryPathName $BinPath -DisplayName $DisplayName -StartupType Automatic | Out-Null
    & sc.exe description $Name $Description | Out-Null
    & sc.exe failure $Name reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
    Write-Log "Windows service registered: $Name"
}

function Backup-ExistingDatabase {
    param(
        [string]$MysqlExe,
        [string]$HostName,
        [int]$PortNumber,
        [string]$RootUser,
        [string]$RootPassword,
        [string]$DbName
    )
    $safeName = ($DbName -replace '[^A-Za-z0-9_]', '_')
    $countSql = "SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema = '$safeName' AND table_type = 'BASE TABLE';"
    $countOut = Invoke-Mysql -MysqlExe $MysqlExe -HostName $HostName -PortNumber $PortNumber -UserName $RootUser -Password $RootPassword -Sql $countSql
    $match = [regex]::Match($countOut, '(?m)^\s*(\d+)\s*$')
    $tableCount = if ($match.Success) { [int]$match.Groups[1].Value } else { 0 }
    if ($tableCount -le 0) {
        Write-Log "No existing tables found in database '$DbName'; fresh database (no pre-upgrade backup needed)."
        return ''
    }
    $dumpExe = Find-MysqldumpExe -MysqlExe $MysqlExe
    if (-not $dumpExe) {
        throw "Existing database '$DbName' has $tableCount tables but mysqldump.exe was not found. Aborting to protect existing data; set MYSQLDUMP_EXE or install MySQL client tools."
    }
    $backupDir = Get-BackupDirectory
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $file = Join-Path $backupDir ("$safeName-before-upgrade-$stamp.sql")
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
            throw "mysqldump timed out after 120 seconds."
        }
        $copyTask.Wait(10000) | Out-Null
        $stderr = $errTask.Result
    } finally {
        $fs.Close()
    }
    if ($proc.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $temp) -or (Get-Item -LiteralPath $temp).Length -eq 0) {
        Remove-Item -LiteralPath $temp -Force -ErrorAction SilentlyContinue
        throw "Pre-upgrade backup failed (mysqldump exit code $($proc.ExitCode): $stderr). Aborting installation to protect existing data in database '$DbName'."
    }
    Move-Item -LiteralPath $temp -Destination $file -Force
    $size = (Get-Item -LiteralPath $file).Length
    Write-Log "Existing database detected ($tableCount tables). Pre-upgrade backup saved: $file ($size bytes). Existing data will be preserved."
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
    param([string]$MysqldExe, [string]$MyIni, [string]$DataDir)
    $initOut = Join-Path $script:ProgramDataRoot 'mysql-init.out.log'
    $initErr = Join-Path $script:ProgramDataRoot 'mysql-init.err.log'
    Remove-Item -LiteralPath $initOut, $initErr -Force -ErrorAction SilentlyContinue
    Write-Log 'Initializing embedded MySQL data directory (first install, may take 10-30 seconds)...'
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
        throw "Embedded MySQL initialization timed out after 180 seconds."
    }
    $initStdout = $outTask.Result
    $initStderr = $errTask.Result
    try { Write-Utf8NoBom -Path $initOut -Content $initStdout } catch { }
    try { Write-Utf8NoBom -Path $initErr -Content $initStderr } catch { }
    if ($proc.ExitCode -ne 0) {
        $tail = ''
        $errorLog = Join-Path $DataDir 'mysql-error.log'
        if (Test-Path -LiteralPath $errorLog) { $tail = (Get-Content -LiteralPath $errorLog -Tail 8 -ErrorAction SilentlyContinue) -join ' | ' }
        throw "Embedded MySQL initialization failed (exit code $($proc.ExitCode)): $tail"
    }
    Write-Log 'Embedded MySQL data directory initialized.'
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
    throw "MySQL at 127.0.0.1:$PortNumber did not become ready within $TimeoutSec seconds: $lastErr"
}

function Initialize-EmbeddedMysql {
    param([string]$AppDir, [int]$MysqlPort, [string]$DbName, [string]$DbUser, [string]$DbPassword)
    $runtimeDir = Join-Path $AppDir 'mysql'
    $mysqldExe = Join-Path $runtimeDir 'bin\mysqld.exe'
    $mysqlExe = Join-Path $runtimeDir 'bin\mysql.exe'
    $mysqldumpExe = Join-Path $runtimeDir 'bin\mysqldump.exe'
    foreach ($f in @($mysqldExe, $mysqlExe, $mysqldumpExe)) {
        if (-not (Test-Path -LiteralPath $f)) {
            throw "Bundled MySQL runtime is missing: $f. Please use the complete installer package."
        }
    }
    $dataDir = Join-Path $script:ProgramDataRoot 'mysql-data'
    $myIni = Join-Path $script:ProgramDataRoot 'mysql-my.ini'
    $rootPwdFile = Join-Path $script:ProgramDataRoot 'mysql-root-password.txt'
    $errorLog = Join-Path $dataDir 'mysql-error.log'

    $fresh = -not (Test-MysqlInitialized -DataDir $dataDir)
    if ($fresh) {
        if (Test-Path -LiteralPath $dataDir) {
            Write-Log 'No initialized MySQL data found; clearing incomplete data directory for first-time initialization.'
            Remove-Item -LiteralPath $dataDir -Recurse -Force
        }
        New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
        Protect-Directory -Path $dataDir
    } else {
        Write-Log "Existing embedded MySQL data directory detected: $dataDir (data will be preserved)."
    }
    Write-MysqlIni -Path $myIni -RuntimeDir $runtimeDir -DataDir $dataDir -Port $MysqlPort

    if ($fresh) {
        Initialize-EmbeddedDataDirectory -MysqldExe $mysqldExe -MyIni $myIni -DataDir $dataDir
    }

    # Recreate bundled MySQL Windows service pointing at the installed runtime and my.ini
    Remove-WindowsService -Name $MysqlServiceName
    $binPath = '"' + $mysqldExe + '" --defaults-file="' + $myIni + '"'
    New-WindowsService -Name $MysqlServiceName -DisplayName 'RdCenter MySQL 8.0 (Task Management)' -BinPath $binPath -Description 'Embedded MySQL 8.0 server for RdCenter Task Management'
    Start-WindowsService -Name $MysqlServiceName -TimeoutSec 90

    $rootPwd = ''
    $recoverRoot = $false
    if ($fresh) {
        $rootPwd = New-RandomPassword -Length 18
        $currentRootPwd = ''
    } elseif (Test-Path -LiteralPath $rootPwdFile) {
        $rootPwd = (Read-Utf8Text -Path $rootPwdFile).Trim()
        if ([string]::IsNullOrEmpty($rootPwd)) { throw "Embedded MySQL root password file is empty: $rootPwdFile" }
        $currentRootPwd = $rootPwd
    } else {
        Write-Log "WARN: initialized embedded MySQL data found but root password file is missing; trying empty-password recovery..."
        $recoverRoot = $true
        $rootPwd = New-RandomPassword -Length 18
        $currentRootPwd = ''
    }

    try {
        Wait-MysqlReady -MysqlExe $mysqlExe -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -TimeoutSec 60 | Out-Null
    } catch {
        if ($recoverRoot) { throw "Embedded MySQL root password file is missing ($rootPwdFile) and empty-password recovery failed: $($_.Exception.Message)" }
        throw
    }
    Write-Log "Embedded MySQL is ready on 127.0.0.1:$MysqlPort."

    if ($fresh -or $recoverRoot) {
        $escapedRoot = $rootPwd.Replace("'", "''")
        $sql = "ALTER USER 'root'@'localhost' IDENTIFIED BY '$escapedRoot'; FLUSH PRIVILEGES;"
        Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password '' -Sql $sql | Out-Null
        Write-Utf8NoBom -Path $rootPwdFile -Content $rootPwd
        Protect-File -Path $rootPwdFile
        Write-Log "Embedded MySQL root account secured; root password saved to: $rootPwdFile"
        $currentRootPwd = $rootPwd
    }

    # Upgrade safety: backup existing application database before any account/schema change
    $backupFile = Backup-ExistingDatabase -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -RootUser 'root' -RootPassword $currentRootPwd -DbName $DbName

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
    Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -Sql $sql | Out-Null
    try {
        Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName 'root' -Password $currentRootPwd -Sql 'SET GLOBAL log_bin_trust_function_creators = 1;' | Out-Null
    } catch {
        Write-Log ("WARN: could not set log_bin_trust_function_creators: " + $_.Exception.Message)
    }
    Invoke-Mysql -MysqlExe $mysqlExe -HostName '127.0.0.1' -PortNumber $MysqlPort -UserName $DbUser -Password $DbPassword -Sql 'SELECT 1;' | Out-Null
    Write-Log 'Embedded MySQL database and application account are ready.'

    return @{
        DbHost = '127.0.0.1'
        DbPort = $MysqlPort
        DbName = $DbName
        DbUser = $DbUser
        DbPassword = $DbPassword
        RootUser = 'root'
        RootPassword = $currentRootPwd
        MysqldumpPath = $mysqldumpExe
        BackupFile = $backupFile
        DataDir = $dataDir
        MyIni = $myIni
    }
}

function Initialize-ExternalMysql {
    param([string]$DbHost, [int]$DbPort, [string]$DbName, [string]$DbUser, [string]$DbPassword, [string]$RootUser, [string]$RootPassword)
    $mysqlExe = Find-MysqlExe
    Write-Log "Using external mysql client: $mysqlExe"
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $RootUser -Password $RootPassword -Sql 'SELECT 1;' | Out-Null
    $backupFile = Backup-ExistingDatabase -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -RootUser $RootUser -RootPassword $RootPassword -DbName $DbName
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
    Write-Log 'Database and application account initialized (external MySQL).'
    try {
        Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $RootUser -Password $RootPassword -Sql 'SET GLOBAL log_bin_trust_function_creators = 1;' | Out-Null
    } catch {
        Write-Log ("WARN: could not set log_bin_trust_function_creators: " + $_.Exception.Message)
    }
    Invoke-Mysql -MysqlExe $mysqlExe -HostName $DbHost -PortNumber $DbPort -UserName $DbUser -Password $DbPassword -Sql 'SELECT 1;' | Out-Null
    Write-Log 'Application database account connectivity verified.'
    $dumpExe = Find-MysqldumpExe -MysqlExe $mysqlExe
    return @{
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
    }
}

$startedAt = Get-Date
try {
    if (-not (Test-Path -LiteralPath $ConfigPath)) { throw "Config file not found: $ConfigPath" }
    $cfg = (Read-Utf8Text -Path $ConfigPath) | ConvertFrom-Json

    $appDir = [string]$cfg.InstallDir
    $port = [int]$cfg.Port
    $listenHost = '0.0.0.0'
    if ($cfg.PSObject.Properties.Name -contains 'ListenHost' -and -not [string]::IsNullOrWhiteSpace([string]$cfg.ListenHost)) {
        $listenHost = ([string]$cfg.ListenHost).Trim()
    }
    $dbMode = 'embedded'
    if ($cfg.PSObject.Properties.Name -contains 'DbMode' -and -not [string]::IsNullOrWhiteSpace([string]$cfg.DbMode)) {
        $dbMode = ([string]$cfg.DbMode).Trim().ToLowerInvariant()
    }
    $mysqlPort = 3307
    if ($cfg.PSObject.Properties.Name -contains 'MysqlPort' -and $cfg.MysqlPort) {
        $mysqlPort = [int]$cfg.MysqlPort
    }
    $dbHost = [string]$cfg.DbHost
    $dbPort = [int]$cfg.DbPort
    $dbName = ([string]$cfg.DbName).Trim()
    $dbUser = ([string]$cfg.DbUser).Trim()
    $dbPassword = [string]$cfg.DbPassword
    $rootUser = ([string]$cfg.DbRootUser).Trim()
    $rootPassword = [string]$cfg.DbRootPassword
    $adminUser = ([string]$cfg.AdminUsername).Trim()
    $adminName = ([string]$cfg.AdminName).Trim()
    $adminPassword = [string]$cfg.AdminPassword

    $script:LogFile = Join-Path $appDir 'install.log'
    Write-Log "Starting environment setup for RdCenter Task Management (version 1.6.0, mode=$dbMode, listen ${listenHost}:$port)"
    Write-Log "Config: appDir=$appDir; port=$port; listenHost=$listenHost; dbMode=$dbMode; mysqlPort=$mysqlPort; dbName=$dbName; dbUser=$dbUser"

    if (-not (Test-Path -LiteralPath $appDir)) { throw "Install directory not found: $appDir" }
    $exePath = Join-Path $appDir 'RdCenter.Api.exe'
    if (-not (Test-Path -LiteralPath $exePath)) { throw "Application executable not found: $exePath" }

    if ($listenHost -notmatch '^[A-Za-z0-9.\-]+$') { throw 'Listen host may contain only letters, digits, dots and hyphens (for example 0.0.0.0).' }
    if ($port -lt 1 -or $port -gt 65535) { throw 'Application port must be an integer between 1 and 65535.' }
    if ($dbMode -notin @('embedded', 'external')) { throw "Unsupported database mode: $dbMode (expected embedded or external)." }
    if ($dbMode -eq 'embedded' -and ($mysqlPort -lt 1 -or $mysqlPort -gt 65535)) { throw 'Embedded MySQL port must be an integer between 1 and 65535.' }
    if ($dbName -notmatch '^[A-Za-z0-9_]+$') { throw 'Database name may contain only letters, digits and underscore.' }
    if ($dbUser -notmatch '^[A-Za-z0-9_]+$') { throw 'Database user may contain only letters, digits and underscore.' }
    if ($dbMode -eq 'embedded' -and [string]::IsNullOrWhiteSpace($dbPassword)) {
        $dbPassword = New-RandomPassword -Length 20
    }
    if ([string]::IsNullOrWhiteSpace($dbPassword) -or $dbPassword -match '[;''"\r\n]') { throw 'Database password is empty or contains unsupported characters (semicolon, quotes, newline).' }
    if ($dbMode -eq 'external') {
        if ([string]::IsNullOrWhiteSpace($dbHost)) { throw 'MySQL host is required for external database mode.' }
        if ($dbPort -lt 1 -or $dbPort -gt 65535) { throw 'MySQL port must be an integer between 1 and 65535.' }
        if ([string]::IsNullOrWhiteSpace($rootUser)) { throw 'MySQL administrator user is required.' }
    }
    if ([string]::IsNullOrWhiteSpace($adminUser) -or $adminUser.Length -lt 3 -or $adminUser.Length -gt 32) { throw 'Administrator username must be 3-32 characters.' }
    if ([string]::IsNullOrWhiteSpace($adminName) -or $adminName.Length -gt 64) { throw 'Administrator display name is required (max 64 characters).' }
    if ([string]::IsNullOrEmpty($adminPassword) -or $adminPassword.Length -lt 8 -or $adminPassword.Length -gt 72) { throw 'Administrator password must be 8-72 characters.' }

    # Guard database mode switch on existing deployments to avoid pointing at an empty database
    $markerPath = Join-Path $appDir 'deployment-mode.txt'
    $prodPath = Join-Path $appDir 'appsettings.Production.json'
    if (Test-Path -LiteralPath $prodPath) {
        $existingMode = 'external'
        if (Test-Path -LiteralPath $markerPath) {
            $existingMode = (Read-Utf8Text -Path $markerPath).Trim().ToLowerInvariant()
            if ($existingMode -notin @('embedded', 'external')) { $existingMode = 'external' }
        }
        if ($existingMode -ne $dbMode) {
            throw "Existing installation uses '$existingMode' MySQL mode (appsettings.Production.json found). To preserve existing data during upgrade, choose the same database mode. If you intentionally switch modes, migrate the database manually and remove appsettings.Production.json / deployment-mode.txt first."
        }
        Write-Log "Existing installation detected with database mode '$existingMode' (data will be preserved)."
    }

    $script:ProgramDataRoot = Get-ProgramDataRoot

    if ($dbMode -eq 'embedded') {
        $db = Initialize-EmbeddedMysql -AppDir $appDir -MysqlPort $mysqlPort -DbName $dbName -DbUser $dbUser -DbPassword $dbPassword
    } else {
        $db = Initialize-ExternalMysql -DbHost $dbHost -DbPort $dbPort -DbName $dbName -DbUser $dbUser -DbPassword $dbPassword -RootUser $rootUser -RootPassword $rootPassword
    }

    # Preserve existing JWT secret / upload directory on upgrade when possible
    $jwtSecret = ''
    $existingUploadDir = ''
    if (Test-Path -LiteralPath $prodPath) {
        try {
            $cfgBackupDir = Get-BackupDirectory
            Copy-Item -LiteralPath $prodPath -Destination (Join-Path $cfgBackupDir ("appsettings.Production-before-upgrade-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + ".json")) -Force
            $oldConfig = (Read-Utf8Text -Path $prodPath) | ConvertFrom-Json
            if ($oldConfig.Jwt -and $oldConfig.Jwt.Secret -and ([string]$oldConfig.Jwt.Secret).Length -ge 32) {
                $jwtSecret = [string]$oldConfig.Jwt.Secret
                Write-Log 'Existing production configuration found; preserving JWT secret so signed-in sessions remain valid.'
            }
            if ($oldConfig.Attachments -and $oldConfig.Attachments.UploadDirectory -and -not [string]::IsNullOrWhiteSpace([string]$oldConfig.Attachments.UploadDirectory)) {
                $existingUploadDir = [string]$oldConfig.Attachments.UploadDirectory
                Write-Log 'Existing attachment upload directory found; preserving it so uploaded files remain available.'
            }
        } catch {
            Write-Log ("WARN: could not read existing production configuration: " + $_.Exception.Message)
        }
    }
    if ([string]::IsNullOrWhiteSpace($jwtSecret)) {
        $jwtSecret = New-JwtSecret
    }

    $backupDir = Get-BackupDirectory
    $uploadDir = Get-UploadDirectory -ExistingPath $existingUploadDir
    $connString = "Server=$($db.DbHost);Port=$($db.DbPort);Database=$($db.DbName);User=$($db.DbUser);Password=$($db.DbPassword);MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;"
    $production = [ordered]@{
        Urls = "http://${listenHost}:$port"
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
            BackupDirectory = $backupDir
            MysqldumpPath = [string]$db.MysqldumpPath
            BackupRetention = 20
        }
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
    Write-Utf8NoBom -Path $prodPath -Content ($production | ConvertTo-Json -Depth 10)
    Protect-File -Path $prodPath
    Write-Utf8NoBom -Path $markerPath -Content $dbMode
    Write-Log "Production configuration written (Urls=http://${listenHost}:$port, database mode=$dbMode)."

    # (Re)create application Windows service
    Remove-WindowsService -Name $ServiceName
    $binPath = '"' + $exePath + '"'
    New-WindowsService -Name $ServiceName -DisplayName 'RdCenter Task Management System' -BinPath $binPath -Description 'RdCenter Beichen Management System - tasks, work logs, agile board, meetings and load management'

    # Firewall rule (idempotent)
    try {
        & netsh.exe advfirewall firewall delete rule name="RdCenter Task Management" | Out-Null
        & netsh.exe advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=$port | Out-Null
        Write-Log "Firewall rule added for TCP port $port."
    } catch {
        Write-Log ("WARN: firewall rule was not configured: " + $_.Exception.Message)
    }

    Start-WindowsService -Name $ServiceName -TimeoutSec 90
    $healthHost = if ($listenHost -eq '0.0.0.0' -or $listenHost -eq '*' -or $listenHost -eq '+' -or $listenHost -eq 'localhost') { '127.0.0.1' } else { $listenHost }
    $healthUrl = "http://${healthHost}:$port/api/health"
    $healthy = $false
    for ($i = 0; $i -lt 90; $i++) {
        if (Test-Health -Url $healthUrl) { $healthy = $true; break }
        $svcState = Get-ServiceState -Name $ServiceName
        if (-not $svcState -or $svcState -eq 'Stopped') { break }
        Start-Sleep -Seconds 1
    }
    if (-not $healthy) {
        $svcState = Get-ServiceState -Name $ServiceName
        $mysqlState = if ($dbMode -eq 'embedded') { Get-ServiceState -Name $MysqlServiceName } else { 'n/a' }
        throw "Service did not become healthy at $healthUrl (app service state: $svcState, mysql service state: $mysqlState). Check MySQL connectivity and permissions. See $script:LogFile"
    }
    Write-Log "Service is healthy at $healthUrl; initial admin account has been provisioned."

    # Disable bootstrap admin after first successful start, then restart once
    $prod = (Read-Utf8Text -Path $prodPath) | ConvertFrom-Json
    if ($prod.BootstrapAdmin -and $prod.BootstrapAdmin.Enabled) {
        $prod.BootstrapAdmin.Enabled = $false
        $prod.BootstrapAdmin.Password = ''
        Write-Utf8NoBom -Path $prodPath -Content ($prod | ConvertTo-Json -Depth 10)
        Protect-File -Path $prodPath
        Stop-WindowsService -Name $ServiceName -TimeoutSec 60
        Start-WindowsService -Name $ServiceName -TimeoutSec 60
        $healthy = $false
        for ($i = 0; $i -lt 60; $i++) {
            if (Test-Health -Url $healthUrl) { $healthy = $true; break }
            Start-Sleep -Seconds 1
        }
        if (-not $healthy) { throw "Service did not become healthy after restarting with bootstrap admin disabled." }
        Write-Log 'Bootstrap admin disabled; service restarted and healthy.'
    }

    if ($dbMode -eq 'embedded') {
        Write-Log "Embedded MySQL service: $MysqlServiceName; port 127.0.0.1:$mysqlPort; data directory: $($db.DataDir); root password file: $(Join-Path $script:ProgramDataRoot 'mysql-root-password.txt')"
    }
    $elapsed = [int]((Get-Date) - $startedAt).TotalSeconds
    Write-Log "SETUP_OK (elapsed ${elapsed}s)"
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
