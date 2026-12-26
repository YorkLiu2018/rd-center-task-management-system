using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public sealed class TaskService
{
    private const decimal MinEstimatedHours = 0.25m;
    private const decimal MaxEstimatedHours = 1000m;

    private readonly AppDbContext _db;
    private readonly IClock _clock;
    private readonly BoardService _board;
    private readonly ProjectService _projects;
    private readonly AttachmentService _attachments;

    public TaskService(AppDbContext db, IClock clock, BoardService board, ProjectService projects, AttachmentService attachments)
    {
        _db = db;
        _clock = clock;
        _board = board;
        _projects = projects;
        _attachments = attachments;
    }

    public async Task<PagedResult<TaskDto>> ListAsync(TaskQueryParams q, CancellationToken ct)
    {
        var page = Math.Max(1, q.Page);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);

        var query = ApplyFilters(_db.Tasks.AsNoTracking(), q)
            .Include(t => t.Assignee)
            .Include(t => t.Department)
            .Include(t => t.Section)
            .Include(t => t.Project)
            .Include(t => t.ParentTask)
            .AsQueryable();

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(t => t.UpdatedAt)
            .ThenByDescending(t => t.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        var now = _clock.UtcNow;
        var attachmentsMap = await _attachments.LoadForEntitiesAsync(
            AttachmentEntityTypes.Task, rows.Select(t => t.Id).ToList(), ct);
        var items = rows.Select(t => Map(t, now, null, AttachmentsFor(attachmentsMap, t.Id))).ToList();
        return new PagedResult<TaskDto>(items, page, pageSize, total);
    }

    /// <summary>
    /// 任务管理报表视图：复用列表同一套筛选条件（含关键词 / 负责人 / 部门 / 科室 / 项目 / 状态 / 截止日期 / 逾期），
    /// 汇总任务状态、逾期情况以及按部门 / 负责人 / 项目的任务分布。
    /// </summary>
    public async Task<TaskAnalyticsResponse> GetAnalyticsAsync(TaskQueryParams q, CancellationToken ct)
    {
        var today = _clock.Today;
        var query = ApplyFilters(_db.Tasks.AsNoTracking(), q);

        var summary = await query
            .GroupBy(_ => 1)
            .Select(g => new TaskStatusAnalyticsDto(
                g.Count(),
                g.Count(t => t.Status == TaskStatuses.Todo),
                g.Count(t => t.Status == TaskStatuses.InProgress),
                g.Count(t => t.Status == TaskStatuses.Blocked),
                g.Count(t => t.Status == TaskStatuses.Done),
                g.Count(t => t.Status != TaskStatuses.Done && t.DueDate < today),
                g.Count(t => t.Status != TaskStatuses.Done)))
            .FirstOrDefaultAsync(ct) ?? new TaskStatusAnalyticsDto(0, 0, 0, 0, 0, 0, 0);

        var overdueBreakdown = new TaskOverdueAnalyticsDto(
            summary.Overdue,
            Math.Max(0, summary.Active - summary.Overdue),
            summary.Done);

        // 筛选条件名称（用于前端展示当前范围）
        string? departmentName = null;
        string? sectionName = null;
        string? assigneeName = null;
        string? projectLabel = null;
        long? selectedAssigneeDepartmentId = null;

        if (q.DepartmentId.HasValue)
        {
            departmentName = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == q.DepartmentId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct);
        }
        if (q.SectionId.HasValue)
        {
            sectionName = await _db.Sections.AsNoTracking()
                .Where(s => s.Id == q.SectionId.Value).Select(s => s.Name).FirstOrDefaultAsync(ct);
        }
        if (q.AssigneeId.HasValue)
        {
            var selectedUser = await _db.Users.AsNoTracking()
                .Where(u => u.Id == q.AssigneeId.Value)
                .Select(u => new { u.Name, u.DepartmentId })
                .FirstOrDefaultAsync(ct);
            assigneeName = selectedUser?.Name;
            selectedAssigneeDepartmentId = selectedUser?.DepartmentId;
        }
        if (q.ProjectId.HasValue)
        {
            var selectedProject = await _db.Projects.AsNoTracking()
                .Where(p => p.Id == q.ProjectId.Value)
                .Select(p => new { p.CustomerName, p.ProjectCode, p.ProjectNumber })
                .FirstOrDefaultAsync(ct);
            if (selectedProject is not null)
            {
                projectLabel = JoinProjectLabel(selectedProject.CustomerName, selectedProject.ProjectCode, selectedProject.ProjectNumber);
            }
        }

        var deptGroups = await query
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

        var deptIds = deptGroups.Select(x => x.DepartmentId).Distinct().ToList();
        if (q.DepartmentId.HasValue && !deptIds.Contains(q.DepartmentId.Value)) deptIds.Add(q.DepartmentId.Value);
        if (selectedAssigneeDepartmentId.HasValue && !deptIds.Contains(selectedAssigneeDepartmentId.Value)) deptIds.Add(selectedAssigneeDepartmentId.Value);
        var departments = await _db.Departments.AsNoTracking()
            .Where(d => deptIds.Contains(d.Id))
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Name })
            .ToListAsync(ct);
        var deptMap = deptGroups.ToDictionary(x => x.DepartmentId);
        var departmentRows = departments.Select(d =>
        {
            deptMap.TryGetValue(d.Id, out var g);
            return new TaskDepartmentAnalyticsDto(
                d.Id, d.Name,
                g?.Total ?? 0, g?.Todo ?? 0, g?.InProgress ?? 0, g?.Blocked ?? 0, g?.Done ?? 0);
        }).ToList();

        var userGroups = await query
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
        var userIds = userGroups.Select(x => x.UserId).Distinct().ToList();
        if (q.AssigneeId.HasValue && !userIds.Contains(q.AssigneeId.Value)) userIds.Add(q.AssigneeId.Value);
        var users = await _db.Users.AsNoTracking()
            .Where(u => userIds.Contains(u.Id))
            .Select(u => new
            {
                u.Id,
                u.Name,
                DepartmentName = u.Department != null ? u.Department.Name : null,
                SectionName = u.Section != null ? u.Section.Name : null,
            })
            .ToListAsync(ct);
        var userMap = userGroups.ToDictionary(x => x.UserId);
        var assigneeRows = users.Select(u =>
        {
            userMap.TryGetValue(u.Id, out var g);
            return new TaskAssigneeAnalyticsDto(
                u.Id, u.Name, u.DepartmentName, u.SectionName,
                g?.Total ?? 0, g?.Todo ?? 0, g?.InProgress ?? 0, g?.Blocked ?? 0, g?.Done ?? 0);
        })
            .OrderByDescending(r => r.Total)
            .ThenBy(r => r.UserName)
            .ThenBy(r => r.UserId)
            .ToList();

        var projectGroups = await query
            .GroupBy(t => t.ProjectId)
            .Select(g => new
            {
                ProjectId = g.Key,
                Total = g.Count(),
                Todo = g.Count(t => t.Status == TaskStatuses.Todo),
                InProgress = g.Count(t => t.Status == TaskStatuses.InProgress),
                Blocked = g.Count(t => t.Status == TaskStatuses.Blocked),
                Done = g.Count(t => t.Status == TaskStatuses.Done),
            })
            .ToListAsync(ct);
        var projectIds = projectGroups.Where(x => x.ProjectId.HasValue).Select(x => x.ProjectId!.Value).Distinct().ToList();
        if (q.ProjectId.HasValue && !projectIds.Contains(q.ProjectId.Value)) projectIds.Add(q.ProjectId.Value);
        var projects = await _db.Projects.AsNoTracking()
            .Where(p => projectIds.Contains(p.Id))
            .Select(p => new { p.Id, p.CustomerName, p.ProjectCode, p.ProjectNumber })
            .ToListAsync(ct);
        var projectNameMap = projects.ToDictionary(p => p.Id, p => JoinProjectLabel(p.CustomerName, p.ProjectCode, p.ProjectNumber));
        var projectGroupMap = projectGroups.Where(x => x.ProjectId.HasValue).ToDictionary(x => x.ProjectId!.Value);
        var noProjectGroup = projectGroups.FirstOrDefault(x => !x.ProjectId.HasValue);
        var projectKeys = projectGroups.Select(x => x.ProjectId).ToList();
        if (q.ProjectId.HasValue && !projectKeys.Contains(q.ProjectId.Value)) projectKeys.Add(q.ProjectId.Value);
        var projectRows = projectKeys.Select(projectId =>
        {
            var g = projectId.HasValue
                ? (projectGroupMap.TryGetValue(projectId.Value, out var matched) ? matched : null)
                : noProjectGroup;
            var key = projectId.HasValue ? $"p-{projectId.Value}" : "none";
            var label = projectId.HasValue
                ? projectNameMap.GetValueOrDefault(projectId.Value, $"#{projectId.Value}")
                : "未关联项目";
            return new TaskProjectAnalyticsDto(
                key, projectId, label,
                g?.Total ?? 0, g?.Todo ?? 0, g?.InProgress ?? 0, g?.Blocked ?? 0, g?.Done ?? 0);
        })
            .OrderByDescending(r => r.Total)
            .ThenBy(r => r.ProjectId.HasValue ? 0 : 1)
            .ThenBy(r => r.ProjectLabel)
            .ToList();

        return new TaskAnalyticsResponse(
            today,
            q.DepartmentId, departmentName,
            q.SectionId, sectionName,
            q.AssigneeId, assigneeName,
            q.ProjectId, projectLabel,
            string.IsNullOrWhiteSpace(q.Keyword) ? null : q.Keyword.Trim(),
            q.Status, q.Statuses, q.Overdue, q.DueFrom, q.DueTo,
            summary, overdueBreakdown,
            departmentRows, assigneeRows, projectRows);
    }

    private IQueryable<TaskItem> ApplyFilters(IQueryable<TaskItem> query, TaskQueryParams q)
    {
        if (q.AssigneeId.HasValue) query = query.Where(t => t.AssigneeId == q.AssigneeId.Value);
        if (q.DepartmentId.HasValue) query = query.Where(t => t.DepartmentId == q.DepartmentId.Value);
        if (q.SectionId.HasValue) query = query.Where(t => t.SectionId == q.SectionId.Value);
        if (q.ProjectId.HasValue) query = query.Where(t => t.ProjectId == q.ProjectId.Value);

        var statusFilter = new List<string>();
        if (!string.IsNullOrWhiteSpace(q.Status))
        {
            var normalized = q.Status.Trim();
            if (!TaskStatuses.IsValid(normalized)) throw AppException.BadRequest("INVALID_STATUS", "任务状态不合法。");
            statusFilter.Add(normalized);
        }
        if (!string.IsNullOrWhiteSpace(q.Statuses))
        {
            foreach (var raw in q.Statuses.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (!TaskStatuses.IsValid(raw)) throw AppException.BadRequest("INVALID_STATUS", "任务状态不合法。");
                if (!statusFilter.Contains(raw)) statusFilter.Add(raw);
            }
        }
        if (statusFilter.Count > 0) query = query.Where(t => statusFilter.Contains(t.Status));

        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var term = q.Search.Trim();
            if (term.Length > 100) term = term[..100];
            query = query.Where(t => t.Title.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(q.Keyword))
        {
            var term = q.Keyword.Trim();
            if (term.Length > 100) term = term[..100];
            query = query.Where(t =>
                t.Title.Contains(term) ||
                (t.Description != null && t.Description.Contains(term)) ||
                (t.Assignee != null && (t.Assignee.Name.Contains(term) || t.Assignee.Username.Contains(term))) ||
                (t.Department != null && t.Department.Name.Contains(term)) ||
                (t.Section != null && t.Section.Name.Contains(term)) ||
                (t.Project != null && (t.Project.CustomerName.Contains(term) || t.Project.ProjectCode.Contains(term) || t.Project.ProjectNumber.Contains(term))));
        }

        if (!string.IsNullOrWhiteSpace(q.AssigneeKeyword))
        {
            var term = q.AssigneeKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(t => t.Assignee != null && (t.Assignee.Name.Contains(term) || t.Assignee.Username.Contains(term)));
        }

        if (!string.IsNullOrWhiteSpace(q.DepartmentKeyword))
        {
            var term = q.DepartmentKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(t => t.Department != null && t.Department.Name.Contains(term));
        }

        if (q.DueFrom.HasValue && q.DueTo.HasValue && q.DueFrom.Value > q.DueTo.Value)
        {
            throw AppException.BadRequest("INVALID_DATE_RANGE", "截止日期开始不能晚于结束。");
        }
        if (q.DueFrom.HasValue) query = query.Where(t => t.DueDate >= q.DueFrom.Value);
        if (q.DueTo.HasValue) query = query.Where(t => t.DueDate <= q.DueTo.Value);

        if (q.Overdue.HasValue)
        {
            var today = _clock.Today;
            query = q.Overdue.Value
                ? query.Where(t => t.Status != TaskStatuses.Done && t.DueDate < today)
                : query.Where(t => t.Status == TaskStatuses.Done || t.DueDate >= today);
        }
        return query;
    }

    private static string JoinProjectLabel(string? customer, string? code, string? number) =>
        string.Join(" · ", new[] { customer, code, number }.Where(x => !string.IsNullOrWhiteSpace(x)));

    public async Task<TaskDto> GetAsync(long id, CancellationToken ct)
    {
        var task = await _db.Tasks.AsNoTracking()
            .Include(t => t.Assignee)
            .Include(t => t.Department)
            .Include(t => t.Section)
            .Include(t => t.Project)
            .Include(t => t.ParentTask)
            .FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");

        var historyRows = await _db.TaskStatusHistories.AsNoTracking()
            .Include(h => h.ChangedBy)
            .Where(h => h.TaskId == id)
            .OrderByDescending(h => h.ChangedAt)
            .ThenByDescending(h => h.Id)
            .ToListAsync(ct);

        var history = historyRows.Select(h => new TaskHistoryDto(
            h.Id, h.FromStatus, h.ToStatus, h.ChangedAt.AsUtc(), h.ChangedById,
            h.ChangedBy?.Name ?? "未知用户", h.Note)).ToList();

        var attachmentsMap = await _attachments.LoadForEntitiesAsync(
            AttachmentEntityTypes.Task, new[] { id }, ct);
        return Map(task, _clock.UtcNow, history, AttachmentsFor(attachmentsMap, id));
    }

    public async Task<TaskDto> CreateAsync(CreateTaskRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var title = ServiceSupport.RequireText(req.Title, "任务标题", 200);
        var description = ServiceSupport.OptionalRichText(req.Description, "任务描述", 50000);
        var estimated = ServiceSupport.RequireHours(req.EstimatedHours, MinEstimatedHours, MaxEstimatedHours, "计划工时");
        ValidateDueDate(req.DueDate, allowPast: false);

        var assignee = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == req.AssigneeId, ct);
        if (assignee is null || !assignee.Active) throw AppException.BadRequest("ASSIGNEE_NOT_FOUND", "所选负责人不存在或已停用。");

        var level = await _db.GetRoleLevelAsync(user.Role, ct);
        EnsureCanAssign(user, assignee, level);
        var parent = await ResolveParentAsync(req.ParentTaskId, assignee.DepartmentId, null, ct);
        var projectId = await _projects.ResolveForTaskAsync(req.ProjectId, null, ct);

        var now = _clock.UtcNow;
        var task = new TaskItem
        {
            Title = title,
            Description = description,
            AssigneeId = assignee.Id,
            DepartmentId = assignee.DepartmentId,
            SectionId = assignee.SectionId,
            ProjectId = projectId,
            Status = TaskStatuses.Todo,
            EstimatedHours = estimated,
            ActualHours = 0m, // 冗余汇总字段初始为 0，之后只由 work_logs 触发器聚合
            DueDate = req.DueDate,
            ParentTaskId = parent?.Id,
            CreatedById = user.Id,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.Tasks.Add(task);
        _db.TaskStatusHistories.Add(new TaskStatusHistory
        {
            Task = task,
            DepartmentId = assignee.DepartmentId,
            SectionId = assignee.SectionId,
            FromStatus = null,
            ToStatus = TaskStatuses.Todo,
            ChangedAt = now,
            ChangedById = user.Id,
            Note = "创建任务",
        });

        await _db.SaveChangesAsync(ct);
        await _board.RefreshUsersAsync(new[] { assignee.Id }, _clock.Today, ct);
        return await GetAsync(task.Id, ct);
    }

    public async Task<TaskDto> UpdateAsync(long id, UpdateTaskRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");
        var level = await _db.GetRoleLevelAsync(user.Role, ct);
        EnsureCanManage(task, user, level);

        var title = ServiceSupport.RequireText(req.Title, "任务标题", 200);
        var description = ServiceSupport.OptionalRichText(req.Description, "任务描述", 50000);
        var estimated = ServiceSupport.RequireHours(req.EstimatedHours, MinEstimatedHours, MaxEstimatedHours, "计划工时");
        ValidateDueDate(req.DueDate, allowPast: true);

        var assignee = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == req.AssigneeId, ct);
        if (assignee is null || !assignee.Active) throw AppException.BadRequest("ASSIGNEE_NOT_FOUND", "所选负责人不存在或已停用。");
        EnsureCanAssign(user, assignee, level);
        if (level == Roles.Member && req.AssigneeId != task.AssigneeId)
        {
            throw AppException.Forbidden("成员不能将任务改派给他人。");
        }

        var parent = await ResolveParentAsync(req.ParentTaskId, assignee.DepartmentId, task.Id, ct);
        var projectId = await _projects.ResolveForTaskAsync(req.ProjectId, task.ProjectId, ct);

        var oldAssigneeId = task.AssigneeId;
        task.Title = title;
        task.Description = description;
        task.AssigneeId = assignee.Id;
        task.DepartmentId = assignee.DepartmentId;
        task.SectionId = assignee.SectionId;
        task.ProjectId = projectId;
        task.EstimatedHours = estimated;
        task.DueDate = req.DueDate;
        task.ParentTaskId = parent?.Id;
        task.UpdatedAt = _clock.UtcNow;
        // 注意：这里绝不修改 Status / ActualHours / BlockedReason / BlockedAt，它们各有唯一写入路径。

        await _db.SaveChangesAsync(ct);

        var affected = new HashSet<long> { oldAssigneeId, assignee.Id };
        await _board.RefreshUsersAsync(affected, _clock.Today, ct);
        return await GetAsync(task.Id, ct);
    }

    public async Task<TaskDto> ChangeStatusAsync(long id, ChangeTaskStatusRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");
        EnsureCanManage(task, user, await _db.GetRoleLevelAsync(user.Role, ct));

        var toStatus = req.ToStatus?.Trim();
        if (!TaskStatuses.IsValid(toStatus)) throw AppException.BadRequest("INVALID_STATUS", "目标状态不合法。");
        var fromStatus = task.Status;
        if (fromStatus == toStatus) throw AppException.BadRequest("SAME_STATUS", "任务已处于该状态。");
        if (!TaskStatuses.CanTransition(fromStatus, toStatus!))
        {
            var allowed = string.Join("、", TaskStatuses.AllowedTransitions(fromStatus).Select(TaskStatuses.Label));
            throw AppException.Conflict("INVALID_STATUS_TRANSITION",
                $"任务当前为「{TaskStatuses.Label(fromStatus)}」，不能直接流转到「{TaskStatuses.Label(toStatus)}」。允许流转到：{allowed}。");
        }

        var note = ServiceSupport.OptionalText(req.Note, "流转说明", 500);
        var now = _clock.UtcNow;

        if (toStatus == TaskStatuses.Blocked)
        {
            if (string.IsNullOrWhiteSpace(req.BlockedReason))
            {
                throw AppException.BadRequest("BLOCKED_REASON_REQUIRED", "标记阻塞时必须填写阻塞原因。");
            }
            var reason = ServiceSupport.RequireText(req.BlockedReason, "阻塞原因", 500, "BLOCKED_REASON_REQUIRED");
            task.BlockedReason = reason;
            task.BlockedAt = now;
            note ??= reason;
        }
        else if (fromStatus == TaskStatuses.Blocked)
        {
            task.BlockedReason = null;
            task.BlockedAt = null;
        }

        task.Status = toStatus!;
        task.UpdatedAt = now;
        _db.TaskStatusHistories.Add(new TaskStatusHistory
        {
            TaskId = task.Id,
            DepartmentId = task.DepartmentId,
            SectionId = task.SectionId,
            FromStatus = fromStatus,
            ToStatus = task.Status,
            ChangedAt = now,
            ChangedById = user.Id,
            Note = note,
        });

        await _db.SaveChangesAsync(ct);
        await _board.RefreshUsersAsync(new[] { task.AssigneeId }, _clock.Today, ct);
        return await GetAsync(task.Id, ct);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var task = await _db.Tasks.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");
        EnsureCanManage(task, user, await _db.GetRoleLevelAsync(user.Role, ct));

        if (await _db.WorkLogs.AnyAsync(w => w.TaskId == id, ct))
        {
            throw AppException.Conflict("TASK_HAS_WORK_LOGS", "该任务已有工时记录，不能删除；如不再进行请将状态改为已完成。");
        }

        var assigneeId = task.AssigneeId;
        await _attachments.DeleteForEntitiesAsync(AttachmentEntityTypes.Task, new[] { id }, ct);
        _db.Tasks.Remove(task);
        await _db.SaveChangesAsync(ct);
        await _board.RefreshUsersAsync(new[] { assigneeId }, _clock.Today, ct);
    }

    private void ValidateDueDate(DateOnly dueDate, bool allowPast)
    {
        if (dueDate == default) throw AppException.BadRequest("VALIDATION_ERROR", "请选择截止日期。");
        if (!allowPast && dueDate < _clock.Today)
        {
            throw AppException.BadRequest("DUE_DATE_IN_PAST", "截止日期不能早于今天。");
        }
    }

    private static void EnsureCanAssign(User actor, User assignee, string level)
    {
        if (level == Roles.Admin) return;
        if (level == Roles.Manager)
        {
            if (assignee.DepartmentId != actor.DepartmentId)
                throw AppException.Forbidden("部门经理只能将任务分配给本部门成员。");
            return;
        }
        if (level == Roles.Member && assignee.Id != actor.Id)
        {
            throw AppException.Forbidden("成员只能为自己创建或改派任务。");
        }
    }

    private static void EnsureCanManage(TaskItem task, User actor, string level)
    {
        var allowed = level == Roles.Admin
            || (level == Roles.Manager && task.DepartmentId == actor.DepartmentId)
            || (level == Roles.Member && task.AssigneeId == actor.Id);
        if (!allowed)
        {
            throw AppException.Forbidden("无权操作该任务：成员只能操作自己的任务，部门经理只能操作本部门任务。");
        }
    }

    private async Task<TaskItem?> ResolveParentAsync(long? parentTaskId, long departmentId, long? currentTaskId, CancellationToken ct)
    {
        if (!parentTaskId.HasValue) return null;

        var parent = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == parentTaskId.Value, ct)
            ?? throw AppException.BadRequest("PARENT_NOT_FOUND", "父任务不存在。");
        if (currentTaskId.HasValue && parent.Id == currentTaskId.Value)
        {
            throw AppException.BadRequest("PARENT_CYCLE", "任务不能将自己设为父任务。");
        }
        if (parent.DepartmentId != departmentId)
        {
            throw AppException.BadRequest("PARENT_DEPARTMENT_MISMATCH", "父任务必须与负责人属于同一部门。");
        }

        if (currentTaskId.HasValue)
        {
            var cursor = parent.ParentTaskId;
            var guard = 0;
            while (cursor.HasValue && guard++ < 1000)
            {
                if (cursor.Value == currentTaskId.Value)
                {
                    throw AppException.BadRequest("PARENT_CYCLE", "父子任务关系不能形成环。");
                }
                var next = await _db.Tasks.AsNoTracking()
                    .Where(t => t.Id == cursor.Value)
                    .Select(t => new { t.ParentTaskId })
                    .FirstOrDefaultAsync(ct);
                cursor = next?.ParentTaskId;
            }
        }

        return parent;
    }

    private static IReadOnlyList<AttachmentDto> AttachmentsFor(
        Dictionary<long, List<AttachmentDto>> map, long entityId) =>
        map.TryGetValue(entityId, out var list) ? list : Array.Empty<AttachmentDto>();

    private TaskDto Map(TaskItem t, DateTime nowUtc, IReadOnlyList<TaskHistoryDto>? history,
        IReadOnlyList<AttachmentDto>? attachments = null)
    {
        var today = _clock.Today;
        decimal? blockedDuration = null;
        if (t.Status == TaskStatuses.Blocked && t.BlockedAt.HasValue)
        {
            var blockedAt = t.BlockedAt.Value.AsUtc();
            blockedDuration = ServiceSupport.Round2((decimal)Math.Max(0, (nowUtc - blockedAt).TotalHours));
        }

        var progress = t.EstimatedHours > 0
            ? (int)Math.Round(t.ActualHours / t.EstimatedHours * 100m, MidpointRounding.AwayFromZero)
            : 0;

        return new TaskDto(
            t.Id,
            t.Title,
            t.Description,
            t.AssigneeId,
            t.Assignee?.Name ?? string.Empty,
            t.DepartmentId,
            t.Department?.Name ?? string.Empty,
            t.SectionId,
            t.Section?.Name,
            t.ProjectId,
            t.Project?.CustomerName,
            t.Project?.ProjectCode,
            t.Project?.ProjectNumber,
            t.Status,
            TaskStatuses.Label(t.Status),
            t.EstimatedHours,
            t.ActualHours,
            WorkloadCalculator.RemainingHours(t.EstimatedHours, t.ActualHours),
            progress,
            t.DueDate,
            t.ParentTaskId,
            t.ParentTask?.Title,
            t.Status == TaskStatuses.Blocked ? t.BlockedReason : null,
            t.Status == TaskStatuses.Blocked && t.BlockedAt.HasValue ? t.BlockedAt.Value.AsUtc() : null,
            blockedDuration,
            t.Status != TaskStatuses.Done && t.DueDate < today,
            t.CreatedAt.AsUtc(),
            t.UpdatedAt.AsUtc(),
            history,
            attachments ?? Array.Empty<AttachmentDto>());
    }
}
