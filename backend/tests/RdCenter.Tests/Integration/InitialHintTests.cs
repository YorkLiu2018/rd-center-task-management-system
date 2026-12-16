using System.Net.Http.Json;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class InitialHintTests : IntegrationTestBase
{
    public InitialHintTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task InitialAdminHint_ShowsDefaultPassword_UntilAdminChangesIt()
    {
        var anonymous = AnonymousClient();

        // 基线管理员仍使用 Demo@123：登录页提示应展示默认账号与密码。
        var hint = await GetAsync<InitialAdminHintDto>(anonymous, "/api/system/initial-admin-hint");
        Assert.True(hint.Show);
        Assert.Equal("admin", hint.Username);
        Assert.Equal("林知远", hint.Name);
        Assert.Equal(InitialHintService.DemoPassword, hint.Password);
        Assert.Equal("软件开发部", hint.DepartmentName);
        Assert.Equal("软件一科", hint.SectionName);

        // 管理员通过「修改密码」改为生产引导默认密码 Admin@123：提示切换为新的默认密码。
        var admin = await ClientForAsync("admin");
        var firstReset = await admin.PostAsJsonAsync(
            $"/api/users/{Seed.AdminId}/reset-password",
            new { mode = "set", newPassword = InitialHintService.DefaultBootstrapPassword });
        await ReadAsync<ResetPasswordResponse>(firstReset);

        var afterFirst = await GetAsync<InitialAdminHintDto>(anonymous, "/api/system/initial-admin-hint");
        Assert.True(afterFirst.Show);
        Assert.Equal("admin", afterFirst.Username);
        Assert.Equal(InitialHintService.DefaultBootstrapPassword, afterFirst.Password);

        // 再改成自定义密码后，默认提示必须消失，且不再返回任何密码信息。
        var admin2 = await ClientForAsync("admin", InitialHintService.DefaultBootstrapPassword);
        var secondReset = await admin2.PostAsJsonAsync(
            $"/api/users/{Seed.AdminId}/reset-password",
            new { mode = "set", newPassword = "CustomAdmin@2026" });
        await ReadAsync<ResetPasswordResponse>(secondReset);

        var afterSecond = await GetAsync<InitialAdminHintDto>(anonymous, "/api/system/initial-admin-hint");
        Assert.False(afterSecond.Show);
        Assert.Null(afterSecond.Username);
        Assert.Null(afterSecond.Password);
        Assert.Null(afterSecond.Name);
    }

    [Fact]
    public async Task InitialAdminHint_IgnoresNonDefaultOrDisabledAdmins()
    {
        var admin = await ClientForAsync("admin");
        var reset = await admin.PostAsJsonAsync(
            $"/api/users/{Seed.AdminId}/reset-password",
            new { mode = "set", newPassword = "StrongAdmin@2026" });
        await ReadAsync<ResetPasswordResponse>(reset);

        // 普通成员仍使用 Demo@123，但提示只针对启用中的管理员，不会泄露成员默认密码。
        var hint = await GetAsync<InitialAdminHintDto>(AnonymousClient(), "/api/system/initial-admin-hint");
        Assert.False(hint.Show);
        Assert.Null(hint.Password);
    }
}
