using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using RdCenter.Api.Startup;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class BootstrapAdminTests : IntegrationTestBase
{
    public BootstrapAdminTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task BootstrapAdmin_Disabled_DoesNothing_Enabled_CreatesAdminInEmptyDatabase()
    {
        var disabledConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["BootstrapAdmin:Enabled"] = "false" })
            .Build();
        using (var scope = Factory.Services.CreateScope())
        {
            await BootstrapAdminSeeder.EnsureAsync(scope.ServiceProvider, disabledConfig, NullLogger.Instance);
        }
        Assert.Equal(6, await WithDbAsync(db => db.Users.CountAsync()));

        // 清空为全新生产库
        await WithDbAsync(async db =>
        {
            await db.MeetingTodoLogs.ExecuteDeleteAsync();
            await db.MeetingTodos.ExecuteDeleteAsync();
            await db.MeetingMinutes.ExecuteDeleteAsync();
            await db.TaskStatusHistories.ExecuteDeleteAsync();
            await db.WorkLogs.ExecuteDeleteAsync();
            await db.BoardSnapshots.ExecuteDeleteAsync();
            await db.Tasks.ExecuteDeleteAsync();
            await db.LoadGroupMembers.ExecuteDeleteAsync();
            await db.LoadGroups.ExecuteDeleteAsync();
            await db.Projects.ExecuteDeleteAsync();
            await db.Users.ExecuteDeleteAsync();
            await db.Sections.ExecuteDeleteAsync();
            await db.Departments.ExecuteDeleteAsync();
            await db.SystemSettings.ExecuteDeleteAsync();
        });

        var badConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["BootstrapAdmin:Enabled"] = "true",
                ["BootstrapAdmin:Username"] = "rootadmin",
                ["BootstrapAdmin:Password"] = "short",
            })
            .Build();
        using (var scope = Factory.Services.CreateScope())
        {
            await Assert.ThrowsAsync<InvalidOperationException>(() =>
                BootstrapAdminSeeder.EnsureAsync(scope.ServiceProvider, badConfig, NullLogger.Instance));
        }

        var enabledConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["BootstrapAdmin:Enabled"] = "true",
                ["BootstrapAdmin:Username"] = "rootadmin",
                ["BootstrapAdmin:Name"] = "引导管理员",
                ["BootstrapAdmin:Password"] = "Init@2026!",
                ["BootstrapAdmin:DepartmentName"] = "研发中心",
            })
            .Build();
        using (var scope = Factory.Services.CreateScope())
        {
            await BootstrapAdminSeeder.EnsureAsync(scope.ServiceProvider, enabledConfig, NullLogger.Instance);
        }

        var created = await WithDbAsync(db => db.Users.AsNoTracking().Include(u => u.Department).Include(u => u.Section).SingleAsync());
        Assert.Equal("rootadmin", created.Username);
        Assert.Equal("引导管理员", created.Name);
        Assert.Equal(Roles.Admin, created.Role);
        Assert.True(created.Active);
        Assert.Equal("研发中心", created.Department!.Name);
        Assert.Equal("综合科", created.Section!.Name);

        // 引导管理员可以立即通过 HTTP 登录
        var loginResponse = await AnonymousClient().PostAsJsonAsync("/api/auth/login",
            new { username = "rootadmin", password = "Init@2026!" });
        var login = await ReadAsync<LoginResponse>(loginResponse);
        Assert.Equal(Roles.Admin, login.User.Role);
        Assert.Equal("研发中心", login.User.DepartmentName);

        // 第二次执行不会重复创建
        using (var scope = Factory.Services.CreateScope())
        {
            await BootstrapAdminSeeder.EnsureAsync(scope.ServiceProvider, enabledConfig, NullLogger.Instance);
        }
        Assert.Equal(1, await WithDbAsync(db => db.Users.CountAsync()));
    }

    [Fact]
    public async Task BootstrapAdmin_WithoutConfiguredPassword_UsesDefaultAdmin123_AndHintDisappearsAfterChange()
    {
        await WithDbAsync(async db =>
        {
            await db.MeetingTodoLogs.ExecuteDeleteAsync();
            await db.MeetingTodos.ExecuteDeleteAsync();
            await db.MeetingMinutes.ExecuteDeleteAsync();
            await db.TaskStatusHistories.ExecuteDeleteAsync();
            await db.WorkLogs.ExecuteDeleteAsync();
            await db.BoardSnapshots.ExecuteDeleteAsync();
            await db.Tasks.ExecuteDeleteAsync();
            await db.LoadGroupMembers.ExecuteDeleteAsync();
            await db.LoadGroups.ExecuteDeleteAsync();
            await db.Projects.ExecuteDeleteAsync();
            await db.Users.ExecuteDeleteAsync();
            await db.Sections.ExecuteDeleteAsync();
            await db.Departments.ExecuteDeleteAsync();
            await db.SystemSettings.ExecuteDeleteAsync();
        });

        var defaultConfig = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["BootstrapAdmin:Enabled"] = "true",
                ["BootstrapAdmin:Username"] = "rootadmin",
                ["BootstrapAdmin:Name"] = "首次管理员",
                ["BootstrapAdmin:DepartmentName"] = "研发中心",
            })
            .Build();
        using (var scope = Factory.Services.CreateScope())
        {
            await BootstrapAdminSeeder.EnsureAsync(scope.ServiceProvider, defaultConfig, NullLogger.Instance);
        }

        var hint = await GetAsync<InitialAdminHintDto>(AnonymousClient(), "/api/system/initial-admin-hint");
        Assert.True(hint.Show);
        Assert.Equal("rootadmin", hint.Username);
        Assert.Equal("首次管理员", hint.Name);
        Assert.Equal(InitialHintService.DefaultBootstrapPassword, hint.Password);
        Assert.Equal("研发中心", hint.DepartmentName);
        Assert.Equal("综合科", hint.SectionName);

        var loginResponse = await AnonymousClient().PostAsJsonAsync("/api/auth/login",
            new { username = "rootadmin", password = InitialHintService.DefaultBootstrapPassword });
        var login = await ReadAsync<LoginResponse>(loginResponse);
        var admin = AnonymousClient();
        admin.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", login.Token);

        var reset = await admin.PostAsJsonAsync(
            $"/api/users/{login.User.Id}/reset-password",
            new { mode = "set", newPassword = "ChangedAdmin@2026" });
        await ReadAsync<ResetPasswordResponse>(reset);

        var after = await GetAsync<InitialAdminHintDto>(AnonymousClient(), "/api/system/initial-admin-hint");
        Assert.False(after.Show);
        Assert.Null(after.Password);
    }
}
