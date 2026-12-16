using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class WorkLogAndSchemaTests : IntegrationTestBase
{
    public WorkLogAndSchemaTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task WorkLogInsertUpdateDelete_KeepsTaskActualHoursEqualToSumOfWorkLogs()
    {
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(alice, Seed.AliceId, "工时触发器验证", estimatedHours: 10m);

        var first = await LogAsync(alice, task.Id, 2.5m, Today, "首次填报");
        var afterFirst = await GetAsync<TaskDto>(alice, $"/api/tasks/{task.Id}");
        Assert.Equal(2.5m, afterFirst.ActualHours);
        Assert.Equal(7.5m, afterFirst.RemainingHours);
        Assert.Equal(25, afterFirst.ProgressPercent);
        Assert.Equal(2.5m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync()));

        var second = await LogAsync(alice, task.Id, 1.75m, Today, "第二次填报");
        var afterSecond = await GetAsync<TaskDto>(alice, $"/api/tasks/{task.Id}");
        Assert.Equal(4.25m, afterSecond.ActualHours);

        // 修改工时 → AFTER UPDATE 触发器重算
        var update = await alice.PutAsJsonAsync($"/api/work-logs/{first.Id}", new { logDate = Today, hours = 3m, note = "修正为 3 小时" });
        var updated = await ReadAsync<WorkLogDto>(update);
        Assert.Equal(3m, updated.Hours);
        Assert.Equal("修正为 3 小时", updated.Note);
        Assert.Equal(4.75m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync()));

        // 删除工时 → AFTER DELETE 触发器重算
        var delete = await alice.DeleteAsync($"/api/work-logs/{second.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        Assert.Equal(3m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync()));

        var deleteFirst = await alice.DeleteAsync($"/api/work-logs/{first.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteFirst.StatusCode);
        var afterAllDeleted = await GetAsync<TaskDto>(alice, $"/api/tasks/{task.Id}");
        Assert.Equal(0m, afterAllDeleted.ActualHours);
        Assert.Equal(0m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync()));

        // 即使任务被标记完成，也允许补填实际工时（工时真相不因状态被丢弃）
        await TransitionAsync(alice, task.Id, TaskStatuses.InProgress);
        await TransitionAsync(alice, task.Id, TaskStatuses.Done);
        var logAfterDone = await LogAsync(alice, task.Id, 4m, Today, "完成后补填");
        Assert.Equal(4m, logAfterDone.Hours);
        Assert.Equal(4m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync()));
    }

    [Fact]
    public async Task WorkLogs_EnforceValidationOwnershipDailyLimitAndSupportFilters()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var admin = await ClientForAsync("admin");

        var aliceTask = await CreateTaskAsync(alice, Seed.AliceId, "alice 任务");
        var bobTask = await CreateTaskAsync(bob, Seed.BobId, "bob 任务");

        // 只能为分配给自己的任务填报
        var bobForAlice = await bob.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today, hours = 1m, note = (string?)null });
        await ReadErrorAsync(bobForAlice, 403);

        // 工时：0.25 步长、范围校验
        var notQuarter = await alice.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today, hours = 0.3m, note = (string?)null });
        Assert.Equal(HttpStatusCode.BadRequest, notQuarter.StatusCode);
        var zero = await alice.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today, hours = 0m, note = (string?)null });
        Assert.Equal(HttpStatusCode.BadRequest, zero.StatusCode);
        var tooManyDecimals = await alice.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today, hours = 1.255m, note = (string?)null });
        Assert.Equal(HttpStatusCode.BadRequest, tooManyDecimals.StatusCode);

        // 不能填报未来日期
        var future = await alice.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today.AddDays(1), hours = 1m, note = (string?)null });
        var futureError = await ReadErrorAsync(future, 400);
        Assert.Equal("FUTURE_LOG_DATE", futureError.Code);

        // 单日上限 24 小时
        var twelve = await LogAsync(alice, aliceTask.Id, 12m, Today, "上午 + 下午");
        var exceed = await alice.PostAsJsonAsync("/api/work-logs", new { taskId = aliceTask.Id, logDate = Today, hours = 12.25m, note = (string?)null });
        var exceedError = await ReadErrorAsync(exceed, 400);
        Assert.Equal("DAILY_HOURS_EXCEEDED", exceedError.Code);
        var rest = await LogAsync(alice, aliceTask.Id, 12m, Today, "补足 24 小时");
        Assert.Equal(24m, await WithDbAsync(db => db.Tasks.Where(t => t.Id == aliceTask.Id).Select(t => t.ActualHours).SingleAsync()));

        // 修改时也要校验单日上限（排除自身）
        var updateToOver = await alice.PutAsJsonAsync($"/api/work-logs/{twelve.Id}", new { logDate = Today, hours = 12.25m, note = (string?)null });
        await ReadErrorAsync(updateToOver, 400);
        var updateOk = await alice.PutAsJsonAsync($"/api/work-logs/{twelve.Id}", new { logDate = Today, hours = 11.5m, note = "修正" });
        var updated = await ReadAsync<WorkLogDto>(updateOk);
        Assert.Equal(11.5m, updated.Hours);

        // 他人不能改删；管理员可以
        var bobUpdate = await bob.PutAsJsonAsync($"/api/work-logs/{twelve.Id}", new { logDate = Today, hours = 1m, note = (string?)null });
        await ReadErrorAsync(bobUpdate, 403);
        var bobDelete = await bob.DeleteAsync($"/api/work-logs/{twelve.Id}");
        await ReadErrorAsync(bobDelete, 403);

        await LogAsync(bob, bobTask.Id, 2m, Today.AddDays(-1), "昨天的工作");
        var adminUpdate = await admin.PutAsJsonAsync($"/api/work-logs/{twelve.Id}", new { logDate = Today, hours = 10m, note = "管理员修正" });
        var adminUpdated = await ReadAsync<WorkLogDto>(adminUpdate);
        Assert.Equal(10m, adminUpdated.Hours);
        Assert.Equal("管理员修正", adminUpdated.Note);

        // 查询过滤 + 分页
        var aliceLogs = await GetAsync<PagedResult<WorkLogDto>>(alice, $"/api/work-logs?userId={Seed.AliceId}&from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        Assert.Equal(2, aliceLogs.Total);
        Assert.All(aliceLogs.Items, w => Assert.Equal("陈思远", w.UserName));
        Assert.All(aliceLogs.Items, w => Assert.Equal("alice 任务", w.TaskTitle));

        var byTask = await GetAsync<PagedResult<WorkLogDto>>(alice, $"/api/work-logs?taskId={bobTask.Id}");
        Assert.Equal(1, byTask.Total);
        Assert.Equal("赵一鸣", byTask.Items[0].UserName);

        var paged = await GetAsync<PagedResult<WorkLogDto>>(alice, "/api/work-logs?page=1&pageSize=1");
        Assert.Equal(3, paged.Total);
        Assert.Single(paged.Items);

        var invalidRange = await alice.GetAsync($"/api/work-logs?from={Today.AddDays(1):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        await ReadErrorAsync(invalidRange, 400);
    }

    [Fact]
    public async Task Schema_HasRequiredIndexes_DepartmentIdOnEveryDataTable_JsonSnapshots_AndThreeTriggers()
    {
        await WithDbAsync(async db =>
        {
            var indexes = await db.Database.SqlQueryRaw<string>(
                "SELECT CONCAT(TABLE_NAME, '.', INDEX_NAME, ':', GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX)) AS Value " +
                "FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() GROUP BY TABLE_NAME, INDEX_NAME").ToListAsync();

            Assert.Contains("work_logs.ix_work_logs_user_id_log_date:user_id,log_date", indexes);
            Assert.Contains("tasks.ix_tasks_assignee_id_status:assignee_id,status", indexes);
            Assert.Contains("tasks.ix_tasks_due_date:due_date", indexes);
            Assert.Contains("tasks.ix_tasks_assignee_id_due_date:assignee_id,due_date", indexes);
            Assert.Contains("sections.ux_sections_department_id_name:department_id,name", indexes);
            Assert.Contains("tasks.ix_tasks_project_id:project_id", indexes);
            Assert.Contains("projects.ux_projects_project_code:project_code", indexes);
            Assert.Contains("projects.ux_projects_project_number:project_number", indexes);
            Assert.Contains("load_groups.ux_load_groups_name:name", indexes);
            Assert.Contains("load_group_members.ix_load_group_members_user_id:user_id", indexes);
            Assert.Contains("users.ix_users_direct_leader_id:direct_leader_id", indexes);
            Assert.Contains("users.ix_users_indirect_leader_id:indirect_leader_id", indexes);
            Assert.Contains("meeting_minutes.ix_meeting_minutes_meeting_date_type:meeting_date,meeting_type", indexes);
            Assert.Contains("meeting_todos.ix_meeting_todos_meeting_id:meeting_id", indexes);
            Assert.Contains("meeting_todos.ix_meeting_todos_assignee_id_status:assignee_id,status", indexes);
            Assert.Contains("meeting_todo_logs.ix_meeting_todo_logs_todo_id_created_at:meeting_todo_id,created_at", indexes);

            var triggers = await db.Database.SqlQueryRaw<string>(
                "SELECT CONCAT(TRIGGER_NAME, ':', EVENT_MANIPULATION, ':', EVENT_OBJECT_TABLE) AS Value " +
                "FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()").ToListAsync();
            Assert.Contains("trg_work_logs_after_insert:INSERT:work_logs", triggers);
            Assert.Contains("trg_work_logs_after_update:UPDATE:work_logs", triggers);
            Assert.Contains("trg_work_logs_after_delete:DELETE:work_logs", triggers);

            var departmentColumns = await db.Database.SqlQueryRaw<string>(
                "SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS Value " +
                "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'department_id'").ToListAsync();
            foreach (var table in new[] { "users", "tasks", "work_logs", "task_status_history", "board_snapshots", "sections", "meeting_minutes", "meeting_todos", "meeting_todo_logs" })
            {
                Assert.Contains($"{table}.department_id", departmentColumns);
            }

            var sectionColumns = await db.Database.SqlQueryRaw<string>(
                "SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) AS Value " +
                "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'section_id'").ToListAsync();
            foreach (var table in new[] { "users", "tasks", "work_logs", "task_status_history", "board_snapshots" })
            {
                Assert.Contains($"{table}.section_id", sectionColumns);
            }

            var jsonColumns = await db.Database.SqlQueryRaw<string>(
                "SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME, ':', DATA_TYPE) AS Value " +
                "FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'board_snapshots'").ToListAsync();
            Assert.Contains("board_snapshots.task_summary_json:json", jsonColumns);
            Assert.Contains("board_snapshots.planned_hours:decimal", jsonColumns);
            Assert.Contains("board_snapshots.actual_hours:decimal", jsonColumns);

            var tables = await db.Database.SqlQueryRaw<string>(
                "SELECT TABLE_NAME AS Value FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()").ToListAsync();
            foreach (var table in new[] { "users", "tasks", "work_logs", "task_status_history", "board_snapshots", "sections", "system_settings", "projects", "load_groups", "load_group_members", "meeting_minutes", "meeting_todos", "meeting_todo_logs" })
            {
                Assert.Contains(table, tables);
            }
        });
    }
}
