using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 敏捷看板报表视图数据：支持按任意人员、部门、科室与负荷分组（高级查询）动态过滤，
/// 汇总任务数量与状态、会议待办数量与状态，并输出按部门 / 按人员的状态分布用于饼图与柱状图展示。
/// 多个条件同时存在时按交集（AND）过滤。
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

    public async Task<BoardAnalyticsResponse> GetAsync(
        long? departmentId,
        long? sectionId,
        long? assigneeId,
        long? groupId,
        CancellationToken ct)
    {
        string? departmentName = null;
        string? sectionName = null;
        string? assigneeName = null;
        string? groupName = null;

        if (departmentId.HasValue)
        {
            var department = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == departmentId.Value)
                .Select(d => new { d.Id, d.Name })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
            departmentName = department.Name;
        }

        if (sectionId.HasValue)
        {
            var section = await _db.Sections.AsNoTracking()
                .Where(s => s.Id == sectionId.Value)
                .Select(s => new { s.Id, s.Name, s.DepartmentId })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
            if (departmentId.HasValue && section.DepartmentId != departmentId.Value)
            {
                throw AppException.BadRequest("SECTION_DEPARTMENT_MISMATCH", "所选科室不属于该部门。");
            }
            sectionName = section.Name;
        }

        if (assigneeId.HasValue)
        {
            var member = await _db.Users.AsNoTracking()
                .Where(u => u.Id == assigneeId.Value)
                .Select(u => new { u.Id, u.Name })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("USER_NOT_FOUND", "所选成员不存在。");
            assigneeName = member.Name;
        }

        List<long>? groupMemberIds = null;
        if (groupId.HasValue)
        {
            var group = await _db.LoadGroups.AsNoTracking()
                .Where(g => g.Id == groupId.Value)
                .Select(g => new { g.Id, g.Name })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.NotFound("LOAD_GROUP_NOT_FOUND", "所选负荷分组不存在。");
            groupName = group.Name;
            groupMemberIds = await _db.LoadGroupMembers.AsNoTracking()
                .Where(m => m.LoadGroupId == groupId.Value)
                .Select(m => m.UserId)
                .Distinct()
                .ToListAsync(ct);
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
        if (sectionId.HasValue)
        {
            var secId = sectionId.Value;
            taskQuery = taskQuery.Where(t => t.SectionId == secId);
            todoQuery = todoQuery.Where(t => t.SectionId == secId);
        }
        if (assigneeId.HasValue)
        {
            var uid = assigneeId.Value;
            taskQuery = taskQuery.Where(t => t.AssigneeId == uid);
            todoQuery = todoQuery.Where(t => t.AssigneeId == uid);
        }
        if (groupMemberIds is not null)
        {
            if (groupMemberIds.Count == 0)
            {
                taskQuery = taskQuery.Where(_ => false);
                todoQuery = todoQuery.Where(_ => false);
            }
            else
            {
                var allowedMemberIds = groupMemberIds;
                taskQuery = taskQuery.Where(t => allowedMemberIds.Contains(t.AssigneeId));
                todoQuery = todoQuery.Where(t => allowedMemberIds.Contains(t.AssigneeId));
            }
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

        var taskByUser = await taskQuery
            .GroupBy(t => t.AssigneeId)
            .Select(g => new
            {
                UserId = g.Key,
                Total = g.Count(),
                Todo = g.Count(t => t.Status == TaskStatuses.Todo),
                InProgress = g.Count(t => t.Status == TaskStatuses.InProgress),
                Blocked = g.Count(t => t.Status == TaskStatuses.Blocked),
                Done = g.Count(t => t.Status == TaskStatuses.Done),
            })
            .ToListAsync(ct);

        var todoByUser = await todoQuery
            .GroupBy(t => t.AssigneeId)
            .Select(g => new
            {
                UserId = g.Key,
                Total = g.Count(),
                Open = g.Count(t => t.Status == MeetingTodoStatuses.Open),
                InProgress = g.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                Done = g.Count(t => t.Status == MeetingTodoStatuses.Done),
                Closed = g.Count(t => t.Status == MeetingTodoStatuses.Closed),
            })
            .ToListAsync(ct);

        // 成员分布：选中人员时固定展示该成员；选中分组时展示分组成员（结合部门 / 科室条件）；
        // 未选人员 / 分组时展示筛选结果中实际有数据的成员。
        var dataUserIds = taskByUser.Select(x => x.UserId)
            .Concat(todoByUser.Select(x => x.UserId))
            .Distinct()
            .ToList();
        List<long> memberIds;
        if (assigneeId.HasValue)
        {
            memberIds = new List<long> { assigneeId.Value };
        }
        else if (groupMemberIds is not null)
        {
            var memberQuery = _db.Users.AsNoTracking().Where(u => groupMemberIds.Contains(u.Id));
            if (departmentId.HasValue) memberQuery = memberQuery.Where(u => u.DepartmentId == departmentId.Value);
            if (sectionId.HasValue) memberQuery = memberQuery.Where(u => u.SectionId == sectionId.Value);
            var scopedGroupMemberIds = await memberQuery.Select(u => u.Id).ToListAsync(ct);
            memberIds = scopedGroupMemberIds.Concat(dataUserIds).Distinct().ToList();
        }
        else
        {
            memberIds = dataUserIds;
        }

        var memberUsers = memberIds.Count == 0
            ? new List<MemberUserRow>()
            : await _db.Users.AsNoTracking()
                .Where(u => memberIds.Contains(u.Id))
                .Select(u => new MemberUserRow(
                    u.Id, u.Name,
                    u.Department != null ? u.Department.Name : null,
                    u.Section != null ? u.Section.Name : null,
                    u.DepartmentId))
                .ToListAsync(ct);
        var taskUserMap = taskByUser.ToDictionary(x => x.UserId);
        var todoUserMap = todoByUser.ToDictionary(x => x.UserId);
        var members = memberUsers.Select(u =>
        {
            taskUserMap.TryGetValue(u.UserId, out var t);
            todoUserMap.TryGetValue(u.UserId, out var td);
            return new BoardMemberAnalyticsDto(
                u.UserId, u.UserName, u.DepartmentName, u.SectionName,
                t?.Total ?? 0, t?.Todo ?? 0, t?.InProgress ?? 0, t?.Blocked ?? 0, t?.Done ?? 0,
                td?.Total ?? 0, td?.Open ?? 0, td?.InProgress ?? 0, td?.Done ?? 0, td?.Closed ?? 0);
        })
            .OrderByDescending(m => m.TaskTotal + m.TodoTotal)
            .ThenBy(m => m.UserName)
            .ThenBy(m => m.UserId)
            .ToList();

        var departmentIds = taskByDept.Select(x => x.DepartmentId)
            .Concat(todoByDept.Select(x => x.DepartmentId))
            .Concat(memberUsers.Select(u => u.DepartmentId))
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
            today,
            departmentId, departmentName,
            sectionId, sectionName,
            assigneeId, assigneeName,
            groupId, groupName,
            taskSummary, todoSummary, rows, members);
    }

    private sealed record MemberUserRow(
        long UserId,
        string UserName,
        string? DepartmentName,
        string? SectionName,
        long DepartmentId);
}
