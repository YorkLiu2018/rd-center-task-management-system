using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 负荷管理：任意分组（科室 / 项目组 / 部门等）批量维护成员，按日 / 月 / 季 / 年 / 任意区间对比计划与实际工时及任务数。
/// 计划工时复用看板口径 WorkloadCalculator.DailyPlannedHours（未完成任务剩余工时按工作日均摊到截止日）；
/// 实际工时来自 work_logs.log_date。颜色阈值见 LoadLevels（>13 红、>10 橙、&lt;9 绿）。
/// </summary>
public sealed class LoadService
{
    private const int MaxDayRangeDays = 366;
    private const int MaxYearRangeDays = 1825;

    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public LoadService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    // ---------------- 分组 ----------------

    public async Task<IReadOnlyList<LoadGroupDto>> ListGroupsAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var groups = await _db.LoadGroups.AsNoTracking()
            .Include(g => g.CreatedBy)
            .OrderBy(g => g.Id)
            .ToListAsync(ct);
        var counts = await _db.LoadGroupMembers.AsNoTracking()
            .GroupBy(m => m.LoadGroupId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        return groups.Select(g => new LoadGroupDto(
            g.Id, g.Name, g.Description, g.CreatedById, g.CreatedBy?.Name ?? "未知用户",
            g.CreatedAt.AsUtc(), g.UpdatedAt.AsUtc(), counts.GetValueOrDefault(g.Id),
            isAdmin || g.CreatedById == user.Id)).ToList();
    }

    public async Task<LoadGroupDetailDto> GetGroupAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var group = await _db.LoadGroups.AsNoTracking().Include(g => g.CreatedBy)
            .FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        return await BuildDetailAsync(group, user, ct);
    }

    public async Task<LoadGroupDetailDto> CreateGroupAsync(SaveLoadGroupRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var name = ServiceSupport.RequireText(req.Name, "分组名称", 64);
        var description = ServiceSupport.OptionalText(req.Description, "分组说明", 255);
        if (await _db.LoadGroups.AnyAsync(g => g.Name == name, ct))
        {
            throw AppException.Conflict("LOAD_GROUP_EXISTS", "已存在同名分组。");
        }
        var now = _clock.UtcNow;
        var group = new LoadGroup
        {
            Name = name,
            Description = description,
            CreatedById = user.Id,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LoadGroups.Add(group);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LOAD_GROUP_EXISTS", "已存在同名分组。");
        }
        return await GetGroupInternalAsync(group.Id, user, ct);
    }

    public async Task<LoadGroupDetailDto> UpdateGroupAsync(long id, SaveLoadGroupRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var group = await _db.LoadGroups.Include(g => g.CreatedBy).FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        await EnsureCanEditAsync(group, user, ct);
        var name = ServiceSupport.RequireText(req.Name, "分组名称", 64);
        var description = ServiceSupport.OptionalText(req.Description, "分组说明", 255);
        if (await _db.LoadGroups.AnyAsync(g => g.Id != id && g.Name == name, ct))
        {
            throw AppException.Conflict("LOAD_GROUP_EXISTS", "已存在同名分组。");
        }
        group.Name = name;
        group.Description = description;
        group.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LOAD_GROUP_EXISTS", "已存在同名分组。");
        }
        return await BuildDetailAsync(group, user, ct);
    }

    public async Task DeleteGroupAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var group = await _db.LoadGroups.FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        await EnsureCanEditAsync(group, user, ct);
        _db.LoadGroups.Remove(group);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<LoadGroupDetailDto> AddMembersAsync(long id, AddLoadGroupMembersRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var group = await _db.LoadGroups.Include(g => g.CreatedBy).FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        await EnsureCanEditAsync(group, user, ct);

        var requestedIds = (req.UserIds ?? Array.Empty<long>()).Where(idValue => idValue > 0).Distinct().ToList();
        if (requestedIds.Count == 0)
        {
            return await BuildDetailAsync(group, user, ct);
        }
        var validCount = await _db.Users.CountAsync(u => requestedIds.Contains(u.Id) && u.Active, ct);
        if (validCount != requestedIds.Count)
        {
            throw AppException.BadRequest("USER_NOT_FOUND", "部分成员不存在或已停用。");
        }
        var existing = await _db.LoadGroupMembers.AsNoTracking()
            .Where(m => m.LoadGroupId == id)
            .Select(m => m.UserId)
            .ToListAsync(ct);
        var existingSet = existing.ToHashSet();
        var now = _clock.UtcNow;
        var toAdd = requestedIds.Where(uid => !existingSet.Contains(uid))
            .Select(uid => new LoadGroupMember { LoadGroupId = id, UserId = uid, AddedAt = now }).ToList();
        if (toAdd.Count > 0)
        {
            _db.LoadGroupMembers.AddRange(toAdd);
            group.UpdatedAt = now;
            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException)
            {
                throw AppException.Conflict("LOAD_GROUP_MEMBER_EXISTS", "成员已在分组中，请刷新后重试。");
            }
        }
        return await BuildDetailAsync(group, user, ct);
    }

    public async Task<LoadGroupDetailDto> RemoveMemberAsync(long id, long userId, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var group = await _db.LoadGroups.Include(g => g.CreatedBy).FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        await EnsureCanEditAsync(group, user, ct);
        var member = await _db.LoadGroupMembers.FirstOrDefaultAsync(m => m.LoadGroupId == id && m.UserId == userId, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_MEMBER_NOT_FOUND", "成员不在该分组中。");
        _db.LoadGroupMembers.Remove(member);
        group.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return await BuildDetailAsync(group, user, ct);
    }

    private async Task EnsureCanEditAsync(LoadGroup group, User user, CancellationToken ct)
    {
        if (group.CreatedById == user.Id) return;
        if (await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin) return;
        throw AppException.Forbidden("只有分组创建者或管理员可以修改该分组。");
    }

    private async Task<LoadGroupDetailDto> GetGroupInternalAsync(long id, User user, CancellationToken ct)
    {
        var group = await _db.LoadGroups.AsNoTracking().Include(g => g.CreatedBy)
            .FirstOrDefaultAsync(g => g.Id == id, ct)
            ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "分组不存在。");
        return await BuildDetailAsync(group, user, ct);
    }

    private async Task<LoadGroupDetailDto> BuildDetailAsync(LoadGroup group, User actor, CancellationToken ct)
    {
        var rows = await _db.LoadGroupMembers.AsNoTracking()
            .Where(m => m.LoadGroupId == group.Id)
            .Select(m => new
            {
                m.UserId,
                m.User!.Username,
                m.User.Name,
                m.User.DepartmentId,
                DepartmentName = m.User.Department != null ? m.User.Department.Name : string.Empty,
                DepartmentSort = m.User.Department != null ? m.User.Department.SortOrder : 0,
                m.User.SectionId,
                SectionName = m.User.Section != null ? m.User.Section.Name : null,
                SectionSort = m.User.Section != null ? m.User.Section.SortOrder : 0,
                m.User.Role,
                m.User.Active,
            })
            .ToListAsync(ct);
        var members = rows
            .OrderBy(r => r.DepartmentSort).ThenBy(r => r.DepartmentName)
            .ThenBy(r => r.SectionSort).ThenBy(r => r.SectionName)
            .ThenBy(r => r.Name, StringComparer.Ordinal).ThenBy(r => r.UserId)
            .Select(r => new LoadGroupMemberDto(
                r.UserId, r.Username, r.Name, r.DepartmentId, r.DepartmentName,
                r.SectionId, r.SectionName, r.Role, r.Active))
            .ToList();
        var isAdmin = await _db.GetRoleLevelAsync(actor.Role, ct) == Roles.Admin;
        return new LoadGroupDetailDto(
            group.Id, group.Name, group.Description, group.CreatedById,
            group.CreatedBy?.Name ?? group.CreatedBy?.Username ?? "未知用户",
            group.CreatedAt.AsUtc(), group.UpdatedAt.AsUtc(),
            isAdmin || group.CreatedById == actor.Id,
            members);
    }

    // ---------------- 负荷对比 / 负荷看板数据 ----------------

    public async Task<LoadOverviewResponse> GetOverviewAsync(
        string? granularity, DateOnly? from, DateOnly? to, long? groupId,
        long? departmentId, long? sectionId, long? projectId, string? keyword, string? sort,
        CancellationToken ct, long? directLeaderId = null, long? indirectLeaderId = null)
    {
        var g = (granularity ?? "day").Trim().ToLowerInvariant();
        if (g is not ("day" or "month" or "quarter" or "year" or "custom"))
        {
            throw AppException.BadRequest("INVALID_GRANULARITY", "负荷粒度只能是 day、month、quarter、year 或 custom。");
        }

        var today = _clock.Today;
        var end = to ?? today;
        var start = from ?? g switch
        {
            "day" => end.AddDays(-13),
            "month" => new DateOnly(end.Year, end.Month, 1).AddMonths(-5),
            "quarter" => QuarterStart(end).AddMonths(-9),
            "year" => new DateOnly(end.Year - 2, 1, 1),
            _ => end.AddDays(-29),
        };
        if (start > end) throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        var maxDays = g == "year" ? MaxYearRangeDays : MaxDayRangeDays;
        if (end.DayNumber - start.DayNumber > maxDays)
        {
            throw AppException.BadRequest("DATE_RANGE_TOO_LARGE",
                g == "year"
                    ? "按年查询范围不能超过 1825 天（约 5 年），请缩小日期范围。"
                    : "负荷查询范围不能超过 366 天，请缩小日期范围或改用按年查询。");
        }

        string? groupName = null;
        List<long>? groupMemberIds = null;
        if (groupId.HasValue)
        {
            var group = await _db.LoadGroups.AsNoTracking().FirstOrDefaultAsync(x => x.Id == groupId.Value, ct)
                ?? throw AppException.BadRequest("LOAD_GROUP_NOT_FOUND", "所选分组不存在。");
            groupName = group.Name;
            groupMemberIds = await _db.LoadGroupMembers.AsNoTracking()
                .Where(m => m.LoadGroupId == groupId.Value).Select(m => m.UserId).ToListAsync(ct);
        }
        if (departmentId.HasValue && !await _db.Departments.AnyAsync(d => d.Id == departmentId.Value, ct))
        {
            throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        }
        if (sectionId.HasValue && !await _db.Sections.AnyAsync(s => s.Id == sectionId.Value, ct))
        {
            throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        }
        if (projectId.HasValue && !await _db.Projects.AnyAsync(p => p.Id == projectId.Value, ct))
        {
            throw AppException.BadRequest("PROJECT_NOT_FOUND", "所选项目不存在。");
        }

        var usersQuery = _db.Users.AsNoTracking().Include(u => u.Department).Include(u => u.Section)
            .Where(u => u.Active);
        if (groupMemberIds is not null)
        {
            var ids = groupMemberIds;
            usersQuery = usersQuery.Where(u => ids.Contains(u.Id));
        }
        if (departmentId.HasValue) usersQuery = usersQuery.Where(u => u.DepartmentId == departmentId.Value);
        if (sectionId.HasValue) usersQuery = usersQuery.Where(u => u.SectionId == sectionId.Value);
        if (directLeaderId.HasValue) usersQuery = usersQuery.Where(u => u.DirectLeaderId == directLeaderId.Value);
        if (indirectLeaderId.HasValue) usersQuery = usersQuery.Where(u => u.IndirectLeaderId == indirectLeaderId.Value);
        if (projectId.HasValue)
        {
            var pid = projectId.Value;
            usersQuery = usersQuery.Where(u => _db.Tasks.Any(t => t.AssigneeId == u.Id && t.ProjectId == pid));
        }
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var term = keyword.Trim();
            if (term.Length > 64) term = term[..64];
            usersQuery = usersQuery.Where(u =>
                u.Name.Contains(term) || u.Username.Contains(term) ||
                (u.Department != null && u.Department.Name.Contains(term)) ||
                (u.Section != null && u.Section.Name.Contains(term)));
        }

        var users = await usersQuery.ToListAsync(ct);
        var slots = BuildSlots(g, start, end);
        var periods = slots.Select(s => new LoadPeriodDto(s.Key, s.Label, s.StartDate, s.EndDate, s.Workdays)).ToList();
        var totalWorkdays = WorkloadCalculator.CountWorkdays(start, end);
        var periodIndexByDate = new Dictionary<DateOnly, int>(end.DayNumber - start.DayNumber + 1);
        for (var i = 0; i < slots.Count; i++)
        {
            foreach (var date in EachDate(slots[i].StartDate, slots[i].EndDate))
            {
                periodIndexByDate[date] = i;
            }
        }

        var rows = new List<LoadUserRowDto>();
        if (users.Count > 0)
        {
            var userIds = users.Select(u => u.Id).ToList();
            var tasksQuery = _db.Tasks.AsNoTracking()
                .Where(t => userIds.Contains(t.AssigneeId) &&
                    ((t.DueDate >= start && t.DueDate <= end) || t.Status != TaskStatuses.Done));
            if (projectId.HasValue)
            {
                var pid = projectId.Value;
                tasksQuery = tasksQuery.Where(t => t.ProjectId == pid);
            }
            var tasks = await tasksQuery
                .Select(t => new TaskLoadRow(t.AssigneeId, t.Status, t.EstimatedHours, t.ActualHours, t.DueDate))
                .ToListAsync(ct);
            var logsQuery = _db.WorkLogs.AsNoTracking()
                .Where(w => userIds.Contains(w.UserId) && w.LogDate >= start && w.LogDate <= end);
            if (projectId.HasValue)
            {
                var pid = projectId.Value;
                logsQuery = logsQuery.Where(w => w.Task != null && w.Task.ProjectId == pid);
            }
            var logs = await logsQuery
                .GroupBy(w => new { w.UserId, w.LogDate })
                .Select(grp => new LogLoadRow(grp.Key.UserId, grp.Key.LogDate, grp.Sum(x => x.Hours), grp.Count()))
                .ToListAsync(ct);

            var tasksByUser = tasks.GroupBy(t => t.AssigneeId).ToDictionary(grp => grp.Key, grp => grp.ToList());
            var logsByUser = logs.GroupBy(l => l.UserId).ToDictionary(grp => grp.Key, grp => grp.ToList());
            var dates = EachDate(start, end).ToList();

            foreach (var user in users)
            {
                tasksByUser.TryGetValue(user.Id, out var userTasks);
                userTasks ??= new List<TaskLoadRow>();
                logsByUser.TryGetValue(user.Id, out var userLogs);
                userLogs ??= new List<LogLoadRow>();

                var openTasks = userTasks.Where(t => t.Status != TaskStatuses.Done).ToList();
                var plannedByPeriod = new decimal[slots.Count];
                var actualByPeriod = new decimal[slots.Count];
                var taskCountByPeriod = new int[slots.Count];
                var completedByPeriod = new int[slots.Count];
                var logCountByPeriod = new int[slots.Count];

                if (openTasks.Count > 0)
                {
                    foreach (var date in dates)
                    {
                        if (!WorkloadCalculator.IsWorkday(date)) continue;
                        var dayPlanned = 0m;
                        foreach (var task in openTasks)
                        {
                            dayPlanned += WorkloadCalculator.DailyPlannedHours(
                                task.EstimatedHours, task.ActualHours, task.Status, task.DueDate, date);
                        }
                        if (dayPlanned != 0m) plannedByPeriod[periodIndexByDate[date]] += dayPlanned;
                    }
                }
                foreach (var log in userLogs)
                {
                    var idx = periodIndexByDate[log.LogDate];
                    actualByPeriod[idx] += log.Hours;
                    logCountByPeriod[idx] += log.Count;
                }
                foreach (var task in userTasks)
                {
                    if (task.DueDate < start || task.DueDate > end) continue;
                    var idx = periodIndexByDate[task.DueDate];
                    taskCountByPeriod[idx]++;
                    if (task.Status == TaskStatuses.Done) completedByPeriod[idx]++;
                }

                var cells = new List<LoadCellDto>(slots.Count);
                for (var i = 0; i < slots.Count; i++)
                {
                    var planned = ServiceSupport.Round2(plannedByPeriod[i]);
                    var actual = ServiceSupport.Round2(actualByPeriod[i]);
                    var denom = Math.Max(1, slots[i].Workdays);
                    var plannedAvg = ServiceSupport.Round2(planned / denom);
                    var actualAvg = ServiceSupport.Round2(actual / denom);
                    cells.Add(new LoadCellDto(
                        slots[i].Key, planned, actual, plannedAvg, actualAvg,
                        LoadLevels.For(plannedAvg), LoadLevels.For(actualAvg),
                        taskCountByPeriod[i], logCountByPeriod[i]));
                }

                var plannedTotal = ServiceSupport.Round2(cells.Sum(c => c.PlannedHours));
                var actualTotal = ServiceSupport.Round2(cells.Sum(c => c.ActualHours));
                var totalDenom = Math.Max(1, totalWorkdays);
                var plannedDailyAvg = ServiceSupport.Round2(plannedTotal / totalDenom);
                var actualDailyAvg = ServiceSupport.Round2(actualTotal / totalDenom);
                var rowLevel = LoadLevels.For(Math.Max(plannedDailyAvg, actualDailyAvg));
                rows.Add(new LoadUserRowDto(
                    user.Id, user.Username, user.Name, user.DepartmentId, user.Department?.Name ?? string.Empty,
                    user.SectionId, user.Section?.Name, user.Role,
                    plannedTotal, actualTotal, plannedDailyAvg, actualDailyAvg,
                    taskCountByPeriod.Sum(), completedByPeriod.Sum(), openTasks.Count,
                    rowLevel, cells));
            }
        }

        rows = SortRows(rows, sort);
        var summary = new LoadSummaryDto(
            rows.Count,
            ServiceSupport.Round2(rows.Sum(r => r.PlannedHours)),
            ServiceSupport.Round2(rows.Sum(r => r.ActualHours)),
            ServiceSupport.Round2(totalWorkdays > 0 ? rows.Sum(r => r.PlannedHours) / totalWorkdays : 0m),
            ServiceSupport.Round2(totalWorkdays > 0 ? rows.Sum(r => r.ActualHours) / totalWorkdays : 0m),
            rows.Sum(r => r.TaskCount),
            rows.Sum(r => r.CompletedTaskCount),
            rows.Sum(r => r.OpenTaskCount));

        return new LoadOverviewResponse(
            g, start, end, totalWorkdays, groupId, groupName, periods, rows, summary);
    }

    private static List<LoadUserRowDto> SortRows(List<LoadUserRowDto> rows, string? sort)
    {
        var key = (sort ?? "load").Trim().ToLowerInvariant();
        IEnumerable<LoadUserRowDto> ordered = key switch
        {
            "planned" => rows.OrderByDescending(r => r.PlannedDailyAvg).ThenByDescending(r => r.PlannedHours)
                .ThenByDescending(r => r.ActualDailyAvg).ThenBy(r => r.UserId),
            "actual" => rows.OrderByDescending(r => r.ActualDailyAvg).ThenByDescending(r => r.ActualHours)
                .ThenByDescending(r => r.PlannedDailyAvg).ThenBy(r => r.UserId),
            "tasks" => rows.OrderByDescending(r => r.TaskCount).ThenByDescending(r => r.OpenTaskCount)
                .ThenByDescending(r => Math.Max(r.PlannedDailyAvg, r.ActualDailyAvg)).ThenBy(r => r.UserId),
            "name" => rows.OrderBy(r => r.Name, StringComparer.Ordinal).ThenBy(r => r.UserId),
            _ => rows.OrderByDescending(r => LoadLevels.Rank(r.LoadLevel))
                .ThenByDescending(r => Math.Max(r.PlannedDailyAvg, r.ActualDailyAvg))
                .ThenByDescending(r => r.PlannedDailyAvg)
                .ThenByDescending(r => r.ActualDailyAvg)
                .ThenByDescending(r => r.TaskCount)
                .ThenBy(r => r.UserId),
        };
        return ordered.ToList();
    }

    private static DateOnly QuarterStart(DateOnly date)
    {
        var month = ((date.Month - 1) / 3) * 3 + 1;
        return new DateOnly(date.Year, month, 1);
    }

    private static IEnumerable<DateOnly> EachDate(DateOnly from, DateOnly to)
    {
        for (var d = from; d <= to; d = d.AddDays(1)) yield return d;
    }

    private static List<PeriodSlot> BuildSlots(string granularity, DateOnly start, DateOnly end)
    {
        var slots = new List<PeriodSlot>();
        switch (granularity)
        {
            case "day":
                foreach (var d in EachDate(start, end))
                {
                    slots.Add(new PeriodSlot(d.ToString("yyyy-MM-dd"), $"{d.Month}月{d.Day}日", d, d, 1));
                }
                break;
            case "month":
            {
                var cursor = new DateOnly(start.Year, start.Month, 1);
                while (cursor <= end)
                {
                    var monthEnd = cursor.AddMonths(1).AddDays(-1);
                    var pStart = cursor < start ? start : cursor;
                    var pEnd = monthEnd > end ? end : monthEnd;
                    var key = $"{cursor.Year:0000}-{cursor.Month:00}";
                    slots.Add(new PeriodSlot(key, $"{cursor.Year}年{cursor.Month}月", pStart, pEnd,
                        WorkloadCalculator.CountWorkdays(pStart, pEnd)));
                    cursor = cursor.AddMonths(1);
                }
                break;
            }
            case "quarter":
            {
                var cursor = QuarterStart(start);
                while (cursor <= end)
                {
                    var qEnd = cursor.AddMonths(3).AddDays(-1);
                    var pStart = cursor < start ? start : cursor;
                    var pEnd = qEnd > end ? end : qEnd;
                    var q = (cursor.Month - 1) / 3 + 1;
                    slots.Add(new PeriodSlot($"{cursor.Year:0000}-Q{q}", $"{cursor.Year}年第{q}季度", pStart, pEnd,
                        WorkloadCalculator.CountWorkdays(pStart, pEnd)));
                    cursor = cursor.AddMonths(3);
                }
                break;
            }
            case "year":
            {
                for (var year = start.Year; year <= end.Year; year++)
                {
                    var yearStart = new DateOnly(year, 1, 1);
                    var yearEnd = new DateOnly(year, 12, 31);
                    var pStart = yearStart < start ? start : yearStart;
                    var pEnd = yearEnd > end ? end : yearEnd;
                    slots.Add(new PeriodSlot($"{year:0000}", $"{year}年", pStart, pEnd,
                        WorkloadCalculator.CountWorkdays(pStart, pEnd)));
                }
                break;
            }
            default:
                slots.Add(new PeriodSlot("range", $"{start:yyyy-MM-dd} 至 {end:yyyy-MM-dd}", start, end,
                    WorkloadCalculator.CountWorkdays(start, end)));
                break;
        }
        return slots;
    }

    private sealed record PeriodSlot(string Key, string Label, DateOnly StartDate, DateOnly EndDate, int Workdays);
    private sealed record TaskLoadRow(long AssigneeId, string Status, decimal EstimatedHours, decimal ActualHours, DateOnly DueDate);
    private sealed record LogLoadRow(long UserId, DateOnly LogDate, decimal Hours, int Count);
}
