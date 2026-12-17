using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using RdCenter.Api.Startup;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

/// <summary>
/// 升级数据保护：演示种子不得覆盖/清空已有数据；迁移前自动使用 mysqldump 备份；无待执行迁移时不影响数据。
/// </summary>
[Collection("integration")]
public class UpgradePreservationTests : IntegrationTestBase
{
    public UpgradePreservationTests(IntegrationTestFixture fixture) : base(fixture) { }

    private static IConfiguration BackupConfig(string backupDir, string? mysqldumpPath) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:BackupDirectory"] = backupDir,
                ["Database:MysqldumpPath"] = mysqldumpPath ?? string.Empty,
                ["Database:BackupBeforeMigrate"] = "true",
                ["Database:BackupRetention"] = "5",
            })
            .Build();

    [Fact]
    public async Task DemoDataSeeder_SkipsWhenExistingBusinessDataPresent_AndKeepsCustomRecords()
    {
        var admin = await ClientForAsync("admin");
        var customTask = await CreateTaskAsync(admin, Seed.AliceId, "用户已配置的保留任务", 6m, 3);
        var project = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "已有客户", projectCode = "KEEP-01", projectNumber = "KEEP-0001", sortOrder = 5, active = true }));

        using var scope = Factory.Services.CreateScope();
        await DemoDataSeeder.SeedAsync(scope.ServiceProvider, NullLogger.Instance);

        // 已有成员/组织/任务/项目保持不变，未写入任何演示数据
        Assert.Equal(6, await WithDbAsync(db => db.Users.CountAsync()));
        Assert.Equal(2, await WithDbAsync(db => db.Departments.CountAsync()));
        Assert.Equal(1, await WithDbAsync(db => db.Tasks.CountAsync()));
        Assert.Equal(1, await WithDbAsync(db => db.Projects.CountAsync()));
        Assert.Equal(0, await WithDbAsync(db => db.MeetingMinutes.CountAsync()));
        Assert.Equal(0, await WithDbAsync(db => db.LoadGroups.CountAsync()));

        var keptTask = await GetAsync<TaskDto>(admin, $"/api/tasks/{customTask.Id}");
        Assert.Equal("用户已配置的保留任务", keptTask.Title);
        var projects = await GetAsync<IReadOnlyList<ProjectDto>>(admin, "/api/projects?includeInactive=true");
        Assert.Contains(projects, p => p.Id == project.Id && p.ProjectCode == "KEEP-01");
    }

    [Fact]
    public async Task DemoDataSeeder_SeedsFreshDatabase_WhenOnlyDefaultContactSettingsExist()
    {
        await WithDbAsync(async db =>
        {
            await db.Database.OpenConnectionAsync();
            try
            {
                await db.Database.ExecuteSqlRawAsync("SET FOREIGN_KEY_CHECKS = 0");
                foreach (var table in new[]
                         {
                             "attachments", "meeting_todo_logs", "meeting_todos", "meeting_minutes",
                             "task_status_history", "work_logs", "board_snapshots", "tasks",
                             "load_group_members", "load_groups", "projects", "users",
                             "sections", "departments", "system_settings",
                         })
                {
                    await db.Database.ExecuteSqlRawAsync("TRUNCATE TABLE `" + table + "`");
                }
                await db.Database.ExecuteSqlRawAsync("SET FOREIGN_KEY_CHECKS = 1");
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }
        });

        // 模拟全新数据库：迁移脚本已写入两条默认联系信息
        await WithDbAsync(async db =>
        {
            var now = DateTime.UtcNow;
            db.SystemSettings.AddRange(
                new SystemSetting { SettingKey = "contact.developer_name", Value = "刘昌元", UpdatedAt = now },
                new SystemSetting { SettingKey = "contact.email", Value = "liuchangyuan@btl-auto.com", UpdatedAt = now });
            await db.SaveChangesAsync();
        });

        using var scope = Factory.Services.CreateScope();
        await DemoDataSeeder.SeedAsync(scope.ServiceProvider, NullLogger.Instance);

        Assert.Equal(15, await WithDbAsync(db => db.Users.CountAsync()));
        Assert.Equal(4, await WithDbAsync(db => db.Departments.CountAsync()));
        Assert.True(await WithDbAsync(db => db.Tasks.CountAsync()) > 0);
        Assert.True(await WithDbAsync(db => db.MeetingMinutes.CountAsync()) > 0);
        Assert.Equal(2, await WithDbAsync(db => db.SystemSettings.CountAsync()));
    }

    [Fact]
    public async Task DatabaseBackup_ForceBackup_CreatesRestorableSqlDump()
    {
        var baseConfig = new ConfigurationBuilder().Build();
        var mysqldump = DatabaseBackup.ResolveMysqldump(baseConfig);
        Assert.False(string.IsNullOrWhiteSpace(mysqldump), "测试环境需要可用的 mysqldump.exe（D:\\TOOLS\\MySQL\\MySQL Server 8.0\\bin）");

        var tempDir = Path.Combine(Path.GetTempPath(), "rdcenter-backup-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        try
        {
            using var scope = Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var outcome = await DatabaseBackup.ForceBackupAsync(db, BackupConfig(tempDir, mysqldump), NullLogger.Instance, "unit-test");
            Assert.True(outcome.BackedUp, outcome.Message);
            Assert.NotNull(outcome.FilePath);
            Assert.True(File.Exists(outcome.FilePath));
            var info = new FileInfo(outcome.FilePath!);
            Assert.True(info.Length > 500);
            var sql = await File.ReadAllTextAsync(outcome.FilePath!);
            Assert.Contains("CREATE TABLE", sql, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("INSERT INTO `users`", sql, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("rd_center_tasks_test", sql);
        }
        finally
        {
            try { Directory.Delete(tempDir, recursive: true); } catch { }
        }
    }

    [Fact]
    public async Task DatabaseBackup_WhenPendingMigrationExists_BacksUpBeforeMigration()
    {
        var baseConfig = new ConfigurationBuilder().Build();
        var mysqldump = DatabaseBackup.ResolveMysqldump(baseConfig);
        Assert.False(string.IsNullOrWhiteSpace(mysqldump));

        var tempDir = Path.Combine(Path.GetTempPath(), "rdcenter-upgrade-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        const string migrationId = "20261216152610_AddMeetingsLeadersAndTodos";
        try
        {
            // 模拟旧版本数据库：迁移历史中缺少最后一个迁移，因此视为存在待执行迁移
            await WithDbAsync(db => db.Database.ExecuteSqlRawAsync(
                "DELETE FROM `__efmigrationshistory` WHERE `MigrationId` = {0}", migrationId));
            try
            {
                using var scope = Factory.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var outcome = await DatabaseBackup.BackupBeforePendingMigrationsAsync(
                    db, BackupConfig(tempDir, mysqldump), NullLogger.Instance);
                Assert.True(outcome.BackedUp, outcome.Message);
                Assert.Equal(1, outcome.PendingMigrations);
                Assert.NotNull(outcome.FilePath);
                Assert.True(File.Exists(outcome.FilePath));
                var sql = await File.ReadAllTextAsync(outcome.FilePath!);
                Assert.Contains("INSERT INTO `users`", sql, StringComparison.OrdinalIgnoreCase);
                Assert.Contains("before-migration", Path.GetFileName(outcome.FilePath!));
            }
            finally
            {
                await WithDbAsync(db => db.Database.ExecuteSqlRawAsync(
                    "INSERT INTO `__efmigrationshistory` (`MigrationId`, `ProductVersion`) VALUES ({0}, '8.0.34') " +
                    "ON DUPLICATE KEY UPDATE `ProductVersion` = VALUES(`ProductVersion`)", migrationId));
            }
        }
        finally
        {
            try { Directory.Delete(tempDir, recursive: true); } catch { }
        }
    }

    [Fact]
    public async Task DatabaseInitializer_Migrate_PreservesExistingRows_WhenSchemaIsCurrent()
    {
        var admin = await ClientForAsync("admin");
        var customTask = await CreateTaskAsync(admin, Seed.AliceId, "迁移后仍然存在的任务", 4m, 2);

        using var scope = Factory.Services.CreateScope();
        var configuration = scope.ServiceProvider.GetRequiredService<IConfiguration>();
        var outcome = await DatabaseInitializer.MigrateAsync(scope.ServiceProvider, NullLogger.Instance, configuration);
        Assert.Equal(0, outcome.PendingMigrations);
        Assert.False(outcome.BackedUp);

        var kept = await GetAsync<TaskDto>(admin, $"/api/tasks/{customTask.Id}");
        Assert.Equal("迁移后仍然存在的任务", kept.Title);
        Assert.Equal(6, await WithDbAsync(db => db.Users.CountAsync()));
    }
}
