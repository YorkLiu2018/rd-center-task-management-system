using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RdCenter.Core.Caching;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Options;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 早会看板服务。写入路径 = 重算并物化 board_snapshots；读取路径只读快照/可选缓存，不在请求中聚合 tasks/work_logs 全表。
/// </summary>
public sealed class BoardService
{
    private readonly AppDbContext _db;
    private readonly IBoardReadCache _cache;
    private readonly IClock _clock;
    private readonly BoardOptions _options;

    public BoardService(AppDbContext db, IBoardReadCache cache, IClock clock, IOptions<BoardOptions> options)
    {
        _db = db;
        _cache = cache;
        _clock = clock;
        _options = options.Value;
    }

    public async Task<BoardSnapshotData> GetUserBoardAsync(long userId, DateOnly? date, CancellationToken ct)
    {
        var day = date ?? _clock.Today;
        if (day > _clock.Today)
        {
            throw AppException.BadRequest("FUTURE_DATE", "不能查看未来日期的看板。");
        }

        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || !user.Active)
        {
            throw AppException.NotFound("USER_NOT_FOUND", "成员不存在或已停用。");
        }

        return await ReadOrCreateSnapshotAsync(userId, day, ct);
    }

    private async Task<BoardSnapshotData> ReadOrCreateSnapshotAsync(long userId, DateOnly day, CancellationToken ct)
    {
        var cached = await _cache.GetAsync(userId, day, ct);
        if (cached is not null) return cached;

        var row = await _db.BoardSnapshots.AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == userId && s.SnapshotDate == day, ct);
        if (row is not null)
        {
            try
            {
                var existing = BoardJson.Deserialize(row.TaskSummaryJson);
                await _cache.SetAsync(userId, day, existing, ct);
                return existing;
            }
            catch (JsonException)
            {
                // 快照 JSON 损坏时重算修复
            }
        }

        await RefreshUsersAsync(new[] { userId }, day, ct);

        row = await _db.BoardSnapshots.AsNoTracking()
            .FirstOrDefaultAsync(s => s.UserId == userId && s.SnapshotDate == day, ct);
        if (row is null) throw new InvalidOperationException("看板快照生成失败。");

        var built = BoardJson.Deserialize(row.TaskSummaryJson);
        await _cache.SetAsync(userId, day, built, ct);
        return built;
    }

    /// <summary>
    /// 重算指定用户在指定日期的看板快照并写回 board_snapshots，同时失效读缓存。
    /// 供后台任务、接口写操作后的即时刷新、启动初始化共用。
    /// </summary>
    public async Task<int> RefreshUsersAsync(IReadOnlyCollection<long> userIds, DateOnly date, CancellationToken ct)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return 0;
        if (date > _clock.Today) throw AppException.BadRequest("FUTURE_DATE", "不能生成未来日期的看板快照。");

        var users = await _db.Users.AsNoTracking()
            .Include(u => u.Department)
            .Include(u => u.Section)
            .Where(u => ids.Contains(u.Id) && u.Active)
            .OrderBy(u => u.Id)
            .ToListAsync(ct);
        if (users.Count == 0) return 0;

        var activeIds = users.Select(u => u.Id).ToArray();
        var lookbackDays = Math.Max(0, _options.CompletedLookbackDays);
        var cutoffUtc = _clock.ToUtc(date.AddDays(-lookbackDays), TimeOnly.MinValue);

        var tasks = await _db.Tasks.AsNoTracking()
            .Include(t => t.Project)
            .Where(t => activeIds.Contains(t.AssigneeId) &&
                        (t.Status != TaskStatuses.Done || t.UpdatedAt >= cutoffUtc))
            .ToListAsync(ct);

        var weekStart = WorkloadCalculator.StartOfWeek(date);
        var weekEnd = WorkloadCalculator.EndOfWeek(date);
        var logRows = await _db.WorkLogs.AsNoTracking()
            .Where(w => activeIds.Contains(w.UserId) && w.LogDate >= weekStart && w.LogDate <= weekEnd)
            .GroupBy(w => new { w.UserId, w.LogDate })
            .Select(g => new { g.Key.UserId, g.Key.LogDate, Hours = g.Sum(x => x.Hours) })
            .ToListAsync(ct);

        var tasksByUser = tasks.GroupBy(t => t.AssigneeId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<TaskItem>)g.ToList());
        var logsByUser = logRows.GroupBy(r => r.UserId)
            .ToDictionary(g => g.Key, g => (IReadOnlyDictionary<DateOnly, decimal>)g.ToDictionary(x => x.LogDate, x => x.Hours));

        var generatedAt = _clock.UtcNow;
        IReadOnlyDictionary<DateOnly, decimal> emptyLogs = new Dictionary<DateOnly, decimal>();
        var writes = new List<SnapshotWrite>(users.Count);
        foreach (var user in users)
        {
            var userTasks = tasksByUser.TryGetValue(user.Id, out var t) ? t : Array.Empty<TaskItem>();
            var userLogs = logsByUser.TryGetValue(user.Id, out var l) ? l : emptyLogs;
            var data = BoardSnapshotBuilder.Build(
                user, user.Department?.Name ?? string.Empty, userTasks, userLogs, generatedAt, date);
            writes.Add(new SnapshotWrite(
                user.Id, user.DepartmentId, user.SectionId, data.Today.PlannedHours, data.Today.ActualHours, generatedAt, BoardJson.Serialize(data)));
        }

        await SaveSnapshotsAsync(writes, date, ct);

        foreach (var write in writes)
        {
            await _cache.RemoveAsync(write.UserId, date, ct);
        }

        return writes.Count;
    }

    private async Task SaveSnapshotsAsync(IReadOnlyList<SnapshotWrite> writes, DateOnly date, CancellationToken ct)
    {
        var ids = writes.Select(w => w.UserId).ToArray();
        var existing = await _db.BoardSnapshots
            .Where(s => ids.Contains(s.UserId) && s.SnapshotDate == date)
            .ToDictionaryAsync(s => s.UserId, ct);

        foreach (var write in writes)
        {
            if (existing.TryGetValue(write.UserId, out var row))
            {
                row.DepartmentId = write.DepartmentId;
                row.SectionId = write.SectionId;
                row.PlannedHours = write.PlannedHours;
                row.ActualHours = write.ActualHours;
                row.TaskSummaryJson = write.Json;
                row.GeneratedAt = write.GeneratedAt;
            }
            else
            {
                _db.BoardSnapshots.Add(new BoardSnapshot
                {
                    UserId = write.UserId,
                    SnapshotDate = date,
                    DepartmentId = write.DepartmentId,
                    SectionId = write.SectionId,
                    PlannedHours = write.PlannedHours,
                    ActualHours = write.ActualHours,
                    TaskSummaryJson = write.Json,
                    GeneratedAt = write.GeneratedAt,
                });
            }
        }

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // 并发下另一请求先插入了同一 (user_id, snapshot_date)：清空跟踪后按主键更新，仍不存在则补插。
            _db.ChangeTracker.Clear();
            foreach (var write in writes)
            {
                var affected = await _db.BoardSnapshots
                    .Where(s => s.UserId == write.UserId && s.SnapshotDate == date)
                    .ExecuteUpdateAsync(setters => setters
                        .SetProperty(s => s.DepartmentId, write.DepartmentId)
                        .SetProperty(s => s.SectionId, write.SectionId)
                        .SetProperty(s => s.PlannedHours, write.PlannedHours)
                        .SetProperty(s => s.ActualHours, write.ActualHours)
                        .SetProperty(s => s.TaskSummaryJson, write.Json)
                        .SetProperty(s => s.GeneratedAt, write.GeneratedAt), ct);
                if (affected == 0)
                {
                    _db.BoardSnapshots.Add(new BoardSnapshot
                    {
                        UserId = write.UserId,
                        SnapshotDate = date,
                        DepartmentId = write.DepartmentId,
                        SectionId = write.SectionId,
                        PlannedHours = write.PlannedHours,
                        ActualHours = write.ActualHours,
                        TaskSummaryJson = write.Json,
                        GeneratedAt = write.GeneratedAt,
                    });
                    await _db.SaveChangesAsync(ct);
                }
            }
        }
    }

    public async Task<BoardOverviewResponse> GetOverviewAsync(long? departmentId, DateOnly? date, CancellationToken ct)
    {
        var day = date ?? _clock.Today;
        if (day > _clock.Today) throw AppException.BadRequest("FUTURE_DATE", "不能查看未来日期的看板。");
        if (departmentId.HasValue && !await _db.Departments.AnyAsync(d => d.Id == departmentId.Value, ct))
        {
            throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        }

        var activeQuery = _db.Users.AsNoTracking().Where(u => u.Active);
        if (departmentId.HasValue) activeQuery = activeQuery.Where(u => u.DepartmentId == departmentId.Value);
        var activeIds = await activeQuery.Select(u => u.Id).ToListAsync(ct);
        if (activeIds.Count == 0) return new BoardOverviewResponse(day, Array.Empty<BoardOverviewItem>());

        var existingIds = await _db.BoardSnapshots.AsNoTracking()
            .Where(s => s.SnapshotDate == day && activeIds.Contains(s.UserId))
            .Select(s => s.UserId)
            .ToListAsync(ct);
        var missing = activeIds.Except(existingIds).ToArray();
        foreach (var chunk in missing.Chunk(200))
        {
            await RefreshUsersAsync(chunk, day, ct);
        }

        var rows = await (
            from s in _db.BoardSnapshots.AsNoTracking()
            join u in _db.Users on s.UserId equals u.Id
            join d in _db.Departments on s.DepartmentId equals d.Id
            join sec in _db.Sections on s.SectionId equals sec.Id into sectionJoin
            from section in sectionJoin.DefaultIfEmpty()
            where s.SnapshotDate == day && u.Active && (departmentId == null || s.DepartmentId == departmentId)
            orderby s.DepartmentId, u.Name
            select new
            {
                s,
                UserName = u.Name,
                UserRole = u.Role,
                DepartmentName = d.Name,
                SectionName = section != null ? section.Name : null,
                DirectLeaderId = u.DirectLeaderId,
                IndirectLeaderId = u.IndirectLeaderId,
            }
        ).ToListAsync(ct);

        var items = new List<BoardOverviewItem>(rows.Count);
        foreach (var r in rows)
        {
            BoardSnapshotData data;
            try
            {
                data = BoardJson.Deserialize(r.s.TaskSummaryJson);
            }
            catch (JsonException)
            {
                continue;
            }

            var blocked = data.Tasks
                .Where(t => t.Status == TaskStatuses.Blocked)
                .Select(t => new BlockedTaskBrief(t.Id, t.Title, t.BlockedReason, t.BlockedDurationHours, t.BlockedAt))
                .ToList();

            items.Add(new BoardOverviewItem(
                r.s.UserId, r.UserName, r.UserRole, r.s.DepartmentId, r.DepartmentName,
                r.s.SectionId, r.SectionName,
                r.s.PlannedHours, r.s.ActualHours, data.Week.PlannedHours, data.Week.ActualHours,
                data.Counts.Active, data.Counts.Blocked, blocked,
                DateTime.SpecifyKind(r.s.GeneratedAt, DateTimeKind.Utc),
                r.DirectLeaderId, r.IndirectLeaderId));
        }

        return new BoardOverviewResponse(day, items);
    }

    public async Task<int> RefreshAllActiveAsync(CancellationToken ct)
    {
        var date = _clock.Today;
        var ids = await _db.Users.AsNoTracking().Where(u => u.Active).OrderBy(u => u.Id).Select(u => u.Id).ToListAsync(ct);
        var count = 0;
        foreach (var chunk in ids.Chunk(200))
        {
            count += await RefreshUsersAsync(chunk, date, ct);
        }
        return count;
    }

    public async Task<int> RefreshForScopeAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var today = _clock.Today;

        var level = await _db.GetRoleLevelAsync(user.Role, ct);
        List<long> ids;
        if (level == Roles.Admin)
        {
            ids = await _db.Users.AsNoTracking().Where(u => u.Active).Select(u => u.Id).ToListAsync(ct);
        }
        else if (level == Roles.Manager)
        {
            ids = await _db.Users.AsNoTracking()
                .Where(u => u.Active && u.DepartmentId == user.DepartmentId)
                .Select(u => u.Id).ToListAsync(ct);
        }
        else
        {
            ids = new List<long> { user.Id };
        }

        var count = 0;
        foreach (var chunk in ids.Chunk(200))
        {
            count += await RefreshUsersAsync(chunk, today, ct);
        }
        return count;
    }

    private sealed record SnapshotWrite(
        long UserId, long DepartmentId, long? SectionId, decimal PlannedHours, decimal ActualHours, DateTime GeneratedAt, string Json);
}
