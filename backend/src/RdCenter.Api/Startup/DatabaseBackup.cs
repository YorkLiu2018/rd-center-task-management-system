using System.Data.Common;
using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Data;

namespace RdCenter.Api.Startup;

public sealed record DatabaseBackupOutcome(bool BackedUp, string? FilePath, int PendingMigrations, string Message);

/// <summary>
/// 升级前数据库保护：在执行 EF 增量迁移前，如数据库已存在表结构，则使用 mysqldump 自动生成带时间戳的完整备份。
/// 备份失败时默认中止启动（可通过 Database:AllowMigrateWithoutBackup=true 显式放开），避免升级过程中丢失已有数据。
/// </summary>
public static class DatabaseBackup
{
    public static async Task<DatabaseBackupOutcome> BackupBeforePendingMigrationsAsync(
        AppDbContext db, IConfiguration config, ILogger logger, CancellationToken ct = default)
    {
        List<string> pending;
        try
        {
            pending = db.Database.GetPendingMigrations().ToList();
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "无法读取迁移历史（数据库可能尚未创建），将直接执行数据库初始化迁移。");
            return new DatabaseBackupOutcome(false, null, 0, "无法读取迁移历史，按新库处理。");
        }

        if (pending.Count == 0)
        {
            logger.LogInformation("数据库结构已是最新，无需迁移，现有数据保持不变。");
            return new DatabaseBackupOutcome(false, null, 0, "数据库结构已是最新。");
        }

        if (!config.GetValue("Database:BackupBeforeMigrate", true))
        {
            logger.LogWarning("检测到 {Count} 个待执行迁移，但 Database:BackupBeforeMigrate=false，未执行自动备份。", pending.Count);
            return new DatabaseBackupOutcome(false, null, pending.Count, "已关闭迁移前自动备份。");
        }

        var connectionString = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("数据库连接串为空，无法在迁移前执行备份。");
        }

        var tableCount = await CountExistingTablesAsync(db, logger, ct);
        if (tableCount == 0)
        {
            logger.LogInformation("检测到空数据库，将直接执行初始迁移（共 {Count} 个迁移）。", pending.Count);
            return new DatabaseBackupOutcome(false, null, pending.Count, "空数据库，无需备份。");
        }

        var target = pending[^1];
        var outcome = await CreateBackupAsync(
            connectionString, config, logger,
            $"before-migration-{pending.Count}m", ct);
        if (!outcome.BackedUp)
        {
            if (config.GetValue("Database:AllowMigrateWithoutBackup", false))
            {
                logger.LogWarning("迁移前备份未成功（{Message}），但 Database:AllowMigrateWithoutBackup=true，继续执行迁移。", outcome.Message);
                return outcome with { PendingMigrations = pending.Count };
            }
            throw new InvalidOperationException(
                $"检测到数据库已有表结构且存在 {pending.Count} 个待执行迁移（最后：{target}），但升级前自动备份失败：{outcome.Message}。" +
                "为避免数据风险已中止启动。请配置 Database:MysqldumpPath 为可用的 mysqldump.exe 路径后重试；" +
                "如确认无需备份，可临时设置环境变量 Database__AllowMigrateWithoutBackup=true。");
        }

        logger.LogInformation(
            "检测到 {Count} 个待执行迁移（最后：{Target}），已自动备份数据库到 {File}；随后执行增量迁移，现有数据保持不变。",
            pending.Count, target, outcome.FilePath);
        return outcome with { PendingMigrations = pending.Count };
    }

    /// <summary>强制备份当前数据库（供测试与运维脚本调用）；数据库无表时直接返回未备份。</summary>
    public static async Task<DatabaseBackupOutcome> ForceBackupAsync(
        AppDbContext db, IConfiguration config, ILogger logger, string reason, CancellationToken ct = default)
    {
        var connectionString = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("数据库连接串为空，无法执行备份。");
        }
        var tableCount = await CountExistingTablesAsync(db, logger, ct);
        if (tableCount == 0) return new DatabaseBackupOutcome(false, null, 0, "空数据库，无需备份。");
        return await CreateBackupAsync(connectionString, config, logger, reason, ct);
    }

    public static string ResolveBackupDirectory(IConfiguration config)
    {
        var configured = config["Database:BackupDirectory"];
        if (!string.IsNullOrWhiteSpace(configured)) return Path.GetFullPath(configured.Trim());
        if (OperatingSystem.IsWindows())
        {
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "RdCenterTaskManagement", "backups");
        }
        return Path.Combine(AppContext.BaseDirectory, "backups");
    }

    public static string? ResolveMysqldump(IConfiguration config)
    {
        var configured = config["Database:MysqldumpPath"];
        if (!string.IsNullOrWhiteSpace(configured) && File.Exists(configured.Trim())) return configured.Trim();
        var fromEnv = Environment.GetEnvironmentVariable("MYSQLDUMP_EXE");
        if (!string.IsNullOrWhiteSpace(fromEnv) && File.Exists(fromEnv.Trim())) return fromEnv.Trim();

        var exeName = OperatingSystem.IsWindows() ? "mysqldump.exe" : "mysqldump";
        if (OperatingSystem.IsWindows())
        {
            var candidates = new[]
            {
                @"D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysqldump.exe",
                @"C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe",
                @"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe",
                @"C:\Program Files\MySQL\MySQL Server 9.0\bin\mysqldump.exe",
                @"C:\mysql\bin\mysqldump.exe",
            };
            foreach (var candidate in candidates)
            {
                if (File.Exists(candidate)) return candidate;
            }
        }

        var path = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var dir in path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            try
            {
                var candidate = Path.Combine(dir.Trim('"'), exeName);
                if (File.Exists(candidate)) return candidate;
            }
            catch
            {
                // 忽略非法 PATH 项
            }
        }
        return null;
    }

    private static async Task<int> CountExistingTablesAsync(AppDbContext db, ILogger logger, CancellationToken ct)
    {
        try
        {
            await db.Database.OpenConnectionAsync(ct);
            try
            {
                var connection = db.Database.GetDbConnection();
                await using var command = connection.CreateCommand();
                command.CommandText =
                    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'";
                var value = await command.ExecuteScalarAsync(ct);
                return Convert.ToInt32(value);
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "连接数据库检查现有表结构失败，按空库处理（迁移阶段会重试连接）。");
            return 0;
        }
    }

    private static async Task<DatabaseBackupOutcome> CreateBackupAsync(
        string connectionString, IConfiguration config, ILogger logger, string reason, CancellationToken ct)
    {
        var mysqldump = ResolveMysqldump(config);
        if (mysqldump is null)
        {
            var message = "未找到 mysqldump 工具（可设置环境变量 MYSQLDUMP_EXE 或配置 Database:MysqldumpPath）";
            logger.LogWarning("数据库备份失败：{Message}", message);
            return new DatabaseBackupOutcome(false, null, 0, message);
        }

        var (host, port, database, user, password) = ParseConnectionString(connectionString);
        if (string.IsNullOrWhiteSpace(database))
        {
            return new DatabaseBackupOutcome(false, null, 0, "连接串中缺少数据库名，无法备份");
        }

        var backupDir = ResolveBackupDirectory(config);
        Directory.CreateDirectory(backupDir);
        var safeDb = string.Concat(database.Select(ch => char.IsLetterOrDigit(ch) || ch is '_' or '-' ? ch : '_'));
        var stamp = DateTime.Now.ToString("yyyyMMdd-HHmmss");
        var file = Path.Combine(backupDir, $"{safeDb}-{reason}-{stamp}.sql");
        var tempFile = file + ".tmp";

        var psi = new ProcessStartInfo
        {
            FileName = mysqldump,
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        foreach (var arg in new[]
                 {
                     "--host", host, "--port", port.ToString(), "--user", user,
                     "--single-transaction", "--no-tablespaces", "--triggers",
                     "--set-gtid-purged=OFF", "--default-character-set=utf8mb4",
                     "--databases", database,
                 })
        {
            psi.ArgumentList.Add(arg);
        }
        if (!string.IsNullOrEmpty(password)) psi.EnvironmentVariables["MYSQL_PWD"] = password;

        try
        {
            using var process = new Process { StartInfo = psi };
            if (!process.Start())
            {
                return new DatabaseBackupOutcome(false, null, 0, "无法启动 mysqldump 进程");
            }
            var stderrTask = process.StandardError.ReadToEndAsync(ct);
            await using (var output = new FileStream(tempFile, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await process.StandardOutput.BaseStream.CopyToAsync(output, ct);
                await output.FlushAsync(ct);
            }
            using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeoutCts.CancelAfter(TimeSpan.FromMinutes(5));
            await process.WaitForExitAsync(timeoutCts.Token);
            var stderr = await stderrTask;
            if (process.ExitCode != 0)
            {
                TryDelete(tempFile);
                var message = $"mysqldump 退出码 {process.ExitCode}：{Truncate(stderr.Trim(), 400)}";
                logger.LogWarning("数据库备份失败：{Message}", message);
                return new DatabaseBackupOutcome(false, null, 0, message);
            }
            if (!File.Exists(tempFile) || new FileInfo(tempFile).Length == 0)
            {
                TryDelete(tempFile);
                return new DatabaseBackupOutcome(false, null, 0, "mysqldump 输出文件为空");
            }
            if (File.Exists(file)) TryDelete(file);
            File.Move(tempFile, file);

            var retention = Math.Clamp(config.GetValue("Database:BackupRetention", 20), 1, 200);
            PruneOldBackups(backupDir, retention);
            logger.LogInformation("数据库备份完成：{File}（{Size} 字节）", file, new FileInfo(file).Length);
            return new DatabaseBackupOutcome(true, file, 0, "备份成功");
        }
        catch (Exception ex)
        {
            TryDelete(tempFile);
            logger.LogWarning(ex, "数据库备份失败：{Message}", ex.Message);
            return new DatabaseBackupOutcome(false, null, 0, ex.Message);
        }
    }

    private static (string Host, int Port, string Database, string User, string Password) ParseConnectionString(string connectionString)
    {
        var builder = new DbConnectionStringBuilder { ConnectionString = connectionString };
        string? Get(params string[] names)
        {
            foreach (var key in builder.Keys.Cast<string>())
            {
                if (names.Any(n => string.Equals(n, key, StringComparison.OrdinalIgnoreCase)))
                {
                    return Convert.ToString(builder[key]);
                }
            }
            return null;
        }

        var host = (Get("Server", "Host", "Data Source", "Address") ?? "127.0.0.1").Trim();
        var port = 3306;
        var portString = Get("Port");
        if (!string.IsNullOrWhiteSpace(portString) && int.TryParse(portString, out var parsedPort))
        {
            port = parsedPort;
        }
        else
        {
            var comma = host.LastIndexOf(',');
            if (comma > 0 && int.TryParse(host[(comma + 1)..], out var hostPort))
            {
                host = host[..comma];
                port = hostPort;
            }
        }
        var database = (Get("Database", "Initial Catalog") ?? string.Empty).Trim();
        var user = (Get("User ID", "User", "Username", "Uid") ?? string.Empty).Trim();
        var password = Get("Password", "Pwd") ?? string.Empty;
        return (host, port, database, user, password);
    }

    private static void PruneOldBackups(string backupDir, int retention)
    {
        try
        {
            var files = Directory.GetFiles(backupDir, "*.sql")
                .Select(f => new FileInfo(f))
                .OrderByDescending(f => f.LastWriteTimeUtc)
                .ThenByDescending(f => f.Name, StringComparer.Ordinal)
                .Skip(retention)
                .ToList();
            foreach (var old in files) TryDelete(old.FullName);
        }
        catch
        {
            // 清理旧备份失败不影响本次备份
        }
    }

    private static void TryDelete(string path)
    {
        try { if (File.Exists(path)) File.Delete(path); } catch { }
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max] + "...";
}
