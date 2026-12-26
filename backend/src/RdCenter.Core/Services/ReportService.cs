using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public sealed record ReportTaskDetail(
    long Id,
    string Title,
    string AssigneeName,
    string Role,
    string DepartmentName,
    string? SectionName,
    string ProjectName,
    string Status,
    decimal EstimatedHours,
    decimal ActualHours,
    DateOnly DueDate,
    DateTime UpdatedAt);

public sealed record ReportLogDetail(
    long Id,
    DateOnly LogDate,
    string UserName,
    string Role,
    string DepartmentName,
    string? SectionName,
    string ProjectName,
    string TaskTitle,
    decimal Hours,
    string? Note);

public sealed record ReportExportData(
    WorkReportResponse Report,
    string? FilterDepartmentName,
    string? FilterSectionName,
    string? FilterProjectName,
    string? FilterUserName,
    string? FilterRole,
    IReadOnlyList<ReportTaskDetail> Tasks,
    IReadOnlyList<ReportLogDetail> Logs,
    IReadOnlyDictionary<string, string>? RoleNames = null);

/// <summary>
/// 系统报表：按部门 / 科室 / 人员 / 角色 / 项目 + 时间范围（日 / 月 / 年 / 自定义日期按日）汇总任务与工时。
/// 口径与个人趋势一致：任务按 due_date 归集（数量、已完成数、计划工时=estimated_hours 之和）；工时按 work_logs.log_date 归集。
/// </summary>
public sealed class ReportService
{
    private const int MaxDailyRangeDays = 366;
    private const int MaxPeriodicRangeDays = 1825;
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public ReportService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<WorkReportResponse> GetOverviewAsync(ReportQuery query, CancellationToken ct)
    {
        var spec = await NormalizeAsync(query, ct);
        var computation = await ComputeAsync(spec, includeDetails: false, ct);
        return computation.Response;
    }

    public async Task<ReportExportData> GetExportDataAsync(ReportQuery query, CancellationToken ct)
    {
        var spec = await NormalizeAsync(query, ct);
        var computation = await ComputeAsync(spec, includeDetails: true, ct);
        return computation.Export;
    }

    private async Task<ReportSpec> NormalizeAsync(ReportQuery query, CancellationToken ct)
    {
        var requested = (query.Granularity ?? "day").Trim().ToLowerInvariant();
        if (requested is not ("day" or "month" or "year" or "custom"))
        {
            throw AppException.BadRequest("INVALID_GRANULARITY", "报表粒度只能是 day、month、year 或 custom。");
        }

        var today = _clock.Today;
        var end = query.To ?? today;
        var start = query.From ?? requested switch
        {
            "day" or "custom" => end.AddDays(-29),
            "month" => new DateOnly(end.Year, end.Month, 1).AddMonths(-11),
            _ => new DateOnly(end.Year - 4, 1, 1),
        };
        if (start > end) throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");

        var maxDays = requested is "day" or "custom" ? MaxDailyRangeDays : MaxPeriodicRangeDays;
        if (end.DayNumber - start.DayNumber > maxDays)
        {
            throw AppException.BadRequest("DATE_RANGE_TOO_LARGE",
                requested is "day" or "custom"
                    ? "按日 / 自定义日期查询范围不能超过 366 天，请缩小日期范围。"
                    : "按月 / 按年查询范围不能超过 5 年，请缩小日期范围。");
        }

        string? role = null;
        if (!string.IsNullOrWhiteSpace(query.Role) && !query.Role.Trim().Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            role = await _db.ValidateRoleFilterAsync(query.Role, ct);
        }

        if (query.DepartmentId.HasValue && !await _db.Departments.AnyAsync(d => d.Id == query.DepartmentId.Value, ct))
        {
            throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        }
        if (query.SectionId.HasValue && !await _db.Sections.AnyAsync(s => s.Id == query.SectionId.Value, ct))
        {
            throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        }
        if (query.UserId.HasValue && !await _db.Users.AnyAsync(u => u.Id == query.UserId.Value, ct))
        {
            throw AppException.BadRequest("USER_NOT_FOUND", "所选成员不存在。");
        }
        if (query.ProjectId.HasValue && !await _db.Projects.AnyAsync(p => p.Id == query.ProjectId.Value, ct))
        {
            throw AppException.BadRequest("PROJECT_NOT_FOUND", "所选项目不存在。");
        }

        var assigneeKeyword = string.IsNullOrWhiteSpace(query.AssigneeKeyword) ? null : query.AssigneeKeyword.Trim();
        var departmentKeyword = string.IsNullOrWhiteSpace(query.DepartmentKeyword) ? null : query.DepartmentKeyword.Trim();
        if (assigneeKeyword is { Length: > 64 }) assigneeKeyword = assigneeKeyword[..64];
        if (departmentKeyword is { Length: > 64 }) departmentKeyword = departmentKeyword[..64];

        return new ReportSpec(
            requested,
            requested == "custom" ? "day" : requested,
            start, end,
            query.DepartmentId, query.SectionId, query.UserId, role, query.ProjectId,
            assigneeKeyword, departmentKeyword);
    }

    private async Task<ReportComputation> ComputeAsync(ReportSpec spec, bool includeDetails, CancellationToken ct)
    {
        var usersQuery = _db.Users.AsNoTracking()
            .Include(u => u.Department)
            .Include(u => u.Section)
            .AsQueryable();
        if (spec.DepartmentId.HasValue) usersQuery = usersQuery.Where(u => u.DepartmentId == spec.DepartmentId.Value);
        if (spec.SectionId.HasValue) usersQuery = usersQuery.Where(u => u.SectionId == spec.SectionId.Value);
        if (spec.UserId.HasValue) usersQuery = usersQuery.Where(u => u.Id == spec.UserId.Value);
        if (spec.Role is not null) usersQuery = usersQuery.Where(u => u.Role == spec.Role);
        if (spec.AssigneeKeyword is not null)
        {
            var term = spec.AssigneeKeyword;
            usersQuery = usersQuery.Where(u => u.Name.Contains(term) || u.Username.Contains(term));
        }
        if (spec.DepartmentKeyword is not null)
        {
            var term = spec.DepartmentKeyword;
            usersQuery = usersQuery.Where(u => u.Department != null && u.Department.Name.Contains(term));
        }

        var users = await usersQuery.ToListAsync(ct);
        var userIds = users.Select(u => u.Id).ToList();
        var userInfo = users.ToDictionary(u => u.Id, u => new UserInfo(
            u.Id, u.Name, u.Role, u.DepartmentId, u.Department?.Name ?? string.Empty,
            u.Department?.SortOrder ?? 0, u.SectionId, u.Section?.Name, u.Section?.SortOrder ?? 0));

        var taskBuckets = new List<TaskBucketRow>();
        var taskUsers = new List<TaskUserRow>();
        var logBuckets = new List<LogBucketRow>();
        var logUsers = new List<LogUserRow>();
        var projectRows = new List<ReportProjectRow>();

        if (userIds.Count > 0)
        {
            var taskQuery = _db.Tasks.AsNoTracking()
                .Where(t => userIds.Contains(t.AssigneeId) && t.DueDate >= spec.From && t.DueDate <= spec.To);
            if (spec.ProjectId.HasValue) taskQuery = taskQuery.Where(t => t.ProjectId == spec.ProjectId.Value);

            var logQuery = _db.WorkLogs.AsNoTracking()
                .Where(w => userIds.Contains(w.UserId) && w.LogDate >= spec.From && w.LogDate <= spec.To);
            if (spec.ProjectId.HasValue) logQuery = logQuery.Where(w => w.Task != null && w.Task.ProjectId == spec.ProjectId.Value);

            taskBuckets = await taskQuery
                .GroupBy(t => new { t.DueDate, t.Status })
                .Select(g => new TaskBucketRow(g.Key.DueDate, g.Key.Status, g.Count(), g.Sum(x => x.EstimatedHours)))
                .ToListAsync(ct);

            taskUsers = await taskQuery
                .GroupBy(t => t.AssigneeId)
                .Select(g => new TaskUserRow(
                    g.Key,
                    g.Count(),
                    g.Sum(x => x.Status == TaskStatuses.Done ? 1 : 0),
                    g.Sum(x => x.EstimatedHours)))
                .ToListAsync(ct);

            logBuckets = await logQuery
                .GroupBy(w => w.LogDate)
                .Select(g => new LogBucketRow(g.Key, g.Sum(x => x.Hours), g.Count()))
                .ToListAsync(ct);

            logUsers = await logQuery
                .GroupBy(w => w.UserId)
                .Select(g => new LogUserRow(g.Key, g.Sum(x => x.Hours), g.Count()))
                .ToListAsync(ct);

            // 按项目统计（仅包含有归属项目的任务与工时）
            var projectTaskGroups = await taskQuery
                .Where(t => t.ProjectId != null)
                .GroupBy(t => new { ProjectId = t.ProjectId!.Value, t.Status })
                .Select(g => new ProjectTaskGroupRow(g.Key.ProjectId, g.Key.Status, g.Count(), g.Sum(x => x.EstimatedHours)))
                .ToListAsync(ct);
            var projectTaskUsers = await taskQuery
                .Where(t => t.ProjectId != null)
                .Select(t => new ProjectUserRow(t.ProjectId!.Value, t.AssigneeId))
                .Distinct()
                .ToListAsync(ct);
            var projectLogGroups = await logQuery
                .Where(w => w.Task != null && w.Task.ProjectId != null)
                .GroupBy(w => w.Task!.ProjectId!.Value)
                .Select(g => new ProjectLogGroupRow(g.Key, g.Sum(x => x.Hours), g.Count()))
                .ToListAsync(ct);
            var projectLogUsers = await logQuery
                .Where(w => w.Task != null && w.Task.ProjectId != null)
                .Select(w => new ProjectUserRow(w.Task!.ProjectId!.Value, w.UserId))
                .Distinct()
                .ToListAsync(ct);

            var projectIds = projectTaskGroups.Select(r => r.ProjectId)
                .Concat(projectLogGroups.Select(r => r.ProjectId))
                .Distinct()
                .ToList();
            if (projectIds.Count > 0)
            {
                var projects = await _db.Projects.AsNoTracking()
                    .Where(p => projectIds.Contains(p.Id))
                    .ToListAsync(ct);
                var projectMap = projects.ToDictionary(p => p.Id);
                var projectUsers = projectTaskUsers.Concat(projectLogUsers)
                    .GroupBy(x => x.ProjectId)
                    .ToDictionary(g => g.Key, g => g.Select(x => x.UserId).Distinct().Count());
                foreach (var projectId in projectIds)
                {
                    projectMap.TryGetValue(projectId, out var project);
                    var taskGroups = projectTaskGroups.Where(r => r.ProjectId == projectId).ToList();
                    var logGroup = projectLogGroups.FirstOrDefault(r => r.ProjectId == projectId);
                    projectRows.Add(new ReportProjectRow(
                        projectId,
                        project?.CustomerName ?? string.Empty,
                        project?.ProjectCode ?? string.Empty,
                        project?.ProjectNumber ?? string.Empty,
                        projectUsers.GetValueOrDefault(projectId),
                        taskGroups.Sum(r => r.Count),
                        taskGroups.Where(r => r.Status == TaskStatuses.Done).Sum(r => r.Count),
                        ServiceSupport.Round2(taskGroups.Sum(r => r.Estimated)),
                        ServiceSupport.Round2(logGroup?.Hours ?? 0m),
                        logGroup?.Logs ?? 0));
                }
                projectRows = projectRows
                    .OrderByDescending(r => r.ActualHours)
                    .ThenByDescending(r => r.PlannedHours)
                    .ThenBy(r => r.CustomerName, StringComparer.Ordinal)
                    .ThenBy(r => r.ProjectCode, StringComparer.Ordinal)
                    .ThenBy(r => r.ProjectId)
                    .ToList();
            }
        }

        // 周期分桶
        var bucketAccum = new Dictionary<string, (int TaskCount, int Completed, decimal Planned, decimal Actual, int Logs)>(StringComparer.Ordinal);
        foreach (var row in taskBuckets)
        {
            var key = PeriodBuckets.KeyFor(spec.BucketGranularity, row.DueDate);
            bucketAccum.TryGetValue(key, out var cur);
            bucketAccum[key] = (
                cur.TaskCount + row.Count,
                cur.Completed + (row.Status == TaskStatuses.Done ? row.Count : 0),
                cur.Planned + row.Estimated,
                cur.Actual,
                cur.Logs);
        }
        foreach (var row in logBuckets)
        {
            var key = PeriodBuckets.KeyFor(spec.BucketGranularity, row.Date);
            bucketAccum.TryGetValue(key, out var cur);
            bucketAccum[key] = (cur.TaskCount, cur.Completed, cur.Planned, cur.Actual + row.Hours, cur.Logs + row.Count);
        }
        var slots = PeriodBuckets.Build(spec.BucketGranularity, spec.From, spec.To);
        var buckets = slots.Select(slot =>
        {
            bucketAccum.TryGetValue(slot.Key, out var v);
            return new ReportBucket(
                slot.Key, slot.Label, slot.StartDate, slot.EndDate,
                v.TaskCount, v.Completed, ServiceSupport.Round2(v.Planned), ServiceSupport.Round2(v.Actual), v.Logs);
        }).ToList();

        var taskByUser = taskUsers.ToDictionary(x => x.AssigneeId);
        var logByUser = logUsers.ToDictionary(x => x.UserId);
        var userRows = new List<ReportUserRow>();
        foreach (var info in userInfo.Values)
        {
            taskByUser.TryGetValue(info.Id, out var tasks);
            logByUser.TryGetValue(info.Id, out var logs);
            var taskCount = tasks?.TaskCount ?? 0;
            var logCount = logs?.LogCount ?? 0;
            if (taskCount == 0 && logCount == 0) continue;
            userRows.Add(new ReportUserRow(
                info.Id, info.Name, info.Role, info.DepartmentId, info.DepartmentName,
                info.SectionId, info.SectionName,
                taskCount, tasks?.Completed ?? 0,
                ServiceSupport.Round2(tasks?.Estimated ?? 0m),
                ServiceSupport.Round2(logs?.Hours ?? 0m),
                logCount));
        }
        userRows = userRows
            .OrderByDescending(u => u.ActualHours)
            .ThenByDescending(u => u.PlannedHours)
            .ThenBy(u => u.UserName, StringComparer.Ordinal)
            .ThenBy(u => u.UserId)
            .ToList();

        var departmentRows = userRows
            .GroupBy(u => u.DepartmentId)
            .Select(g =>
            {
                var first = g.First();
                var sample = userInfo[first.UserId];
                return new DepartmentGroup(
                    new ReportDepartmentRow(
                        g.Key, sample.DepartmentName, g.Count(), g.Sum(x => x.TaskCount), g.Sum(x => x.CompletedTaskCount),
                        ServiceSupport.Round2(g.Sum(x => x.PlannedHours)), ServiceSupport.Round2(g.Sum(x => x.ActualHours)),
                        g.Sum(x => x.LogCount)),
                    sample.DepartmentSort);
            })
            .OrderBy(x => x.Sort)
            .ThenBy(x => x.Row.DepartmentId)
            .Select(x => x.Row)
            .ToList();

        var sectionRows = userRows
            .Where(u => u.SectionId.HasValue)
            .GroupBy(u => u.SectionId!.Value)
            .Select(g =>
            {
                var first = g.First();
                var sample = userInfo[first.UserId];
                return new SectionGroup(
                    new ReportSectionRow(
                        g.Key, sample.SectionName ?? string.Empty, sample.DepartmentId, sample.DepartmentName,
                        g.Count(), g.Sum(x => x.TaskCount), g.Sum(x => x.CompletedTaskCount),
                        ServiceSupport.Round2(g.Sum(x => x.PlannedHours)), ServiceSupport.Round2(g.Sum(x => x.ActualHours)),
                        g.Sum(x => x.LogCount)),
                    sample.DepartmentSort,
                    sample.SectionSort);
            })
            .OrderBy(x => x.DeptSort)
            .ThenBy(x => x.Row.DepartmentId)
            .ThenBy(x => x.SectionSort)
            .ThenBy(x => x.Row.SectionId)
            .Select(x => x.Row)
            .ToList();

        var summary = new ReportSummary(
            buckets.Sum(b => b.TaskCount),
            buckets.Sum(b => b.CompletedTaskCount),
            ServiceSupport.Round2(buckets.Sum(b => b.PlannedHours)),
            ServiceSupport.Round2(buckets.Sum(b => b.ActualHours)),
            buckets.Sum(b => b.LogCount),
            userRows.Count);

        var response = new WorkReportResponse(
            spec.RequestedGranularity, spec.From, spec.To, _clock.UtcNow, summary, buckets,
            departmentRows, sectionRows, projectRows, userRows);

        var deptName = spec.DepartmentId.HasValue
            ? await _db.Departments.AsNoTracking().Where(d => d.Id == spec.DepartmentId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct)
            : null;
        var sectionName = spec.SectionId.HasValue
            ? await _db.Sections.AsNoTracking().Where(s => s.Id == spec.SectionId.Value).Select(s => s.Name).FirstOrDefaultAsync(ct)
            : null;
        var projectName = spec.ProjectId.HasValue
            ? await _db.Projects.AsNoTracking().Where(p => p.Id == spec.ProjectId.Value)
                .Select(p => p.CustomerName + " · " + p.ProjectCode + " · " + p.ProjectNumber).FirstOrDefaultAsync(ct)
            : null;
        var userName = spec.UserId.HasValue
            ? await _db.Users.AsNoTracking().Where(u => u.Id == spec.UserId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct)
            : null;

        var tasksDetail = new List<ReportTaskDetail>();
        var logsDetail = new List<ReportLogDetail>();
        if (includeDetails && userIds.Count > 0)
        {
            var roleMap = userInfo.ToDictionary(kv => kv.Key, kv => kv.Value.Role);
            var tasksQuery = _db.Tasks.AsNoTracking()
                .Include(t => t.Assignee)
                .Include(t => t.Department)
                .Include(t => t.Section)
                .Include(t => t.Project)
                .Where(t => userIds.Contains(t.AssigneeId) && t.DueDate >= spec.From && t.DueDate <= spec.To);
            if (spec.ProjectId.HasValue) tasksQuery = tasksQuery.Where(t => t.ProjectId == spec.ProjectId.Value);
            var tasks = await tasksQuery
                .OrderBy(t => t.DueDate).ThenBy(t => t.Id)
                .ToListAsync(ct);
            tasksDetail = tasks.Select(t => new ReportTaskDetail(
                t.Id, t.Title, t.Assignee?.Name ?? string.Empty,
                roleMap.GetValueOrDefault(t.AssigneeId, Roles.Member),
                t.Department?.Name ?? string.Empty, t.Section?.Name,
                FormatProject(t.Project),
                t.Status, t.EstimatedHours, t.ActualHours, t.DueDate, t.UpdatedAt.AsUtc())).ToList();

            var logsQuery = _db.WorkLogs.AsNoTracking()
                .Include(w => w.Task).ThenInclude(t => t!.Project)
                .Include(w => w.User)
                .Include(w => w.Department)
                .Include(w => w.Section)
                .Where(w => userIds.Contains(w.UserId) && w.LogDate >= spec.From && w.LogDate <= spec.To);
            if (spec.ProjectId.HasValue) logsQuery = logsQuery.Where(w => w.Task != null && w.Task.ProjectId == spec.ProjectId.Value);
            var logs = await logsQuery
                .OrderByDescending(w => w.LogDate).ThenByDescending(w => w.Id)
                .ToListAsync(ct);
            logsDetail = logs.Select(w => new ReportLogDetail(
                w.Id, w.LogDate, w.User?.Name ?? string.Empty,
                roleMap.GetValueOrDefault(w.UserId, Roles.Member),
                w.Department?.Name ?? string.Empty, w.Section?.Name,
                FormatProject(w.Task?.Project),
                w.Task?.Title ?? string.Empty, w.Hours, w.Note)).ToList();
        }

        var roleNames = (await _db.GetRoleInfoMapAsync(ct)).ToDictionary(kv => kv.Key, kv => kv.Value.Name);
        return new ReportComputation(response,
            new ReportExportData(response, deptName, sectionName, projectName, userName, spec.Role, tasksDetail, logsDetail, roleNames));
    }

    private static string FormatProject(Project? project) =>
        project is null ? string.Empty : $"{project.CustomerName} · {project.ProjectCode} · {project.ProjectNumber}";

    private sealed record ReportSpec(
        string RequestedGranularity, string BucketGranularity, DateOnly From, DateOnly To,
        long? DepartmentId, long? SectionId, long? UserId, string? Role, long? ProjectId,
        string? AssigneeKeyword, string? DepartmentKeyword);

    private sealed record UserInfo(
        long Id, string Name, string Role, long DepartmentId, string DepartmentName, int DepartmentSort,
        long? SectionId, string? SectionName, int SectionSort);

    private sealed record TaskBucketRow(DateOnly DueDate, string Status, int Count, decimal Estimated);
    private sealed record TaskUserRow(long AssigneeId, int TaskCount, int Completed, decimal Estimated);
    private sealed record LogBucketRow(DateOnly Date, decimal Hours, int Count);
    private sealed record LogUserRow(long UserId, decimal Hours, int LogCount);
    private sealed record ProjectTaskGroupRow(long ProjectId, string Status, int Count, decimal Estimated);
    private sealed record ProjectLogGroupRow(long ProjectId, decimal Hours, int Logs);
    private sealed record ProjectUserRow(long ProjectId, long UserId);
    private sealed record DepartmentGroup(ReportDepartmentRow Row, int Sort);
    private sealed record SectionGroup(ReportSectionRow Row, int DeptSort, int SectionSort);
    private sealed record ReportComputation(WorkReportResponse Response, ReportExportData Export);
}
