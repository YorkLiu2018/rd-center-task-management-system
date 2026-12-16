using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class TaskFlowTests : IntegrationTestBase
{
    public TaskFlowTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task CreateTask_DerivesDepartment_WritesInitialHistory_AndIgnoresClientSuppliedActualHoursAndStatus()
    {
        var alice = await ClientForAsync("alice");
        var due = Today.AddDays(2);

        var response = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "  搭建任务状态机  ",
            description = "覆盖流转与历史记录",
            assigneeId = Seed.AliceId,
            departmentId = 999L,     // 不应被信任：部门由负责人决定
            status = "done",         // 不应被信任：新建任务固定 todo
            actualHours = 99m,       // 冗余汇总字段不允许由接口写入
            estimatedHours = 8m,
            dueDate = due,
            createdAt = "2020-01-01T00:00:00Z",
        });

        var created = await ReadAsync<TaskDto>(response);
        Assert.Equal("搭建任务状态机", created.Title);
        Assert.Equal(TaskStatuses.Todo, created.Status);
        Assert.Equal(Seed.DeptDevId, created.DepartmentId);
        Assert.Equal(0m, created.ActualHours);
        Assert.Equal(8m, created.EstimatedHours);
        Assert.Equal("陈思远", created.AssigneeName);

        var detail = await GetAsync<TaskDto>(alice, $"/api/tasks/{created.Id}");
        Assert.NotNull(detail.StatusHistory);
        var initial = Assert.Single(detail.StatusHistory!);
        Assert.Null(initial.FromStatus);
        Assert.Equal(TaskStatuses.Todo, initial.ToStatus);
        Assert.Equal("陈思远", initial.ChangedByName);
        Assert.Equal("创建任务", initial.Note);

        var dbRow = await WithDbAsync(db => db.Tasks.AsNoTracking().SingleAsync(t => t.Id == created.Id));
        Assert.Equal(0m, dbRow.ActualHours);
        Assert.Equal(Seed.DeptDevId, dbRow.DepartmentId);

        var historyCount = await WithDbAsync(db => db.TaskStatusHistories.CountAsync(h => h.TaskId == created.Id && h.DepartmentId == Seed.DeptDevId));
        Assert.Equal(1, historyCount);
    }

    [Fact]
    public async Task CreateAndUpdateTask_EnforcesAssignmentPermissions()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var admin = await ClientForAsync("admin");
        var manager = await ClientForAsync("manager");
        var manager2 = await ClientForAsync("manager2");

        // 成员不能为他人建任务
        var aliceForBob = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "越权代建", assigneeId = Seed.BobId, estimatedHours = 4m, dueDate = Today.AddDays(2), parentTaskId = (long?)null,
        });
        await ReadErrorAsync(aliceForBob, 403);

        // 经理不能跨部门分配
        var managerForGrace = await manager.PostAsJsonAsync("/api/tasks", new
        {
            title = "跨部门分配", assigneeId = Seed.GraceId, estimatedHours = 4m, dueDate = Today.AddDays(2), parentTaskId = (long?)null,
        });
        await ReadErrorAsync(managerForGrace, 403);

        // 经理在本部门内可以分配
        var managerTask = await admin.PutAsJsonAsync($"/api/users/{Seed.BobId}", new
        {
            name = "赵一鸣", departmentId = Seed.DeptDevId, sectionId = Seed.SectionDevId,
            role = Roles.Member, active = true, password = (string?)null,
        });
        Assert.Equal(HttpStatusCode.OK, managerTask.StatusCode);
        var assignedByManager = await CreateTaskAsync(manager, Seed.BobId, "经理分配给 bob 的任务");
        Assert.Equal("赵一鸣", assignedByManager.AssigneeName);

        // bob 可以操作自己的任务，但不能操作 alice 的任务
        var bobTask = await CreateTaskAsync(bob, Seed.BobId, "bob 自己的任务");
        var bobOwnUpdate = await bob.PutAsJsonAsync($"/api/tasks/{bobTask.Id}", new
        {
            title = "bob 更新后的任务", description = (string?)null, assigneeId = Seed.BobId, estimatedHours = 6m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        Assert.Equal(HttpStatusCode.OK, bobOwnUpdate.StatusCode);

        var aliceTask = await CreateTaskAsync(alice, Seed.AliceId, "alice 的任务");
        var bobUpdatesAlice = await bob.PutAsJsonAsync($"/api/tasks/{aliceTask.Id}", new
        {
            title = "越权修改", description = (string?)null, assigneeId = Seed.BobId, estimatedHours = 6m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        await ReadErrorAsync(bobUpdatesAlice, 403);
        var bobTransitionsAlice = await bob.PatchAsJsonAsync($"/api/tasks/{aliceTask.Id}/status", new { toStatus = TaskStatuses.InProgress, blockedReason = (string?)null, note = (string?)null });
        await ReadErrorAsync(bobTransitionsAlice, 403);
        var bobDeletesAlice = await bob.DeleteAsync($"/api/tasks/{aliceTask.Id}");
        await ReadErrorAsync(bobDeletesAlice, 403);

        // 成员不能改派任务给他人；管理员可以跨部门改派
        var aliceReassign = await alice.PutAsJsonAsync($"/api/tasks/{aliceTask.Id}", new
        {
            title = "改派尝试", description = (string?)null, assigneeId = Seed.BobId, estimatedHours = 6m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        await ReadErrorAsync(aliceReassign, 403);

        var adminReassign = await admin.PutAsJsonAsync($"/api/tasks/{aliceTask.Id}", new
        {
            title = "管理员跨部门改派", description = (string?)null, assigneeId = Seed.GraceId, estimatedHours = 6m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        var reassigned = await ReadAsync<TaskDto>(adminReassign);
        Assert.Equal(Seed.GraceId, reassigned.AssigneeId);
        Assert.Equal(Seed.DeptQaId, reassigned.DepartmentId);

        // 跨部门经理：本部门任务可改，外部门任务不可改
        var manager2Update = await manager2.PutAsJsonAsync($"/api/tasks/{aliceTask.Id}", new
        {
            title = "新部门经理更新", description = (string?)null, assigneeId = Seed.GraceId, estimatedHours = 7m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        Assert.Equal(HttpStatusCode.OK, manager2Update.StatusCode);
        var devManagerUpdatesQaTask = await manager.PutAsJsonAsync($"/api/tasks/{aliceTask.Id}", new
        {
            title = "原部门经理越权", description = (string?)null, assigneeId = Seed.BobId, estimatedHours = 7m, dueDate = Today.AddDays(4), parentTaskId = (long?)null,
        });
        await ReadErrorAsync(devManagerUpdatesQaTask, 403);
    }

    [Fact]
    public async Task StatusFlow_EnforcesTransitionRules_RecordsHistory_AndTracksBlockedDuration()
    {
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(alice, Seed.AliceId, "状态流转任务");

        // todo 不能直接 done，也不能直接 blocked
        var todoToDone = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Done, blockedReason = (string?)null, note = (string?)null });
        var todoToDoneError = await ReadErrorAsync(todoToDone, 409);
        Assert.Equal("INVALID_STATUS_TRANSITION", todoToDoneError.Code);
        Assert.Contains("待开始", todoToDoneError.Message);
        Assert.Contains("已完成", todoToDoneError.Message);

        var todoToBlocked = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Blocked, blockedReason = "未开始就阻塞", note = (string?)null });
        await ReadErrorAsync(todoToBlocked, 409);

        // 同状态 no-op 被拒绝
        var sameStatus = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Todo, blockedReason = (string?)null, note = (string?)null });
        var sameError = await ReadErrorAsync(sameStatus, 400);
        Assert.Equal("SAME_STATUS", sameError.Code);

        // 非法目标状态
        var invalidStatus = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = "cancelled", blockedReason = (string?)null, note = (string?)null });
        await ReadErrorAsync(invalidStatus, 400);

        var inProgress = await TransitionAsync(alice, task.Id, TaskStatuses.InProgress, note: "开始处理");
        Assert.Equal(TaskStatuses.InProgress, inProgress.Status);

        // 阻塞必须填写原因
        var blockWithoutReason = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Blocked, blockedReason = "   ", note = (string?)null });
        var blockError = await ReadErrorAsync(blockWithoutReason, 400);
        Assert.Equal("BLOCKED_REASON_REQUIRED", blockError.Code);
        var stillInProgress = await GetAsync<TaskDto>(alice, $"/api/tasks/{task.Id}");
        Assert.Equal(TaskStatuses.InProgress, stillInProgress.Status);
        Assert.Null(stillInProgress.BlockedAt);

        var blocked = await TransitionAsync(alice, task.Id, TaskStatuses.Blocked, blockedReason: "等待接口联调环境", note: "联调环境不可用");
        Assert.Equal(TaskStatuses.Blocked, blocked.Status);
        Assert.Equal("等待接口联调环境", blocked.BlockedReason);
        Assert.NotNull(blocked.BlockedAt);
        Assert.NotNull(blocked.BlockedDurationHours);
        Assert.True(blocked.BlockedDurationHours >= 0m);

        // blocked 不能直接 done
        var blockedToDone = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Done, blockedReason = (string?)null, note = (string?)null });
        await ReadErrorAsync(blockedToDone, 409);

        // 解除阻塞：清空阻塞字段，但历史保留阻塞记录
        var resumed = await TransitionAsync(alice, task.Id, TaskStatuses.InProgress, note: "环境已恢复");
        Assert.Null(resumed.BlockedReason);
        Assert.Null(resumed.BlockedAt);
        Assert.Null(resumed.BlockedDurationHours);

        var done = await TransitionAsync(alice, task.Id, TaskStatuses.Done, note: "验收通过");
        Assert.Equal(TaskStatuses.Done, done.Status);

        // done 不能直接退回 todo，只能重新打开到 in_progress
        var doneToTodo = await alice.PatchAsJsonAsync($"/api/tasks/{task.Id}/status", new { toStatus = TaskStatuses.Todo, blockedReason = (string?)null, note = (string?)null });
        await ReadErrorAsync(doneToTodo, 409);
        var reopened = await TransitionAsync(alice, task.Id, TaskStatuses.InProgress, note: "发现遗漏，重新打开");
        Assert.Equal(TaskStatuses.InProgress, reopened.Status);

        var detail = await GetAsync<TaskDto>(alice, $"/api/tasks/{task.Id}");
        var history = detail.StatusHistory!;
        // 最新在前：create(todo) -> in_progress -> blocked -> in_progress -> done -> in_progress(重新打开)
        Assert.Equal(6, history.Count);
        Assert.Equal((TaskStatuses.InProgress, TaskStatuses.Done), (history[0].ToStatus, history[0].FromStatus));
        Assert.Equal((TaskStatuses.Done, TaskStatuses.InProgress), (history[1].ToStatus, history[1].FromStatus));
        Assert.Equal((TaskStatuses.InProgress, TaskStatuses.Blocked), (history[2].ToStatus, history[2].FromStatus));
        Assert.Equal("环境已恢复", history[2].Note);
        Assert.Equal((TaskStatuses.Blocked, TaskStatuses.InProgress), (history[3].ToStatus, history[3].FromStatus));
        Assert.Equal("联调环境不可用", history[3].Note);
        Assert.Equal((TaskStatuses.InProgress, TaskStatuses.Todo), (history[4].ToStatus, history[4].FromStatus));
        Assert.Equal((TaskStatuses.Todo, (string?)null), (history[5].ToStatus, history[5].FromStatus));
        Assert.All(history, h => Assert.Equal("陈思远", h.ChangedByName));
    }

    [Fact]
    public async Task UpdateTask_DoesNotOverwriteActualHoursOrStatus_AndDeleteRespectsWorkLogsAndParentLinks()
    {
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(alice, Seed.AliceId, "受工时保护的任务", estimatedHours: 10m);
        await LogAsync(alice, task.Id, 2.5m, Today, "第一次填报");
        await TransitionAsync(alice, task.Id, TaskStatuses.InProgress);

        var update = await alice.PutAsJsonAsync($"/api/tasks/{task.Id}", new
        {
            title = "修改标题与计划工时",
            description = "更新描述",
            assigneeId = Seed.AliceId,
            estimatedHours = 12m,
            dueDate = Today.AddDays(5),
            parentTaskId = (long?)null,
            status = TaskStatuses.Done,
            actualHours = 999m,
            blockedReason = "企图伪造阻塞",
        });
        var updated = await ReadAsync<TaskDto>(update);
        Assert.Equal("修改标题与计划工时", updated.Title);
        Assert.Equal(12m, updated.EstimatedHours);
        Assert.Equal(TaskStatuses.InProgress, updated.Status);
        Assert.Equal(2.5m, updated.ActualHours);
        Assert.Equal(12m - 2.5m, updated.RemainingHours);
        Assert.Null(updated.BlockedReason);

        // 删除保护：有工时记录的任务不能删除
        var deleteWithLog = await alice.DeleteAsync($"/api/tasks/{task.Id}");
        var deleteError = await ReadErrorAsync(deleteWithLog, 409);
        Assert.Equal("TASK_HAS_WORK_LOGS", deleteError.Code);

        // 父子关系：不可成环；删除父任务后子任务 parent_task_id 置空，历史随任务删除
        var parent = await CreateTaskAsync(alice, Seed.AliceId, "父任务");
        var child = await CreateTaskAsync(alice, Seed.AliceId, "子任务", parentTaskId: parent.Id);
        Assert.Equal(parent.Id, child.ParentTaskId);
        Assert.Equal("父任务", child.ParentTaskTitle);

        var cycle = await alice.PutAsJsonAsync($"/api/tasks/{parent.Id}", new
        {
            title = "父任务", description = (string?)null, assigneeId = Seed.AliceId, estimatedHours = 8m, dueDate = Today.AddDays(3), parentTaskId = child.Id,
        });
        var cycleError = await ReadErrorAsync(cycle, 400);
        Assert.Equal("PARENT_CYCLE", cycleError.Code);

        var selfParent = await alice.PutAsJsonAsync($"/api/tasks/{parent.Id}", new
        {
            title = "父任务", description = (string?)null, assigneeId = Seed.AliceId, estimatedHours = 8m, dueDate = Today.AddDays(3), parentTaskId = parent.Id,
        });
        await ReadErrorAsync(selfParent, 400);

        var deleteParent = await alice.DeleteAsync($"/api/tasks/{parent.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteParent.StatusCode);

        var reloadedChild = await GetAsync<TaskDto>(alice, $"/api/tasks/{child.Id}");
        Assert.Null(reloadedChild.ParentTaskId);

        var parentHistoryLeft = await WithDbAsync(db => db.TaskStatusHistories.CountAsync(h => h.TaskId == parent.Id));
        Assert.Equal(0, parentHistoryLeft);

        // 无工时的任务可以删除，并即时从看板快照消失
        var boardBefore = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Contains(boardBefore.Tasks, t => t.Id == child.Id);
        var deleteChild = await alice.DeleteAsync($"/api/tasks/{child.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteChild.StatusCode);
        var boardAfter = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.DoesNotContain(boardAfter.Tasks, t => t.Id == child.Id);
    }

    [Fact]
    public async Task ListTasks_SupportsFiltersSearchPaginationAndRejectsInvalidStatus()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");

        await CreateTaskAsync(alice, Seed.AliceId, "Alpha 接口联调");
        await CreateTaskAsync(alice, Seed.AliceId, "Gamma 文档整理");
        var bobTask = await CreateTaskAsync(bob, Seed.BobId, "Beta 缺陷修复");
        await TransitionAsync(bob, bobTask.Id, TaskStatuses.InProgress);

        var aliceFiltered = await GetAsync<PagedResult<TaskDto>>(alice, $"/api/tasks?assigneeId={Seed.AliceId}");
        Assert.Equal(2, aliceFiltered.Total);
        Assert.All(aliceFiltered.Items, t => Assert.Equal(Seed.AliceId, t.AssigneeId));

        var search = await GetAsync<PagedResult<TaskDto>>(alice, "/api/tasks?search=Alpha");
        Assert.Equal(1, search.Total);
        Assert.Equal("Alpha 接口联调", search.Items[0].Title);

        var byStatus = await GetAsync<PagedResult<TaskDto>>(alice, "/api/tasks?status=in_progress");
        Assert.Equal(1, byStatus.Total);
        Assert.Equal(bobTask.Id, byStatus.Items[0].Id);

        var byDept = await GetAsync<PagedResult<TaskDto>>(alice, $"/api/tasks?departmentId={Seed.DeptQaId}");
        Assert.Equal(0, byDept.Total);

        var page1 = await GetAsync<PagedResult<TaskDto>>(alice, "/api/tasks?page=1&pageSize=2");
        var page2 = await GetAsync<PagedResult<TaskDto>>(alice, "/api/tasks?page=2&pageSize=2");
        Assert.Equal(3, page1.Total);
        Assert.Equal(2, page1.Items.Count);
        Assert.Single(page2.Items);
        Assert.Empty(page1.Items.Select(t => t.Id).Intersect(page2.Items.Select(t => t.Id)));

        var invalidStatus = await alice.GetAsync("/api/tasks?status=bogus");
        await ReadErrorAsync(invalidStatus, 400);

        var invalidDueDate = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "日期非法", assigneeId = Seed.AliceId, estimatedHours = 4m, dueDate = Today.AddDays(-1), parentTaskId = (long?)null,
        });
        var dueError = await ReadErrorAsync(invalidDueDate, 400);
        Assert.Equal("DUE_DATE_IN_PAST", dueError.Code);

        var badHours = await alice.PostAsJsonAsync("/api/tasks", new
        {
            title = "工时非法", assigneeId = Seed.AliceId, estimatedHours = 1.3m, dueDate = Today.AddDays(1), parentTaskId = (long?)null,
        });
        Assert.Equal(HttpStatusCode.BadRequest, badHours.StatusCode);
    }
}
