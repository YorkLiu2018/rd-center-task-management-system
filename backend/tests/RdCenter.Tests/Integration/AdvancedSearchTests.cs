using System.Net;
using System.Net.Http.Json;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class AdvancedSearchTests : IntegrationTestBase
{
    public AdvancedSearchTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task Tasks_SupportAdvancedFiltersAndFuzzySearch()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var grace = await ClientForAsync("grace");
        var manager = await ClientForAsync("manager");

        var alicePay = await ReadAsync<TaskDto>(await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "支付网关接口联调", description = "对接第三方支付回调与验签",
            assigneeId = Seed.AliceId, estimatedHours = 8m, dueDate = Today.AddDays(1), parentTaskId = (long?)null,
        }));
        await TransitionAsync(alice, alicePay.Id, TaskStatuses.InProgress);

        var bobPay = await CreateTaskAsync(bob, Seed.BobId, "支付页面性能优化", 4m, dueInDays: 5);
        var gracePay = await CreateTaskAsync(grace, Seed.GraceId, "测试环境支付回归", 6m, dueInDays: 2);
        await TransitionAsync(grace, gracePay.Id, TaskStatuses.InProgress);
        var managerTask = await CreateTaskAsync(manager, Seed.ManagerId, "月度排期评审", 2m, dueInDays: 3);

        var overdue = await CreateTaskAsync(alice, Seed.AliceId, "逾期缺陷修复", 3m, dueInDays: 1);
        var overdueUpdate = await alice.PutAsJsonAsync($"/api/tasks/{overdue.Id}", new
        {
            title = "逾期缺陷修复", description = "集成测试任务", assigneeId = Seed.AliceId,
            estimatedHours = 3m, dueDate = Today.AddDays(-2), parentTaskId = (long?)null,
        });
        var overdueTask = await ReadAsync<TaskDto>(overdueUpdate);
        Assert.True(overdueTask.Overdue);
        Assert.Equal("软件一科", overdueTask.SectionName);

        async Task<PagedResult<TaskDto>> Query(string query) =>
            await GetAsync<PagedResult<TaskDto>>(alice, $"/api/tasks?{query}");

        var all = await Query("page=1&pageSize=20");
        Assert.Equal(5, all.Total);

        // 全局模糊关键词：标题 / 描述 / 负责人姓名 / 科室
        var byTitle = await Query($"keyword={Uri.EscapeDataString("支付")}");
        Assert.Equal(3, byTitle.Total);
        Assert.All(byTitle.Items, t => Assert.Contains("支付", t.Title));

        var byDescription = await Query($"keyword={Uri.EscapeDataString("第三方支付回调")}");
        Assert.Equal(1, byDescription.Total);
        Assert.Equal(alicePay.Id, byDescription.Items[0].Id);

        var byAssigneeName = await Query($"keyword={Uri.EscapeDataString("陈思远")}");
        Assert.Equal(2, byAssigneeName.Total);
        Assert.All(byAssigneeName.Items, t => Assert.Equal(Seed.AliceId, t.AssigneeId));

        var bySectionName = await Query($"keyword={Uri.EscapeDataString("软件一科")}");
        Assert.Equal(4, bySectionName.Total);

        // 负责人模糊（姓名/用户名）与部门名称模糊
        var byAssigneeKeyword = await Query("assigneeKeyword=grace");
        Assert.Equal(1, byAssigneeKeyword.Total);
        Assert.Equal(gracePay.Id, byAssigneeKeyword.Items[0].Id);

        var byDeptKeyword = await Query($"departmentKeyword={Uri.EscapeDataString("测试")}");
        Assert.Equal(1, byDeptKeyword.Total);
        Assert.Equal(gracePay.Id, byDeptKeyword.Items[0].Id);

        // 科室、多状态、截止日期范围、是否逾期
        var bySection = await Query($"sectionId={Seed.SectionDevId}");
        Assert.Equal(4, bySection.Total);

        var byStatuses = await Query("statuses=in_progress,blocked");
        Assert.Equal(2, byStatuses.Total);
        Assert.All(byStatuses.Items, t => Assert.Contains(t.Status, new[] { TaskStatuses.InProgress, TaskStatuses.Blocked }));

        var byDueRange = await Query($"dueFrom={Today:yyyy-MM-dd}&dueTo={Today.AddDays(2):yyyy-MM-dd}");
        Assert.Equal(2, byDueRange.Total);
        Assert.DoesNotContain(byDueRange.Items, t => t.Id == managerTask.Id || t.Id == bobPay.Id || t.Id == overdue.Id);

        var onlyOverdue = await Query("overdue=true");
        Assert.Equal(1, onlyOverdue.Total);
        Assert.Equal(overdue.Id, onlyOverdue.Items[0].Id);

        var notOverdue = await Query("overdue=false");
        Assert.Equal(4, notOverdue.Total);
        Assert.DoesNotContain(notOverdue.Items, t => t.Id == overdue.Id);

        var combined = await Query($"keyword={Uri.EscapeDataString("支付")}&departmentId={Seed.DeptQaId}");
        Assert.Equal(1, combined.Total);
        Assert.Equal(gracePay.Id, combined.Items[0].Id);

        var paged = await Query("page=2&pageSize=2");
        Assert.Equal(5, paged.Total);
        Assert.Equal(2, paged.Items.Count);

        var invalidStatuses = await alice.GetAsync("/api/tasks?statuses=todo,bogus");
        var invalidStatusError = await ReadErrorAsync(invalidStatuses, 400);
        Assert.Equal("INVALID_STATUS", invalidStatusError.Code);

        var reversedDates = await alice.GetAsync($"/api/tasks?dueFrom={Today.AddDays(2):yyyy-MM-dd}&dueTo={Today:yyyy-MM-dd}");
        var reversedError = await ReadErrorAsync(reversedDates, 400);
        Assert.Equal("INVALID_DATE_RANGE", reversedError.Code);
    }

    [Fact]
    public async Task WorkLogs_SupportFuzzySearchAndDepartmentSectionFilters()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var grace = await ClientForAsync("grace");

        var aliceTask = await CreateTaskAsync(alice, Seed.AliceId, "支付网关接口联调");
        var bobTask = await CreateTaskAsync(bob, Seed.BobId, "支付页面性能优化");
        var graceTask = await CreateTaskAsync(grace, Seed.GraceId, "测试环境支付回归");

        var aliceLog = await LogAsync(alice, aliceTask.Id, 2m, Today, "支付回调联调与验签");
        await LogAsync(bob, bobTask.Id, 1m, Today, "页面性能分析");
        await LogAsync(grace, graceTask.Id, 3m, Today, "支付回归测试");
        var aliceHistoryLog = await LogAsync(alice, aliceTask.Id, 1m, Today.AddDays(-1), "缺陷定位");

        Assert.Equal("软件开发部", aliceLog.DepartmentName);
        Assert.Equal("软件一科", aliceLog.SectionName);

        async Task<PagedResult<WorkLogDto>> Query(string query) =>
            await GetAsync<PagedResult<WorkLogDto>>(alice, $"/api/work-logs?{query}");

        var byNote = await Query($"keyword={Uri.EscapeDataString("支付回调")}");
        Assert.Equal(1, byNote.Total);
        Assert.Equal(aliceLog.Id, byNote.Items[0].Id);

        var byUserName = await Query($"keyword={Uri.EscapeDataString("许安然")}");
        Assert.Equal(1, byUserName.Total);
        Assert.Equal(3m, byUserName.Items[0].Hours);

        var bySectionName = await Query($"keyword={Uri.EscapeDataString("软件一科")}");
        Assert.Equal(3, bySectionName.Total);

        var byTaskTitle = await Query($"keyword={Uri.EscapeDataString("性能优化")}");
        Assert.Equal(1, byTaskTitle.Total);
        Assert.Equal("赵一鸣", byTaskTitle.Items[0].UserName);

        var byDepartment = await Query($"departmentId={Seed.DeptQaId}");
        Assert.Equal(1, byDepartment.Total);
        Assert.Equal("许安然", byDepartment.Items[0].UserName);

        var bySection = await Query($"sectionId={Seed.SectionQaId}");
        Assert.Equal(1, bySection.Total);

        var byUser = await Query($"userId={Seed.AliceId}&keyword={Uri.EscapeDataString("缺陷")}");
        Assert.Equal(1, byUser.Total);
        Assert.Equal(aliceHistoryLog.Id, byUser.Items[0].Id);

        var noMatch = await Query("keyword=不存在的关键词xyz");
        Assert.Equal(0, noMatch.Total);
        Assert.Empty(noMatch.Items);

        var invalidRange = await alice.GetAsync($"/api/work-logs?from={Today.AddDays(1):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.BadRequest, invalidRange.StatusCode);
    }
}
