using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using ClosedXML.Excel;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round7Tests : IntegrationTestBase
{
    public Round7Tests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task BoardAnalytics_SummarizesTasksAndTodos_OverallAndByDepartment()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        // 开发部 Alice：待开始 / 进行中 / 阻塞 / 已完成各 1 个
        await CreateTaskAsync(admin, Seed.AliceId, "待开始任务", 4m, 3);
        var progress = await CreateTaskAsync(admin, Seed.AliceId, "进行中任务", 4m, 3);
        await TransitionAsync(admin, progress.Id, "in_progress");
        var blocked = await CreateTaskAsync(admin, Seed.AliceId, "阻塞任务", 4m, 3);
        await TransitionAsync(admin, blocked.Id, "in_progress");
        await TransitionAsync(admin, blocked.Id, "blocked", blockedReason: "等待接口联调");
        var done = await CreateTaskAsync(admin, Seed.AliceId, "已完成任务", 4m, 3);
        await TransitionAsync(admin, done.Id, "in_progress");
        await TransitionAsync(admin, done.Id, "done");
        // 测试部 Grace：待开始 1 个
        await CreateTaskAsync(admin, Seed.GraceId, "测试部待开始任务", 4m, 3);

        var meeting = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "看板报表数据会议",
            meetingType = "department",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "3F",
            host = "林知远",
            attendees = "林知远、陈思远",
            content = "统计任务与待办状态",
            decisions = (string?)null,
            todos = new[]
            {
                new { title = "待处理待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "逾期待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(-1) },
                new { title = "处理中待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "已完成待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
                new { title = "已关闭待办", description = (string?)null, assigneeIds = new[] { Seed.AliceId }, dueDate = Today.AddDays(2) },
            },
        }));
        var byTitle = meeting.Todos.ToDictionary(t => t.Title);
        await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync(
            $"/api/meetings/todos/{byTitle["处理中待办"].Id}/status", new { status = "in_progress", note = "已开始" }));
        await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync(
            $"/api/meetings/todos/{byTitle["已完成待办"].Id}/status", new { status = "done", note = "已完成" }));
        await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync(
            $"/api/meetings/todos/{byTitle["已关闭待办"].Id}/status", new { status = "closed", note = "已关闭" }));

        var analytics = await GetAsync<BoardAnalyticsResponse>(alice, "/api/board/analytics");
        Assert.Equal(Today, analytics.Date);
        Assert.Null(analytics.DepartmentId);
        Assert.Equal(5, analytics.Tasks.Total);
        Assert.Equal(2, analytics.Tasks.Todo);
        Assert.Equal(1, analytics.Tasks.InProgress);
        Assert.Equal(1, analytics.Tasks.Blocked);
        Assert.Equal(1, analytics.Tasks.Done);
        Assert.Equal(4, analytics.Tasks.Active);
        Assert.Equal(5, analytics.Todos.Total);
        Assert.Equal(2, analytics.Todos.Open);
        Assert.Equal(1, analytics.Todos.InProgress);
        Assert.Equal(1, analytics.Todos.Done);
        Assert.Equal(1, analytics.Todos.Closed);
        Assert.Equal(1, analytics.Todos.Overdue);

        var devRow = analytics.Departments.Single(d => d.DepartmentId == Seed.DeptDevId);
        Assert.Equal(4, devRow.TaskTotal);
        Assert.Equal(1, devRow.TaskTodo);
        Assert.Equal(1, devRow.TaskInProgress);
        Assert.Equal(1, devRow.TaskBlocked);
        Assert.Equal(1, devRow.TaskDone);
        Assert.Equal(5, devRow.TodoTotal);
        Assert.Equal(2, devRow.TodoOpen);
        Assert.Equal(1, devRow.TodoInProgress);
        Assert.Equal(1, devRow.TodoDone);
        Assert.Equal(1, devRow.TodoClosed);
        var qaRow = analytics.Departments.Single(d => d.DepartmentId == Seed.DeptQaId);
        Assert.Equal(1, qaRow.TaskTotal);
        Assert.Equal(1, qaRow.TaskTodo);
        Assert.Equal(0, qaRow.TodoTotal);

        var qaOnly = await GetAsync<BoardAnalyticsResponse>(alice, $"/api/board/analytics?departmentId={Seed.DeptQaId}");
        Assert.Equal(Seed.DeptQaId, qaOnly.DepartmentId);
        Assert.Equal("测试验证部", qaOnly.DepartmentName);
        Assert.Equal(1, qaOnly.Tasks.Total);
        Assert.Equal(1, qaOnly.Tasks.Todo);
        Assert.Equal(0, qaOnly.Todos.Total);
        var singleQa = Assert.Single(qaOnly.Departments);
        Assert.Equal(Seed.DeptQaId, singleQa.DepartmentId);
        Assert.Equal(1, singleQa.TaskTotal);
        Assert.Equal(0, singleQa.TodoTotal);

        await ReadErrorAsync(await alice.GetAsync("/api/board/analytics?departmentId=999999"), 400);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/board/analytics"), 401);
    }

    [Fact]
    public async Task MeetingTypesConfig_HostRequired_AndOnlyActiveTypesSelectable()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        // 默认 4 个内置类型
        var defaults = await GetAsync<IReadOnlyList<MeetingTypeAdminDto>>(admin, "/api/config/meeting-types");
        Assert.Equal(4, defaults.Count);
        Assert.All(defaults, t => Assert.True(t.IsSystem));
        Assert.Contains(defaults, t => t.Code == "department" && t.Name == "部门会议");
        var activeOptions = await GetAsync<IReadOnlyList<MeetingTypeOptionDto>>(alice, "/api/meeting-types");
        Assert.Equal(4, activeOptions.Count);

        // 仅管理员可配置会议类型
        await ReadErrorAsync(await alice.GetAsync("/api/config/meeting-types"), 403);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/config/meeting-types", new { name = "越权类型", sortOrder = 5, active = true }), 403);

        // 新增自定义会议类型
        var custom = await ReadAsync<MeetingTypeAdminDto>(await admin.PostAsJsonAsync("/api/config/meeting-types",
            new { name = "客户评审会", sortOrder = 5, active = true }));
        Assert.StartsWith("mt_", custom.Code);
        Assert.False(custom.IsSystem);
        Assert.True(custom.Active);
        Assert.Equal("MEETING_TYPE_EXISTS", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/meeting-types",
            new { name = " 客户评审会 ", sortOrder = 6, active = true }), 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/meeting-types",
            new { name = "   ", sortOrder = 6, active = true }), 400);
        var activeAfterCreate = await GetAsync<IReadOnlyList<MeetingTypeOptionDto>>(alice, "/api/meeting-types");
        Assert.Contains(activeAfterCreate, t => t.Code == custom.Code && t.Name == "客户评审会");

        // 会议主持人必填
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "无主持人", meetingType = "department", departmentId = Seed.DeptDevId, meetingDate = Today,
        }), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "空白主持人", meetingType = "department", departmentId = Seed.DeptDevId, meetingDate = Today, host = "   ",
        }), 400);

        // 使用自定义会议类型创建会议并保存主持人
        var created = await ReadAsync<MeetingMinuteDto>(await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "客户方案评审",
            meetingType = custom.Code,
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "2F 评审室",
            host = "陈思远",
            attendees = "陈思远、周明哲",
            content = "<p>评审客户方案</p>",
            decisions = (string?)null,
        }));
        Assert.Equal(custom.Code, created.MeetingType);
        Assert.Equal("客户评审会", created.MeetingTypeName);
        Assert.Equal("陈思远", created.Host);

        // 按自定义会议类型筛选与非法类型筛选
        var filtered = await GetAsync<PagedResult<MeetingMinuteDto>>(alice,
            $"/api/meetings?meetingType={custom.Code}&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(1, filtered.Total);
        Assert.Equal("客户评审会", filtered.Items[0].MeetingTypeName);
        Assert.Equal("INVALID_MEETING_TYPE", (await ReadErrorAsync(await alice.GetAsync(
            $"/api/meetings?meetingType=not-exists&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}"), 400)).Code);
        Assert.Equal("INVALID_MEETING_TYPE", (await ReadErrorAsync(await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "不存在的类型", meetingType = "missing", departmentId = Seed.DeptDevId, meetingDate = Today, host = "陈思远",
        }), 400)).Code);

        // 改名后历史会议展示新名称
        var renamed = await ReadAsync<MeetingTypeAdminDto>(await admin.PutAsJsonAsync(
            $"/api/config/meeting-types/{custom.Id}", new { name = "客户方案评审会", sortOrder = 5, active = true }));
        Assert.Equal("客户方案评审会", renamed.Name);
        var refreshed = await GetAsync<MeetingMinuteDto>(alice, $"/api/meetings/{created.Id}");
        Assert.Equal("客户方案评审会", refreshed.MeetingTypeName);

        // 停用后不出现在下拉选项；新建会议不可选择停用类型
        var disabled = await ReadAsync<MeetingTypeAdminDto>(await admin.PutAsJsonAsync(
            $"/api/config/meeting-types/{custom.Id}", new { name = "客户方案评审会", sortOrder = 5, active = false }));
        Assert.False(disabled.Active);
        var activeAfterDisable = await GetAsync<IReadOnlyList<MeetingTypeOptionDto>>(alice, "/api/meeting-types");
        Assert.DoesNotContain(activeAfterDisable, t => t.Code == custom.Code);
        Assert.Equal("INVALID_MEETING_TYPE", (await ReadErrorAsync(await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "停用类型", meetingType = custom.Code, departmentId = Seed.DeptDevId, meetingDate = Today, host = "陈思远",
        }), 400)).Code);

        // 修改历史会议：保留原（停用）类型并更新主持人
        var updated = await ReadAsync<MeetingMinuteDto>(await admin.PutAsJsonAsync($"/api/meetings/{created.Id}", new
        {
            title = "客户方案评审（更新）",
            meetingType = custom.Code,
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "2F 评审室",
            host = "周明哲",
            attendees = "陈思远、周明哲",
            content = "<p>评审客户方案更新</p>",
            decisions = (string?)null,
        }));
        Assert.Equal("周明哲", updated.Host);
        Assert.Equal("客户方案评审会", updated.MeetingTypeName);
        Assert.Equal(custom.Code, updated.MeetingType);

        // 看板会议纪要简要信息带主持人 / 类型名称
        var board = await GetAsync<MeetingTodoBoardResponse>(alice, $"/api/meetings/todo-board/{Seed.AliceId}");
        var brief = board.Minutes.Single(m => m.Id == created.Id);
        Assert.Equal("周明哲", brief.Host);
        Assert.Equal("客户方案评审会", brief.MeetingTypeName);

        // 导出 Excel / Word 包含主持人列与配置的会议类型名称
        var xlsxResponse = await alice.GetAsync($"/api/meetings/export?format=xlsx&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.OK, xlsxResponse.StatusCode);
        using (var wb = new XLWorkbook(new MemoryStream(await xlsxResponse.Content.ReadAsByteArrayAsync())))
        {
            var sheet = wb.Worksheet("会议纪要");
            var values = sheet.CellsUsed().Select(c => c.GetString()).ToList();
            Assert.Contains("主持人", values);
            Assert.Contains("周明哲", values);
            Assert.Contains("客户方案评审会", values);
            Assert.Contains("客户方案评审（更新）", values);
        }
        var docxResponse = await alice.GetAsync($"/api/meetings/export?format=docx&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.OK, docxResponse.StatusCode);
        using (var zip = new ZipArchive(new MemoryStream(await docxResponse.Content.ReadAsByteArrayAsync()), ZipArchiveMode.Read))
        {
            using var reader = new StreamReader(zip.GetEntry("word/document.xml")!.Open(), Encoding.UTF8);
            var xml = await reader.ReadToEndAsync();
            Assert.Contains("主持人", xml);
            Assert.Contains("周明哲", xml);
            Assert.Contains("客户方案评审会", xml);
        }

        // 删除规则：引用中的自定义类型 / 内置类型不可删除，未引用自定义类型可删除
        Assert.Equal("MEETING_TYPE_IN_USE", (await ReadErrorAsync(
            await admin.DeleteAsync($"/api/config/meeting-types/{custom.Id}"), 409)).Code);
        var systemType = defaults.Single(t => t.Code == "other");
        Assert.Equal("MEETING_TYPE_SYSTEM", (await ReadErrorAsync(
            await admin.DeleteAsync($"/api/config/meeting-types/{systemType.Id}"), 409)).Code);
        var unused = await ReadAsync<MeetingTypeAdminDto>(await admin.PostAsJsonAsync("/api/config/meeting-types",
            new { name = "临时类型", sortOrder = 99, active = true }));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/config/meeting-types/{unused.Id}")).StatusCode);

        // 批量操作：至少保留一个启用类型；批量排序
        var all = await GetAsync<IReadOnlyList<MeetingTypeAdminDto>>(admin, "/api/config/meeting-types");
        var activeIds = all.Where(t => t.Active).Select(t => t.Id).ToArray();
        var disableAll = await admin.PostAsJsonAsync("/api/config/meeting-types/batch-update",
            new { ids = activeIds, changes = new { setActive = true, active = false } });
        Assert.Equal("MEETING_TYPE_REQUIRED", (await ReadErrorAsync(disableAll, 409)).Code);
        var sortIds = all.Where(t => t.Active).Take(2).Select(t => t.Id).ToArray();
        var batch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/config/meeting-types/batch-update",
            new { ids = sortIds, changes = new { setSortOrder = true, sortOrder = 77 } }));
        Assert.Equal(sortIds.Length, batch.Affected);
        var afterBatch = await GetAsync<IReadOnlyList<MeetingTypeAdminDto>>(admin, "/api/config/meeting-types");
        Assert.All(afterBatch.Where(t => sortIds.Contains(t.Id)), t => Assert.Equal(77, t.SortOrder));
    }
}
