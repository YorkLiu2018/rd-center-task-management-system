using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round9Tests : IntegrationTestBase
{
    public Round9Tests(IntegrationTestFixture fixture) : base(fixture) { }

    private async Task<TaskDto> CreateTaskWithProjectAsync(
        HttpClient admin, string title, long assigneeId, long? projectId = null)
    {
        var response = await admin.PostAsJsonAsync("/api/tasks", new
        {
            title,
            description = "报表测试任务",
            assigneeId,
            estimatedHours = 4m,
            dueDate = Today.AddDays(3),
            parentTaskId = (long?)null,
            projectId,
        });
        return await ReadAsync<TaskDto>(response);
    }

    [Fact]
    public async Task TaskAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        var projectA = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "北辰汽车", projectCode = "BC-TA", projectNumber = "PRJ-TA-001", sortOrder = 1, active = true }));
        var projectB = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "恒基电子", projectCode = "HJ-TB", projectNumber = "PRJ-TB-002", sortOrder = 2, active = true }));

        await CreateTaskWithProjectAsync(admin, "专项待开始任务", Seed.AliceId);
        var tProgress = await CreateTaskWithProjectAsync(admin, "专项进行中任务", Seed.AliceId, projectA.Id);
        await TransitionAsync(admin, tProgress.Id, "in_progress");
        var tBlocked = await CreateTaskWithProjectAsync(admin, "专项阻塞任务", Seed.AliceId, projectA.Id);
        await TransitionAsync(admin, tBlocked.Id, "in_progress");
        await TransitionAsync(admin, tBlocked.Id, "blocked", blockedReason: "等待联调");
        var tDone = await CreateTaskWithProjectAsync(admin, "专项已完成任务", Seed.AliceId, projectB.Id);
        await TransitionAsync(admin, tDone.Id, "in_progress");
        await TransitionAsync(admin, tDone.Id, "done");
        var tOverdue = await CreateTaskWithProjectAsync(admin, "专项逾期任务", Seed.AliceId, projectA.Id);
        await WithDbAsync(async db =>
        {
            var task = await db.Tasks.FirstAsync(t => t.Id == tOverdue.Id);
            task.DueDate = Today.AddDays(-1);
            await db.SaveChangesAsync();
        });
        await CreateTaskWithProjectAsync(admin, "专项待办二", Seed.BobId);
        var tQa = await CreateTaskWithProjectAsync(admin, "测试部专项进行中", Seed.GraceId, projectB.Id);
        await TransitionAsync(admin, tQa.Id, "in_progress");

        var all = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics");
        Assert.Equal(Today, all.Date);
        Assert.Equal(7, all.Tasks.Total);
        Assert.Equal(3, all.Tasks.Todo);
        Assert.Equal(2, all.Tasks.InProgress);
        Assert.Equal(1, all.Tasks.Blocked);
        Assert.Equal(1, all.Tasks.Done);
        Assert.Equal(1, all.Tasks.Overdue);
        Assert.Equal(6, all.Tasks.Active);
        Assert.Equal(1, all.OverdueBreakdown.Overdue);
        Assert.Equal(5, all.OverdueBreakdown.OnTrack);
        Assert.Equal(1, all.OverdueBreakdown.Done);

        var devRow = all.Departments.Single(d => d.DepartmentId == Seed.DeptDevId);
        Assert.Equal(6, devRow.Total);
        Assert.Equal(3, devRow.Todo);
        Assert.Equal(1, devRow.InProgress);
        Assert.Equal(1, devRow.Blocked);
        Assert.Equal(1, devRow.Done);
        var qaRow = all.Departments.Single(d => d.DepartmentId == Seed.DeptQaId);
        Assert.Equal(1, qaRow.Total);
        Assert.Equal(1, qaRow.InProgress);

        Assert.Equal(3, all.Assignees.Count);
        var aliceRow = all.Assignees.Single(a => a.UserId == Seed.AliceId);
        Assert.Equal("陈思远", aliceRow.UserName);
        Assert.Equal(5, aliceRow.Total);
        Assert.Equal(2, aliceRow.Todo);
        Assert.Equal(1, aliceRow.InProgress);
        Assert.Equal(1, aliceRow.Blocked);
        Assert.Equal(1, aliceRow.Done);
        Assert.Equal("软件开发部", aliceRow.DepartmentName);
        Assert.Equal("软件一科", aliceRow.SectionName);
        Assert.Equal(1, all.Assignees.Single(a => a.UserId == Seed.BobId).Todo);
        Assert.Equal(1, all.Assignees.Single(a => a.UserId == Seed.GraceId).InProgress);

        var projectARow = all.Projects.Single(p => p.Key == $"p-{projectA.Id}");
        Assert.Equal(3, projectARow.Total);
        Assert.Equal(1, projectARow.Todo);
        Assert.Equal(1, projectARow.InProgress);
        Assert.Equal(1, projectARow.Blocked);
        Assert.Equal(0, projectARow.Done);
        Assert.Contains("北辰汽车", projectARow.ProjectLabel);
        Assert.Contains("BC-TA", projectARow.ProjectLabel);
        var projectBRow = all.Projects.Single(p => p.Key == $"p-{projectB.Id}");
        Assert.Equal(2, projectBRow.Total);
        Assert.Equal(1, projectBRow.InProgress);
        Assert.Equal(1, projectBRow.Done);
        var noneProject = all.Projects.Single(p => p.Key == "none");
        Assert.Null(noneProject.ProjectId);
        Assert.Equal("未关联项目", noneProject.ProjectLabel);
        Assert.Equal(2, noneProject.Todo);

        // 按人员
        var byAlice = await GetAsync<TaskAnalyticsResponse>(alice, $"/api/tasks/analytics?assigneeId={Seed.AliceId}");
        Assert.Equal(Seed.AliceId, byAlice.AssigneeId);
        Assert.Equal("陈思远", byAlice.AssigneeName);
        Assert.Equal(5, byAlice.Tasks.Total);
        Assert.Equal(2, byAlice.Tasks.Todo);
        Assert.Equal(1, byAlice.Tasks.Overdue);
        var onlyAlice = Assert.Single(byAlice.Assignees);
        Assert.Equal(Seed.AliceId, onlyAlice.UserId);
        Assert.Equal(5, onlyAlice.Total);
        var onlyDev = Assert.Single(byAlice.Departments);
        Assert.Equal(Seed.DeptDevId, onlyDev.DepartmentId);
        Assert.Equal(5, onlyDev.Total);

        // 部门 + 科室
        var byDev = await GetAsync<TaskAnalyticsResponse>(alice,
            $"/api/tasks/analytics?departmentId={Seed.DeptDevId}&sectionId={Seed.SectionDevId}");
        Assert.Equal(6, byDev.Tasks.Total);
        Assert.Equal(3, byDev.Tasks.Todo);
        Assert.Equal("软件开发部", byDev.DepartmentName);
        Assert.Equal("软件一科", byDev.SectionName);
        Assert.Equal(2, byDev.Assignees.Count);
        Assert.Single(byDev.Departments);

        var byQaSection = await GetAsync<TaskAnalyticsResponse>(alice,
            $"/api/tasks/analytics?sectionId={Seed.SectionQaId}");
        Assert.Equal(1, byQaSection.Tasks.Total);
        Assert.Equal(1, byQaSection.Tasks.InProgress);
        Assert.Equal("测试一科", byQaSection.SectionName);
        Assert.Equal(Seed.GraceId, Assert.Single(byQaSection.Assignees).UserId);
        Assert.Equal(Seed.DeptQaId, Assert.Single(byQaSection.Departments).DepartmentId);

        // 项目
        var byProject = await GetAsync<TaskAnalyticsResponse>(alice, $"/api/tasks/analytics?projectId={projectA.Id}");
        Assert.Equal(3, byProject.Tasks.Total);
        Assert.Equal(projectA.Id, byProject.ProjectId);
        Assert.Contains("北辰汽车", byProject.ProjectLabel);
        Assert.Contains("PRJ-TA-001", byProject.ProjectLabel);
        var onlyProjectA = Assert.Single(byProject.Projects);
        Assert.Equal(projectA.Id, onlyProjectA.ProjectId);
        Assert.Equal(Seed.AliceId, Assert.Single(byProject.Assignees).UserId);

        // 状态 / 多状态 / 逾期 / 截止日期范围 / 模糊条件
        var blocked = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics?status=blocked");
        Assert.Equal(1, blocked.Tasks.Total);
        Assert.Equal(1, blocked.Tasks.Blocked);
        Assert.Equal(0, blocked.Tasks.Overdue);
        Assert.Equal(1, blocked.OverdueBreakdown.OnTrack);

        var multiStatus = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics?statuses=todo,done");
        Assert.Equal(4, multiStatus.Tasks.Total);
        Assert.Equal(3, multiStatus.Tasks.Todo);
        Assert.Equal(1, multiStatus.Tasks.Done);
        Assert.Equal(0, multiStatus.Tasks.InProgress);

        var overdueOnly = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics?overdue=true");
        Assert.Equal(1, overdueOnly.Tasks.Total);
        Assert.Equal(1, overdueOnly.Tasks.Todo);
        Assert.Equal(1, overdueOnly.Tasks.Overdue);
        Assert.Equal(1, overdueOnly.OverdueBreakdown.Overdue);
        Assert.Equal(0, overdueOnly.OverdueBreakdown.OnTrack);

        var notOverdue = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics?overdue=false");
        Assert.Equal(6, notOverdue.Tasks.Total);
        Assert.Equal(0, notOverdue.Tasks.Overdue);
        Assert.Equal(1, notOverdue.Tasks.Done);

        var dueRange = await GetAsync<TaskAnalyticsResponse>(alice,
            $"/api/tasks/analytics?dueFrom={Today.AddDays(1):yyyy-MM-dd}&dueTo={Today.AddDays(5):yyyy-MM-dd}");
        Assert.Equal(6, dueRange.Tasks.Total);
        Assert.NotNull(dueRange.DueFrom);
        Assert.Equal(Today.AddDays(1), dueRange.DueFrom);
        Assert.Equal(Today.AddDays(5), dueRange.DueTo);

        var byKeyword = await GetAsync<TaskAnalyticsResponse>(alice, "/api/tasks/analytics?keyword=专项");
        Assert.Equal(7, byKeyword.Tasks.Total);
        Assert.Equal("专项", byKeyword.Keyword);
        var byAssigneeKeyword = await GetAsync<TaskAnalyticsResponse>(alice,
            $"/api/tasks/analytics?assigneeKeyword={Uri.EscapeDataString("陈思远")}");
        Assert.Equal(5, byAssigneeKeyword.Tasks.Total);
        var byDepartmentKeyword = await GetAsync<TaskAnalyticsResponse>(alice,
            $"/api/tasks/analytics?departmentKeyword={Uri.EscapeDataString("测试")}");
        Assert.Equal(1, byDepartmentKeyword.Tasks.Total);

        // 校验
        Assert.Equal("INVALID_STATUS", (await ReadErrorAsync(
            await alice.GetAsync("/api/tasks/analytics?status=bad"), 400)).Code);
        Assert.Equal("INVALID_DATE_RANGE", (await ReadErrorAsync(
            await alice.GetAsync($"/api/tasks/analytics?dueFrom={Today.AddDays(2):yyyy-MM-dd}&dueTo={Today:yyyy-MM-dd}"), 400)).Code);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/tasks/analytics"), 401);
    }

    [Fact]
    public async Task MeetingAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        var project = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "恒基电子", projectCode = "HJ-MA", projectNumber = "PRJ-MA-001", sortOrder = 1, active = true }));

        var devMeeting = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "开发部报表专项会议",
            meetingType = "department",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "3F",
            host = "林知远",
            attendees = "林知远、陈思远、赵一鸣",
            content = "会议报表视图测试",
            decisions = (string?)null,
            todos = new[]
            {
                new { title = "Alice 待处理", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "Alice 逾期待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(-1) },
                new { title = "Alice 处理中", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "Bob 已完成", description = (string?)null, assigneeIds = new[] { Seed.BobId }, dueDate = Today.AddDays(2) },
                new { title = "Bob 已关闭", description = (string?)null, assigneeIds = new[] { Seed.BobId }, dueDate = Today.AddDays(2) },
            },
        }));
        var devTodos = devMeeting.Todos.ToDictionary(t => t.Title);
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{devTodos["Alice 处理中"].Id}/status", new { status = "in_progress", note = "处理中" }));
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{devTodos["Bob 已完成"].Id}/status", new { status = "done", note = "完成" }));
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{devTodos["Bob 已关闭"].Id}/status", new { status = "closed", note = "关闭" }));

        var qaMeeting = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "测试部项目专项会议",
            meetingType = "project",
            departmentId = Seed.DeptQaId,
            sectionId = Seed.SectionQaId,
            projectId = project.Id,
            meetingDate = Today.AddDays(-1),
            location = "5F",
            host = "唐立新",
            attendees = "唐立新、许安然",
            content = "项目组会议报表测试",
            decisions = (string?)null,
            todos = new[]
            {
                new { title = "Grace 待处理", description = (string?)null, assigneeIds = new[] { Seed.GraceId }, dueDate = Today.AddDays(2) },
                new { title = "Grace 已完成", description = (string?)null, assigneeIds = new[] { Seed.GraceId }, dueDate = Today.AddDays(2) },
            },
        }));
        var qaTodos = qaMeeting.Todos.ToDictionary(t => t.Title);
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{qaTodos["Grace 已完成"].Id}/status", new { status = "done", note = "完成" }));

        var from = Today.AddDays(-3);
        var to = Today;
        var range = $"granularity=custom&from={from:yyyy-MM-dd}&to={to:yyyy-MM-dd}";
        var all = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}");
        Assert.Equal(from, all.From);
        Assert.Equal(to, all.To);
        Assert.Equal(2, all.MeetingTotal);
        Assert.Equal(2, all.TypeCount);
        Assert.Equal(2, all.DepartmentCount);
        Assert.Equal(1, all.ProjectCount);
        Assert.Equal(7, all.Todos.Total);
        Assert.Equal(3, all.Todos.Open);
        Assert.Equal(1, all.Todos.InProgress);
        Assert.Equal(2, all.Todos.Done);
        Assert.Equal(1, all.Todos.Closed);
        Assert.Equal(1, all.Todos.Overdue);

        var deptType = all.Types.Single(t => t.MeetingType == "department");
        Assert.Equal("部门会议", deptType.MeetingTypeName);
        Assert.Equal(1, deptType.Count);
        Assert.Equal(5, deptType.TodoTotal);
        Assert.Equal(2, deptType.TodoOpen);
        Assert.Equal(1, deptType.TodoInProgress);
        Assert.Equal(1, deptType.TodoDone);
        Assert.Equal(1, deptType.TodoClosed);
        var projectType = all.Types.Single(t => t.MeetingType == "project");
        Assert.Equal("项目组会议", projectType.MeetingTypeName);
        Assert.Equal(1, projectType.Count);
        Assert.Equal(2, projectType.TodoTotal);
        Assert.Equal(1, projectType.TodoOpen);
        Assert.Equal(1, projectType.TodoDone);

        var devDept = all.Departments.Single(d => d.DepartmentId == Seed.DeptDevId);
        Assert.Equal(1, devDept.MeetingCount);
        Assert.Equal(5, devDept.TodoTotal);
        Assert.Equal(2, devDept.TodoOpen);
        Assert.Equal(1, devDept.TodoInProgress);
        Assert.Equal(1, devDept.TodoDone);
        Assert.Equal(1, devDept.TodoClosed);
        var qaDept = all.Departments.Single(d => d.DepartmentId == Seed.DeptQaId);
        Assert.Equal(1, qaDept.MeetingCount);
        Assert.Equal(2, qaDept.TodoTotal);
        Assert.Equal(1, qaDept.TodoOpen);
        Assert.Equal(1, qaDept.TodoDone);

        Assert.Equal(3, all.Assignees.Count);
        var aliceRow = all.Assignees.Single(a => a.AssigneeId == Seed.AliceId);
        Assert.Equal(3, aliceRow.TodoTotal);
        Assert.Equal(2, aliceRow.TodoOpen);
        Assert.Equal(1, aliceRow.TodoInProgress);
        Assert.Equal("软件开发部", aliceRow.DepartmentName);
        Assert.Equal("软件一科", aliceRow.SectionName);
        var bobRow = all.Assignees.Single(a => a.AssigneeId == Seed.BobId);
        Assert.Equal(2, bobRow.TodoTotal);
        Assert.Equal(1, bobRow.TodoDone);
        Assert.Equal(1, bobRow.TodoClosed);
        var graceRow = all.Assignees.Single(a => a.AssigneeId == Seed.GraceId);
        Assert.Equal(2, graceRow.TodoTotal);
        Assert.Equal(1, graceRow.TodoOpen);
        Assert.Equal(1, graceRow.TodoDone);

        // 会议类型筛选
        var byType = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}&meetingType=project");
        Assert.Equal(1, byType.MeetingTotal);
        Assert.Equal("project", byType.MeetingType);
        Assert.Equal("项目组会议", byType.MeetingTypeName);
        Assert.Equal(1, byType.TypeCount);
        Assert.Equal(2, byType.Todos.Total);
        Assert.Equal(Seed.DeptQaId, Assert.Single(byType.Departments).DepartmentId);
        Assert.Equal(Seed.GraceId, Assert.Single(byType.Assignees).AssigneeId);
        Assert.Equal(1, Assert.Single(byType.Types).Count);

        // 部门筛选
        var byDept = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}&departmentId={Seed.DeptDevId}");
        Assert.Equal(1, byDept.MeetingTotal);
        Assert.Equal("软件开发部", byDept.DepartmentName);
        Assert.Equal(5, byDept.Todos.Total);
        Assert.Equal(2, byDept.Assignees.Count);
        Assert.Equal("department", Assert.Single(byDept.Types).MeetingType);

        // 待办负责人筛选：会议与待办均只统计该成员
        var byAlice = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}&assigneeId={Seed.AliceId}");
        Assert.Equal(Seed.AliceId, byAlice.AssigneeId);
        Assert.Equal("陈思远", byAlice.AssigneeName);
        Assert.Equal(1, byAlice.MeetingTotal);
        Assert.Equal(3, byAlice.Todos.Total);
        Assert.Equal(2, byAlice.Todos.Open);
        Assert.Equal(1, byAlice.Todos.InProgress);
        Assert.Equal(0, byAlice.Todos.Done);
        var onlyAlice = Assert.Single(byAlice.Assignees);
        Assert.Equal(Seed.AliceId, onlyAlice.AssigneeId);
        Assert.Equal(3, onlyAlice.TodoTotal);
        var typeUnderAlice = Assert.Single(byAlice.Types);
        Assert.Equal(3, typeUnderAlice.TodoTotal);
        Assert.Equal(2, typeUnderAlice.TodoOpen);
        Assert.Equal(1, typeUnderAlice.TodoInProgress);

        // 待办状态筛选
        var byClosed = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}&todoStatus=closed");
        Assert.Equal(1, byClosed.MeetingTotal);
        Assert.Equal("closed", byClosed.TodoStatus);
        Assert.Equal(1, byClosed.Todos.Total);
        Assert.Equal(1, byClosed.Todos.Closed);
        var closedAssignee = Assert.Single(byClosed.Assignees);
        Assert.Equal(Seed.BobId, closedAssignee.AssigneeId);
        Assert.Equal(1, closedAssignee.TodoClosed);

        // 项目筛选 + 项目展示名称
        var byProject = await GetAsync<MeetingAnalyticsResponse>(alice, $"/api/meetings/analytics?{range}&projectId={project.Id}");
        Assert.Equal(1, byProject.MeetingTotal);
        Assert.Equal(project.Id, byProject.ProjectId);
        Assert.Contains("恒基电子", byProject.ProjectLabel);
        Assert.Contains("HJ-MA", byProject.ProjectLabel);
        Assert.Contains("PRJ-MA-001", byProject.ProjectLabel);
        Assert.Equal(Seed.GraceId, Assert.Single(byProject.Assignees).AssigneeId);

        // 关键词与时间粒度
        var byKeyword = await GetAsync<MeetingAnalyticsResponse>(alice,
            $"/api/meetings/analytics?{range}&keyword={Uri.EscapeDataString("项目专项")}");
        Assert.Equal(1, byKeyword.MeetingTotal);
        Assert.Equal("项目专项", byKeyword.Keyword);
        var todayOnly = await GetAsync<MeetingAnalyticsResponse>(alice,
            $"/api/meetings/analytics?granularity=custom&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(1, todayOnly.MeetingTotal);
        Assert.Equal(5, todayOnly.Todos.Total);

        // 无匹配：指定负责人仍保留零值行
        var noMatch = await GetAsync<MeetingAnalyticsResponse>(alice,
            $"/api/meetings/analytics?{range}&todoStatus=closed&assigneeId={Seed.GraceId}");
        Assert.Equal(0, noMatch.MeetingTotal);
        Assert.Equal(0, noMatch.Todos.Total);
        var zeroGrace = Assert.Single(noMatch.Assignees);
        Assert.Equal(Seed.GraceId, zeroGrace.AssigneeId);
        Assert.Equal(0, zeroGrace.TodoTotal);

        // 校验
        Assert.Equal("INVALID_GRANULARITY", (await ReadErrorAsync(
            await alice.GetAsync("/api/meetings/analytics?granularity=week"), 400)).Code);
        Assert.Equal("INVALID_MEETING_TYPE", (await ReadErrorAsync(
            await alice.GetAsync($"/api/meetings/analytics?{range}&meetingType=missing"), 400)).Code);
        Assert.Equal("INVALID_DATE_RANGE", (await ReadErrorAsync(
            await alice.GetAsync($"/api/meetings/analytics?granularity=custom&from={Today.AddDays(2):yyyy-MM-dd}&to={Today:yyyy-MM-dd}"), 400)).Code);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/meetings/analytics"), 401);
    }
}
