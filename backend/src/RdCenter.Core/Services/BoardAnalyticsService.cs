using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 敏捷看板报表视图数据：汇总全部（或指定部门）任务数量与状态、会议待办数量与状态，
/// 并提供按部门的状态分布用于饼图 / 柱状图展示。
/// </summary>
public sealed class BoardAnalyticsService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public BoardAnalyticsService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<BoardAnalyticsResponse> GetAsync(long? departmentId, CancellationToken ct)
    {
        string? departmentName = null;
        if (departmentId.HasValue)
        {
            var department = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == departmentId.Value)
                .Select(d => new { d.Id, d.Name })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
            departmentName = department.Name;
        }

        var today = _clock.Today;

        var taskQuery = _db.Tasks.AsNoTracking().AsQueryable();
        var todoQuery = _db.MeetingTodos.AsNoTracking().AsQueryable();
        if (departmentId.HasValue)
        {
            var deptId = departmentId.Value;
            taskQuery = taskQuery.Where(t => t.DepartmentId == deptId);
            todoQuery = todoQuery.Where(t => t.DepartmentId == deptId);
        }

        var taskSummary = await taskQuery
            .GroupBy(_ => 1)
            .Select(g => new BoardTaskAnalyticsDto(
                g.Count(),
                g.Count(t => t.Status == TaskStatuses.Todo),
                g.Count(t => t.Status == TaskStatuses.InProgress),
                g.Count(t => t.Status == TaskStatuses.Blocked),
                g.Count(t => t.Status == TaskStatuses.Done),
                g.Count(t => t.Status != TaskStatuses.Done && t.DueDate < today),
                g.Count(t => t.Status != TaskStatuses.Done)))
            .FirstOrDefaultAsync(ct) ?? new BoardTaskAnalyticsDto(0, 0, 0, 0, 0, 0, 0);

        var todoSummary = await todoQuery
            .GroupBy(_ => 1)
            .Select(g => new BoardTodoAnalyticsDto(
                g.Count(),
                g.Count(t => t.Status == MeetingTodoStatuses.Open),
                g.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                g.Count(t => t.Status == MeetingTodoStatuses.Done),
                g.Count(t => t.Status == MeetingTodoStatuses.Closed),
                g.Count(t => t.DueDate != null && t.DueDate < today
                    && t.Status != MeetingTodoStatuses.Done && t.Status != MeetingTodoStatuses.Closed)))
            .FirstOrDefaultAsync(ct) ?? new BoardTodoAnalyticsDto(0, 0, 0, 0, 0, 0);

        var taskByDept = await taskQuery
            .GroupBy(t => t.DepartmentId)
            .Select(g => new
            {
                DepartmentId = g.Key,
                Total = g.Count(),
                Todo = g.Count(t => t.Status == TaskStatuses.Todo),
                InProgress = g.Count(t => t.Status == TaskStatuses.InProgress),
                Blocked = g.Count(t => t.Status == TaskStatuses.Blocked),
                Done = g.Count(t => t.Status == TaskStatuses.Done),
            })
            .ToListAsync(ct);

        var todoByDept = await todoQuery
            .GroupBy(t => t.DepartmentId)
            .Select(g => new
            {
                DepartmentId = g.Key,
                Total = g.Count(),
                Open = g.Count(t => t.Status == MeetingTodoStatuses.Open),
                InProgress = g.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                Done = g.Count(t => t.Status == MeetingTodoStatuses.Done),
                Closed = g.Count(t => t.Status == MeetingTodoStatuses.Closed),
            })
            .ToListAsync(ct);

        var departmentIds = taskByDept.Select(x => x.DepartmentId)
            .Concat(todoByDept.Select(x => x.DepartmentId))
            .Distinct()
            .ToList();
        if (departmentId.HasValue && !departmentIds.Contains(departmentId.Value))
        {
            departmentIds.Add(departmentId.Value);
        }

        var departments = await _db.Departments.AsNoTracking()
            .Where(d => departmentIds.Contains(d.Id))
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Name })
            .ToListAsync(ct);

        var taskMap = taskByDept.ToDictionary(x => x.DepartmentId);
        var todoMap = todoByDept.ToDictionary(x => x.DepartmentId);
        var rows = departments.Select(d =>
        {
            taskMap.TryGetValue(d.Id, out var t);
            todoMap.TryGetValue(d.Id, out var td);
            return new BoardDepartmentAnalyticsDto(
                d.Id, d.Name,
                t?.Total ?? 0, t?.Todo ?? 0, t?.InProgress ?? 0, t?.Blocked ?? 0, t?.Done ?? 0,
                td?.Total ?? 0, td?.Open ?? 0, td?.InProgress ?? 0, td?.Done ?? 0, td?.Closed ?? 0);
        }).ToList();

        return new BoardAnalyticsResponse(
            today, departmentId, departmentName, taskSummary, todoSummary, rows);
    }
}
