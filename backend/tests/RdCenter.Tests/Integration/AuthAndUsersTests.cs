using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class AuthAndUsersTests : IntegrationTestBase
{
    public AuthAndUsersTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task Login_ReturnsJwt_WithDepartmentAndSection_AndProtectedEndpointsRequireAuthentication()
    {
        var anon = AnonymousClient();

        var unauth = await anon.GetAsync("/api/tasks");
        var unauthError = await ReadErrorAsync(unauth, 401);
        Assert.Equal("UNAUTHORIZED", unauthError.Code);

        var badLogin = await anon.PostAsJsonAsync("/api/auth/login", new { username = "alice", password = "wrong-password" });
        var badLoginError = await ReadErrorAsync(badLogin, 401);
        Assert.Equal("INVALID_CREDENTIALS", badLoginError.Code);
        Assert.DoesNotContain("不存在", badLoginError.Message);

        var loginResponse = await anon.PostAsJsonAsync("/api/auth/login", new { username = "alice", password = "Demo@123" });
        var login = await ReadAsync<LoginResponse>(loginResponse);
        Assert.False(string.IsNullOrWhiteSpace(login.Token));
        Assert.Equal("陈思远", login.User.Name);
        Assert.Equal(Roles.Member, login.User.Role);
        Assert.Equal("软件开发部", login.User.DepartmentName);
        Assert.Equal(Seed.SectionDevId, login.User.SectionId);
        Assert.Equal("软件一科", login.User.SectionName);
        Assert.True(login.ExpiresAt > UtcNow);

        var authed = Factory.CreateClient();
        authed.DefaultRequestHeaders.Authorization = new("Bearer", login.Token);
        var me = await GetAsync<CurrentUserDto>(authed, "/api/auth/me");
        Assert.Equal(Seed.AliceId, me.Id);
        Assert.Equal("alice", me.Username);
        Assert.Equal("软件一科", me.SectionName);

        var health = await anon.GetAsync("/api/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var unknown = await anon.GetAsync("/api/does-not-exist");
        var unknownError = await ReadErrorAsync(unknown, 404);
        Assert.Equal("NOT_FOUND", unknownError.Code);
    }

    [Fact]
    public async Task DeactivatedUser_CannotLogin_AndExistingTokenIsRejectedImmediately()
    {
        var aliceClient = await ClientForAsync("alice");
        var adminClient = await ClientForAsync("admin");
        var aliceTask = await CreateTaskAsync(aliceClient, Seed.AliceId);

        var update = await adminClient.PutAsJsonAsync($"/api/users/{Seed.AliceId}", new
        {
            name = "陈思远",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            role = Roles.Member,
            active = false,
            password = (string?)null,
        });
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);

        var login = await AnonymousClient().PostAsJsonAsync("/api/auth/login", new { username = "alice", password = "Demo@123" });
        await ReadErrorAsync(login, 401);

        var me = await aliceClient.GetAsync("/api/auth/me");
        await ReadErrorAsync(me, 401);

        // 旧令牌访问普通业务只读接口也必须立即被拒绝（OnTokenValidated 回查账号状态）
        var tasks = await aliceClient.GetAsync("/api/tasks");
        await ReadErrorAsync(tasks, 401);

        var overview = await GetAsync<BoardOverviewResponse>(adminClient, "/api/board/overview");
        Assert.DoesNotContain(overview.Users, u => u.UserId == Seed.AliceId);

        var board = await adminClient.GetAsync($"/api/board/users/{Seed.AliceId}");
        await ReadErrorAsync(board, 404);

        // 管理员停用成员后，看板数据仍保留但不泄露到概览
        var stored = await WithDbAsync(db => db.Tasks.AsNoTracking().CountAsync(t => t.Id == aliceTask.Id));
        Assert.Equal(1, stored);
    }

    [Fact]
    public async Task Admin_CanCreateSearchAndUpdateUsers_WithSectionAndRoleGuards()
    {
        var anon = AnonymousClient();
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var manager = await ClientForAsync("manager");

        var create = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "newbie",
            name = "新同学",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            role = Roles.Member,
            password = "Password@1",
            active = true,
        });
        var created = await ReadAsync<UserDto>(create);
        Assert.Equal("newbie", created.Username);
        Assert.Equal("软件开发部", created.DepartmentName);
        Assert.Equal(Seed.SectionDevId, created.SectionId);
        Assert.Equal("软件一科", created.SectionName);

        var newbieClient = await ClientForAsync("newbie", "Password@1");
        var me = await GetAsync<CurrentUserDto>(newbieClient, "/api/auth/me");
        Assert.Equal(created.Id, me.Id);
        Assert.Equal("软件一科", me.SectionName);

        var duplicate = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "newbie", name = "重复", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Member, password = "Password@1", active = true,
        });
        var duplicateError = await ReadErrorAsync(duplicate, 409);
        Assert.Equal("USERNAME_EXISTS", duplicateError.Code);

        var shortPassword = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "shorty", name = "短密码", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Member, password = "123", active = true,
        });
        Assert.Equal(HttpStatusCode.BadRequest, shortPassword.StatusCode);

        var invalidUsername = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "a b", name = "非法用户名", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Member, password = "Password@1", active = true,
        });
        Assert.Equal(HttpStatusCode.BadRequest, invalidUsername.StatusCode);

        // 科室必填、必须存在且属于所选部门
        var noSection = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "nosec", name = "无科室", departmentId = Seed.DeptDevId, role = Roles.Member,
            password = "Password@1", active = true,
        });
        var noSectionError = await ReadErrorAsync(noSection, 400);
        Assert.Equal("SECTION_REQUIRED", noSectionError.Code);

        var mismatch = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "mismatch", name = "错配", departmentId = Seed.DeptDevId, sectionId = Seed.SectionQaId,
            role = Roles.Member, password = "Password@1", active = true,
        });
        var mismatchError = await ReadErrorAsync(mismatch, 400);
        Assert.Equal("SECTION_DEPARTMENT_MISMATCH", mismatchError.Code);

        // 非管理员不能管理账号
        var memberCreate = await alice.PostAsJsonAsync("/api/users", new
        {
            username = "hacker", name = "越权", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Admin, password = "Password@1", active = true,
        });
        await ReadErrorAsync(memberCreate, 403);
        var managerCreate = await manager.PostAsJsonAsync("/api/users", new
        {
            username = "hacker", name = "越权", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Admin, password = "Password@1", active = true,
        });
        await ReadErrorAsync(managerCreate, 403);

        var allIncludeInactive = await alice.GetAsync("/api/users?activeOnly=false");
        await ReadErrorAsync(allIncludeInactive, 403);

        // 成员模糊搜索（姓名 / 用户名 / 部门 / 科室）
        var searchByName = await GetAsync<PagedResult<UserDto>>(alice, "/api/users/search?keyword=陈思");
        Assert.Equal(1, searchByName.Total);
        Assert.Equal("陈思远", searchByName.Items[0].Name);
        Assert.Equal("软件一科", searchByName.Items[0].SectionName);

        var searchBySection = await GetAsync<PagedResult<UserDto>>(alice, "/api/users/search?keyword=软件一科");
        Assert.Contains(searchBySection.Items, u => u.Id == Seed.AliceId);
        Assert.All(searchBySection.Items, u => Assert.Equal(Seed.SectionDevId, u.SectionId));

        var searchByDept = await GetAsync<PagedResult<UserDto>>(admin, $"/api/users/search?departmentId={Seed.DeptDevId}&sectionId={Seed.SectionDevId}&page=1&pageSize=2");
        Assert.Equal(2, searchByDept.Items.Count);
        Assert.True(searchByDept.Total >= 4);
        Assert.All(searchByDept.Items, u => Assert.Equal(Seed.SectionDevId, u.SectionId));

        var memberAllStatus = await alice.GetAsync("/api/users/search?status=all");
        await ReadErrorAsync(memberAllStatus, 403);

        // 不能停用自己；最后一名管理员不能被降级
        var deactivateSelf = await admin.PutAsJsonAsync($"/api/users/{Seed.AdminId}", new
        {
            name = "林知远", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Admin, active = false, password = (string?)null,
        });
        var deactivateSelfError = await ReadErrorAsync(deactivateSelf, 400);
        Assert.Equal("CANNOT_DEACTIVATE_SELF", deactivateSelfError.Code);

        var demoteLastAdmin = await admin.PutAsJsonAsync($"/api/users/{Seed.AdminId}", new
        {
            name = "林知远", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Member, active = true, password = (string?)null,
        });
        var demoteError = await ReadErrorAsync(demoteLastAdmin, 409);
        Assert.Equal("LAST_ADMIN", demoteError.Code);

        // 管理员更新成员部门与科室（不修改密码时旧密码仍可用）
        var update = await admin.PutAsJsonAsync($"/api/users/{created.Id}", new
        {
            name = "新同学改名", departmentId = Seed.DeptQaId, sectionId = Seed.SectionQaId,
            role = Roles.Member, active = true, password = (string?)null,
        });
        var updated = await ReadAsync<UserDto>(update);
        Assert.Equal("新同学改名", updated.Name);
        Assert.Equal("测试验证部", updated.DepartmentName);
        Assert.Equal("测试一科", updated.SectionName);
        await ClientForAsync("newbie", "Password@1");

        var activeList = await GetAsync<IReadOnlyList<UserDto>>(alice, "/api/users");
        Assert.DoesNotContain(activeList, u => !u.Active);
        Assert.All(activeList, u => Assert.NotNull(u.SectionName));
    }

    [Fact]
    public async Task Admin_CanSetOrResetAnyPassword_AndPreviousTokensBecomeInvalid()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var anon = AnonymousClient();

        var create = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "pwduser", name = "密码测试", departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId, role = Roles.Member, password = "Password@1", active = true,
        });
        var user = await ReadAsync<UserDto>(create);
        var oldClient = await ClientForAsync("pwduser", "Password@1");

        // 非管理员与非法参数
        var forbidden = await alice.PostAsJsonAsync($"/api/users/{user.Id}/reset-password", new { mode = "reset", newPassword = (string?)null });
        await ReadErrorAsync(forbidden, 403);
        var badMode = await admin.PostAsJsonAsync($"/api/users/{user.Id}/reset-password", new { mode = "bogus", newPassword = "NewPass@2026" });
        var badModeError = await ReadErrorAsync(badMode, 400);
        Assert.Equal("INVALID_RESET_MODE", badModeError.Code);
        var shortPassword = await admin.PostAsJsonAsync($"/api/users/{user.Id}/reset-password", new { mode = "set", newPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, shortPassword.StatusCode);
        var missingUser = await admin.PostAsJsonAsync("/api/users/999999/reset-password", new { mode = "reset", newPassword = (string?)null });
        await ReadErrorAsync(missingUser, 404);

        // 模式一：修改为指定密码 —— 旧密码与旧令牌立即失效，新密码可登录
        var set = await admin.PostAsJsonAsync($"/api/users/{user.Id}/reset-password", new { mode = "set", newPassword = "NewPass@2026" });
        var setResult = await ReadAsync<ResetPasswordResponse>(set);
        Assert.Equal("set", setResult.Mode);
        Assert.Null(setResult.TemporaryPassword);

        var oldPasswordLogin = await anon.PostAsJsonAsync("/api/auth/login", new { username = "pwduser", password = "Password@1" });
        await ReadErrorAsync(oldPasswordLogin, 401);
        var oldTokenMe = await oldClient.GetAsync("/api/auth/me");
        await ReadErrorAsync(oldTokenMe, 401);

        var newClient = await ClientForAsync("pwduser", "NewPass@2026");
        Assert.Equal("pwduser", (await GetAsync<CurrentUserDto>(newClient, "/api/auth/me")).Username);

        // 模式二：复位为随机临时密码 —— 返回一次临时密码，新密码可登录，前一个令牌失效
        var reset = await admin.PostAsJsonAsync($"/api/users/{user.Id}/reset-password", new { mode = "reset", newPassword = (string?)null });
        var resetResult = await ReadAsync<ResetPasswordResponse>(reset);
        Assert.Equal("reset", resetResult.Mode);
        Assert.NotNull(resetResult.TemporaryPassword);
        Assert.True(resetResult.TemporaryPassword!.Length >= 10);
        Assert.Matches("[A-Z]", resetResult.TemporaryPassword);
        Assert.Matches("[a-z]", resetResult.TemporaryPassword);
        Assert.Matches("[0-9]", resetResult.TemporaryPassword);

        var previousClientInvalid = await newClient.GetAsync("/api/auth/me");
        await ReadErrorAsync(previousClientInvalid, 401);
        var previousPasswordInvalid = await anon.PostAsJsonAsync("/api/auth/login", new { username = "pwduser", password = "NewPass@2026" });
        await ReadErrorAsync(previousPasswordInvalid, 401);
        await ClientForAsync("pwduser", resetResult.TemporaryPassword);
    }

    [Fact]
    public async Task MovingUserToAnotherDepartmentAndSection_SyncsTasksLogsHistoryAndBoardScope()
    {
        var alice = await ClientForAsync("alice");
        var admin = await ClientForAsync("admin");
        var devManager = await ClientForAsync("manager");
        var qaManager = await ClientForAsync("manager2");

        var task = await CreateTaskAsync(alice, Seed.AliceId, "跨部门任务");
        await TransitionAsync(alice, task.Id, TaskStatuses.InProgress);
        var log = await LogAsync(alice, task.Id, 2m);

        var move = await admin.PutAsJsonAsync($"/api/users/{Seed.AliceId}", new
        {
            name = "陈思远", departmentId = Seed.DeptQaId, sectionId = Seed.SectionQaId,
            role = Roles.Member, active = true, password = (string?)null,
        });
        Assert.Equal(HttpStatusCode.OK, move.StatusCode);

        var movedTask = await GetAsync<TaskDto>(admin, $"/api/tasks/{task.Id}");
        Assert.Equal(Seed.DeptQaId, movedTask.DepartmentId);
        Assert.Equal("测试验证部", movedTask.DepartmentName);
        Assert.Equal(Seed.SectionQaId, movedTask.SectionId);
        Assert.Equal("测试一科", movedTask.SectionName);

        var row = await WithDbAsync(async db => new
        {
            TaskDept = await db.Tasks.Where(t => t.Id == task.Id).Select(t => t.DepartmentId).SingleAsync(),
            TaskSection = await db.Tasks.Where(t => t.Id == task.Id).Select(t => t.SectionId).SingleAsync(),
            LogDept = await db.WorkLogs.Where(w => w.Id == log.Id).Select(w => w.DepartmentId).SingleAsync(),
            LogSection = await db.WorkLogs.Where(w => w.Id == log.Id).Select(w => w.SectionId).SingleAsync(),
            HistoryDepts = await db.TaskStatusHistories.Where(h => h.TaskId == task.Id).Select(h => h.DepartmentId).ToListAsync(),
            HistorySections = await db.TaskStatusHistories.Where(h => h.TaskId == task.Id).Select(h => h.SectionId).ToListAsync(),
            SnapshotDept = await db.BoardSnapshots
                .Where(s => s.UserId == Seed.AliceId && s.SnapshotDate == Today)
                .Select(s => s.DepartmentId).SingleAsync(),
            SnapshotSection = await db.BoardSnapshots
                .Where(s => s.UserId == Seed.AliceId && s.SnapshotDate == Today)
                .Select(s => s.SectionId).SingleAsync(),
        });
        Assert.Equal(Seed.DeptQaId, row.TaskDept);
        Assert.Equal(Seed.SectionQaId, row.TaskSection);
        Assert.Equal(Seed.DeptQaId, row.LogDept);
        Assert.Equal(Seed.SectionQaId, row.LogSection);
        Assert.All(row.HistoryDepts, d => Assert.Equal(Seed.DeptQaId, d));
        Assert.All(row.HistorySections, s => Assert.Equal(Seed.SectionQaId, s));
        Assert.Equal(Seed.DeptQaId, row.SnapshotDept);
        Assert.Equal(Seed.SectionQaId, row.SnapshotSection);

        var board = await GetAsync<BoardSnapshotData>(admin, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal(Seed.DeptQaId, board.User.DepartmentId);
        Assert.Equal("测试验证部", board.User.DepartmentName);
        Assert.Equal(Seed.SectionQaId, board.User.SectionId);
        Assert.Equal("测试一科", board.User.SectionName);

        // 原部门经理失去权限，新部门经理获得权限
        var oldManagerPatch = await devManager.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Blocked, blockedReason = "尝试越权", note = (string?)null });
        await ReadErrorAsync(oldManagerPatch, 403);
        var newManagerPatch = await qaManager.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Blocked, blockedReason = "跨部门重新分配", note = (string?)null });
        Assert.Equal(HttpStatusCode.OK, newManagerPatch.StatusCode);
    }
}
