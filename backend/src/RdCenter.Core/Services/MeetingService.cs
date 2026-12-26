using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 会议纪要：会议纪要 CRUD、待办派生与指派（支持一次挂给多名成员）、待办维护直至关闭、进展记录、
/// 敏捷看板独立会议纪要与待办看板、按日/月/季/年/任意时段查询并导出 Excel / Word。
/// </summary>
public sealed class MeetingService
{
    private const int MaxRangeDays = 3660;

    private readonly AppDbContext _db;
    private readonly IClock _clock;
    private readonly AttachmentService _attachments;
    private readonly MeetingTypeService _meetingTypes;

    public MeetingService(AppDbContext db, IClock clock, AttachmentService attachments, MeetingTypeService meetingTypes)
    {
        _db = db;
        _clock = clock;
        _attachments = attachments;
        _meetingTypes = meetingTypes;
    }

    public async Task<PagedResult<MeetingMinuteDto>> ListAsync(MeetingQueryParams q, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var (start, end, _, _) = NormalizeRange(q.Granularity, q.From, q.To);
        ValidateFilters(q);
        await _meetingTypes.EnsureFilterTypeAsync(q.MeetingType, ct);
        var page = Math.Max(1, q.Page);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);
        var query = ApplyFilters(BaseQuery(), q, start, end);
        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(m => m.MeetingDate).ThenByDescending(m => m.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);
        var attachmentMap = await LoadAttachmentMapAsync(
            rows.Select(m => m.Id), rows.SelectMany(m => m.Todos).Select(t => t.Id), ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        var items = rows.Select(m => MapMeeting(m, viewer, viewerLevel, q.AssigneeId, NormalizeTodoStatus(q.TodoStatus), attachmentMap, typeNames)).ToList();
        return new PagedResult<MeetingMinuteDto>(items, page, pageSize, total);
    }

    public async Task<MeetingMinuteDto> GetByIdAsync(long id, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var meeting = await BaseQuery().FirstOrDefaultAsync(m => m.Id == id, ct)
            ?? throw AppException.NotFound("MEETING_NOT_FOUND", "会议纪要不存在。");
        var attachmentMap = await LoadAttachmentMapAsync(
            new[] { meeting.Id }, meeting.Todos.Select(t => t.Id), ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        return MapMeeting(meeting, viewer, viewerLevel, null, null, attachmentMap, typeNames);
    }

    public async Task<MeetingMinuteDto> CreateAsync(SaveMeetingMinuteRequest req, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var now = _clock.UtcNow;
        var title = ServiceSupport.RequireText(req.Title, "会议主题", 200);
        var host = ServiceSupport.RequireText(req.Host, "会议主持人", 100);
        var type = await _meetingTypes.ResolveForCreateAsync(req.MeetingType, ct);
        if (req.MeetingDate == default) throw AppException.BadRequest("VALIDATION_ERROR", "请选择会议日期。");
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);
        var project = await ResolveProjectAsync(req.ProjectId, ct);
        var location = ServiceSupport.OptionalText(req.Location, "会议地点", 200);
        var attendees = ServiceSupport.OptionalText(req.Attendees, "参会人员", 1000);
        var content = ServiceSupport.OptionalRichText(req.Content, "会议内容", 100000);
        var decisions = ServiceSupport.OptionalRichText(req.Decisions, "决议与结论", 50000);

        var meeting = new MeetingMinute
        {
            Title = title,
            MeetingType = type,
            DepartmentId = department.Id,
            SectionId = section?.Id,
            ProjectId = project?.Id,
            MeetingDate = req.MeetingDate,
            Location = location,
            Host = host,
            Attendees = attendees,
            Content = content,
            Decisions = decisions,
            CreatedById = viewer.Id,
            CreatedAt = now,
            UpdatedAt = now,
        };

        var todoSpecs = await ValidateTodoRequestsAsync(req.Todos, ct);
        foreach (var spec in todoSpecs)
        {
            foreach (var assignee in spec.Assignees)
            {
                var todo = new MeetingTodo
                {
                    DepartmentId = meeting.DepartmentId,
                    SectionId = meeting.SectionId,
                    Title = spec.Title,
                    Description = spec.Description,
                    AssigneeId = assignee.Id,
                    DueDate = spec.DueDate,
                    Status = MeetingTodoStatuses.Open,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                todo.Logs.Add(new MeetingTodoLog
                {
                    DepartmentId = meeting.DepartmentId,
                    FromStatus = null,
                    ToStatus = MeetingTodoStatuses.Open,
                    Note = "会议纪要创建待办",
                    CreatedById = viewer.Id,
                    CreatedAt = now,
                });
                meeting.Todos.Add(todo);
            }
        }

        _db.MeetingMinutes.Add(meeting);
        await _db.SaveChangesAsync(ct);
        return await GetByIdAsync(meeting.Id, actor, ct);
    }

    public async Task<MeetingMinuteDto> UpdateAsync(long id, SaveMeetingMinuteRequest req, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var meeting = await _db.MeetingMinutes.Include(m => m.Todos).FirstOrDefaultAsync(m => m.Id == id, ct)
            ?? throw AppException.NotFound("MEETING_NOT_FOUND", "会议纪要不存在。");
        EnsureMeetingEditor(meeting, viewer, await _db.GetRoleLevelAsync(viewer.Role, ct));

        var title = ServiceSupport.RequireText(req.Title, "会议主题", 200);
        var host = ServiceSupport.RequireText(req.Host, "会议主持人", 100);
        var type = await _meetingTypes.ResolveForUpdateAsync(req.MeetingType, meeting.MeetingType, ct);
        if (req.MeetingDate == default) throw AppException.BadRequest("VALIDATION_ERROR", "请选择会议日期。");
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);
        var project = await ResolveProjectAsync(req.ProjectId, ct);

        meeting.Title = title;
        meeting.MeetingType = type;
        meeting.DepartmentId = department.Id;
        meeting.SectionId = section?.Id;
        meeting.ProjectId = project?.Id;
        meeting.MeetingDate = req.MeetingDate;
        meeting.Location = ServiceSupport.OptionalText(req.Location, "会议地点", 200);
        meeting.Host = host;
        meeting.Attendees = ServiceSupport.OptionalText(req.Attendees, "参会人员", 1000);
        meeting.Content = ServiceSupport.OptionalRichText(req.Content, "会议内容", 100000);
        meeting.Decisions = ServiceSupport.OptionalRichText(req.Decisions, "决议与结论", 50000);
        meeting.UpdatedAt = _clock.UtcNow;
        foreach (var todo in meeting.Todos)
        {
            todo.DepartmentId = meeting.DepartmentId;
            todo.SectionId = meeting.SectionId;
        }
        await _db.SaveChangesAsync(ct);
        return await GetByIdAsync(meeting.Id, actor, ct);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var meeting = await _db.MeetingMinutes.Include(m => m.Todos).FirstOrDefaultAsync(m => m.Id == id, ct)
            ?? throw AppException.NotFound("MEETING_NOT_FOUND", "会议纪要不存在。");
        EnsureMeetingEditor(meeting, viewer, await _db.GetRoleLevelAsync(viewer.Role, ct));
        var todoIds = meeting.Todos.Select(t => t.Id).ToList();
        await _attachments.DeleteForEntitiesAsync(AttachmentEntityTypes.Meeting, new[] { id }, ct);
        await _attachments.DeleteForEntitiesAsync(AttachmentEntityTypes.MeetingTodo, todoIds, ct);
        _db.MeetingMinutes.Remove(meeting);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<MeetingTodoDto>> AddTodosAsync(long meetingId, SaveMeetingTodoRequest req, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var meeting = await _db.MeetingMinutes.AsNoTracking().FirstOrDefaultAsync(m => m.Id == meetingId, ct)
            ?? throw AppException.NotFound("MEETING_NOT_FOUND", "会议纪要不存在。");
        EnsureMeetingEditor(meeting, viewer, await _db.GetRoleLevelAsync(viewer.Role, ct));
        var now = _clock.UtcNow;
        var specs = await ValidateTodoRequestsAsync(new[] { req }, ct);
        var ids = new List<long>();
        foreach (var spec in specs)
        {
            foreach (var assignee in spec.Assignees)
            {
                var todo = new MeetingTodo
                {
                    MeetingId = meeting.Id,
                    DepartmentId = meeting.DepartmentId,
                    SectionId = meeting.SectionId,
                    Title = spec.Title,
                    Description = spec.Description,
                    AssigneeId = assignee.Id,
                    DueDate = spec.DueDate,
                    Status = MeetingTodoStatuses.Open,
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                todo.Logs.Add(new MeetingTodoLog
                {
                    DepartmentId = meeting.DepartmentId,
                    FromStatus = null,
                    ToStatus = MeetingTodoStatuses.Open,
                    Note = "从会议纪要新增待办",
                    CreatedById = viewer.Id,
                    CreatedAt = now,
                });
                _db.MeetingTodos.Add(todo);
                await _db.SaveChangesAsync(ct);
                ids.Add(todo.Id);
            }
        }
        var loaded = await BaseQuery().FirstAsync(m => m.Id == meetingId, ct);
        var attachmentMap = await LoadAttachmentMapAsync(
            new[] { loaded.Id }, loaded.Todos.Select(t => t.Id), ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        var mapped = MapMeeting(loaded, viewer, viewerLevel, null, null, attachmentMap, typeNames);
        return mapped.Todos.Where(t => ids.Contains(t.Id)).ToList();
    }

    public async Task<MeetingTodoDto> UpdateTodoAsync(long todoId, UpdateMeetingTodoRequest req, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var todo = await _db.MeetingTodos.Include(t => t.Meeting).FirstOrDefaultAsync(t => t.Id == todoId, ct)
            ?? throw AppException.NotFound("MEETING_TODO_NOT_FOUND", "待办不存在。");
        if (todo.Status == MeetingTodoStatuses.Closed)
        {
            throw AppException.BadRequest("TODO_CLOSED", "待办已关闭，不能再编辑。");
        }
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        EnsureTodoEditor(todo, viewer, viewerLevel);

        var title = ServiceSupport.RequireText(req.Title, "待办事项", 200);
        var description = ServiceSupport.OptionalRichText(req.Description, "待办说明", 50000);
        if (req.DueDate.HasValue && req.DueDate.Value == default)
            throw AppException.BadRequest("VALIDATION_ERROR", "截止日期不合法。");

        if (req.AssigneeId.HasValue && req.AssigneeId.Value != todo.AssigneeId)
        {
            if (!IsMeetingManager(todo.Meeting!, viewer, viewerLevel))
            {
                throw AppException.Forbidden("只有会议创建者或管理员可以改派待办负责人。");
            }
            var assignee = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == req.AssigneeId.Value && u.Active, ct)
                ?? throw AppException.BadRequest("TODO_ASSIGNEE_NOT_FOUND", "待办负责人不存在或已停用。");
            todo.AssigneeId = assignee.Id;
        }

        todo.Title = title;
        todo.Description = description;
        todo.DueDate = req.DueDate;
        todo.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return await GetTodoDtoAsync(todo.Id, viewer, viewerLevel, ct);
    }

    public async Task<MeetingTodoDto> UpdateTodoStatusAsync(long todoId, UpdateMeetingTodoStatusRequest req, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var todo = await _db.MeetingTodos.Include(t => t.Meeting).FirstOrDefaultAsync(t => t.Id == todoId, ct)
            ?? throw AppException.NotFound("MEETING_TODO_NOT_FOUND", "待办不存在。");
        var next = (req.Status ?? string.Empty).Trim().ToLowerInvariant();
        if (!MeetingTodoStatuses.IsValid(next))
        {
            throw AppException.BadRequest("INVALID_TODO_STATUS", "待办状态只能是 open、in_progress、done 或 closed。");
        }
        var note = ServiceSupport.OptionalText(req.Note, "进展说明", 1000);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);

        if (todo.Status == MeetingTodoStatuses.Closed)
        {
            if (!IsMeetingManager(todo.Meeting!, viewer, viewerLevel))
            {
                throw AppException.Forbidden("待办已关闭，只有会议创建者或管理员可以重新打开。");
            }
        }
        else
        {
            EnsureTodoEditor(todo, viewer, viewerLevel);
        }

        if (todo.Status == next && note is null)
        {
            return await GetTodoDtoAsync(todo.Id, viewer, viewerLevel, ct);
        }

        var now = _clock.UtcNow;
        var from = todo.Status;
        todo.Status = next;
        todo.ClosedAt = next == MeetingTodoStatuses.Closed ? now : null;
        if (note is not null) todo.ProgressNote = note;
        todo.UpdatedAt = now;
        _db.MeetingTodoLogs.Add(new MeetingTodoLog
        {
            MeetingTodoId = todo.Id,
            DepartmentId = todo.DepartmentId,
            FromStatus = from,
            ToStatus = next,
            Note = note,
            CreatedById = viewer.Id,
            CreatedAt = now,
        });
        await _db.SaveChangesAsync(ct);
        return await GetTodoDtoAsync(todo.Id, viewer, viewerLevel, ct);
    }

    public async Task DeleteTodoAsync(long todoId, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var todo = await _db.MeetingTodos.Include(t => t.Meeting).FirstOrDefaultAsync(t => t.Id == todoId, ct)
            ?? throw AppException.NotFound("MEETING_TODO_NOT_FOUND", "待办不存在。");
        if (!IsMeetingManager(todo.Meeting!, viewer, await _db.GetRoleLevelAsync(viewer.Role, ct)))
        {
            throw AppException.Forbidden("只有会议创建者或管理员可以删除待办。");
        }
        await _attachments.DeleteForEntitiesAsync(AttachmentEntityTypes.MeetingTodo, new[] { todoId }, ct);
        _db.MeetingTodos.Remove(todo);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// 敏捷看板独立会议纪要与待办看板：返回选中成员名下的全部待办（可维护直至关闭）、
    /// 其直接下属（N+1）与间接下属（N+2）名下的待办进展，以及相关会议纪要。
    /// </summary>
    public async Task<MeetingTodoBoardResponse> GetTodoBoardAsync(long userId, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var user = await _db.Users.AsNoTracking()
            .Include(u => u.DirectLeader).Include(u => u.IndirectLeader)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw AppException.NotFound("USER_NOT_FOUND", "成员不存在。");

        var own = await LoadTodosAsync(t => t.AssigneeId == userId, ct);
        var directIds = await _db.Users.AsNoTracking()
            .Where(u => u.DirectLeaderId == userId && u.Active && u.Id != userId)
            .Select(u => u.Id).ToListAsync(ct);
        var indirectIds = await _db.Users.AsNoTracking()
            .Where(u => u.IndirectLeaderId == userId && u.Active && u.Id != userId && !directIds.Contains(u.Id))
            .Select(u => u.Id).ToListAsync(ct);
        var directTodos = directIds.Count == 0 ? new List<MeetingTodo>() : await LoadTodosAsync(t => directIds.Contains(t.AssigneeId), ct);
        var indirectTodos = indirectIds.Count == 0 ? new List<MeetingTodo>() : await LoadTodosAsync(t => indirectIds.Contains(t.AssigneeId), ct);

        var reportIds = directIds.Concat(indirectIds).ToList();
        var minutesQuery = _db.MeetingMinutes.AsNoTracking()
            .Include(m => m.Department).Include(m => m.Section).Include(m => m.Project).Include(m => m.CreatedBy)
            .Include(m => m.Todos).ThenInclude(t => t.Assignee)
            .AsSplitQuery()
            .Where(m => m.CreatedById == userId
                || m.Todos.Any(t => t.AssigneeId == userId)
                || (reportIds.Count > 0 && m.Todos.Any(t => reportIds.Contains(t.AssigneeId)))
                || (m.Attendees != null && m.Attendees.Contains(user.Name)));
        var minutes = await minutesQuery
            .OrderByDescending(m => m.MeetingDate).ThenByDescending(m => m.Id)
            .Take(50)
            .ToListAsync(ct);
        var allTodoIds = own.Concat(directTodos).Concat(indirectTodos).Select(t => t.Id).ToList();
        var attachmentMap = await LoadAttachmentMapAsync(minutes.Select(m => m.Id), allTodoIds, ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        var ownDtos = SortTodos(own.Select(t => MapTodo(t, t.Meeting!, viewer, viewerLevel, true, attachmentMap, typeNames))).ToList();
        var directDtos = SortTodos(directTodos.Select(t => MapTodo(t, t.Meeting!, viewer, viewerLevel, true, attachmentMap, typeNames))).ToList();
        var indirectDtos = SortTodos(indirectTodos.Select(t => MapTodo(t, t.Meeting!, viewer, viewerLevel, true, attachmentMap, typeNames))).ToList();
        var minuteBriefs = minutes.Select(m => new MeetingMinuteBriefDto(
            m.Id, m.Title, m.MeetingType, ResolveTypeName(typeNames, m.MeetingType), m.MeetingDate, m.Location, m.Host, m.Content, m.Decisions,
            m.Department?.Name ?? string.Empty, m.Section?.Name,
            m.Project?.CustomerName, m.Project?.ProjectCode, m.Project?.ProjectNumber,
            m.CreatedBy?.Name ?? string.Empty,
            m.Todos.OrderBy(t => SortRank(t.Status)).ThenBy(t => t.DueDate).Select(t => new MeetingTodoBriefDto(
                t.Id, t.Title, t.AssigneeId, t.Assignee?.Name ?? string.Empty, t.DueDate, t.Status, t.ProgressNote)).ToList(),
            AttachmentsFor(attachmentMap, AttachmentEntityTypes.Meeting, m.Id)))
            .ToList();

        return new MeetingTodoBoardResponse(
            user.Id, user.Name, user.DirectLeaderId, user.DirectLeader?.Name, user.IndirectLeaderId, user.IndirectLeader?.Name,
            ownDtos.Count(t => t.Status == MeetingTodoStatuses.Open),
            ownDtos.Count(t => t.Status == MeetingTodoStatuses.InProgress),
            ownDtos.Count(t => t.Status == MeetingTodoStatuses.Done),
            ownDtos.Count(t => t.Status == MeetingTodoStatuses.Closed),
            ownDtos.Count(t => t.Overdue),
            ownDtos, directDtos, indirectDtos, minuteBriefs);
    }

    /// <summary>
    /// 会议纪要报表视图：复用列表的时间粒度 / 日期区间 / 会议类型 / 部门 / 科室 / 项目 / 待办负责人 / 待办状态 / 关键词筛选，
    /// 动态汇总会议数量、待办状态分布以及按会议类型 / 部门 / 待办负责人的分布。
    /// </summary>
    public async Task<MeetingAnalyticsResponse> GetAnalyticsAsync(MeetingQueryParams q, Actor actor, CancellationToken ct)
    {
        await _db.RequireActiveUserAsync(actor, ct);
        var (start, end, _, _) = NormalizeRange(q.Granularity, q.From, q.To);
        ValidateFilters(q);
        await _meetingTypes.EnsureFilterTypeAsync(q.MeetingType, ct);

        var today = _clock.Today;
        var assigneeFilter = q.AssigneeId;
        var todoStatusFilter = NormalizeTodoStatus(q.TodoStatus);
        var query = ApplyFilters(_db.MeetingMinutes.AsNoTracking(), q, start, end);

        var raw = await query
            .Select(m => new
            {
                m.MeetingType,
                m.DepartmentId,
                DepartmentName = m.Department != null ? m.Department.Name : string.Empty,
                m.ProjectId,
                Todos = m.Todos
                    .Where(t => (!assigneeFilter.HasValue || t.AssigneeId == assigneeFilter.Value)
                        && (todoStatusFilter == null || t.Status == todoStatusFilter))
                    .Select(t => new
                    {
                        t.Status,
                        t.DueDate,
                        t.AssigneeId,
                        AssigneeName = t.Assignee != null ? t.Assignee.Name : string.Empty,
                        AssigneeDepartmentName = t.Assignee != null && t.Assignee.Department != null ? t.Assignee.Department.Name : null,
                        AssigneeSectionName = t.Assignee != null && t.Assignee.Section != null ? t.Assignee.Section.Name : null,
                    })
                    .ToList(),
            })
            .ToListAsync(ct);

        var allTodos = raw.SelectMany(m => m.Todos).ToList();
        var todoSummary = new MeetingTodoAnalyticsDto(
            allTodos.Count,
            allTodos.Count(t => t.Status == MeetingTodoStatuses.Open),
            allTodos.Count(t => t.Status == MeetingTodoStatuses.InProgress),
            allTodos.Count(t => t.Status == MeetingTodoStatuses.Done),
            allTodos.Count(t => t.Status == MeetingTodoStatuses.Closed),
            allTodos.Count(t => t.DueDate.HasValue && t.DueDate.Value < today
                && t.Status is not (MeetingTodoStatuses.Done or MeetingTodoStatuses.Closed)));

        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var typeCodeFilter = string.IsNullOrWhiteSpace(q.MeetingType) ? null : q.MeetingType.Trim().ToLowerInvariant();
        var typeRows = raw
            .GroupBy(m => m.MeetingType)
            .Select(g =>
            {
                var todos = g.SelectMany(m => m.Todos).ToList();
                return new MeetingTypeAnalyticsDto(
                    g.Key,
                    ResolveTypeName(typeNames, g.Key),
                    g.Count(),
                    todos.Count,
                    todos.Count(t => t.Status == MeetingTodoStatuses.Open),
                    todos.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                    todos.Count(t => t.Status == MeetingTodoStatuses.Done),
                    todos.Count(t => t.Status == MeetingTodoStatuses.Closed));
            })
            .ToList();
        if (typeCodeFilter is not null && typeRows.All(t => t.MeetingType != typeCodeFilter) && typeNames.ContainsKey(typeCodeFilter))
        {
            typeRows.Add(new MeetingTypeAnalyticsDto(
                typeCodeFilter, ResolveTypeName(typeNames, typeCodeFilter), 0, 0, 0, 0, 0, 0));
        }
        typeRows = typeRows
            .OrderByDescending(t => t.Count)
            .ThenBy(t => t.MeetingTypeName)
            .ThenBy(t => t.MeetingType)
            .ToList();

        var departmentRows = raw
            .GroupBy(m => new { m.DepartmentId, m.DepartmentName })
            .Select(g =>
            {
                var todos = g.SelectMany(m => m.Todos).ToList();
                return new MeetingDepartmentAnalyticsDto(
                    g.Key.DepartmentId, g.Key.DepartmentName,
                    g.Count(),
                    todos.Count,
                    todos.Count(t => t.Status == MeetingTodoStatuses.Open),
                    todos.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                    todos.Count(t => t.Status == MeetingTodoStatuses.Done),
                    todos.Count(t => t.Status == MeetingTodoStatuses.Closed));
            })
            .OrderByDescending(d => d.MeetingCount)
            .ThenBy(d => d.DepartmentName)
            .ThenBy(d => d.DepartmentId)
            .ToList();

        var assigneeRows = allTodos
            .GroupBy(t => t.AssigneeId)
            .Select(g =>
            {
                var first = g.First();
                return new MeetingAssigneeAnalyticsDto(
                    g.Key, first.AssigneeName, first.AssigneeDepartmentName, first.AssigneeSectionName,
                    g.Count(),
                    g.Count(t => t.Status == MeetingTodoStatuses.Open),
                    g.Count(t => t.Status == MeetingTodoStatuses.InProgress),
                    g.Count(t => t.Status == MeetingTodoStatuses.Done),
                    g.Count(t => t.Status == MeetingTodoStatuses.Closed));
            })
            .ToList();
        string? assigneeName = null;
        if (assigneeFilter.HasValue)
        {
            var selectedUser = await _db.Users.AsNoTracking()
                .Where(u => u.Id == assigneeFilter.Value)
                .Select(u => new
                {
                    u.Id,
                    u.Name,
                    DepartmentName = u.Department != null ? u.Department.Name : null,
                    SectionName = u.Section != null ? u.Section.Name : null,
                })
                .FirstOrDefaultAsync(ct);
            if (selectedUser is not null)
            {
                assigneeName = selectedUser.Name;
                if (assigneeRows.All(a => a.AssigneeId != selectedUser.Id))
                {
                    assigneeRows.Add(new MeetingAssigneeAnalyticsDto(
                        selectedUser.Id, selectedUser.Name, selectedUser.DepartmentName, selectedUser.SectionName,
                        0, 0, 0, 0, 0));
                }
            }
        }
        assigneeRows = assigneeRows
            .OrderByDescending(a => a.TodoTotal)
            .ThenBy(a => a.AssigneeName)
            .ThenBy(a => a.AssigneeId)
            .ToList();

        string? departmentName = null;
        if (q.DepartmentId.HasValue)
        {
            departmentName = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == q.DepartmentId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct);
        }
        string? sectionName = null;
        if (q.SectionId.HasValue)
        {
            sectionName = await _db.Sections.AsNoTracking()
                .Where(s => s.Id == q.SectionId.Value).Select(s => s.Name).FirstOrDefaultAsync(ct);
        }
        string? projectLabel = null;
        if (q.ProjectId.HasValue)
        {
            var project = await _db.Projects.AsNoTracking()
                .Where(p => p.Id == q.ProjectId.Value)
                .Select(p => new { p.CustomerName, p.ProjectCode, p.ProjectNumber })
                .FirstOrDefaultAsync(ct);
            if (project is not null)
            {
                projectLabel = JoinMeetingProjectLabel(project.CustomerName, project.ProjectCode, project.ProjectNumber);
            }
        }
        var meetingTypeName = typeCodeFilter is null ? null : ResolveTypeName(typeNames, typeCodeFilter);
        var projectCount = raw.Where(m => m.ProjectId.HasValue).Select(m => m.ProjectId!.Value).Distinct().Count();

        return new MeetingAnalyticsResponse(
            start, end,
            q.DepartmentId, departmentName,
            q.SectionId, sectionName,
            q.ProjectId, projectLabel,
            q.AssigneeId, assigneeName,
            typeCodeFilter, meetingTypeName,
            todoStatusFilter,
            string.IsNullOrWhiteSpace(q.Keyword) ? null : q.Keyword.Trim(),
            raw.Count,
            typeRows.Count(t => t.Count > 0),
            departmentRows.Count,
            projectCount,
            todoSummary,
            typeRows,
            departmentRows,
            assigneeRows);
    }

    private static string JoinMeetingProjectLabel(string? customer, string? code, string? number) =>
        string.Join(" · ", new[] { customer, code, number }.Where(x => !string.IsNullOrWhiteSpace(x)));

    public async Task<MeetingExportFile> ExportAsync(MeetingQueryParams q, string? format, string? lang, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var normalizedFormat = (format ?? string.Empty).Trim().ToLowerInvariant();
        if (normalizedFormat is not ("xlsx" or "docx"))
        {
            throw AppException.BadRequest("INVALID_EXPORT_FORMAT", "导出格式仅支持 xlsx 或 docx。");
        }
        var (start, end, _, _) = NormalizeRange(q.Granularity, q.From, q.To);
        ValidateFilters(q);
        await _meetingTypes.EnsureFilterTypeAsync(q.MeetingType, ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        var query = ApplyFilters(BaseQuery(), q, start, end);
        var rows = await query.OrderByDescending(m => m.MeetingDate).ThenByDescending(m => m.Id).ToListAsync(ct);
        if (rows.Count > 2000) rows = rows.Take(2000).ToList();
        var assigneeFilter = q.AssigneeId;
        var statusFilter = NormalizeTodoStatus(q.TodoStatus);
        var viewerLevel = await _db.GetRoleLevelAsync(viewer.Role, ct);
        var meetings = rows.Select(m => MapMeeting(m, viewer, viewerLevel, assigneeFilter, statusFilter, null, typeNames))
            .Select(m => m with
            {
                Content = RichTextSanitizer.ToPlainText(m.Content),
                Decisions = RichTextSanitizer.ToPlainText(m.Decisions),
                Todos = m.Todos.Select(t => t with { Description = RichTextSanitizer.ToPlainText(t.Description) }).ToList(),
            })
            .ToList();

        var filterParts = new List<string> { "期间", $"{start:yyyy-MM-dd} 至 {end:yyyy-MM-dd}" };
        if (!string.IsNullOrWhiteSpace(q.MeetingType))
        {
            var typeCode = q.MeetingType.Trim().ToLowerInvariant();
            filterParts.Add($"类型 {typeNames.GetValueOrDefault(typeCode, typeCode)}");
        }
        if (q.DepartmentId.HasValue)
        {
            var name = await _db.Departments.AsNoTracking().Where(d => d.Id == q.DepartmentId).Select(d => d.Name).FirstOrDefaultAsync(ct);
            if (name is not null) filterParts.Add($"部门 {name}");
        }
        if (q.SectionId.HasValue)
        {
            var name = await _db.Sections.AsNoTracking().Where(s => s.Id == q.SectionId).Select(s => s.Name).FirstOrDefaultAsync(ct);
            if (name is not null) filterParts.Add($"科室 {name}");
        }
        if (q.ProjectId.HasValue)
        {
            var p = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.ProjectId, ct);
            if (p is not null) filterParts.Add($"项目 {p.CustomerName} · {p.ProjectCode} · {p.ProjectNumber}");
        }
        if (assigneeFilter.HasValue)
        {
            var name = await _db.Users.AsNoTracking().Where(u => u.Id == assigneeFilter).Select(u => u.Name).FirstOrDefaultAsync(ct);
            if (name is not null) filterParts.Add($"待办负责人 {name}");
        }
        if (statusFilter is not null) filterParts.Add($"待办状态 {statusFilter}");
        if (!string.IsNullOrWhiteSpace(q.Keyword)) filterParts.Add($"关键词 {q.Keyword.Trim()}");
        var filterText = string.Join("；", filterParts);

        var normalizedLang = MeetingExportService.NormalizeLang(lang);
        var content = normalizedFormat == "xlsx"
            ? MeetingExportService.BuildExcel(meetings, start, end, filterText, normalizedLang)
            : MeetingExportService.BuildWord(meetings, start, end, filterText, normalizedLang);
        var stamp = _clock.UtcNow.AddHours(8).ToString("yyyyMMdd-HHmm");
        var fileName = $"beichen-meetings-{stamp}.{normalizedFormat}";
        var contentType = normalizedFormat == "xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        return new MeetingExportFile(content, contentType, fileName);
    }

    // ---------------- internals ----------------

    private IQueryable<MeetingMinute> BaseQuery() =>
        _db.MeetingMinutes.AsNoTracking()
            .Include(m => m.Department).Include(m => m.Section).Include(m => m.Project).Include(m => m.CreatedBy)
            .Include(m => m.Todos).ThenInclude(t => t.Assignee).ThenInclude(u => u!.Department)
            .Include(m => m.Todos).ThenInclude(t => t.Assignee).ThenInclude(u => u!.Section)
            .Include(m => m.Todos).ThenInclude(t => t.Assignee).ThenInclude(u => u!.DirectLeader)
            .Include(m => m.Todos).ThenInclude(t => t.Assignee).ThenInclude(u => u!.IndirectLeader)
            .Include(m => m.Todos).ThenInclude(t => t.Logs).ThenInclude(l => l.CreatedBy)
            .AsSplitQuery()
            .AsQueryable();

    private async Task<List<MeetingTodo>> LoadTodosAsync(System.Linq.Expressions.Expression<Func<MeetingTodo, bool>> predicate, CancellationToken ct) =>
        await _db.MeetingTodos.AsNoTracking()
            .Include(t => t.Meeting).ThenInclude(m => m!.Department)
            .Include(t => t.Meeting).ThenInclude(m => m!.Section)
            .Include(t => t.Meeting).ThenInclude(m => m!.Project)
            .Include(t => t.Assignee).ThenInclude(u => u!.Department)
            .Include(t => t.Assignee).ThenInclude(u => u!.Section)
            .Include(t => t.Assignee).ThenInclude(u => u!.DirectLeader)
            .Include(t => t.Assignee).ThenInclude(u => u!.IndirectLeader)
            .Include(t => t.Logs).ThenInclude(l => l.CreatedBy)
            .AsSplitQuery()
            .Where(predicate)
            .ToListAsync(ct);

    private static IQueryable<MeetingMinute> ApplyFilters(
        IQueryable<MeetingMinute> query, MeetingQueryParams q, DateOnly start, DateOnly end)
    {
        query = query.Where(m => m.MeetingDate >= start && m.MeetingDate <= end);
        if (!string.IsNullOrWhiteSpace(q.MeetingType))
        {
            var type = q.MeetingType.Trim().ToLowerInvariant();
            query = query.Where(m => m.MeetingType == type);
        }
        if (q.DepartmentId.HasValue) query = query.Where(m => m.DepartmentId == q.DepartmentId.Value);
        if (q.SectionId.HasValue) query = query.Where(m => m.SectionId == q.SectionId.Value);
        if (q.ProjectId.HasValue) query = query.Where(m => m.ProjectId == q.ProjectId.Value);
        if (q.AssigneeId.HasValue)
        {
            var aid = q.AssigneeId.Value;
            query = query.Where(m => m.Todos.Any(t => t.AssigneeId == aid));
        }
        var status = NormalizeTodoStatus(q.TodoStatus);
        if (status is not null)
        {
            query = query.Where(m => m.Todos.Any(t => t.Status == status));
        }
        if (!string.IsNullOrWhiteSpace(q.Keyword))
        {
            var term = q.Keyword.Trim();
            if (term.Length > 100) term = term[..100];
            query = query.Where(m =>
                m.Title.Contains(term) ||
                (m.Content != null && m.Content.Contains(term)) ||
                (m.Decisions != null && m.Decisions.Contains(term)) ||
                (m.Location != null && m.Location.Contains(term)) ||
                (m.Attendees != null && m.Attendees.Contains(term)) ||
                (m.Host != null && m.Host.Contains(term)) ||
                (m.Project != null && (m.Project.CustomerName.Contains(term) || m.Project.ProjectCode.Contains(term) || m.Project.ProjectNumber.Contains(term))) ||
                m.Todos.Any(t => t.Title.Contains(term) || (t.Description != null && t.Description.Contains(term))
                    || (t.Assignee != null && (t.Assignee.Name.Contains(term) || t.Assignee.Username.Contains(term)))));
        }
        return query;
    }

    private (DateOnly Start, DateOnly End, string Granularity, int MaxDays) NormalizeRange(string? granularity, DateOnly? from, DateOnly? to)
    {
        var g = string.IsNullOrWhiteSpace(granularity) ? "custom" : granularity.Trim().ToLowerInvariant();
        if (g is not ("day" or "month" or "quarter" or "year" or "custom"))
        {
            throw AppException.BadRequest("INVALID_GRANULARITY", "会议查询粒度只能是 day、month、quarter、year 或 custom。");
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
        if (end.DayNumber - start.DayNumber + 1 > MaxRangeDays)
        {
            throw AppException.BadRequest("DATE_RANGE_TOO_LARGE", "会议纪要查询范围不能超过 3660 天（约 10 年），请缩小日期范围。");
        }
        return (start, end, g, MaxRangeDays);
    }

    private static void ValidateFilters(MeetingQueryParams q)
    {
        if (!string.IsNullOrWhiteSpace(q.TodoStatus) && !MeetingTodoStatuses.IsValid(q.TodoStatus.Trim().ToLowerInvariant()))
        {
            throw AppException.BadRequest("INVALID_TODO_STATUS", "待办状态只能是 open、in_progress、done 或 closed。");
        }
    }

    private static string? NormalizeTodoStatus(string? status) =>
        string.IsNullOrWhiteSpace(status) ? null : status.Trim().ToLowerInvariant();

    private async Task<Section?> ResolveSectionAsync(long departmentId, long? sectionId, CancellationToken ct)
    {
        if (!sectionId.HasValue) return null;
        var section = await _db.Sections.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sectionId.Value, ct)
            ?? throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        if (section.DepartmentId != departmentId)
            throw AppException.BadRequest("SECTION_DEPARTMENT_MISMATCH", "所选科室不属于该部门。");
        return section;
    }

    private async Task<Project?> ResolveProjectAsync(long? projectId, CancellationToken ct)
    {
        if (!projectId.HasValue) return null;
        return await _db.Projects.AsNoTracking().FirstOrDefaultAsync(p => p.Id == projectId.Value, ct)
            ?? throw AppException.BadRequest("PROJECT_NOT_FOUND", "所选项目不存在。");
    }

    private sealed record TodoSpec(string Title, string? Description, IReadOnlyList<User> Assignees, DateOnly? DueDate);

    private async Task<List<TodoSpec>> ValidateTodoRequestsAsync(IReadOnlyList<SaveMeetingTodoRequest>? requests, CancellationToken ct)
    {
        var specs = new List<TodoSpec>();
        if (requests is null || requests.Count == 0) return specs;
        if (requests.Count > 100) throw AppException.BadRequest("VALIDATION_ERROR", "单次最多添加 100 条待办。");
        foreach (var item in requests)
        {
            var title = ServiceSupport.RequireText(item.Title, "待办事项", 200);
            var description = ServiceSupport.OptionalRichText(item.Description, "待办说明", 50000);
            var ids = (item.AssigneeIds ?? Array.Empty<long>()).Distinct().ToList();
            if (ids.Count == 0) throw AppException.BadRequest("TODO_ASSIGNEE_REQUIRED", "请至少选择一名待办负责人。");
            var users = await _db.Users.AsNoTracking().Where(u => ids.Contains(u.Id) && u.Active).ToListAsync(ct);
            if (users.Count != ids.Count) throw AppException.BadRequest("TODO_ASSIGNEE_NOT_FOUND", "待办负责人不存在或已停用。");
            if (item.DueDate.HasValue && item.DueDate.Value == default)
                throw AppException.BadRequest("VALIDATION_ERROR", "截止日期不合法。");
            specs.Add(new TodoSpec(title, description, users, item.DueDate));
        }
        return specs;
    }

    private static void EnsureMeetingEditor(MeetingMinute meeting, User viewer, string viewerLevel)
    {
        if (viewerLevel == Roles.Admin || meeting.CreatedById == viewer.Id) return;
        throw AppException.Forbidden("只有会议创建者或管理员可以修改会议纪要。");
    }

    private static bool IsMeetingManager(MeetingMinute meeting, User viewer, string viewerLevel) =>
        viewerLevel == Roles.Admin || meeting.CreatedById == viewer.Id;

    private static void EnsureTodoEditor(MeetingTodo todo, User viewer, string viewerLevel)
    {
        if (viewerLevel == Roles.Admin || todo.Meeting?.CreatedById == viewer.Id || todo.AssigneeId == viewer.Id) return;
        throw AppException.Forbidden("只有待办负责人、会议创建者或管理员可以维护该待办。");
    }

    private static int SortRank(string status) => status switch
    {
        MeetingTodoStatuses.Open => 0,
        MeetingTodoStatuses.InProgress => 1,
        MeetingTodoStatuses.Done => 2,
        _ => 3,
    };

    private static IEnumerable<MeetingTodoDto> SortTodos(IEnumerable<MeetingTodoDto> todos) =>
        todos.OrderBy(t => SortRank(t.Status)).ThenBy(t => t.DueDate ?? DateOnly.MaxValue).ThenBy(t => t.Id);

    private async Task<MeetingTodoDto> GetTodoDtoAsync(long todoId, User viewer, string viewerLevel, CancellationToken ct)
    {
        var todo = await _db.MeetingTodos.AsNoTracking()
            .Include(t => t.Meeting).ThenInclude(m => m!.Department)
            .Include(t => t.Meeting).ThenInclude(m => m!.Section)
            .Include(t => t.Meeting).ThenInclude(m => m!.Project)
            .Include(t => t.Assignee).ThenInclude(u => u!.Department)
            .Include(t => t.Assignee).ThenInclude(u => u!.Section)
            .Include(t => t.Assignee).ThenInclude(u => u!.DirectLeader)
            .Include(t => t.Assignee).ThenInclude(u => u!.IndirectLeader)
            .Include(t => t.Logs).ThenInclude(l => l.CreatedBy)
            .AsSplitQuery()
            .FirstOrDefaultAsync(t => t.Id == todoId, ct)
            ?? throw AppException.NotFound("MEETING_TODO_NOT_FOUND", "待办不存在。");
        var attachmentMap = await LoadAttachmentMapAsync(new[] { todo.MeetingId }, new[] { todo.Id }, ct);
        var typeNames = await _meetingTypes.GetNameMapAsync(ct);
        return MapTodo(todo, todo.Meeting!, viewer, viewerLevel, true, attachmentMap, typeNames);
    }

    private async Task<Dictionary<(string EntityType, long EntityId), List<AttachmentDto>>> LoadAttachmentMapAsync(
        IEnumerable<long> meetingIds, IEnumerable<long> todoIds, CancellationToken ct)
    {
        var map = new Dictionary<(string EntityType, long EntityId), List<AttachmentDto>>();
        var meetingIdList = meetingIds.Distinct().ToList();
        var todoIdList = todoIds.Distinct().ToList();
        if (meetingIdList.Count > 0)
        {
            var meetings = await _attachments.LoadForEntitiesAsync(AttachmentEntityTypes.Meeting, meetingIdList, ct);
            foreach (var (id, list) in meetings) map[(AttachmentEntityTypes.Meeting, id)] = list;
        }
        if (todoIdList.Count > 0)
        {
            var todos = await _attachments.LoadForEntitiesAsync(AttachmentEntityTypes.MeetingTodo, todoIdList, ct);
            foreach (var (id, list) in todos) map[(AttachmentEntityTypes.MeetingTodo, id)] = list;
        }
        return map;
    }

    private static IReadOnlyList<AttachmentDto> AttachmentsFor(
        Dictionary<(string EntityType, long EntityId), List<AttachmentDto>> map, string entityType, long entityId) =>
        map.TryGetValue((entityType, entityId), out var list) ? list : Array.Empty<AttachmentDto>();

    private static string ResolveTypeName(IReadOnlyDictionary<string, string>? typeNames, string code) =>
        typeNames is not null && typeNames.TryGetValue(code, out var name) && !string.IsNullOrWhiteSpace(name)
            ? name
            : code;

    private MeetingMinuteDto MapMeeting(MeetingMinute m, User viewer, string viewerLevel, long? assigneeFilter, string? statusFilter,
        Dictionary<(string EntityType, long EntityId), List<AttachmentDto>>? attachmentMap = null,
        IReadOnlyDictionary<string, string>? typeNames = null)
    {
        var todos = m.Todos.AsEnumerable();
        if (assigneeFilter.HasValue) todos = todos.Where(t => t.AssigneeId == assigneeFilter.Value);
        if (statusFilter is not null) todos = todos.Where(t => t.Status == statusFilter);
        var mappedTodos = SortTodos(todos.Select(t => MapTodo(t, m, viewer, viewerLevel, true, attachmentMap, typeNames))).ToList();
        return new MeetingMinuteDto(
            m.Id, m.Title, m.MeetingType, ResolveTypeName(typeNames, m.MeetingType),
            m.DepartmentId, m.Department?.Name ?? string.Empty,
            m.SectionId, m.Section?.Name, m.ProjectId, m.Project?.CustomerName, m.Project?.ProjectCode, m.Project?.ProjectNumber,
            m.MeetingDate, m.Location, m.Host, m.Attendees, m.Content, m.Decisions,
            m.CreatedById, m.CreatedBy?.Name ?? string.Empty, m.CreatedAt.AsUtc(), m.UpdatedAt.AsUtc(),
            viewerLevel == Roles.Admin || m.CreatedById == viewer.Id,
            mappedTodos,
            attachmentMap is null
                ? Array.Empty<AttachmentDto>()
                : AttachmentsFor(attachmentMap, AttachmentEntityTypes.Meeting, m.Id));
    }

    private MeetingTodoDto MapTodo(MeetingTodo t, MeetingMinute m, User viewer, string viewerLevel, bool includeLogs,
        Dictionary<(string EntityType, long EntityId), List<AttachmentDto>>? attachmentMap = null,
        IReadOnlyDictionary<string, string>? typeNames = null)
    {
        var isAssignee = t.AssigneeId == viewer.Id;
        var isManager = viewerLevel == Roles.Admin || m.CreatedById == viewer.Id;
        var closed = t.Status == MeetingTodoStatuses.Closed;
        var canEdit = !closed && (isAssignee || isManager);
        var due = t.DueDate;
        var today = _clock.Today;
        var overdue = due.HasValue && due.Value < today
            && t.Status is not (MeetingTodoStatuses.Done or MeetingTodoStatuses.Closed);
        var logs = includeLogs
            ? t.Logs.OrderBy(l => l.CreatedAt).ThenBy(l => l.Id).Select(l => new MeetingTodoLogDto(
                l.Id, l.FromStatus, l.ToStatus, l.Note, l.CreatedById, l.CreatedBy?.Name ?? string.Empty, l.CreatedAt.AsUtc())).ToList()
            : null;
        return new MeetingTodoDto(
            t.Id, t.MeetingId, m.Title, m.MeetingDate, m.MeetingType, ResolveTypeName(typeNames, m.MeetingType),
            t.DepartmentId, m.Department?.Name, t.SectionId, m.Section?.Name,
            m.ProjectId, m.Project?.CustomerName, m.Project?.ProjectCode, m.Project?.ProjectNumber,
            t.Title, t.Description,
            t.AssigneeId, t.Assignee?.Name ?? string.Empty,
            t.Assignee?.Department?.Name, t.Assignee?.Section?.Name,
            t.Assignee?.DirectLeader?.Name, t.Assignee?.IndirectLeader?.Name,
            t.DueDate, t.Status, t.ProgressNote, t.ClosedAt?.AsUtc(), overdue,
            t.CreatedAt.AsUtc(), t.UpdatedAt.AsUtc(),
            canEdit, canEdit, !closed && isManager,
            logs,
            attachmentMap is null
                ? Array.Empty<AttachmentDto>()
                : AttachmentsFor(attachmentMap, AttachmentEntityTypes.MeetingTodo, t.Id));
    }

    private static DateOnly QuarterStart(DateOnly date)
    {
        var month = ((date.Month - 1) / 3) * 3 + 1;
        return new DateOnly(date.Year, month, 1);
    }
}
