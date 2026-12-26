using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public sealed class WorkLogService
{
    private const decimal MinHours = 0.25m;
    private const decimal MaxDailyHours = 24m;

    private readonly AppDbContext _db;
    private readonly IClock _clock;
    private readonly BoardService _board;

    public WorkLogService(AppDbContext db, IClock clock, BoardService board)
    {
        _db = db;
        _clock = clock;
        _board = board;
    }

    public async Task<PagedResult<WorkLogDto>> ListAsync(WorkLogQueryParams q, CancellationToken ct)
    {
        if (q.From.HasValue && q.To.HasValue && q.From.Value > q.To.Value)
        {
            throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        }

        var page = Math.Max(1, q.Page);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);

        var query = _db.WorkLogs.AsNoTracking()
            .Include(w => w.Task).ThenInclude(t => t!.Project)
            .Include(w => w.User)
            .Include(w => w.Department)
            .Include(w => w.Section)
            .AsQueryable();
        if (q.UserId.HasValue) query = query.Where(w => w.UserId == q.UserId.Value);
        if (q.TaskId.HasValue) query = query.Where(w => w.TaskId == q.TaskId.Value);
        if (q.DepartmentId.HasValue) query = query.Where(w => w.DepartmentId == q.DepartmentId.Value);
        if (q.SectionId.HasValue) query = query.Where(w => w.SectionId == q.SectionId.Value);
        if (q.ProjectId.HasValue) query = query.Where(w => w.Task != null && w.Task.ProjectId == q.ProjectId.Value);
        if (q.From.HasValue) query = query.Where(w => w.LogDate >= q.From.Value);
        if (q.To.HasValue) query = query.Where(w => w.LogDate <= q.To.Value);
        if (q.HoursMin.HasValue || q.HoursMax.HasValue)
        {
            var min = q.HoursMin ?? 0m;
            var max = q.HoursMax ?? 24m;
            if (min < 0 || max < 0 || min > 24 || max > 24)
                throw AppException.BadRequest("VALIDATION_ERROR", "工时筛选范围需在 0 到 24 小时之间。");
            if (min > max) throw AppException.BadRequest("INVALID_HOURS_RANGE", "最小工时不能大于最大工时。");
            if (q.HoursMin.HasValue) query = query.Where(w => w.Hours >= min);
            if (q.HoursMax.HasValue) query = query.Where(w => w.Hours <= max);
        }
        if (!string.IsNullOrWhiteSpace(q.UserKeyword))
        {
            var term = q.UserKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(w => w.User != null && (w.User.Name.Contains(term) || w.User.Username.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(q.DepartmentKeyword))
        {
            var term = q.DepartmentKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(w => w.Department != null && w.Department.Name.Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(q.Keyword))
        {
            var term = q.Keyword.Trim();
            if (term.Length > 100) term = term[..100];
            query = query.Where(w =>
                (w.Task != null && w.Task.Title.Contains(term)) ||
                (w.Note != null && w.Note.Contains(term)) ||
                (w.User != null && (w.User.Name.Contains(term) || w.User.Username.Contains(term))) ||
                (w.Department != null && w.Department.Name.Contains(term)) ||
                (w.Section != null && w.Section.Name.Contains(term)) ||
                (w.Task != null && w.Task.Project != null && (w.Task.Project.CustomerName.Contains(term) || w.Task.Project.ProjectCode.Contains(term) || w.Task.Project.ProjectNumber.Contains(term))));
        }

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(w => w.LogDate)
            .ThenByDescending(w => w.CreatedAt)
            .ThenByDescending(w => w.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return new PagedResult<WorkLogDto>(rows.Select(Map).ToList(), page, pageSize, total);
    }

    public async Task<WorkLogDto> CreateAsync(CreateWorkLogRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        ValidateDate(req.LogDate);
        var hours = ServiceSupport.RequireHours(req.Hours, MinHours, MaxDailyHours, "工时");
        var note = ServiceSupport.OptionalText(req.Note, "备注", 500);

        var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == req.TaskId, ct)
            ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");
        if (task.AssigneeId != user.Id)
        {
            throw AppException.Forbidden("只能为自己负责的任务填报工时。");
        }

        var existingDaily = await _db.WorkLogs.AsNoTracking()
            .Where(w => w.UserId == user.Id && w.LogDate == req.LogDate)
            .SumAsync(w => (decimal?)w.Hours, ct) ?? 0m;
        if (existingDaily + hours > MaxDailyHours)
        {
            throw AppException.BadRequest("DAILY_HOURS_EXCEEDED",
                $"该日已填报 {existingDaily:0.##} 小时，加上本次将超过 24 小时上限。");
        }

        var now = _clock.UtcNow;
        var log = new WorkLog
        {
            UserId = user.Id,
            TaskId = task.Id,
            DepartmentId = user.DepartmentId,
            SectionId = user.SectionId,
            LogDate = req.LogDate,
            Hours = hours,
            Note = note,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.WorkLogs.Add(log);
        await _db.SaveChangesAsync(ct); // AFTER INSERT 触发器负责回写 tasks.actual_hours

        await _board.RefreshUsersAsync(new[] { user.Id }, _clock.Today, ct);
        return await GetDtoAsync(log.Id, ct);
    }

    public async Task<WorkLogDto> UpdateAsync(long id, UpdateWorkLogRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var log = await _db.WorkLogs.FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw AppException.NotFound("WORK_LOG_NOT_FOUND", "工时记录不存在。");
        EnsureCanModify(log, user, await _db.GetRoleLevelAsync(user.Role, ct));

        ValidateDate(req.LogDate);
        var hours = ServiceSupport.RequireHours(req.Hours, MinHours, MaxDailyHours, "工时");
        var note = ServiceSupport.OptionalText(req.Note, "备注", 500);

        var otherDaily = await _db.WorkLogs.AsNoTracking()
            .Where(w => w.UserId == log.UserId && w.LogDate == req.LogDate && w.Id != log.Id)
            .SumAsync(w => (decimal?)w.Hours, ct) ?? 0m;
        if (otherDaily + hours > MaxDailyHours)
        {
            throw AppException.BadRequest("DAILY_HOURS_EXCEEDED",
                $"该日其他记录已填报 {otherDaily:0.##} 小时，加上本次将超过 24 小时上限。");
        }

        log.LogDate = req.LogDate;
        log.Hours = hours;
        log.Note = note;
        log.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct); // AFTER UPDATE 触发器重算 tasks.actual_hours

        await _board.RefreshUsersAsync(new[] { log.UserId }, _clock.Today, ct);
        return await GetDtoAsync(log.Id, ct);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var log = await _db.WorkLogs.FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw AppException.NotFound("WORK_LOG_NOT_FOUND", "工时记录不存在。");
        EnsureCanModify(log, user, await _db.GetRoleLevelAsync(user.Role, ct));

        var ownerId = log.UserId;
        _db.WorkLogs.Remove(log);
        await _db.SaveChangesAsync(ct); // AFTER DELETE 触发器重算 tasks.actual_hours

        await _board.RefreshUsersAsync(new[] { ownerId }, _clock.Today, ct);
    }

    private void ValidateDate(DateOnly logDate)
    {
        if (logDate == default) throw AppException.BadRequest("VALIDATION_ERROR", "请选择工时日期。");
        if (logDate > _clock.Today)
        {
            throw AppException.BadRequest("FUTURE_LOG_DATE", "不能填报未来日期的工时。");
        }
    }

    private static void EnsureCanModify(WorkLog log, User actor, string level)
    {
        if (level == Roles.Admin || log.UserId == actor.Id) return;
        throw AppException.Forbidden("只能修改或删除自己的工时记录。");
    }

    private async Task<WorkLogDto> GetDtoAsync(long id, CancellationToken ct)
    {
        var log = await _db.WorkLogs.AsNoTracking()
            .Include(w => w.Task).ThenInclude(t => t!.Project)
            .Include(w => w.User)
            .Include(w => w.Department)
            .Include(w => w.Section)
            .FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw AppException.NotFound("WORK_LOG_NOT_FOUND", "工时记录不存在。");
        return Map(log);
    }

    private static WorkLogDto Map(WorkLog w) => new(
        w.Id, w.TaskId, w.Task?.Title ?? string.Empty, w.UserId, w.User?.Name ?? string.Empty,
        w.DepartmentId, w.Department?.Name, w.SectionId, w.Section?.Name,
        w.Task?.ProjectId, w.Task?.Project?.CustomerName, w.Task?.Project?.ProjectCode, w.Task?.Project?.ProjectNumber,
        w.LogDate, w.Hours, w.Note, w.CreatedAt.AsUtc(), w.UpdatedAt.AsUtc());
}
