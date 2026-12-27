using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RdCenter.Core.Caching;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;
using RdCenter.Core.Time;

namespace RdCenter.Tests.Integration;

/// <summary>测试用内存读缓存：用于验证 BoardService 真的通过 IBoardReadCache 读写与失效。</summary>
public sealed class InMemoryBoardReadCache : IBoardReadCache
{
    private readonly ConcurrentDictionary<string, string> _store = new();

    public Task<BoardSnapshotData?> GetAsync(long userId, DateOnly snapshotDate, CancellationToken ct)
    {
        if (_store.TryGetValue(Key(userId, snapshotDate), out var json))
        {
            return Task.FromResult<BoardSnapshotData?>(BoardJson.Deserialize(json));
        }
        return Task.FromResult<BoardSnapshotData?>(null);
    }

    public Task SetAsync(long userId, DateOnly snapshotDate, BoardSnapshotData data, CancellationToken ct)
    {
        _store[Key(userId, snapshotDate)] = BoardJson.Serialize(data);
        return Task.CompletedTask;
    }

    public Task RemoveAsync(long userId, DateOnly snapshotDate, CancellationToken ct)
    {
        _store.TryRemove(Key(userId, snapshotDate), out _);
        return Task.CompletedTask;
    }

    public bool Contains(long userId, DateOnly snapshotDate) => _store.ContainsKey(Key(userId, snapshotDate));

    public void Clear() => _store.Clear();

    private static string Key(long userId, DateOnly date) => $"{userId}:{date:yyyy-MM-dd}";
}

public sealed class TestWebAppFactory : WebApplicationFactory<Program>
{
    public static readonly string TestConnectionString = ResolveTestConnectionString();

    public const string TestJwtSecret = "integration-test-only-rdcenter-jwt-secret-2026-0123456789";

    public InMemoryBoardReadCache Cache { get; } = new();

    public TestWebAppFactory()
    {
        // Program.cs 在构建主机前读取配置；用环境变量确保测试库/测试密钥先于主机生效。
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Testing");
        Environment.SetEnvironmentVariable("ConnectionStrings__Default", TestConnectionString);
        Environment.SetEnvironmentVariable("Jwt__Secret", TestJwtSecret);
        Environment.SetEnvironmentVariable("Database__AutoMigrate", "false");
        Environment.SetEnvironmentVariable("Database__SeedDemoData", "false");
        Environment.SetEnvironmentVariable("Board__BackgroundRefreshEnabled", "false");
        Environment.SetEnvironmentVariable("Board__RefreshIntervalSeconds", "3600");
        Environment.SetEnvironmentVariable("Cache__Provider", "None");
        Environment.SetEnvironmentVariable("Attachments__UploadDirectory", Path.Combine(Path.GetTempPath(), "rdcenter-tests-uploads"));
        Environment.SetEnvironmentVariable("Attachments__MaxFileSizeBytes", "65536");
        Environment.SetEnvironmentVariable("Attachments__MaxPerEntity", "20");
    }

    /// <summary>
    /// 测试库连接串优先级：环境变量 RD_CENTER_TEST_CONNECTION → 未纳入版本控制的
    /// backend/tests/RdCenter.Tests/appsettings.Local.json（模板见 appsettings.Local.json.example）。
    /// </summary>
    private static string ResolveTestConnectionString()
    {
        var fromEnv = Environment.GetEnvironmentVariable("RD_CENTER_TEST_CONNECTION");
        if (!string.IsNullOrWhiteSpace(fromEnv)) return fromEnv;

        foreach (var start in new[] { AppContext.BaseDirectory, Directory.GetCurrentDirectory() })
        {
            var dir = new DirectoryInfo(start);
            while (dir is not null)
            {
                var file = Path.Combine(dir.FullName, "appsettings.Local.json");
                if (File.Exists(file))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(file));
                    if (doc.RootElement.TryGetProperty("TestConnection", out var tc)
                        && tc.GetString() is { Length: > 0 } value)
                    {
                        return value;
                    }
                }
                var nested = Path.Combine(dir.FullName, "backend", "tests", "RdCenter.Tests", "appsettings.Local.json");
                if (File.Exists(nested))
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(nested));
                    if (doc.RootElement.TryGetProperty("TestConnection", out var tc)
                        && tc.GetString() is { Length: > 0 } value)
                    {
                        return value;
                    }
                }
                dir = dir.Parent;
            }
        }

        throw new InvalidOperationException(
            "未找到测试数据库连接串。请设置环境变量 RD_CENTER_TEST_CONNECTION，或创建 backend/tests/RdCenter.Tests/appsettings.Local.json（模板见 appsettings.Local.json.example）。");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureTestServices(services =>
        {
            var descriptor = services.FirstOrDefault(d => d.ServiceType == typeof(IBoardReadCache));
            if (descriptor is not null) services.Remove(descriptor);
            services.AddSingleton<IBoardReadCache>(Cache);
        });
    }
}

public sealed record BaselineSeed(
    long DeptDevId,
    long DeptQaId,
    long SectionDevId,
    long SectionQaId,
    long AdminId,
    long ManagerId,
    long AliceId,
    long BobId,
    long Manager2Id,
    long GraceId);

public sealed class IntegrationTestFixture : IAsyncLifetime
{
    private readonly PasswordHasher _hasher = new();
    private string _demoHash = string.Empty;

    public TestWebAppFactory Factory { get; private set; } = null!;
    public BaselineSeed Baseline { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        Factory = new TestWebAppFactory();
        Factory.CreateClient(); // 触发主机启动

        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Database.MigrateAsync();

        _demoHash = _hasher.Hash("Demo@123");
        await ResetAsync();
    }

    public async Task ResetAsync()
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        await db.Database.OpenConnectionAsync();
        try
        {
            await db.Database.ExecuteSqlRawAsync("SET FOREIGN_KEY_CHECKS = 0");
            foreach (var table in new[]
                     {
                         "feedbacks", "lesson_comments", "lesson_material_tags", "lessons",
                         "lesson_tag_options", "lesson_subcategories", "lesson_domains", "lesson_types",
                         "attachments", "meeting_todo_logs", "meeting_todos", "meeting_minutes", "meeting_types",
                         "task_status_history", "work_logs", "board_snapshots", "tasks",
                         "load_group_members", "load_groups", "projects", "users",
                         "sections", "departments", "system_settings", "roles",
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

        Factory.Cache.Clear();

        var now = DateTime.UtcNow;
        db.RoleConfigs.AddRange(
            new RoleConfig { Code = Roles.Admin, Name = "管理员", Level = Roles.Admin, Active = true, SortOrder = 10, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new RoleConfig { Code = Roles.Manager, Name = "部门经理", Level = Roles.Manager, Active = true, SortOrder = 20, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new RoleConfig { Code = Roles.Member, Name = "成员", Level = Roles.Member, Active = true, SortOrder = 30, IsSystem = true, CreatedAt = now, UpdatedAt = now });
        db.LessonTypes.AddRange(
            new LessonTypeConfig { Code = LessonTypeCodes.Knowledge, Name = "知识分享", Active = true, SortOrder = 10, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new LessonTypeConfig { Code = LessonTypeCodes.Experience, Name = "经验教训", Active = true, SortOrder = 20, IsSystem = true, CreatedAt = now, UpdatedAt = now });
        var lessonDomains = new[]
        {
            new LessonDomain { Name = "MCU复杂驱动", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonDomain { Name = "AUTOSAR开发", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now },
            new LessonDomain { Name = "项目管理", Active = true, SortOrder = 30, CreatedAt = now, UpdatedAt = now },
            new LessonDomain { Name = "质量管理", Active = true, SortOrder = 40, CreatedAt = now, UpdatedAt = now },
        };
        db.LessonDomains.AddRange(lessonDomains);
        await db.SaveChangesAsync();
        var lessonDomainIds = lessonDomains.ToDictionary(d => d.Name, d => d.Id);
        db.LessonSubcategories.AddRange(
            new LessonSubcategory { DomainId = lessonDomainIds["MCU复杂驱动"], Name = "传感器", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["MCU复杂驱动"], Name = "执行器", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["MCU复杂驱动"], Name = "电源", Active = true, SortOrder = 30, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["MCU复杂驱动"], Name = "Bootloader", Active = true, SortOrder = 40, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["AUTOSAR开发"], Name = "BSW 配置", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["AUTOSAR开发"], Name = "RTE 与 OS", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["AUTOSAR开发"], Name = "CAN 通信", Active = true, SortOrder = 30, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["项目管理"], Name = "需求管理", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["项目管理"], Name = "风险管理", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["质量管理"], Name = "缺陷管理", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonSubcategory { DomainId = lessonDomainIds["质量管理"], Name = "设计评审", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now });
        db.LessonTagOptions.AddRange(
            new LessonTagOption { Name = "电机控制", Active = true, SortOrder = 10, CreatedAt = now, UpdatedAt = now },
            new LessonTagOption { Name = "EMC", Active = true, SortOrder = 20, CreatedAt = now, UpdatedAt = now },
            new LessonTagOption { Name = "功能安全", Active = true, SortOrder = 30, CreatedAt = now, UpdatedAt = now },
            new LessonTagOption { Name = "Bootloader", Active = true, SortOrder = 40, CreatedAt = now, UpdatedAt = now },
            new LessonTagOption { Name = "经验沉淀", Active = true, SortOrder = 50, CreatedAt = now, UpdatedAt = now });
        var dev = new Department { Name = "软件开发部", Active = true, SortOrder = 10, CreatedAt = now };
        var qa = new Department { Name = "测试验证部", Active = true, SortOrder = 20, CreatedAt = now };
        db.Departments.AddRange(dev, qa);
        await db.SaveChangesAsync();

        var devSection = new Section { DepartmentId = dev.Id, Name = "软件一科", SortOrder = 10, Active = true, CreatedAt = now };
        var qaSection = new Section { DepartmentId = qa.Id, Name = "测试一科", SortOrder = 10, Active = true, CreatedAt = now };
        db.Sections.AddRange(devSection, qaSection);
        await db.SaveChangesAsync();

        User U(string username, string name, Department dept, Section section, string role) => new()
        {
            Username = username,
            Name = name,
            DepartmentId = dept.Id,
            SectionId = section.Id,
            Role = role,
            Active = true,
            PasswordHash = _demoHash,
            TokenVersion = 0,
            CreatedAt = now,
        };

        var admin = U("admin", "林知远", dev, devSection, Roles.Admin);
        var manager = U("manager", "周明哲", dev, devSection, Roles.Manager);
        var alice = U("alice", "陈思远", dev, devSection, Roles.Member);
        var bob = U("bob", "赵一鸣", dev, devSection, Roles.Member);
        var manager2 = U("manager2", "唐立新", qa, qaSection, Roles.Manager);
        var grace = U("grace", "许安然", qa, qaSection, Roles.Member);
        db.Users.AddRange(admin, manager, alice, bob, manager2, grace);
        await db.SaveChangesAsync();
        db.MeetingTypeConfigs.AddRange(
            new MeetingTypeConfig { Code = MeetingTypes.Department, Name = "部门会议", Active = true, SortOrder = 10, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new MeetingTypeConfig { Code = MeetingTypes.Section, Name = "科室会议", Active = true, SortOrder = 20, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new MeetingTypeConfig { Code = MeetingTypes.Project, Name = "项目组会议", Active = true, SortOrder = 30, IsSystem = true, CreatedAt = now, UpdatedAt = now },
            new MeetingTypeConfig { Code = MeetingTypes.Other, Name = "其它会议", Active = true, SortOrder = 40, IsSystem = true, CreatedAt = now, UpdatedAt = now });
        await db.SaveChangesAsync();

        Baseline = new BaselineSeed(
            dev.Id, qa.Id, devSection.Id, qaSection.Id,
            admin.Id, manager.Id, alice.Id, bob.Id, manager2.Id, grace.Id);
        db.ChangeTracker.Clear();
    }

    public async Task DisposeAsync()
    {
        await Factory.DisposeAsync();
    }
}

[CollectionDefinition("integration")]
public sealed class IntegrationCollection : ICollectionFixture<IntegrationTestFixture> { }

public abstract class IntegrationTestBase : IAsyncLifetime
{
    private readonly IntegrationTestFixture _fixture;
    protected static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    protected IntegrationTestBase(IntegrationTestFixture fixture) => _fixture = fixture;

    protected TestWebAppFactory Factory => _fixture.Factory;
    protected BaselineSeed Seed => _fixture.Baseline;
    protected DateOnly Today => Factory.Services.GetRequiredService<IClock>().Today;
    protected DateTime UtcNow => Factory.Services.GetRequiredService<IClock>().UtcNow;

    public async Task InitializeAsync() => await _fixture.ResetAsync();
    public Task DisposeAsync() => Task.CompletedTask;

    protected HttpClient AnonymousClient() => Factory.CreateClient();

    protected async Task<HttpClient> ClientForAsync(string username, string password = "Demo@123")
    {
        var client = Factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/auth/login", new { username, password });
        Assert.True(response.IsSuccessStatusCode, $"登录失败：{await response.Content.ReadAsStringAsync()}");
        var login = (await response.Content.ReadFromJsonAsync<LoginResponse>(JsonOpts))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login.Token);
        return client;
    }

    protected static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"期望成功，实际 {(int)response.StatusCode}：{body}");
        return JsonSerializer.Deserialize<T>(body, JsonOpts)!;
    }

    protected static async Task<ErrorResponse> ReadErrorAsync(HttpResponseMessage response, int expectedStatus)
    {
        var body = await response.Content.ReadAsStringAsync();
        Assert.True((int)response.StatusCode == expectedStatus, $"期望 {expectedStatus}，实际 {(int)response.StatusCode}：{body}");
        return JsonSerializer.Deserialize<ErrorResponse>(body, JsonOpts)!;
    }

    protected async Task<T> GetAsync<T>(HttpClient client, string url) =>
        await ReadAsync<T>(await client.GetAsync(url));

    protected async Task<T> WithDbAsync<T>(Func<AppDbContext, Task<T>> action)
    {
        using var scope = Factory.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    protected async Task WithDbAsync(Func<AppDbContext, Task> action)
    {
        using var scope = Factory.Services.CreateScope();
        await action(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    protected async Task<TaskDto> CreateTaskAsync(
        HttpClient client, long assigneeId, string title = "测试任务", decimal estimatedHours = 8m,
        int dueInDays = 3, long? parentTaskId = null)
    {
        var response = await client.PostAsJsonAsync("/api/tasks", new
        {
            title,
            description = "集成测试任务",
            assigneeId,
            estimatedHours,
            dueDate = Today.AddDays(dueInDays),
            parentTaskId,
        });
        return await ReadAsync<TaskDto>(response);
    }

    protected async Task<TaskDto> TransitionAsync(HttpClient client, long taskId, string toStatus, string? blockedReason = null, string? note = null)
    {
        var response = await client.PatchAsJsonAsync($"/api/tasks/{taskId}/status", new { toStatus, blockedReason, note });
        return await ReadAsync<TaskDto>(response);
    }

    protected async Task<WorkLogDto> LogAsync(HttpClient client, long taskId, decimal hours, DateOnly? date = null, string? note = null)
    {
        var response = await client.PostAsJsonAsync("/api/work-logs", new { taskId, logDate = date ?? Today, hours, note });
        return await ReadAsync<WorkLogDto>(response);
    }
}
