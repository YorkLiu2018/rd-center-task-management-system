using System.Net;
using System.Net.Http.Json;
using ClosedXML.Excel;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class ProjectAndLoadTests : IntegrationTestBase
{
    public ProjectAndLoadTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task Projects_AdminConfig_Uniqueness_PublicOptions_AndTaskAssociation()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        Assert.Empty(await GetAsync<IReadOnlyList<ProjectAdminDto>>(admin, "/api/config/projects"));
        await ReadErrorAsync(await alice.GetAsync("/api/config/projects"), 403);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/config/projects",
            new { customerName = "越权", projectCode = "X", projectNumber = "N", sortOrder = 1, active = true }), 403);

        var created = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = " 北辰汽车 ", projectCode = " BC-EPS ", projectNumber = " PRJ-2026-001 ", sortOrder = 10, active = true }));
        Assert.Equal("北辰汽车", created.CustomerName);
        Assert.Equal("BC-EPS", created.ProjectCode);
        Assert.Equal("PRJ-2026-001", created.ProjectNumber);
        Assert.True(created.Active);
        Assert.Equal(0, created.TaskCount);

        var inactive = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "远航新能源", projectCode = "YH-OLD", projectNumber = "PRJ-OLD", sortOrder = 20, active = false }));

        var dupCode = await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "重复", projectCode = "BC-EPS", projectNumber = "PRJ-NEW", sortOrder = 1, active = true });
        Assert.Equal("PROJECT_CODE_EXISTS", (await ReadErrorAsync(dupCode, 409)).Code);
        var dupNumber = await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "重复", projectCode = "NEW-CODE", projectNumber = "PRJ-2026-001", sortOrder = 1, active = true });
        Assert.Equal("PROJECT_NUMBER_EXISTS", (await ReadErrorAsync(dupNumber, 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = " ", projectCode = "A", projectNumber = "B", sortOrder = 1, active = true }), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "客户", projectCode = "A", projectNumber = "B", sortOrder = 10000, active = true }), 400);

        var publicActive = await GetAsync<IReadOnlyList<ProjectDto>>(alice, "/api/projects");
        Assert.Single(publicActive);
        Assert.Equal(created.Id, publicActive[0].Id);
        var publicAll = await GetAsync<IReadOnlyList<ProjectDto>>(alice, "/api/projects?includeInactive=true");
        Assert.Equal(2, publicAll.Count);

        // 创建任务并选择启用项目
        var createTask = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "项目关联任务", description = "验证项目字段", assigneeId = Seed.AliceId,
            estimatedHours = 4m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = created.Id,
        });
        var task = await ReadAsync<TaskDto>(createTask);
        Assert.Equal(created.Id, task.ProjectId);
        Assert.Equal("北辰汽车", task.CustomerName);
        Assert.Equal("BC-EPS", task.ProjectCode);
        Assert.Equal("PRJ-2026-001", task.ProjectNumber);

        // 停用项目 / 不存在项目不能用于新任务
        var inactiveTask = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "停用项目任务", description = (string?)null, assigneeId = Seed.AliceId,
            estimatedHours = 2m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = inactive.Id,
        });
        Assert.Equal("PROJECT_INACTIVE", (await ReadErrorAsync(inactiveTask, 400)).Code);
        var unknownTask = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "未知项目任务", description = (string?)null, assigneeId = Seed.AliceId,
            estimatedHours = 2m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = 999999L,
        });
        Assert.Equal("PROJECT_NOT_FOUND", (await ReadErrorAsync(unknownTask, 400)).Code);

        // 列表按项目过滤与关键字（匹配项目代号）模糊查询
        var filtered = await GetAsync<PagedResult<TaskDto>>(alice, $"/api/tasks?projectId={created.Id}&keyword=BC-EPS");
        Assert.Equal(1, filtered.Total);
        Assert.Equal(task.Id, filtered.Items[0].Id);
        Assert.Equal("软件一科", filtered.Items[0].SectionName);
        Assert.Equal("北辰汽车", filtered.Items[0].CustomerName);

        // 工时列表返回任务所属项目并支持项目过滤
        var log = await LogAsync(alice, task.Id, 1.5m, Today, "项目工时");
        var logs = await GetAsync<PagedResult<WorkLogDto>>(alice, $"/api/work-logs?projectId={created.Id}");
        var logRow = Assert.Single(logs.Items);
        Assert.Equal(log.Id, logRow.Id);
        Assert.Equal(created.Id, logRow.ProjectId);
        Assert.Equal("北辰汽车", logRow.ProjectCustomerName);
        Assert.Equal("BC-EPS", logRow.ProjectCode);
        Assert.Equal("PRJ-2026-001", logRow.ProjectNumber);
        var otherProjectLogs = await GetAsync<PagedResult<WorkLogDto>>(alice, $"/api/work-logs?projectId={inactive.Id}");
        Assert.Equal(0, otherProjectLogs.Total);

        // 更新项目并停用后：已有任务保留原项目可编辑，新任务不能再选择停用项目
        var updatedProject = await ReadAsync<ProjectAdminDto>(await admin.PutAsJsonAsync($"/api/config/projects/{created.Id}",
            new { customerName = "北辰汽车集团", projectCode = "BC-EPS", projectNumber = "PRJ-2026-001", sortOrder = 5, active = false }));
        Assert.Equal("北辰汽车集团", updatedProject.CustomerName);
        Assert.False(updatedProject.Active);
        Assert.Equal(1, updatedProject.TaskCount);

        var editTask = await ReadAsync<TaskDto>(await alice.PutAsJsonAsync($"/api/tasks/{task.Id}", new
        {
            title = task.Title, description = task.Description, assigneeId = Seed.AliceId,
            estimatedHours = 4m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = created.Id,
        }));
        Assert.Equal(created.Id, editTask.ProjectId);
        Assert.Equal("北辰汽车集团", editTask.CustomerName);

        var newTaskWithInactive = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "停用后再选项目", description = (string?)null, assigneeId = Seed.AliceId,
            estimatedHours = 2m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = created.Id,
        });
        Assert.Equal("PROJECT_INACTIVE", (await ReadErrorAsync(newTaskWithInactive, 400)).Code);
    }

    [Fact]
    public async Task LoadGroups_BatchMembers_WithCreatorOrAdminPermissions()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var admin = await ClientForAsync("admin");

        var created = await ReadAsync<LoadGroupDetailDto>(await alice.PostAsJsonAsync("/api/load/groups",
            new { name = " 软件一科 ", description = " 科室负荷观察 " }));
        Assert.Equal("软件一科", created.Name);
        Assert.Equal("科室负荷观察", created.Description);
        Assert.True(created.CanEdit);
        Assert.Empty(created.Members);

        var duplicate = await bob.PostAsJsonAsync("/api/load/groups", new { name = "软件一科", description = (string?)null });
        Assert.Equal("LOAD_GROUP_EXISTS", (await ReadErrorAsync(duplicate, 409)).Code);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/load/groups", new { name = " ", description = (string?)null }), 400);

        var withMembers = await ReadAsync<LoadGroupDetailDto>(await alice.PostAsJsonAsync(
            $"/api/load/groups/{created.Id}/members",
            new { userIds = new[] { Seed.AliceId, Seed.BobId, Seed.BobId } }));
        Assert.Equal(2, withMembers.Members.Count);
        Assert.Contains(withMembers.Members, m => m.UserId == Seed.AliceId && m.SectionName == "软件一科");
        Assert.Contains(withMembers.Members, m => m.UserId == Seed.BobId);
        Assert.True(withMembers.CanEdit);

        // 非创建者（普通成员）只读
        var bobList = await GetAsync<IReadOnlyList<LoadGroupDto>>(bob, "/api/load/groups");
        var groupForBob = Assert.Single(bobList);
        Assert.Equal(2, groupForBob.MemberCount);
        Assert.Equal("陈思远", groupForBob.CreatedByName);
        Assert.False(groupForBob.CanEdit);
        await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/load/groups/{created.Id}", new { name = "越权", description = (string?)null }), 403);
        await ReadErrorAsync(await bob.PostAsJsonAsync($"/api/load/groups/{created.Id}/members", new { userIds = new[] { Seed.GraceId } }), 403);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/load/groups/{created.Id}"), 403);

        await ReadErrorAsync(await alice.PostAsJsonAsync($"/api/load/groups/{created.Id}/members", new { userIds = new[] { 999999L } }), 400);
        var renamed = await ReadAsync<LoadGroupDetailDto>(await alice.PutAsJsonAsync($"/api/load/groups/{created.Id}",
            new { name = "软件一科核心组", description = "更新说明" }));
        Assert.Equal("软件一科核心组", renamed.Name);

        // 另一位成员创建的分组：alice 不能编辑；管理员可以编辑任意分组
        var bobGroup = await ReadAsync<LoadGroupDetailDto>(await bob.PostAsJsonAsync("/api/load/groups",
            new { name = "测试验证组", description = (string?)null }));
        Assert.False((await GetAsync<LoadGroupDetailDto>(alice, $"/api/load/groups/{bobGroup.Id}")).CanEdit);
        await ReadErrorAsync(await alice.PutAsJsonAsync($"/api/load/groups/{bobGroup.Id}", new { name = "越权改名", description = (string?)null }), 403);
        var adminRenamed = await ReadAsync<LoadGroupDetailDto>(await admin.PutAsJsonAsync($"/api/load/groups/{bobGroup.Id}",
            new { name = "测试验证项目组", description = "管理员维护" }));
        Assert.Equal("测试验证项目组", adminRenamed.Name);
        Assert.True(adminRenamed.CanEdit);
        var conflict = await alice.PutAsJsonAsync($"/api/load/groups/{created.Id}", new { name = "测试验证项目组", description = (string?)null });
        Assert.Equal("LOAD_GROUP_EXISTS", (await ReadErrorAsync(conflict, 409)).Code);

        var afterRemove = await ReadAsync<LoadGroupDetailDto>(await alice.DeleteAsync($"/api/load/groups/{created.Id}/members/{Seed.BobId}"));
        Assert.Single(afterRemove.Members);
        await ReadErrorAsync(await alice.DeleteAsync($"/api/load/groups/{created.Id}/members/{Seed.BobId}"), 404);

        var delete = await admin.DeleteAsync($"/api/load/groups/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        await ReadErrorAsync(await alice.GetAsync($"/api/load/groups/{created.Id}"), 404);
        await ReadErrorAsync(await alice.DeleteAsync($"/api/load/groups/{created.Id}"), 404);
    }

    [Fact]
    public async Task LoadOverview_DailyThresholds_TaskCounts_Granularities_GroupAndProjectScope_DefaultSort()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var grace = await ClientForAsync("grace");
        var manager = await ClientForAsync("manager");

        // 选用最近的工作日作为观察日，保证计划工时按工作日均摊口径生效
        var day = Today;
        while (day.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) day = day.AddDays(-1);

        var project = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "北辰汽车", projectCode = "BC-LOAD", projectNumber = "PRJ-LOAD", sortOrder = 1, active = true }));

        async Task<TaskDto> MakeTaskAsync(long assigneeId, string title, decimal estimated, bool withProject = false)
        {
            var response = await admin.PostAsJsonAsync("/api/tasks", new
            {
                title, description = (string?)null, assigneeId, estimatedHours = estimated,
                dueDate = Today, parentTaskId = (long?)null, projectId = withProject ? project.Id : (long?)null,
            });
            var created = await ReadAsync<TaskDto>(response);
            if (day != Today)
            {
                var moved = await admin.PutAsJsonAsync($"/api/tasks/{created.Id}", new
                {
                    title = created.Title, description = created.Description, assigneeId,
                    estimatedHours = estimated, dueDate = day, parentTaskId = (long?)null,
                    projectId = withProject ? project.Id : (long?)null,
                });
                created = await ReadAsync<TaskDto>(moved);
            }
            return created;
        }

        HttpClient OwnerClient(long userId)
        {
            if (userId == Seed.AliceId) return alice;
            if (userId == Seed.BobId) return bob;
            if (userId == Seed.GraceId) return grace;
            return manager;
        }

        async Task AddLoadAsync(long userId, string name, decimal plannedEstimate, decimal loggedHours, bool withProject = false)
        {
            // 计划任务（无工时，保持剩余计划工时 = plannedEstimate）
            await MakeTaskAsync(userId, $"{name}-计划", plannedEstimate, withProject);
            // 工时任务（实际工时扣减该任务剩余计划至 0，不影响计划合计）
            var logTask = await MakeTaskAsync(userId, $"{name}-工时", loggedHours, withProject);
            var owner = OwnerClient(userId);
            await LogAsync(owner, logTask.Id, loggedHours, day, $"{name}工时");
        }

        await AddLoadAsync(Seed.AliceId, "陈思远", 60m, 14m);
        await AddLoadAsync(Seed.BobId, "赵一鸣", 12m, 11m, withProject: true);
        await AddLoadAsync(Seed.GraceId, "许安然", 8m, 4m);
        await AddLoadAsync(Seed.ManagerId, "周明哲", 10m, 9m);

        var dayQuery = $"granularity=day&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}";
        var overview = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?{dayQuery}");
        Assert.Equal("day", overview.Granularity);
        Assert.Equal(day, overview.From);
        Assert.Equal(day, overview.To);
        var period = Assert.Single(overview.Periods);
        Assert.Equal(day.ToString("yyyy-MM-dd"), period.Key);
        Assert.Equal(1, period.Workdays);

        LoadUserRowDto Row(long userId) => overview.Users.Single(u => u.UserId == userId);

        var aliceRow = Row(Seed.AliceId);
        Assert.Equal(60m, aliceRow.PlannedHours);
        Assert.Equal(14m, aliceRow.ActualHours);
        Assert.Equal(60m, aliceRow.PlannedDailyAvg);
        Assert.Equal(14m, aliceRow.ActualDailyAvg);
        Assert.Equal("danger", aliceRow.PlannedLevel());
        Assert.Equal("danger", aliceRow.ActualLevel());
        Assert.Equal("danger", aliceRow.LoadLevel);
        Assert.Equal(2, aliceRow.TaskCount);
        Assert.Equal(2, aliceRow.OpenTaskCount);
        Assert.Equal(0, aliceRow.CompletedTaskCount);

        var bobRow = Row(Seed.BobId);
        Assert.Equal(12m, bobRow.PlannedHours);
        Assert.Equal(11m, bobRow.ActualHours);
        Assert.Equal("warning", bobRow.PlannedLevel());
        Assert.Equal("warning", bobRow.ActualLevel());
        Assert.Equal("warning", bobRow.LoadLevel);
        Assert.Equal(2, bobRow.TaskCount);

        var managerRow = Row(Seed.ManagerId);
        Assert.Equal(10m, managerRow.PlannedHours);
        Assert.Equal(9m, managerRow.ActualHours);
        Assert.Equal("normal", managerRow.PlannedLevel());
        Assert.Equal("normal", managerRow.ActualLevel());
        Assert.Equal("normal", managerRow.LoadLevel);

        var graceRow = Row(Seed.GraceId);
        Assert.Equal(8m, graceRow.PlannedHours);
        Assert.Equal(4m, graceRow.ActualHours);
        Assert.Equal("under", graceRow.PlannedLevel());
        Assert.Equal("under", graceRow.ActualLevel());
        Assert.Equal("under", graceRow.LoadLevel);

        // 未分配负荷的成员也出现在全员视图中（0 小时 < 9 → under）
        Assert.True(overview.Users.Count >= 6);
        var zeroRow = overview.Users.First(u => u.UserId != Seed.AliceId && u.UserId != Seed.BobId
            && u.UserId != Seed.GraceId && u.UserId != Seed.ManagerId);
        Assert.Equal(0m, zeroRow.PlannedHours);
        Assert.Equal(0m, zeroRow.ActualHours);
        Assert.Equal("under", zeroRow.LoadLevel);
        Assert.Equal("under", zeroRow.PlannedLevel());

        // 汇总
        Assert.Equal(overview.Users.Count, overview.Summary.UserCount);
        Assert.Equal(90m, overview.Summary.PlannedHours);
        Assert.Equal(38m, overview.Summary.ActualHours);
        Assert.Equal(90m, overview.Summary.PlannedDailyAvg);
        Assert.Equal(38m, overview.Summary.ActualDailyAvg);
        Assert.Equal(8, overview.Summary.TaskCount);
        Assert.Equal(8, overview.Summary.OpenTaskCount);

        // 默认按负荷严重程度自动排序：danger > warning > normal > under（同一级别按日均负荷降序）
        var indexOf = overview.Users.Select((u, idx) => (u.UserId, idx)).ToDictionary(x => x.UserId, x => x.idx);
        Assert.True(indexOf[Seed.AliceId] < indexOf[Seed.BobId]);
        Assert.True(indexOf[Seed.BobId] < indexOf[Seed.ManagerId]);
        Assert.True(indexOf[Seed.ManagerId] < indexOf[Seed.GraceId]);
        Assert.True(indexOf[Seed.GraceId] < indexOf[zeroRow.UserId]);

        // 指定排序：按实际日均降序
        var byActual = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?{dayQuery}&sort=actual");
        var actualIndex = byActual.Users.Select((u, idx) => (u.UserId, idx)).ToDictionary(x => x.UserId, x => x.idx);
        Assert.True(actualIndex[Seed.AliceId] < actualIndex[Seed.BobId]);
        Assert.True(actualIndex[Seed.BobId] < actualIndex[Seed.ManagerId]);
        Assert.True(actualIndex[Seed.ManagerId] < actualIndex[Seed.GraceId]);

        // 按项目筛选：仅统计该项目任务 / 工时，且范围限定为参与该项目的成员
        var projectOverview = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?{dayQuery}&projectId={project.Id}");
        var projectBob = Assert.Single(projectOverview.Users);
        Assert.Equal(Seed.BobId, projectBob.UserId);
        Assert.Equal(12m, projectBob.PlannedHours);
        Assert.Equal(11m, projectBob.ActualHours);
        Assert.Equal(2, projectBob.TaskCount);

        // 分组筛选：创建包含 Alice 与 Bob 的分组，仅返回这两人
        var group = await ReadAsync<LoadGroupDetailDto>(await admin.PostAsJsonAsync("/api/load/groups",
            new { name = "负荷对比小组", description = (string?)null }));
        await ReadAsync<LoadGroupDetailDto>(await admin.PostAsJsonAsync($"/api/load/groups/{group.Id}/members",
            new { userIds = new[] { Seed.AliceId, Seed.BobId } }));
        var grouped = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?{dayQuery}&groupId={group.Id}");
        Assert.Equal(group.Id, grouped.GroupId);
        Assert.Equal("负荷对比小组", grouped.GroupName);
        Assert.Equal(2, grouped.Users.Count);
        Assert.Contains(grouped.Users, u => u.UserId == Seed.AliceId);
        Assert.Contains(grouped.Users, u => u.UserId == Seed.BobId);
        Assert.DoesNotContain(grouped.Users, u => u.UserId == Seed.GraceId);
        // 组内 + 科室过滤可继续叠加
        var groupedQa = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?{dayQuery}&groupId={group.Id}&sectionId={Seed.SectionQaId}");
        Assert.Empty(groupedQa.Users);

        // 月度 / 季度 / 年度 / 任意时间段：单日区间下各粒度均为 1 个周期，日均口径与按日一致
        foreach (var granularity in new[] { "month", "quarter", "year", "custom" })
        {
            var res = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity={granularity}&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}");
            Assert.Equal(granularity, res.Granularity);
            var single = Assert.Single(res.Periods);
            Assert.Equal(1, single.Workdays);
            var bobCell = res.Users.Single(u => u.UserId == Seed.BobId).Cells.Single();
            Assert.Equal("warning", bobCell.PlannedLevel);
            Assert.Equal("warning", bobCell.ActualLevel);
            Assert.Equal(12m, bobCell.PlannedHours);
            Assert.Equal(11m, bobCell.ActualHours);
        }
        var monthSingle = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=month&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Equal($"{day.Year:0000}-{day.Month:00}", monthSingle.Periods[0].Key);
        var quarterSingle = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=quarter&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Matches(@"^\d{4}-Q[1-4]$", quarterSingle.Periods[0].Key);
        var yearSingle = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=year&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Matches(@"^\d{4}$", yearSingle.Periods[0].Key);
        var customSingle = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=custom&from={day:yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Equal("range", customSingle.Periods[0].Key);

        // 多周期桶：月度跨度 3 个月、季度跨度全年
        var monthStart = new DateOnly(day.Year, day.Month, 1);
        var monthMulti = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=month&from={monthStart.AddMonths(-2):yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Equal(3, monthMulti.Periods.Count);
        Assert.Equal(3, monthMulti.Users.Single(u => u.UserId == Seed.BobId).Cells.Count);
        var yearMulti = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=year&from={new DateOnly(day.Year - 2, 1, 1):yyyy-MM-dd}&to={day:yyyy-MM-dd}");
        Assert.Equal(3, yearMulti.Periods.Count);

        // 参数校验
        Assert.Equal("INVALID_GRANULARITY", (await ReadErrorAsync(await admin.GetAsync("/api/load/overview?granularity=week"), 400)).Code);
        Assert.Equal("INVALID_DATE_RANGE", (await ReadErrorAsync(await admin.GetAsync($"/api/load/overview?granularity=day&from={day:yyyy-MM-dd}&to={day.AddDays(-1):yyyy-MM-dd}"), 400)).Code);
        Assert.Equal("DATE_RANGE_TOO_LARGE", (await ReadErrorAsync(await admin.GetAsync($"/api/load/overview?granularity=day&from={day.AddDays(-400):yyyy-MM-dd}&to={day:yyyy-MM-dd}"), 400)).Code);
        Assert.Equal("LOAD_GROUP_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync("/api/load/overview?groupId=999999"), 400)).Code);
        Assert.Equal("PROJECT_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync("/api/load/overview?projectId=999999"), 400)).Code);
        Assert.Equal("DEPARTMENT_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync("/api/load/overview?departmentId=999999"), 400)).Code);
        Assert.Equal("SECTION_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync("/api/load/overview?sectionId=999999"), 400)).Code);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/load/overview"), 401);
    }

    [Fact]
    public async Task Reports_ProjectFilterBreakdown_AndExportIncludeProjectColumns()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");

        var project = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "北辰汽车", projectCode = "BC-RPT", projectNumber = "PRJ-RPT", sortOrder = 1, active = true }));

        var taskWithProject = await ReadAsync<TaskDto>(await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "带项目任务", description = "报表项目字段", assigneeId = Seed.AliceId,
            estimatedHours = 4m, dueDate = Today.AddDays(2), parentTaskId = (long?)null, projectId = project.Id,
        }));
        await LogAsync(alice, taskWithProject.Id, 1.5m, Today, "带项目工时");
        await ReadAsync<TaskDto>(await bob.PostAsJsonAsync("/api/tasks", new
        {
            title = "无项目任务", description = (string?)null, assigneeId = Seed.BobId,
            estimatedHours = 2m, dueDate = Today.AddDays(2), parentTaskId = (long?)null,
        }));

        var range = $"granularity=day&from={Today:yyyy-MM-dd}&to={Today.AddDays(2):yyyy-MM-dd}";
        var all = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{range}");
        Assert.Equal(2, all.Summary.TaskCount);
        Assert.Equal(6m, all.Summary.PlannedHours);
        Assert.Equal(1.5m, all.Summary.ActualHours);
        var projectRow = Assert.Single(all.Projects);
        Assert.Equal(project.Id, projectRow.ProjectId);
        Assert.Equal("北辰汽车", projectRow.CustomerName);
        Assert.Equal("BC-RPT", projectRow.ProjectCode);
        Assert.Equal("PRJ-RPT", projectRow.ProjectNumber);
        Assert.Equal(1, projectRow.TaskCount);
        Assert.Equal(4m, projectRow.PlannedHours);
        Assert.Equal(1.5m, projectRow.ActualHours);
        Assert.Equal(1, projectRow.LogCount);
        Assert.Equal(1, projectRow.UserCount);

        var filtered = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{range}&projectId={project.Id}");
        Assert.Equal(1, filtered.Summary.TaskCount);
        Assert.Equal(4m, filtered.Summary.PlannedHours);
        Assert.Equal(1.5m, filtered.Summary.ActualHours);
        Assert.Equal(1, filtered.Summary.UserCount);
        var onlyAlice = Assert.Single(filtered.Users);
        Assert.Equal(Seed.AliceId, onlyAlice.UserId);
        Assert.Equal(project.Id, Assert.Single(filtered.Projects).ProjectId);

        // Excel 导出包含按项目工作表、项目列与筛选后的明细
        var xlsx = await alice.GetAsync($"/api/reports/export?format=xlsx&lang=zh&{range}&projectId={project.Id}");
        Assert.Equal(HttpStatusCode.OK, xlsx.StatusCode);
        using (var stream = new MemoryStream(await xlsx.Content.ReadAsByteArrayAsync()))
        using (var workbook = new XLWorkbook(stream))
        {
            var names = workbook.Worksheets.Select(w => w.Name).ToList();
            Assert.Contains("按项目", names);
            Assert.Contains("任务明细", names);
            Assert.Contains("工时明细", names);
            var taskText = string.Join("\n", workbook.Worksheet("任务明细").CellsUsed().Select(c => c.GetString()));
            Assert.Contains("带项目任务", taskText);
            Assert.Contains("北辰汽车 · BC-RPT · PRJ-RPT", taskText);
            Assert.DoesNotContain("无项目任务", taskText);
            var logText = string.Join("\n", workbook.Worksheet("工时明细").CellsUsed().Select(c => c.GetString()));
            Assert.Contains("北辰汽车 · BC-RPT · PRJ-RPT", logText);
            var projectText = string.Join("\n", workbook.Worksheet("按项目").CellsUsed().Select(c => c.GetString()));
            Assert.Contains("北辰汽车", projectText);
            Assert.Contains("BC-RPT", projectText);
            var summaryText = string.Join("\n", workbook.Worksheet("汇总").CellsUsed().Select(c => c.GetString()));
            Assert.Contains("北辰汽车 · BC-RPT · PRJ-RPT", summaryText);
        }
        var xlsxEn = await alice.GetAsync($"/api/reports/export?format=xlsx&lang=en&{range}&projectId={project.Id}");
        Assert.Equal(HttpStatusCode.OK, xlsxEn.StatusCode);
        using (var stream = new MemoryStream(await xlsxEn.Content.ReadAsByteArrayAsync()))
        using (var workbook = new XLWorkbook(stream))
        {
            Assert.Contains("By Project", workbook.Worksheets.Select(w => w.Name));
        }

        var pdf = await alice.GetAsync($"/api/reports/export?format=pdf&lang=zh&{range}&projectId={project.Id}");
        Assert.Equal(HttpStatusCode.OK, pdf.StatusCode);
        var pdfBytes = await pdf.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 2000);
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdfBytes, 0, 4));

        var badProject = await alice.GetAsync($"/api/reports/overview?{range}&projectId=999999");
        Assert.Equal("PROJECT_NOT_FOUND", (await ReadErrorAsync(badProject, 400)).Code);
    }

}

internal static class LoadRowTestExtensions
{
    public static string PlannedLevel(this LoadUserRowDto row) => row.Cells[0].PlannedLevel;
    public static string ActualLevel(this LoadUserRowDto row) => row.Cells[0].ActualLevel;
}
