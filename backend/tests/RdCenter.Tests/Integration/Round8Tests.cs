using System.Net;
using System.Net.Http.Json;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round8Tests : IntegrationTestBase
{
    public Round8Tests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task BoardAnalytics_AdvancedQuery_ByUserDepartmentSectionAndLoadGroup()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        // 任务：Alice（开发部/软件一科）2 条，Bob（开发部/软件一科）1 条，Grace（测试部/测试一科）1 条
        await CreateTaskAsync(admin, Seed.AliceId, "Alice 待开始任务", 4m, 3);
        var aliceProgress = await CreateTaskAsync(admin, Seed.AliceId, "Alice 进行中任务", 4m, 3);
        await TransitionAsync(admin, aliceProgress.Id, "in_progress");
        await CreateTaskAsync(admin, Seed.BobId, "Bob 待开始任务", 4m, 3);
        await CreateTaskAsync(admin, Seed.GraceId, "Grace 待开始任务", 4m, 3);

        // 开发部会议待办：Alice 3 条（待处理 / 处理中 / 已完成），Bob 1 条
        var devMeeting = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "开发部报表会议", meetingType = "department", departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId, projectId = (long?)null, meetingDate = Today, location = "3F",
            host = "林知远", attendees = "林知远、陈思远、赵一鸣", content = "报表高级查询", decisions = (string?)null,
            todos = new[]
            {
                new { title = "Alice 待处理", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "Alice 处理中", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "Alice 已完成", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "Bob 待处理", description = (string?)null, assigneeIds = new[] { Seed.BobId }, dueDate = Today.AddDays(2) },
            },
        }));
        var devTodos = devMeeting.Todos.ToDictionary(t => t.Title);
        await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync(
            $"/api/meetings/todos/{devTodos["Alice 处理中"].Id}/status", new { status = "in_progress", note = "处理中" }));
        await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync(
            $"/api/meetings/todos/{devTodos["Alice 已完成"].Id}/status", new { status = "done", note = "完成" }));

        // 测试部会议待办：Grace 2 条（待处理 / 已关闭）
        var qaMeeting = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "测试部报表会议", meetingType = "department", departmentId = Seed.DeptQaId,
            sectionId = Seed.SectionQaId, projectId = (long?)null, meetingDate = Today, location = "5F",
            host = "林知远", attendees = "唐立新、许安然", content = "报表高级查询", decisions = (string?)null,
            todos = new[]
            {
                new { title = "Grace 待处理", description = (string?)null, assigneeIds = new[] { Seed.GraceId }, dueDate = Today.AddDays(2) },
                new { title = "Grace 已关闭", description = (string?)null, assigneeIds = new[] { Seed.GraceId }, dueDate = Today.AddDays(2) },
            },
        }));
        var qaTodos = qaMeeting.Todos.ToDictionary(t => t.Title);
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{qaTodos["Grace 已关闭"].Id}/status", new { status = "closed", note = "关闭" }));

        // 任意建立的负荷分组：Alice + Grace；以及一个空分组
        var group = await ReadAsync<LoadGroupDetailDto>(await admin.PostAsJsonAsync("/api/load/groups",
            new { name = "报表跨部门小组", description = "用于看板报表高级查询验证" }));
        await ReadAsync<LoadGroupDetailDto>(await admin.PostAsJsonAsync($"/api/load/groups/{group.Id}/members",
            new { userIds = new[] { Seed.AliceId, Seed.GraceId } }));
        var emptyGroup = await ReadAsync<LoadGroupDetailDto>(await admin.PostAsJsonAsync("/api/load/groups",
            new { name = "空分组", description = (string?)null }));

        // 1) 按任意人员
        var byAlice = await GetAsync<BoardAnalyticsResponse>(alice, $"/api/board/analytics?assigneeId={Seed.AliceId}");
        Assert.Equal(Seed.AliceId, byAlice.AssigneeId);
        Assert.Equal("陈思远", byAlice.AssigneeName);
        Assert.Equal(2, byAlice.Tasks.Total);
        Assert.Equal(1, byAlice.Tasks.Todo);
        Assert.Equal(1, byAlice.Tasks.InProgress);
        Assert.Equal(3, byAlice.Todos.Total);
        Assert.Equal(1, byAlice.Todos.Open);
        Assert.Equal(1, byAlice.Todos.InProgress);
        Assert.Equal(1, byAlice.Todos.Done);
        var devDeptRow = Assert.Single(byAlice.Departments);
        Assert.Equal(Seed.DeptDevId, devDeptRow.DepartmentId);
        Assert.Equal(2, devDeptRow.TaskTotal);
        Assert.Equal(3, devDeptRow.TodoTotal);
        var aliceRow = Assert.Single(byAlice.Members);
        Assert.Equal(Seed.AliceId, aliceRow.UserId);
        Assert.Equal(2, aliceRow.TaskTotal);
        Assert.Equal(3, aliceRow.TodoTotal);
        Assert.Equal("软件开发部", aliceRow.DepartmentName);
        Assert.Equal("软件一科", aliceRow.SectionName);

        // 2) 按部门 + 科室（级联交集）
        var byDevSection = await GetAsync<BoardAnalyticsResponse>(alice,
            $"/api/board/analytics?departmentId={Seed.DeptDevId}&sectionId={Seed.SectionDevId}");
        Assert.Equal(3, byDevSection.Tasks.Total);
        Assert.Equal(2, byDevSection.Tasks.Todo);
        Assert.Equal(1, byDevSection.Tasks.InProgress);
        Assert.Equal(4, byDevSection.Todos.Total);
        Assert.Equal(2, byDevSection.Todos.Open);
        Assert.Equal(1, byDevSection.Todos.InProgress);
        Assert.Equal(1, byDevSection.Todos.Done);
        Assert.Equal(2, byDevSection.Members.Count);
        Assert.Contains(byDevSection.Members, m => m.UserId == Seed.AliceId && m.TaskTotal == 2 && m.TodoTotal == 3);
        Assert.Contains(byDevSection.Members, m => m.UserId == Seed.BobId && m.TaskTotal == 1 && m.TodoTotal == 1);
        Assert.Equal(Seed.SectionDevId, byDevSection.SectionId);
        Assert.Equal("软件一科", byDevSection.SectionName);
        Assert.Single(byDevSection.Departments);

        // 3) 按任意科室（未选部门）
        var byQaSection = await GetAsync<BoardAnalyticsResponse>(alice,
            $"/api/board/analytics?sectionId={Seed.SectionQaId}");
        Assert.Equal(1, byQaSection.Tasks.Total);
        Assert.Equal(1, byQaSection.Tasks.Todo);
        Assert.Equal(2, byQaSection.Todos.Total);
        Assert.Equal(1, byQaSection.Todos.Open);
        Assert.Equal(1, byQaSection.Todos.Closed);
        var graceRow = Assert.Single(byQaSection.Members);
        Assert.Equal(Seed.GraceId, graceRow.UserId);
        Assert.Equal(1, graceRow.TaskTotal);
        Assert.Equal(2, graceRow.TodoTotal);
        var qaDeptRow = Assert.Single(byQaSection.Departments);
        Assert.Equal(Seed.DeptQaId, qaDeptRow.DepartmentId);
        Assert.Equal("测试一科", byQaSection.SectionName);

        // 4) 按任意负荷分组（跨部门）
        var byGroup = await GetAsync<BoardAnalyticsResponse>(alice, $"/api/board/analytics?groupId={group.Id}");
        Assert.Equal(group.Id, byGroup.GroupId);
        Assert.Equal("报表跨部门小组", byGroup.GroupName);
        Assert.Equal(3, byGroup.Tasks.Total);
        Assert.Equal(2, byGroup.Tasks.Todo);
        Assert.Equal(1, byGroup.Tasks.InProgress);
        Assert.Equal(5, byGroup.Todos.Total);
        Assert.Equal(2, byGroup.Todos.Open);
        Assert.Equal(1, byGroup.Todos.InProgress);
        Assert.Equal(1, byGroup.Todos.Done);
        Assert.Equal(1, byGroup.Todos.Closed);
        Assert.Equal(2, byGroup.Departments.Count);
        Assert.Equal(2, byGroup.Members.Count);
        Assert.Contains(byGroup.Members, m => m.UserId == Seed.AliceId && m.TaskTotal == 2 && m.TodoTotal == 3);
        Assert.Contains(byGroup.Members, m => m.UserId == Seed.GraceId && m.TaskTotal == 1 && m.TodoTotal == 2);

        // 5) 分组 + 部门交集：只保留测试部成员 Grace
        var byGroupQa = await GetAsync<BoardAnalyticsResponse>(alice,
            $"/api/board/analytics?groupId={group.Id}&departmentId={Seed.DeptQaId}");
        Assert.Equal(1, byGroupQa.Tasks.Total);
        Assert.Equal(2, byGroupQa.Todos.Total);
        var onlyGrace = Assert.Single(byGroupQa.Members);
        Assert.Equal(Seed.GraceId, onlyGrace.UserId);
        Assert.Single(byGroupQa.Departments);

        // 6) 分组与人员无交集时结果为空（仍返回所选人员零值行）
        var byGroupBob = await GetAsync<BoardAnalyticsResponse>(alice,
            $"/api/board/analytics?groupId={group.Id}&assigneeId={Seed.BobId}");
        Assert.Equal(0, byGroupBob.Tasks.Total);
        Assert.Equal(0, byGroupBob.Todos.Total);
        var bobRow = Assert.Single(byGroupBob.Members);
        Assert.Equal(Seed.BobId, bobRow.UserId);
        Assert.Equal(0, bobRow.TaskTotal);
        Assert.Equal(0, bobRow.TodoTotal);

        // 7) 空分组成员
        var byEmptyGroup = await GetAsync<BoardAnalyticsResponse>(alice, $"/api/board/analytics?groupId={emptyGroup.Id}");
        Assert.Equal(0, byEmptyGroup.Tasks.Total);
        Assert.Equal(0, byEmptyGroup.Todos.Total);
        Assert.Empty(byEmptyGroup.Members);
        Assert.Empty(byEmptyGroup.Departments);

        // 8) 校验
        Assert.Equal("SECTION_NOT_FOUND", (await ReadErrorAsync(
            await alice.GetAsync("/api/board/analytics?sectionId=999999"), 400)).Code);
        Assert.Equal("SECTION_DEPARTMENT_MISMATCH", (await ReadErrorAsync(
            await alice.GetAsync($"/api/board/analytics?departmentId={Seed.DeptDevId}&sectionId={Seed.SectionQaId}"), 400)).Code);
        Assert.Equal("USER_NOT_FOUND", (await ReadErrorAsync(
            await alice.GetAsync("/api/board/analytics?assigneeId=999999"), 400)).Code);
        Assert.Equal("LOAD_GROUP_NOT_FOUND", (await ReadErrorAsync(
            await alice.GetAsync("/api/board/analytics?groupId=999999"), 404)).Code);
    }
}
