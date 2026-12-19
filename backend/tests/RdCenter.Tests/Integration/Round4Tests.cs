using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using ClosedXML.Excel;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round4Tests : IntegrationTestBase
{
    public Round4Tests(IntegrationTestFixture fixture) : base(fixture) { }

    private static object UserUpdate(long departmentId, long sectionId, string name, string role, bool active,
        long? directLeaderId = null, long? indirectLeaderId = null) =>
        new
        {
            name, departmentId, sectionId, role, active, password = (string?)null,
            directLeaderId, indirectLeaderId,
        };

    private async Task<HttpClient> SetLeadersAsync(HttpClient admin, long userId, string name, long? directLeaderId, long? indirectLeaderId)
    {
        var updated = await ReadAsync<UserDto>(await admin.PutAsJsonAsync($"/api/users/{userId}",
            UserUpdate(Seed.DeptDevId, Seed.SectionDevId, name, "member", true, directLeaderId, indirectLeaderId)));
        return admin;
    }

    [Fact]
    public async Task Leaders_AndBatchMemberUpdate_WorkWithFiltersAndGuards()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        // 单成员设置 N+1 / N+2 领导
        var updated = await ReadAsync<UserDto>(await admin.PutAsJsonAsync($"/api/users/{Seed.AliceId}",
            UserUpdate(Seed.DeptDevId, Seed.SectionDevId, "陈思远", "member", true, Seed.ManagerId, Seed.AdminId)));
        Assert.Equal(Seed.ManagerId, updated.DirectLeaderId);
        Assert.Equal("周明哲", updated.DirectLeaderName);
        Assert.Equal(Seed.AdminId, updated.IndirectLeaderId);
        Assert.Equal("林知远", updated.IndirectLeaderName);

        // 不能将自己设为领导
        var selfLeader = await admin.PutAsJsonAsync($"/api/users/{Seed.AliceId}",
            UserUpdate(Seed.DeptDevId, Seed.SectionDevId, "陈思远", "member", true, Seed.AliceId, Seed.AdminId));
        Assert.Equal("LEADER_SELF", (await ReadErrorAsync(selfLeader, 400)).Code);
        var missingLeader = await admin.PutAsJsonAsync($"/api/users/{Seed.AliceId}",
            UserUpdate(Seed.DeptDevId, Seed.SectionDevId, "陈思远", "member", true, 999999L, Seed.AdminId));
        Assert.Equal("LEADER_NOT_FOUND", (await ReadErrorAsync(missingLeader, 400)).Code);

        await SetLeadersAsync(admin, Seed.BobId, "赵一鸣", Seed.ManagerId, Seed.AdminId);

        // 按直接 / 间接领导筛选与 search-ids
        var direct = await GetAsync<PagedResult<UserDto>>(admin, $"/api/users/search?directLeaderId={Seed.ManagerId}&status=all");
        Assert.Equal(2, direct.Total);
        var indirect = await GetAsync<PagedResult<UserDto>>(admin, $"/api/users/search?indirectLeaderId={Seed.AdminId}&status=all");
        Assert.Equal(2, indirect.Total);
        var ids = await GetAsync<IReadOnlyList<long>>(admin, "/api/users/search-ids?keyword=ali&status=all");
        Assert.Contains(Seed.AliceId, ids);
        Assert.DoesNotContain(Seed.BobId, ids);
        await ReadErrorAsync(await alice.GetAsync("/api/users/search-ids?keyword=ali&status=all"), 403);

        // 批量修改直接领导并清空间接领导
        var batch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            ids = new[] { Seed.AliceId, Seed.BobId },
            selectAll = false,
            changes = new
            {
                setDirectLeader = true, directLeaderId = Seed.AdminId, clearDirectLeader = false,
                setIndirectLeader = true, indirectLeaderId = (long?)null, clearIndirectLeader = true,
            },
        }));
        Assert.Equal(2, batch.Affected);
        var afterBatch = await GetAsync<PagedResult<UserDto>>(admin, "/api/users/search?keyword=ali&status=all");
        Assert.Equal(Seed.AdminId, afterBatch.Items[0].DirectLeaderId);
        Assert.Equal("林知远", afterBatch.Items[0].DirectLeaderName);
        Assert.Null(afterBatch.Items[0].IndirectLeaderId);
        Assert.Null(afterBatch.Items[0].IndirectLeaderName);

        // 批量停用后旧账号不能登录；按筛选条件 SelectAll 生效
        var disable = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            ids = new[] { Seed.BobId },
            selectAll = false,
            changes = new { setActive = true, active = false },
        }));
        Assert.Equal(1, disable.Affected);
        var bobLogin = await AnonymousClient().PostAsJsonAsync("/api/auth/login", new { username = "bob", password = "Demo@123" });
        Assert.False(bobLogin.IsSuccessStatusCode);

        var selectAll = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            selectAll = true,
            keyword = "ali",
            status = "all",
            changes = new { setDirectLeader = true, clearDirectLeader = true },
        }));
        Assert.Equal(1, selectAll.Affected);
        var aliceAfter = await GetAsync<PagedResult<UserDto>>(admin, "/api/users/search?keyword=ali&status=all");
        Assert.Null(aliceAfter.Items[0].DirectLeaderId);

        // 管理员保护
        var selfDeactivate = await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            ids = new[] { Seed.AdminId }, selectAll = false,
            changes = new { setActive = true, active = false },
        });
        Assert.Equal("CANNOT_DEACTIVATE_SELF", (await ReadErrorAsync(selfDeactivate, 400)).Code);
        var lastAdmin = await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            ids = new[] { Seed.AdminId }, selectAll = false,
            changes = new { setRole = true, role = "manager" },
        });
        Assert.Equal("LAST_ADMIN", (await ReadErrorAsync(lastAdmin, 409)).Code);
        var noChanges = await admin.PostAsJsonAsync("/api/users/batch-update", new
        {
            ids = new[] { Seed.AliceId }, selectAll = false, changes = new { },
        });
        await ReadErrorAsync(noChanges, 400);
    }

    [Fact]
    public async Task ConfigBatch_UpdatesActiveAndSort_WithActiveUserGuards()
    {
        var admin = await ClientForAsync("admin");
        var d1 = await ReadAsync<DepartmentAdminDto>(await admin.PostAsJsonAsync("/api/config/departments",
            new { name = "批量部门A", sortOrder = 1, active = true }));
        var d2 = await ReadAsync<DepartmentAdminDto>(await admin.PostAsJsonAsync("/api/config/departments",
            new { name = "批量部门B", sortOrder = 2, active = true }));
        var deptBatch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/config/departments/batch-update", new
        {
            ids = new[] { d1.Id, d2.Id },
            changes = new { setActive = true, active = false, setSortOrder = true, sortOrder = 88 },
        }));
        Assert.Equal(2, deptBatch.Affected);
        var departments = await GetAsync<IReadOnlyList<DepartmentAdminDto>>(admin, "/api/config/departments");
        var batchDepts = departments.Where(d => d.Id == d1.Id || d.Id == d2.Id).ToList();
        Assert.All(batchDepts, d => { Assert.False(d.Active); Assert.Equal(88, d.SortOrder); });

        var disableDev = await admin.PostAsJsonAsync("/api/config/departments/batch-update", new
        {
            ids = new[] { Seed.DeptDevId },
            changes = new { setActive = true, active = false },
        });
        Assert.Equal("DEPARTMENT_HAS_ACTIVE_USERS", (await ReadErrorAsync(disableDev, 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/departments/batch-update", new
        {
            ids = new[] { d1.Id }, changes = new { setSortOrder = true, sortOrder = 10000 },
        }), 400);

        var section = await ReadAsync<SectionAdminDto>(await admin.PostAsJsonAsync("/api/config/sections",
            new { departmentId = Seed.DeptDevId, name = "临时批量科", sortOrder = 1, active = true }));
        var sectionBatch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/config/sections/batch-update", new
        {
            ids = new[] { section.Id }, changes = new { setActive = true, active = false, setSortOrder = true, sortOrder = 66 },
        }));
        Assert.Equal(1, sectionBatch.Affected);

        var p1 = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "批量客户A", projectCode = "BATCH-A", projectNumber = "BATCH-001", sortOrder = 1, active = true }));
        var p2 = await ReadAsync<ProjectAdminDto>(await admin.PostAsJsonAsync("/api/config/projects",
            new { customerName = "批量客户B", projectCode = "BATCH-B", projectNumber = "BATCH-002", sortOrder = 2, active = true }));
        var projectBatch = await ReadAsync<BatchUpdateResponse>(await admin.PostAsJsonAsync("/api/config/projects/batch-update", new
        {
            ids = new[] { p1.Id, p2.Id }, changes = new { setActive = true, active = false, setSortOrder = true, sortOrder = 44 },
        }));
        Assert.Equal(2, projectBatch.Affected);

        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/projects/batch-update", new
        {
            ids = Array.Empty<long>(), changes = new { setActive = true, active = true },
        }), 400);
    }

    [Fact]
    public async Task Meetings_CrudTodos_BoardPermissions_AndExcelWordExport()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");

        await SetLeadersAsync(admin, Seed.AliceId, "陈思远", Seed.ManagerId, Seed.AdminId);
        await SetLeadersAsync(admin, Seed.BobId, "赵一鸣", Seed.ManagerId, Seed.AdminId);
        var manager = await ClientForAsync("manager");

        var created = await ReadAsync<MeetingMinuteDto>(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "研发周会",
            meetingType = "department",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "3F 会议室",
            host = "林知远",
            attendees = "林知远、周明哲、陈思远、赵一鸣",
            content = "同步任务与会议待办进展",
            decisions = "本周完成待办闭环",
            todos = new[]
            {
                new { title = "整理验收脚本", description = "覆盖会议待办", assigneeIds = new[] { Seed.AliceId, Seed.BobId }, dueDate = Today.AddDays(2) },
            },
        }));
        Assert.Equal(2, created.Todos.Count);
        Assert.All(created.Todos, t => { Assert.Equal("open", t.Status); Assert.Single(t.Logs!); });
        Assert.True(created.CanEdit);
        var aliceTodo = created.Todos.Single(t => t.AssigneeId == Seed.AliceId);
        var bobTodo = created.Todos.Single(t => t.AssigneeId == Seed.BobId);

        // 列表按待办负责人过滤时，会议只展示匹配的待办
        var filtered = await GetAsync<PagedResult<MeetingMinuteDto>>(alice,
            $"/api/meetings?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}&assigneeId={Seed.BobId}");
        Assert.Equal(1, filtered.Total);
        Assert.Single(filtered.Items[0].Todos);
        Assert.Equal(Seed.BobId, filtered.Items[0].Todos[0].AssigneeId);

        // 看板：本人待办、直接 / 间接下属待办与相关会议纪要
        var aliceBoard = await GetAsync<MeetingTodoBoardResponse>(alice, $"/api/meetings/todo-board/{Seed.AliceId}");
        Assert.Single(aliceBoard.OwnTodos);
        Assert.Empty(aliceBoard.DirectReportTodos);
        Assert.Contains(aliceBoard.Minutes, m => m.Id == created.Id);
        var managerBoard = await GetAsync<MeetingTodoBoardResponse>(manager, $"/api/meetings/todo-board/{Seed.ManagerId}");
        Assert.Equal(2, managerBoard.DirectReportTodos.Count);
        Assert.Contains(managerBoard.Minutes, m => m.Id == created.Id);
        var adminBoard = await GetAsync<MeetingTodoBoardResponse>(admin, $"/api/meetings/todo-board/{Seed.AdminId}");
        Assert.Equal(2, adminBoard.IndirectReportTodos.Count);

        // 待办负责人维护自己的待办：更新状态、进展说明、编辑内容
        var progressed = await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync(
            $"/api/meetings/todos/{aliceTodo.Id}/status", new { status = "in_progress", note = "已开始整理" }));
        Assert.Equal("in_progress", progressed.Status);
        Assert.Equal("已开始整理", progressed.ProgressNote);
        Assert.Equal(2, progressed.Logs!.Count);
        var edited = await ReadAsync<MeetingTodoDto>(await alice.PutAsJsonAsync(
            $"/api/meetings/todos/{aliceTodo.Id}",
            new { title = "整理验收脚本v2", description = (string?)null, assigneeId = (long?)null, dueDate = Today.AddDays(3) }));
        Assert.Equal("整理验收脚本v2", edited.Title);
        Assert.Equal(Today.AddDays(3), edited.DueDate);

        // 权限：不能编辑别人的待办 / 会议
        await ReadErrorAsync(await alice.PutAsJsonAsync($"/api/meetings/todos/{bobTodo.Id}",
            new { title = "越权", description = (string?)null, assigneeId = (long?)null, dueDate = (DateOnly?)null }), 403);
        await ReadErrorAsync(await bob.PatchAsJsonAsync($"/api/meetings/todos/{aliceTodo.Id}/status",
            new { status = "done", note = (string?)null }), 403);
        await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/meetings/{created.Id}", new
        {
            title = "越权修改", meetingType = "department", departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId, projectId = (long?)null, meetingDate = Today,
            location = (string?)null, host = "林知远", attendees = (string?)null, content = (string?)null, decisions = (string?)null,
        }), 403);

        // 关闭待办后锁定；负责人不能自行重新打开；创建者可以重新打开
        var closed = await ReadAsync<MeetingTodoDto>(await bob.PatchAsJsonAsync(
            $"/api/meetings/todos/{bobTodo.Id}/status", new { status = "closed", note = "已完成" }));
        Assert.Equal("closed", closed.Status);
        Assert.NotNull(closed.ClosedAt);
        Assert.False(closed.CanEdit);
        Assert.Equal("TODO_CLOSED", (await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/meetings/todos/{bobTodo.Id}",
            new { title = "关闭后编辑", description = (string?)null, assigneeId = (long?)null, dueDate = (DateOnly?)null }), 400)).Code);
        await ReadErrorAsync(await bob.PatchAsJsonAsync($"/api/meetings/todos/{bobTodo.Id}/status",
            new { status = "open", note = (string?)null }), 403);
        var reopened = await ReadAsync<MeetingTodoDto>(await admin.PatchAsJsonAsync($"/api/meetings/todos/{bobTodo.Id}/status",
            new { status = "open", note = "补充验收标准" }));
        Assert.Equal("open", reopened.Status);
        Assert.Null(reopened.ClosedAt);

        // 追加待办：一次挂给团队多名成员
        var added = await ReadAsync<IReadOnlyList<MeetingTodoDto>>(await admin.PostAsJsonAsync(
            $"/api/meetings/{created.Id}/todos",
            new { title = "团队待办", description = "跨科室协作", assigneeIds = new[] { Seed.ManagerId, Seed.GraceId }, dueDate = (DateOnly?)null }));
        Assert.Equal(2, added.Count);
        Assert.Contains(added, t => t.AssigneeId == Seed.ManagerId);
        Assert.Contains(added, t => t.AssigneeId == Seed.GraceId);

        // 校验
        Assert.Equal("INVALID_MEETING_TYPE", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "非法类型", meetingType = "invalid", departmentId = Seed.DeptDevId, meetingDate = Today, host = "林知远",
        }), 400)).Code);
        Assert.Equal("TODO_ASSIGNEE_REQUIRED", (await ReadErrorAsync(await admin.PostAsJsonAsync("/api/meetings", new
        {
            title = "缺少负责人", meetingType = "other", departmentId = Seed.DeptDevId, meetingDate = Today, host = "林知远",
            todos = new[] { new { title = "待办", assigneeIds = Array.Empty<long>() } },
        }), 400)).Code);
        await ReadErrorAsync(await admin.GetAsync($"/api/meetings?from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}"), 400);

        // 导出 Excel（三个业务工作表 + 导出说明）与 Word（docx）
        var xlsxResponse = await alice.GetAsync($"/api/meetings/export?format=xlsx&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}&assigneeId={Seed.BobId}");
        Assert.Equal(HttpStatusCode.OK, xlsxResponse.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsxResponse.Content.Headers.ContentType!.MediaType);
        var xlsxBytes = await xlsxResponse.Content.ReadAsByteArrayAsync();
        Assert.Equal((byte)'P', xlsxBytes[0]);
        using (var wb = new XLWorkbook(new MemoryStream(xlsxBytes)))
        {
            var names = wb.Worksheets.Select(w => w.Name).ToList();
            Assert.Contains("会议纪要", names);
            Assert.Contains("待办事项", names);
            Assert.Contains("待办进展", names);
            Assert.Contains("导出说明", names);
            var todoSheet = wb.Worksheet("待办事项");
            var cellValues = todoSheet.CellsUsed().Select(c => c.GetString()).ToList();
            Assert.Contains(cellValues, v => v.Contains("整理验收脚本v2") || v.Contains("整理验收脚本"));
            var minuteSheet = wb.Worksheet("会议纪要");
            Assert.Contains(minuteSheet.CellsUsed().Select(c => c.GetString()), v => v.Contains("研发周会"));
        }

        var docxResponse = await alice.GetAsync($"/api/meetings/export?format=docx&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.OK, docxResponse.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxResponse.Content.Headers.ContentType!.MediaType);
        var docxBytes = await docxResponse.Content.ReadAsByteArrayAsync();
        using (var zip = new ZipArchive(new MemoryStream(docxBytes), ZipArchiveMode.Read))
        {
            var entry = zip.GetEntry("word/document.xml");
            Assert.NotNull(entry);
            using var reader = new StreamReader(entry!.Open(), Encoding.UTF8);
            var xml = await reader.ReadToEndAsync();
            Assert.Contains("研发周会", xml);
            Assert.Contains("同步任务与会议待办进展", xml);
            Assert.Contains("整理验收脚本v2", xml);
        }

        Assert.Equal("INVALID_EXPORT_FORMAT", (await ReadErrorAsync(
            await alice.GetAsync($"/api/meetings/export?format=pdf&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}"), 400)).Code);

        // 删除权限与级联
        await ReadErrorAsync(await alice.DeleteAsync($"/api/meetings/todos/{bobTodo.Id}"), 403);
        var delResp = await admin.DeleteAsync($"/api/meetings/todos/{added[0].Id}");
        Assert.Equal(HttpStatusCode.NoContent, delResp.StatusCode);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/meetings/{created.Id}"), 403);
        var delMeeting = await admin.DeleteAsync($"/api/meetings/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delMeeting.StatusCode);
        Assert.Equal("MEETING_NOT_FOUND", (await ReadErrorAsync(await admin.GetAsync($"/api/meetings/{created.Id}"), 404)).Code);
    }

    [Fact]
    public async Task AdvancedFilters_WorkLogs_Summary_Load_Reports_AndBoardOverviewLeaders()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var grace = await ClientForAsync("grace");

        await SetLeadersAsync(admin, Seed.AliceId, "陈思远", Seed.ManagerId, Seed.AdminId);

        var aliceTask = await ReadAsync<TaskDto>(await admin.PostAsJsonAsync("/api/tasks", new
        {
            title = "高级查询任务A", description = (string?)null, assigneeId = Seed.AliceId,
            estimatedHours = 6m, dueDate = Today.AddDays(1), parentTaskId = (long?)null,
        }));
        var graceTask = await ReadAsync<TaskDto>(await admin.PostAsJsonAsync("/api/tasks", new
        {
            title = "高级查询任务B", description = (string?)null, assigneeId = Seed.GraceId,
            estimatedHours = 4m, dueDate = Today.AddDays(1), parentTaskId = (long?)null,
        }));
        await LogAsync(alice, aliceTask.Id, 3m, Today, "实现模糊查询");
        await LogAsync(grace, graceTask.Id, 2m, Today, "测试验证");

        // 工时日志高级查询
        var byUser = await GetAsync<PagedResult<WorkLogDto>>(admin, "/api/work-logs?userKeyword=ali");
        Assert.All(byUser.Items, w => Assert.Equal(Seed.AliceId, w.UserId));
        Assert.NotEmpty(byUser.Items);
        var byDept = await GetAsync<PagedResult<WorkLogDto>>(admin, "/api/work-logs?departmentKeyword=软件");
        Assert.Single(byDept.Items);
        Assert.Equal(Seed.AliceId, byDept.Items[0].UserId);
        var byHours = await GetAsync<PagedResult<WorkLogDto>>(admin, "/api/work-logs?hoursMin=2.5&hoursMax=3");
        Assert.Single(byHours.Items);
        Assert.Equal("INVALID_HOURS_RANGE", (await ReadErrorAsync(await admin.GetAsync("/api/work-logs?hoursMin=4&hoursMax=1"), 400)).Code);

        // 工时汇总高级查询
        var qs = $"granularity=day&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}";
        var sumUser = await GetAsync<WorkHoursSummaryResponse>(admin, $"/api/summaries/work-hours?{qs}&userKeyword=ali");
        Assert.Equal(3m, sumUser.TotalHours);
        Assert.Single(sumUser.Users);
        var sumSection = await GetAsync<WorkHoursSummaryResponse>(admin, $"/api/summaries/work-hours?{qs}&sectionId={Seed.SectionDevId}");
        Assert.Equal(3m, sumSection.TotalHours);
        var sumDeptName = await GetAsync<WorkHoursSummaryResponse>(admin, $"/api/summaries/work-hours?{qs}&departmentKeyword=测试");
        Assert.Equal(2m, sumDeptName.TotalHours);

        // 负荷管理高级查询：成员关键词与直接领导
        var loadKeyword = await GetAsync<LoadOverviewResponse>(admin, "/api/load/overview?granularity=day&keyword=ali");
        Assert.Single(loadKeyword.Users);
        Assert.Equal(Seed.AliceId, loadKeyword.Users[0].UserId);
        var loadDirect = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=day&directLeaderId={Seed.ManagerId}");
        Assert.Single(loadDirect.Users);
        Assert.Equal(Seed.AliceId, loadDirect.Users[0].UserId);
        var loadIndirectEmpty = await GetAsync<LoadOverviewResponse>(admin, $"/api/load/overview?granularity=day&indirectLeaderId={Seed.ManagerId}");
        Assert.Empty(loadIndirectEmpty.Users);

        // 系统报表高级查询：成员姓名 / 账号模糊、部门名称模糊
        var reportQs = $"granularity=day&from={Today:yyyy-MM-dd}&to={Today.AddDays(1):yyyy-MM-dd}";
        var reportUser = await GetAsync<WorkReportResponse>(admin, $"/api/reports/overview?{reportQs}&assigneeKeyword=ali");
        Assert.Equal(1, reportUser.Summary.TaskCount);
        Assert.Equal(3m, reportUser.Summary.ActualHours);
        var reportDept = await GetAsync<WorkReportResponse>(admin, $"/api/reports/overview?{reportQs}&departmentKeyword=测试");
        Assert.Equal(1, reportDept.Summary.TaskCount);
        Assert.Equal(2m, reportDept.Summary.ActualHours);

        // 敏捷看板概览带出直接 / 间接领导 ID，供前端「仅看我的下属」筛选
        var overview = await GetAsync<BoardOverviewResponse>(admin, "/api/board/overview");
        var aliceOverview = overview.Users.Single(u => u.UserId == Seed.AliceId);
        Assert.Equal(Seed.ManagerId, aliceOverview.DirectLeaderId);
        Assert.Equal(Seed.AdminId, aliceOverview.IndirectLeaderId);
    }
}
