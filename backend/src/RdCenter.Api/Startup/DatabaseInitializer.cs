using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Data;

namespace RdCenter.Api.Startup;

public static class DatabaseInitializer
{
    /// <summary>
    /// 启动迁移：数据库已有表结构且存在待执行迁移时，先自动备份数据库，再执行 EF 增量迁移。
    /// 迁移只做新增/变更结构，不删除业务数据；演示数据种子仅在完全空库时由 DemoDataSeeder 执行。
    /// </summary>
    public static async Task<DatabaseBackupOutcome> MigrateAsync(
        IServiceProvider services, ILogger logger, IConfiguration configuration, CancellationToken ct = default)
    {
        var db = services.GetRequiredService<AppDbContext>();
        var backup = await DatabaseBackup.BackupBeforePendingMigrationsAsync(db, configuration, logger, ct);

        const int maxAttempts = 5;
        for (var attempt = 1; attempt <= maxAttempts; attempt++)
        {
            try
            {
                await db.Database.MigrateAsync(ct);
                logger.LogInformation("数据库迁移已是最新状态。{BackupNote}",
                    backup.BackedUp ? $"升级前备份：{backup.FilePath}" : "现有数据保持不变。");
                return backup;
            }
            catch (Exception ex) when (attempt < maxAttempts)
            {
                logger.LogWarning(ex, "数据库迁移失败（第 {Attempt}/{Max} 次），2 秒后重试。", attempt, maxAttempts);
                await Task.Delay(TimeSpan.FromSeconds(2), ct);
            }
        }
        return backup;
    }
}
