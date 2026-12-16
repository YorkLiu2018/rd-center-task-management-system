using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class BoardTests : IntegrationTestBase
{
    public BoardTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task BoardRead_UsesMaterializedSnapshot_AndManualRefreshRebuildsFromBaseTables()
    {
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(alice, Seed.AliceId, "快照任务", estimatedHours: 8m, dueInDays: 0);
        await LogAsync(alice, task.Id, 2m, Today, "今天 2 小时");

        var board1 = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal(2m, board1.Today.ActualHours);
        var card1 = Assert.Single(board1.Tasks);
        Assert.Equal("快照任务", card1.Title);
        Assert.Equal(8m, card1.EstimatedHours);

        // 验证 board_snapshots 物化表已落库且列值与 JSON 一致
        var snapshotRow = await WithDbAsync(db => db.BoardSnapshots.AsNoTracking()
            .SingleAsync(s => s.UserId == Seed.AliceId && s.SnapshotDate == Today));
        Assert.Equal(2m, snapshotRow.ActualHours);
        Assert.Equal(board1.Today.PlannedHours, snapshotRow.PlannedHours);
        var storedJson = JsonSerializer.Deserialize<BoardSnapshotData>(snapshotRow.TaskSummaryJson, BoardJson.Options)!;
        Assert.Equal("快照任务", storedJson.Tasks[0].Title);

        // 绕过服务层直接修改基础表（模拟脏数据/并发写入，且不刷新快照）
        await WithDbAsync(async db =>
        {
            await db.Tasks.Where(t => t.Id == task.Id).ExecuteUpdateAsync(setters => setters
                .SetProperty(t => t.Title, "联调后标题")
                .SetProperty(t => t.EstimatedHours, 16m));
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO work_logs (user_id, task_id, department_id, log_date, hours, note, created_at, updated_at)
                VALUES ({Seed.AliceId}, {task.Id}, {Seed.DeptDevId}, {Today}, {1.5m}, {"直接写入"}, {UtcNow}, {UtcNow})
                """);
        });

        // 读路径只读快照：未刷新前仍是旧数据，证明不会在 GET 时实时聚合 tasks/work_logs
        var board2 = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal(2m, board2.Today.ActualHours);
        Assert.Equal("快照任务", board2.Tasks[0].Title);
        Assert.Equal(8m, board2.Tasks[0].EstimatedHours);

        // 基础表里触发器已经把 actual_hours 改为 3.5，但快照仍是旧的
        var actualInDb = await WithDbAsync(db => db.Tasks.Where(t => t.Id == task.Id).Select(t => t.ActualHours).SingleAsync());
        Assert.Equal(3.5m, actualInDb);

        // 手动刷新后，快照反映最新任务与工时
        var refresh = await alice.PostAsync("/api/board/refresh", null);
        var refreshResult = await ReadAsync<RefreshBoardResponse>(refresh);
        Assert.Equal(1, refreshResult.RefreshedUsers);
        Assert.Equal(Today, refreshResult.Date);

        var board3 = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal(3.5m, board3.Today.ActualHours);
        Assert.Equal("联调后标题", board3.Tasks[0].Title);
        Assert.Equal(16m, board3.Tasks[0].EstimatedHours);
        Assert.Equal(12.5m, board3.Tasks[0].RemainingHours);
        Assert.True(board3.GeneratedAt >= board1.GeneratedAt);
    }

    [Fact]
    public async Task Board_ComputesTodayPlan_BlockedDuration_OverviewAndScopeRestrictedRefresh()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var admin = await ClientForAsync("admin");
        var manager = await ClientForAsync("manager");
        var grace = await ClientForAsync("grace");

        // 新成员无任务时看板为空
        var emptyBoard = await GetAsync<BoardSnapshotData>(bob, $"/api/board/users/{Seed.BobId}");
        Assert.Equal(0m, emptyBoard.Today.PlannedHours);
        Assert.Empty(emptyBoard.Tasks);

        // 今天到期的 4h 任务：工作日看板“今日计划”= 剩余 4h，非工作日为 0
        var dueToday = await CreateTaskAsync(bob, Seed.BobId, "今日到期", estimatedHours: 4m, dueInDays: 0);
        var expectedPlan = WorkloadCalculator.IsWorkday(Today) ? 4m : 0m;
        var boardAfterDueToday = await GetAsync<BoardSnapshotData>(bob, $"/api/board/users/{Seed.BobId}");
        Assert.Equal(expectedPlan, boardAfterDueToday.Today.PlannedHours);
        Assert.Equal(expectedPlan, boardAfterDueToday.Week.PlannedHours);

        // 阻塞任务：原因、阻塞起点、已阻塞时长
        var blockedTask = await CreateTaskAsync(bob, Seed.BobId, "被阻塞的任务", estimatedHours: 6m, dueInDays: 2);
        await TransitionAsync(bob, blockedTask.Id, TaskStatuses.InProgress);
        await TransitionAsync(bob, blockedTask.Id, TaskStatuses.Blocked, blockedReason: "等待第三方接口权限");

        // 将阻塞起点调整为 5 小时前，再刷新验证“已阻塞时长”口径
        var fiveHoursAgo = UtcNow.AddHours(-5);
        await WithDbAsync(db => db.Tasks.Where(t => t.Id == blockedTask.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(t => t.BlockedAt, fiveHoursAgo)));
        await ReadAsync<RefreshBoardResponse>(await bob.PostAsync("/api/board/refresh", null));

        var board = await GetAsync<BoardSnapshotData>(bob, $"/api/board/users/{Seed.BobId}");
        Assert.Equal(1, board.Counts.Blocked);
        Assert.Equal(2, board.Counts.Active);
        var blockedCard = Assert.Single(board.Tasks, t => t.Id == blockedTask.Id);
        Assert.Equal("等待第三方接口权限", blockedCard.BlockedReason);
        Assert.NotNull(blockedCard.BlockedAt);
        Assert.InRange(blockedCard.BlockedDurationHours!.Value, 5m, 5.1m);

        // 概览从快照读取：所有人可见，支持按部门过滤
        var overview = await GetAsync<BoardOverviewResponse>(grace, "/api/board/overview");
        Assert.Contains(overview.Users, u => u.UserId == Seed.AliceId);
        var bobOverview = Assert.Single(overview.Users, u => u.UserId == Seed.BobId);
        Assert.Equal(1, bobOverview.BlockedCount);
        Assert.Equal(2, bobOverview.ActiveTaskCount);
        var brief = Assert.Single(bobOverview.BlockedTasks);
        Assert.Equal("等待第三方接口权限", brief.BlockedReason);
        Assert.InRange(brief.BlockedDurationHours!.Value, 5m, 5.1m);

        var qaOverview = await GetAsync<BoardOverviewResponse>(alice, $"/api/board/overview?departmentId={Seed.DeptQaId}");
        Assert.All(qaOverview.Users, u => Assert.Equal(Seed.DeptQaId, u.DepartmentId));
        Assert.Contains(qaOverview.Users, u => u.UserId == Seed.GraceId);
        Assert.DoesNotContain(qaOverview.Users, u => u.UserId == Seed.BobId);

        // 刷新权限范围：成员=自己，经理=本部门，管理员=全部启用成员
        Assert.Equal(1, (await ReadAsync<RefreshBoardResponse>(await grace.PostAsync("/api/board/refresh", null))).RefreshedUsers);
        Assert.Equal(4, (await ReadAsync<RefreshBoardResponse>(await manager.PostAsync("/api/board/refresh", null))).RefreshedUsers);
        var adminRefresh = await ReadAsync<RefreshBoardResponse>(await admin.PostAsync("/api/board/refresh", null));
        Assert.Equal(6, adminRefresh.RefreshedUsers);

        // 未来日期看板不可读取
        var future = await alice.GetAsync($"/api/board/users/{Seed.AliceId}?date={Today.AddDays(1):yyyy-MM-dd}");
        var futureError = await ReadErrorAsync(future, 400);
        Assert.Equal("FUTURE_DATE", futureError.Code);

        var missingUser = await alice.GetAsync("/api/board/users/999999");
        await ReadErrorAsync(missingUser, 404);
    }

    [Fact]
    public async Task Board_UsesBoardReadCache_AndInvalidatesOnRefreshAndWorkLogMutations()
    {
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(alice, Seed.AliceId, "缓存验证任务", estimatedHours: 8m, dueInDays: 2);

        var board1 = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal("缓存验证任务", board1.Tasks[0].Title);
        Assert.True(Factory.Cache.Contains(Seed.AliceId, Today));

        // 直接篡改 board_snapshots 的 JSON（模拟 DB 中的快照与缓存不一致）
        var tampered = await WithDbAsync(async db =>
        {
            var row = await db.BoardSnapshots.AsNoTracking().SingleAsync(s => s.UserId == Seed.AliceId && s.SnapshotDate == Today);
            var data = BoardJson.Deserialize(row.TaskSummaryJson);
            data.Tasks[0].Title = "被直接篡改的数据库快照";
            var json = BoardJson.Serialize(data);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE board_snapshots SET task_summary_json = {json} WHERE user_id = {Seed.AliceId} AND snapshot_date = {Today}
                """);
            return json;
        });
        Assert.Contains("被直接篡改的数据库快照", tampered);

        // 命中缓存：GET 仍返回缓存里的旧标题，而不是被篡改的数据库快照
        var boardCached = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal("缓存验证任务", boardCached.Tasks[0].Title);

        // 刷新会重算快照并删除缓存
        await ReadAsync<RefreshBoardResponse>(await alice.PostAsync("/api/board/refresh", null));
        Assert.False(Factory.Cache.Contains(Seed.AliceId, Today));
        var boardFresh = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal("缓存验证任务", boardFresh.Tasks[0].Title);
        Assert.True(Factory.Cache.Contains(Seed.AliceId, Today));

        // 工时写操作后缓存立即失效，再次读取反映最新实际工时
        await LogAsync(alice, task.Id, 1.5m, Today, "缓存失效验证");
        Assert.False(Factory.Cache.Contains(Seed.AliceId, Today));
        var boardAfterLog = await GetAsync<BoardSnapshotData>(alice, $"/api/board/users/{Seed.AliceId}");
        Assert.Equal(1.5m, boardAfterLog.Today.ActualHours);
    }
}
