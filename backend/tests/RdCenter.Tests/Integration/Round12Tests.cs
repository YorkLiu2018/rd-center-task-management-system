using System.Net;
using System.Net.Http.Json;
using System.Text;
using ClosedXML.Excel;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round12Tests : IntegrationTestBase
{
    public Round12Tests(IntegrationTestFixture fixture) : base(fixture) { }

    private static object NewUser(string username, string name, string role, long departmentId, long sectionId, string password = "Password@1") =>
        new { username, name, departmentId, sectionId, role, password, active = true };

    private static object UserEdit(long departmentId, long sectionId, string name, string role, bool active = true, string? password = null) =>
        new { name, departmentId, sectionId, role, active, password };

    private static string FileNameOf(HttpResponseMessage response)
    {
        var disposition = response.Content.Headers.ContentDisposition;
        var raw = disposition?.FileNameStar ?? disposition?.FileName ?? string.Empty;
        return raw.Trim('"');
    }

    [Fact]
    public async Task RolesConfig_Crud_AndCustomRolesWorkInMemberManagementAndPermissions()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var manager = await ClientForAsync("manager");

        // 登录用户可读角色选项（含内置三角色）；匿名 401；非管理员不可维护角色配置
        var options = await GetAsync<List<RoleOptionDto>>(alice, "/api/roles");
        Assert.Contains(options, r => r.Code == Roles.Admin && r.Name == "管理员" && r.Level == Roles.Admin && r.Active && r.IsSystem);
        Assert.Contains(options, r => r.Code == Roles.Manager && r.Name == "部门经理" && r.Level == Roles.Manager);
        Assert.Contains(options, r => r.Code == Roles.Member && r.Name == "成员" && r.Level == Roles.Member);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/roles"), 401);
        await ReadErrorAsync(await alice.GetAsync("/api/config/roles"), 403);
        await ReadErrorAsync(await manager.PostAsJsonAsync("/api/config/roles", new { name = "总监", level = "manager", sortOrder = 40, active = true }), 403);

        // 新增自定义角色（部门经理权限级别）
        var director = await ReadAsync<RoleAdminDto>(await admin.PostAsJsonAsync("/api/config/roles",
            new { name = "总监", level = "manager", sortOrder = 40, active = true }));
        Assert.StartsWith("role_", director.Code);
        Assert.True(director.Code.Length <= 32);
        Assert.Equal("总监", director.Name);
        Assert.Equal(Roles.Manager, director.Level);
        Assert.True(director.Active);
        Assert.False(director.IsSystem);
        Assert.Equal(0, director.UserCount);
        Assert.Equal("ROLE_EXISTS", (await ReadErrorAsync(
            await admin.PostAsJsonAsync("/api/config/roles", new { name = "总监", level = "member", sortOrder = 41, active = true }), 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/roles", new { name = "", level = "manager", sortOrder = 41, active = true }), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/roles", new { name = "越权级别", level = "boss", sortOrder = 41, active = true }), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/roles", new { name = "非法排序", level = "member", sortOrder = 10000, active = true }), 400);

        // 新角色出现在角色下拉选项中
        var optionsAfterCreate = await GetAsync<List<RoleOptionDto>>(alice, "/api/roles");
        Assert.Contains(optionsAfterCreate, r => r.Code == director.Code && r.Name == "总监" && r.Active);

        // 成员管理中可选用自定义角色
        var directorUser = await ReadAsync<UserDto>(await admin.PostAsJsonAsync("/api/users",
            NewUser("director1", "王总监", director.Code, Seed.DeptDevId, Seed.SectionDevId)));
        Assert.Equal(director.Code, directorUser.Role);
        var directorClient = await ClientForAsync("director1", "Password@1");
        var me = await GetAsync<CurrentUserDto>(directorClient, "/api/auth/me");
        Assert.Equal(director.Code, me.Role);
        Assert.Equal("总监", me.RoleName);
        Assert.Equal(Roles.Manager, me.RoleLevel);

        // 角色权限按权限级别模板生效：总监（部门经理级别）只能给本部门成员分配任务
        var ownDeptTask = await CreateTaskAsync(directorClient, Seed.AliceId, "总监分配的本部门任务");
        Assert.Equal(Seed.AliceId, ownDeptTask.AssigneeId);
        await ReadErrorAsync(await directorClient.PostAsJsonAsync("/api/tasks", new
        {
            title = "跨部门任务", description = "x", assigneeId = Seed.GraceId, estimatedHours = 4m, dueDate = Today.AddDays(2),
        }), 403);
        // 部门经理级别不能访问系统配置
        await ReadErrorAsync(await directorClient.GetAsync("/api/config/roles"), 403);

        // 成员调整角色且权限级别变化后，旧令牌立即失效并需重新登录获取新权限
        var staff = await ReadAsync<UserDto>(await admin.PostAsJsonAsync("/api/users",
            NewUser("staff1", "李工", Roles.Member, Seed.DeptDevId, Seed.SectionDevId)));
        var staffClient = await ClientForAsync("staff1", "Password@1");
        var promoted = await ReadAsync<UserDto>(await admin.PutAsJsonAsync($"/api/users/{staff.Id}",
            UserEdit(Seed.DeptDevId, Seed.SectionDevId, "李工", director.Code)));
        Assert.Equal(director.Code, promoted.Role);
        await ReadErrorAsync(await staffClient.GetAsync("/api/auth/me"), 401);
        var staffRelogin = await ClientForAsync("staff1", "Password@1");
        var staffMe = await GetAsync<CurrentUserDto>(staffRelogin, "/api/auth/me");
        Assert.Equal("总监", staffMe.RoleName);
        Assert.Equal(Roles.Manager, staffMe.RoleLevel);

        // 不存在的角色不能分配
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/users",
            NewUser("badrole", "坏角色", "ghost", Seed.DeptDevId, Seed.SectionDevId)), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/users",
            NewUser("badrole", "坏角色", "", Seed.DeptDevId, Seed.SectionDevId)), 400);

        // 被成员引用的角色不能删除
        var inUse = await admin.DeleteAsync($"/api/config/roles/{director.Id}");
        var inUseError = await ReadErrorAsync(inUse, 409);
        Assert.Equal("ROLE_IN_USE", inUseError.Code);
        Assert.Contains("2", inUseError.Message);

        // 成员管理按自定义角色筛选
        var byRole = await GetAsync<PagedResult<UserDto>>(admin, $"/api/users/search?role={director.Code}&status=all");
        Assert.Equal(2, byRole.Total);
        Assert.All(byRole.Items, u => Assert.Equal(director.Code, u.Role));
        await ReadErrorAsync(await admin.GetAsync("/api/users/search?role=ghost&status=all"), 400);

        // 重命名并停用角色：停用后不能再分配给新成员，但已引用成员保持原角色可正常编辑
        var updated = await ReadAsync<RoleAdminDto>(await admin.PutAsJsonAsync($"/api/config/roles/{director.Id}",
            new { name = "技术总监", level = "manager", sortOrder = 45, active = false }));
        Assert.Equal("技术总监", updated.Name);
        Assert.False(updated.Active);
        Assert.Equal(2, updated.UserCount);
        var disabledAssign = await admin.PostAsJsonAsync("/api/users",
            NewUser("director2", "赵总监", director.Code, Seed.DeptDevId, Seed.SectionDevId));
        Assert.Equal("ROLE_INACTIVE", (await ReadErrorAsync(disabledAssign, 400)).Code);
        var keepExisting = await ReadAsync<UserDto>(await admin.PutAsJsonAsync($"/api/users/{directorUser.Id}",
            UserEdit(Seed.DeptDevId, Seed.SectionDevId, "王总监（技术）", director.Code)));
        Assert.Equal("王总监（技术）", keepExisting.Name);
        Assert.Equal(director.Code, keepExisting.Role);
        var optionsWithInactive = await GetAsync<List<RoleOptionDto>>(alice, "/api/roles");
        Assert.Contains(optionsWithInactive, r => r.Code == director.Code && r.Name == "技术总监" && !r.Active);

        // 未被引用的自定义角色可以删除
        var tempRole = await ReadAsync<RoleAdminDto>(await admin.PostAsJsonAsync("/api/config/roles",
            new { name = "临时角色", level = "member", sortOrder = 90, active = true }));
        var deleted = await admin.DeleteAsync($"/api/config/roles/{tempRole.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.DoesNotContain(await GetAsync<List<RoleOptionDto>>(alice, "/api/roles"), r => r.Code == tempRole.Code);

        // 内置角色保护：不能删除、不能修改权限级别，但可以改名/排序
        var memberRole = (await GetAsync<List<RoleAdminDto>>(admin, "/api/config/roles")).First(r => r.Code == Roles.Member);
        Assert.Equal("ROLE_SYSTEM", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/roles/{memberRole.Id}"), 409)).Code);
        var locked = await admin.PutAsJsonAsync($"/api/config/roles/{memberRole.Id}",
            new { name = "成员", level = "manager", sortOrder = 30, active = true });
        Assert.Equal("ROLE_SYSTEM_LEVEL_LOCKED", (await ReadErrorAsync(locked, 409)).Code);

        // 角色批量修改（启停 + 排序）
        var groupA = await ReadAsync<RoleAdminDto>(await admin.PostAsJsonAsync("/api/config/roles",
            new { name = "组长A", level = "member", sortOrder = 50, active = true }));
        var groupB = await ReadAsync<RoleAdminDto>(await admin.PostAsJsonAsync("/api/config/roles",
            new { name = "组长B", level = "member", sortOrder = 51, active = true }));
        var batch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/config/roles/batch-update", new
        {
            ids = new[] { groupA.Id, groupB.Id },
            changes = new { setActive = true, active = false, setSortOrder = true, sortOrder = 88 },
        }));
        Assert.Equal(2, batch.Affected);
        var allRoles = await GetAsync<List<RoleAdminDto>>(admin, "/api/config/roles");
        Assert.All(allRoles.Where(r => r.Id == groupA.Id || r.Id == groupB.Id), r =>
        {
            Assert.False(r.Active);
            Assert.Equal(88, r.SortOrder);
        });
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/roles/batch-update", new
        {
            ids = new[] { groupA.Id }, changes = new { },
        }), 400);
        await ReadErrorAsync(await manager.PostAsJsonAsync("/api/config/roles/batch-update", new
        {
            ids = new[] { groupA.Id }, changes = new { setActive = true, active = true },
        }), 403);

        // 至少保留一个启用中的角色
        var activeIds = allRoles.Where(r => r.Active).Select(r => r.Id).ToArray();
        var disableAll = await admin.PostAsJsonAsync("/api/config/roles/batch-update", new
        {
            ids = activeIds, changes = new { setActive = true, active = false },
        });
        Assert.Equal("ROLE_REQUIRED", (await ReadErrorAsync(disableAll, 409)).Code);
    }

    [Fact]
    public async Task CustomAdminRole_GrantsAdminCapabilities_AndLevelChangeRevokesToken()
    {
        var admin = await ClientForAsync("admin");
        var opsRole = await ReadAsync<RoleAdminDto>(await admin.PostAsJsonAsync("/api/config/roles",
            new { name = "运维管理员", level = "admin", sortOrder = 40, active = true }));
        var opsUser = await ReadAsync<UserDto>(await admin.PostAsJsonAsync("/api/users",
            NewUser("ops", "运维管理员", opsRole.Code, Seed.DeptDevId, Seed.SectionDevId)));
        Assert.Equal(opsRole.Code, opsUser.Role);

        var ops = await ClientForAsync("ops", "Password@1");
        var me = await GetAsync<CurrentUserDto>(ops, "/api/auth/me");
        Assert.Equal("运维管理员", me.RoleName);
        Assert.Equal(Roles.Admin, me.RoleLevel);

        // 自定义管理员角色拥有管理员接口与成员/反馈管理权限
        var roleList = await GetAsync<List<RoleAdminDto>>(ops, "/api/config/roles");
        Assert.Contains(roleList, r => r.Code == opsRole.Code && r.Level == Roles.Admin);
        var newUser = await ReadAsync<UserDto>(await ops.PostAsJsonAsync("/api/users",
            NewUser("opsmember", "成员甲", Roles.Member, Seed.DeptDevId, Seed.SectionDevId)));
        Assert.Equal(Roles.Member, newUser.Role);
        var feedback = await ReadAsync<FeedbackDto>(await ops.PostAsJsonAsync("/api/feedback",
            new { title = "管理员处理测试", content = "<p>测试内容</p>", category = "issue" }));
        var resolved = await ReadAsync<FeedbackDto>(await ops.PatchAsJsonAsync($"/api/feedback/{feedback.Id}/status",
            new { status = FeedbackStatuses.Resolved, handlerNote = "已处理" }));
        Assert.Equal(FeedbackStatuses.Resolved, resolved.Status);
        Assert.Equal(opsUser.Id, resolved.ResolvedById);
        Assert.Equal("运维管理员", resolved.ResolvedByName);

        // 角色权限级别 admin → manager 后，该角色成员旧令牌失效，重新登录后不再具备管理员权限
        var demoted = await ReadAsync<RoleAdminDto>(await admin.PutAsJsonAsync($"/api/config/roles/{opsRole.Id}",
            new { name = "运维管理员", level = Roles.Manager, sortOrder = 40, active = true }));
        Assert.Equal(Roles.Manager, demoted.Level);
        await ReadErrorAsync(await ops.GetAsync("/api/auth/me"), 401);
        var opsRelogin = await ClientForAsync("ops", "Password@1");
        var meAfter = await GetAsync<CurrentUserDto>(opsRelogin, "/api/auth/me");
        Assert.Equal(Roles.Manager, meAfter.RoleLevel);
        await ReadErrorAsync(await opsRelogin.GetAsync("/api/config/roles"), 403);
        await ReadErrorAsync(await opsRelogin.PatchAsJsonAsync($"/api/feedback/{feedback.Id}/status",
            new { status = FeedbackStatuses.Pending }), 403);
    }

    [Fact]
    public async Task RichTextStyles_AreControlledByWhitelist()
    {
        var admin = await ClientForAsync("admin");
        var dirty = "<p style=\"color: #ff0000; background-color: rgb(255, 255, 0); font-size: 18px; font-family: Georgia; " +
                    "position: fixed; background-image: url(javascript:alert(1)); width: 9999px\">" +
                    "<span style=\"color:#00aa00;font-size: 99px;font-family: EvilFont, Arial;text-align:center\">彩色文字</span>" +
                    "<span style=\"background-color: #ffff0080\">半透明</span>" +
                    "<span onclick=\"alert(1)\" style=\"color: red\">非法值</span><script>alert(2)</script></p>";
        var task = await ReadAsync<TaskDto>(await admin.PostAsJsonAsync("/api/tasks", new
        {
            title = "富文本样式任务",
            description = dirty,
            assigneeId = Seed.AliceId,
            estimatedHours = 8m,
            dueDate = Today.AddDays(2),
            parentTaskId = (long?)null,
            projectId = (long?)null,
        }));
        Assert.NotNull(task.Description);
        var compact = task.Description!.Replace(" ", "");
        Assert.Contains("color:#ff0000", compact);
        Assert.Contains("background-color:rgb(255,255,0)", compact);
        Assert.Contains("font-size:18px", compact);
        Assert.Contains("font-family:Georgia", compact);
        Assert.Contains("color:#00aa00", compact);
        Assert.DoesNotContain("99px", compact);
        Assert.DoesNotContain("EvilFont", compact, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("text-align", compact, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("position", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("width", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("url(", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("javascript:", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("onclick", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<script", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("#ffff0080", compact);
        Assert.Contains("彩色文字", task.Description);
    }

    [Fact]
    public async Task Feedback_LifecycleFiltersAnalyticsExportAndPermissions()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var manager = await ClientForAsync("manager");
        var manager2 = await ClientForAsync("manager2");

        // 创建校验
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/feedback", new { title = "", content = "<p>x</p>", category = "issue" }), 400);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/feedback", new { title = "空内容", content = "<p><br></p>", category = "issue" }), 400);
        var badCategory = await alice.PostAsJsonAsync("/api/feedback", new { title = "坏类型", content = "<p>内容</p>", category = "bug" });
        Assert.Equal("INVALID_FEEDBACK_CATEGORY", (await ReadErrorAsync(badCategory, 400)).Code);
        await ReadErrorAsync(await AnonymousClient().PostAsJsonAsync("/api/feedback", new { title = "匿名", content = "<p>x</p>", category = "issue" }), 401);

        // 提交反馈（含富文本样式与 XSS 清洗）
        var dirty = "<p style=\"color: #ff0000; font-size: 18px; background-color: #ffff00\">看板加载很慢" +
                    "<script>alert(1)</script><span style=\"position:fixed;color:#00aa00\">重点</span></p>";
        var f1 = await ReadAsync<FeedbackDto>(await alice.PostAsJsonAsync("/api/feedback",
            new { title = "看板加载很慢", content = dirty, category = "issue" }));
        Assert.Equal(FeedbackStatuses.Pending, f1.Status);
        Assert.Equal("待处理", f1.StatusLabel);
        Assert.Equal(FeedbackCategories.Issue, f1.Category);
        Assert.Equal("问题反馈", f1.CategoryLabel);
        Assert.Equal(Seed.AliceId, f1.SubmitterId);
        Assert.Equal("陈思远", f1.SubmitterName);
        Assert.Equal("alice", f1.SubmitterUsername);
        Assert.Equal(Seed.DeptDevId, f1.DepartmentId);
        Assert.Equal("软件开发部", f1.DepartmentName);
        Assert.Equal(Seed.SectionDevId, f1.SectionId);
        Assert.Equal("软件一科", f1.SectionName);
        Assert.Null(f1.ResolvedAt);
        Assert.Null(f1.ResolvedById);
        Assert.True(f1.CanEdit);
        Assert.False(f1.CanManage);
        Assert.Contains("color:#00aa00", f1.Content.Replace(" ", ""));
        Assert.Contains("font-size:18px", f1.Content.Replace(" ", ""));
        Assert.DoesNotContain("position", f1.Content, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<script", f1.Content, StringComparison.OrdinalIgnoreCase);

        var f2 = await ReadAsync<FeedbackDto>(await bob.PostAsJsonAsync("/api/feedback",
            new { title = "希望支持导出PDF", content = "<p>报表希望支持 PDF 导出</p>", category = "suggestion" }));
        var f3 = await ReadAsync<FeedbackDto>(await manager2.PostAsJsonAsync("/api/feedback",
            new { title = "登录页优化", content = "<p>登录页文案调整</p>", category = "other" }));
        Assert.Equal(Seed.DeptQaId, f3.DepartmentId);
        Assert.Equal("测试验证部", f3.DepartmentName);

        // 编辑权限：他人不可编辑，提交人可编辑未解决反馈，管理员可编辑；已解决不可编辑
        await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/feedback/{f1.Id}",
            new { title = "篡改", content = "<p>篡改</p>", category = "issue" }), 403);
        var editedByOwner = await ReadAsync<FeedbackDto>(await alice.PutAsJsonAsync($"/api/feedback/{f1.Id}",
            new { title = "看板加载很慢（补充）", content = "<p>切换人员时加载超过 5 秒</p>", category = "issue" }));
        Assert.Equal("看板加载很慢（补充）", editedByOwner.Title);

        // 列表与高级查询
        var all = await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback");
        Assert.Equal(3, all.Total);
        Assert.Equal(f1.Id, all.Items.First(i => i.Id == f1.Id).Id);
        Assert.True((await GetAsync<FeedbackDto>(admin, $"/api/feedback/{f3.Id}")).CanManage);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?keyword=PDF")).Total);
        Assert.Equal(f1.Id, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?keyword={Uri.EscapeDataString("加载超过")}")).Items[0].Id);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?keyword={Uri.EscapeDataString("赵一鸣")}")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?category=suggestion")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?category=other")).Total);
        Assert.Equal(3, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?status=pending")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?submitterId={Seed.BobId}")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?departmentId={Seed.DeptQaId}")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?sectionId=" + Seed.SectionQaId)).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?departmentKeyword={Uri.EscapeDataString("测试")}")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?submitterKeyword=ali")).Total);
        Assert.Equal(3, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")).Total);
        Assert.Equal(0, (await GetAsync<PagedResult<FeedbackDto>>(alice, $"/api/feedback?to={Today.AddDays(-1):yyyy-MM-dd}")).Total);
        Assert.Equal(1, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?keyword=登录&category=other&status=pending")).Total);
        Assert.Equal(0, (await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback?keyword=登录&category=issue")).Total);
        Assert.Equal("INVALID_FEEDBACK_CATEGORY", (await ReadErrorAsync(await alice.GetAsync("/api/feedback?category=bug"), 400)).Code);
        Assert.Equal("INVALID_FEEDBACK_STATUS", (await ReadErrorAsync(await alice.GetAsync("/api/feedback?status=closed"), 400)).Code);
        Assert.Equal("INVALID_DATE_RANGE", (await ReadErrorAsync(await alice.GetAsync($"/api/feedback?from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}"), 400)).Code);
        Assert.Equal("USER_NOT_FOUND", (await ReadErrorAsync(await alice.GetAsync("/api/feedback?submitterId=999999"), 400)).Code);
        Assert.Equal("DEPARTMENT_NOT_FOUND", (await ReadErrorAsync(await alice.GetAsync("/api/feedback?departmentId=999999"), 400)).Code);

        // 全选 ID（筛选范围内）
        var allIds = await GetAsync<List<long>>(alice, "/api/feedback/ids");
        Assert.Equal(3, allIds.Count);
        var resolvedIds = await GetAsync<List<long>>(admin, "/api/feedback/ids?status=resolved");
        Assert.Empty(resolvedIds);

        // 状态管理权限：普通成员 / 部门经理不能处理或删除
        await ReadErrorAsync(await bob.PatchAsJsonAsync($"/api/feedback/{f1.Id}/status", new { status = "resolved" }), 403);
        await ReadErrorAsync(await manager.PatchAsJsonAsync($"/api/feedback/{f1.Id}/status", new { status = "resolved" }), 403);
        await ReadErrorAsync(await alice.DeleteAsync($"/api/feedback/{f1.Id}"), 403);
        await ReadErrorAsync(await bob.PostAsJsonAsync("/api/feedback/batch-status", new { ids = new[] { f1.Id }, status = "resolved" }), 403);
        await ReadErrorAsync(await bob.PostAsJsonAsync("/api/feedback/batch-delete", new { ids = new[] { f1.Id } }), 403);

        // 管理员处理：进行中 → 已解决；已解决记录解决时间 / 处理人 / 处理说明
        Assert.Equal("INVALID_FEEDBACK_STATUS", (await ReadErrorAsync(
            await admin.PatchAsJsonAsync($"/api/feedback/{f1.Id}/status", new { status = "done" }), 400)).Code);
        var inProgress = await ReadAsync<FeedbackDto>(await admin.PatchAsJsonAsync($"/api/feedback/{f1.Id}/status",
            new { status = FeedbackStatuses.InProgress, handlerNote = "排查中" }));
        Assert.Equal(FeedbackStatuses.InProgress, inProgress.Status);
        Assert.Equal("处理中", inProgress.StatusLabel);
        Assert.Equal("排查中", inProgress.HandlerNote);
        Assert.Null(inProgress.ResolvedAt);
        Assert.Null(inProgress.ResolvedById);
        Assert.True(inProgress.CanManage);

        var resolved = await ReadAsync<FeedbackDto>(await admin.PatchAsJsonAsync($"/api/feedback/{f2.Id}/status",
            new { status = FeedbackStatuses.Resolved, handlerNote = "已支持 PDF 导出" }));
        Assert.Equal(FeedbackStatuses.Resolved, resolved.Status);
        Assert.Equal("已解决", resolved.StatusLabel);
        Assert.Equal("已支持 PDF 导出", resolved.HandlerNote);
        Assert.NotNull(resolved.ResolvedAt);
        Assert.Equal(Seed.AdminId, resolved.ResolvedById);
        Assert.Equal("林知远", resolved.ResolvedByName);
        Assert.False(resolved.CanEdit);
        Assert.True(resolved.CanManage);
        // 提交人视角打开已解决反馈不可编辑且无管理权限；管理员视角 CanManage 为 true
        var submitterView = await GetAsync<FeedbackDto>(bob, $"/api/feedback/{f2.Id}");
        Assert.False(submitterView.CanEdit);
        Assert.False(submitterView.CanManage);
        var adminView = await GetAsync<FeedbackDto>(admin, $"/api/feedback/{f2.Id}");
        Assert.True(adminView.CanManage);
        Assert.False(adminView.CanEdit);
        // 已解决后不能再编辑（提交人与管理员均受限）
        Assert.Equal("FEEDBACK_RESOLVED", (await ReadErrorAsync(
            await bob.PutAsJsonAsync($"/api/feedback/{f2.Id}", new { title = "改名", content = "<p>改名</p>", category = "suggestion" }), 409)).Code);
        Assert.Equal("FEEDBACK_RESOLVED", (await ReadErrorAsync(
            await admin.PutAsJsonAsync($"/api/feedback/{f2.Id}", new { title = "改名", content = "<p>改名</p>", category = "suggestion" }), 409)).Code);

        // 报表视图（动态匹配筛选条件）
        var analyticsAll = await GetAsync<FeedbackAnalyticsResponse>(alice, "/api/feedback/analytics");
        Assert.Equal(3, analyticsAll.Summary.Total);
        Assert.Equal(1, analyticsAll.Summary.Pending);
        Assert.Equal(1, analyticsAll.Summary.InProgress);
        Assert.Equal(1, analyticsAll.Summary.Resolved);
        Assert.Equal(33.3, analyticsAll.Summary.ResolvedRate, 1);
        Assert.Equal(3, analyticsAll.Categories.Count);
        var issueRow = analyticsAll.Categories.Single(c => c.Category == FeedbackCategories.Issue);
        Assert.Equal("问题反馈", issueRow.Label);
        Assert.Equal(1, issueRow.Total);
        Assert.Equal(1, issueRow.InProgress);
        var suggestionRow = analyticsAll.Categories.Single(c => c.Category == FeedbackCategories.Suggestion);
        Assert.Equal(1, suggestionRow.Resolved);
        var otherRow = analyticsAll.Categories.Single(c => c.Category == FeedbackCategories.Other);
        Assert.Equal(1, otherRow.Pending);
        Assert.Equal(2, analyticsAll.Departments.Single(d => d.DepartmentId == Seed.DeptDevId).Total);
        Assert.Equal(1, analyticsAll.Departments.Single(d => d.DepartmentId == Seed.DeptQaId).Total);
        Assert.Equal(3, analyticsAll.Submitters.Count);
        var aliceRow = analyticsAll.Submitters.Single(s => s.UserId == Seed.AliceId);
        Assert.Equal("陈思远", aliceRow.UserName);
        Assert.Equal("软件开发部", aliceRow.DepartmentName);
        Assert.Equal("软件一科", aliceRow.SectionName);
        Assert.Equal(1, aliceRow.InProgress);

        var analyticsFiltered = await GetAsync<FeedbackAnalyticsResponse>(alice,
            $"/api/feedback/analytics?departmentId={Seed.DeptQaId}&status=pending&keyword={Uri.EscapeDataString("登录")}");
        Assert.Equal(1, analyticsFiltered.Summary.Total);
        Assert.Equal(1, analyticsFiltered.Summary.Pending);
        Assert.Equal(0.0, analyticsFiltered.Summary.ResolvedRate);
        Assert.Equal("测试验证部", analyticsFiltered.DepartmentName);
        var filteredSubmitter = Assert.Single(analyticsFiltered.Submitters);
        Assert.Equal("唐立新", filteredSubmitter.UserName);
        var analyticsNoMatch = await GetAsync<FeedbackAnalyticsResponse>(alice, "/api/feedback/analytics?category=other&status=resolved");
        Assert.Equal(0, analyticsNoMatch.Summary.Total);
        Assert.Equal(0, analyticsNoMatch.Summary.ResolvedRate);

        // 导出 Excel / PDF（按当前筛选条件）
        Assert.Equal("INVALID_EXPORT_FORMAT", (await ReadErrorAsync(await alice.GetAsync("/api/feedback/export?format=docx"), 400)).Code);
        var xlsxResponse = await alice.GetAsync("/api/feedback/export?format=xlsx&category=issue");
        Assert.Equal(HttpStatusCode.OK, xlsxResponse.StatusCode);
        Assert.Contains("spreadsheetml", xlsxResponse.Content.Headers.ContentType?.MediaType ?? string.Empty);
        Assert.EndsWith(".xlsx", FileNameOf(xlsxResponse));
        var xlsxBytes = await xlsxResponse.Content.ReadAsByteArrayAsync();
        Assert.True(xlsxBytes.Length > 2000);
        using (var ms = new MemoryStream(xlsxBytes))
        using (var workbook = new XLWorkbook(ms))
        {
            var listSheet = workbook.Worksheet("意见反馈列表");
            Assert.Equal("标题", listSheet.Cell(1, 2).GetString());
            Assert.Equal("看板加载很慢（补充）", listSheet.Cell(2, 2).GetString());
            Assert.Equal("问题反馈", listSheet.Cell(2, 3).GetString());
            Assert.Equal("处理中", listSheet.Cell(2, 4).GetString());
            Assert.Equal("陈思远", listSheet.Cell(2, 5).GetString());
            Assert.Equal("软件开发部", listSheet.Cell(2, 7).GetString());
            Assert.Equal("排查中", listSheet.Cell(2, 12).GetString());
            Assert.Contains("切换人员时加载超过", listSheet.Cell(2, 13).GetString());
            Assert.Equal(2, listSheet.LastRowUsed()!.RowNumber());
            var summarySheet = workbook.Worksheet("统计摘要");
            var summaryText = string.Join("|", summarySheet.CellsUsed().Select(c => c.GetString()));
            Assert.Contains("核心指标", summaryText);
            Assert.Contains("按类型统计", summaryText);
            Assert.Contains("按部门统计", summaryText);
            Assert.Contains("按提交人统计", summaryText);
            Assert.Contains("问题反馈", summaryText);
        }

        var pdfResponse = await alice.GetAsync("/api/feedback/export?format=pdf&lang=zh");
        Assert.Equal(HttpStatusCode.OK, pdfResponse.StatusCode);
        Assert.Equal("application/pdf", pdfResponse.Content.Headers.ContentType?.MediaType);
        Assert.EndsWith(".pdf", FileNameOf(pdfResponse));
        var pdfBytes = await pdfResponse.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 4000);
        Assert.Equal("%PDF", Encoding.ASCII.GetString(pdfBytes, 0, 4));
        var pdfEn = await alice.GetAsync("/api/feedback/export?format=pdf&lang=en&status=resolved");
        var pdfEnBytes = await pdfEn.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF", Encoding.ASCII.GetString(pdfEnBytes, 0, 4));
        var xlsxEn = await alice.GetAsync("/api/feedback/export?format=xlsx&lang=en");
        using (var ms = new MemoryStream(await xlsxEn.Content.ReadAsByteArrayAsync()))
        using (var workbook = new XLWorkbook(ms))
        {
            Assert.NotNull(workbook.Worksheet("Feedback List"));
            Assert.NotNull(workbook.Worksheet("Summary"));
            Assert.Equal(4, workbook.Worksheet("Feedback List").LastRowUsed()!.RowNumber());
        }

        // 批量状态与批量删除（管理员）
        Assert.Equal("INVALID_FEEDBACK_STATUS", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/feedback/batch-status",
            new { ids = new[] { f3.Id }, status = "closed" }), 400)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/feedback/batch-status", new { ids = Array.Empty<long>(), status = "resolved" }), 400);
        Assert.Equal("FEEDBACK_NOT_FOUND", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/feedback/batch-status",
            new { ids = new[] { f3.Id, 999999L }, status = "resolved" }), 404)).Code);
        var batchResolved = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/feedback/batch-status",
            new { ids = new[] { f3.Id, f1.Id }, status = FeedbackStatuses.Resolved, handlerNote = "批量解决" }));
        Assert.Equal(2, batchResolved.Affected);
        var afterBatch = await GetAsync<FeedbackAnalyticsResponse>(admin, "/api/feedback/analytics");
        Assert.Equal(3, afterBatch.Summary.Resolved);
        Assert.Equal(100.0, afterBatch.Summary.ResolvedRate);
        var f1After = await GetAsync<FeedbackDto>(admin, $"/api/feedback/{f1.Id}");
        Assert.Equal(FeedbackStatuses.Resolved, f1After.Status);
        Assert.Equal("批量解决", f1After.HandlerNote);
        Assert.Equal(Seed.AdminId, f1After.ResolvedById);
        Assert.NotNull(f1After.ResolvedAt);

        // 重新打开已解决反馈会清除解决时间 / 处理人
        var reopened = await ReadAsync<FeedbackDto>(await admin.PatchAsJsonAsync($"/api/feedback/{f3.Id}/status",
            new { status = FeedbackStatuses.Pending }));
        Assert.Equal(FeedbackStatuses.Pending, reopened.Status);
        Assert.Null(reopened.ResolvedAt);
        Assert.Null(reopened.ResolvedById);
        Assert.Equal("批量解决", reopened.HandlerNote); // 未传 handlerNote 时保留原处理说明

        // 单条删除与批量删除
        var single = await admin.DeleteAsync($"/api/feedback/{f3.Id}");
        Assert.Equal(HttpStatusCode.NoContent, single.StatusCode);
        Assert.Equal("FEEDBACK_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync($"/api/feedback/{f3.Id}"), 404)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/feedback/batch-delete", new { ids = Array.Empty<long>() }), 400);
        Assert.Equal("FEEDBACK_NOT_FOUND", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/feedback/batch-delete",
            new { ids = new[] { 999999L } }), 404)).Code);
        var batchDeleted = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/feedback/batch-delete",
            new { ids = new[] { f1.Id, f2.Id } }));
        Assert.Equal(2, batchDeleted.Affected);
        var finalList = await GetAsync<PagedResult<FeedbackDto>>(alice, "/api/feedback");
        Assert.Equal(0, finalList.Total);
        var finalAnalytics = await GetAsync<FeedbackAnalyticsResponse>(alice, "/api/feedback/analytics");
        Assert.Equal(0, finalAnalytics.Summary.Total);
        Assert.Equal(0, finalAnalytics.Summary.ResolvedRate);
    }
}
