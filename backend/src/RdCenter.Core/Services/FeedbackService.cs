using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 意见反馈：所有登录用户可提交、查看列表 / 报表 / 导出；提交人或管理员可在未解决前编辑；
/// 仅管理员（admin 权限级别）可调整状态（标记已解决）、删除、批量状态与批量删除。
/// </summary>
public sealed class FeedbackService
{
    private const int MaxContentLength = 50000;

    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public FeedbackService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<PagedResult<FeedbackDto>> ListAsync(FeedbackQueryParams q, Actor actor, CancellationToken ct)
    {
        var (user, isAdmin, filter) = await PrepareAsync(q, actor, ct);
        var page = Math.Max(1, q.Page);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);
        var query = ApplyFilters(BaseQuery(), filter);
        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(f => f.CreatedAt).ThenByDescending(f => f.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);
        return new PagedResult<FeedbackDto>(
            rows.Select(f => ToDto(f, user.Id, isAdmin)).ToList(), page, pageSize, total);
    }

    public async Task<FeedbackDto> GetAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        return await GetInternalAsync(id, user.Id, isAdmin, ct);
    }

    /// <summary>返回当前筛选条件下的全部反馈 ID，用于列表「全选筛选结果 / 反选」。</summary>
    public async Task<IReadOnlyList<long>> SearchIdsAsync(FeedbackQueryParams q, Actor actor, CancellationToken ct)
    {
        var (_, _, filter) = await PrepareAsync(q, actor, ct);
        return await ApplyFilters(_db.Feedbacks.AsNoTracking(), filter)
            .OrderByDescending(f => f.CreatedAt).ThenByDescending(f => f.Id)
            .Select(f => f.Id)
            .ToListAsync(ct);
    }

    public async Task<FeedbackDto> CreateAsync(SaveFeedbackRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var title = ValidateTitle(req.Title);
        var content = ValidateContent(req.Content);
        var category = ValidateCategoryForSave(req.Category, allowDefault: true);
        var now = _clock.UtcNow;
        var entity = new Feedback
        {
            Title = title,
            Content = content,
            Category = category,
            Status = FeedbackStatuses.Pending,
            SubmitterId = user.Id,
            DepartmentId = user.DepartmentId,
            SectionId = user.SectionId,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.Feedbacks.Add(entity);
        await _db.SaveChangesAsync(ct);
        return await GetInternalAsync(entity.Id, user.Id, false, ct);
    }

    public async Task<FeedbackDto> UpdateAsync(long id, SaveFeedbackRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var entity = await _db.Feedbacks.FirstOrDefaultAsync(f => f.Id == id, ct)
            ?? throw AppException.NotFound("FEEDBACK_NOT_FOUND", "反馈不存在。");
        if (!isAdmin && entity.SubmitterId != user.Id)
        {
            throw AppException.Forbidden("只有反馈提交人或管理员可以编辑该反馈。");
        }
        if (entity.Status == FeedbackStatuses.Resolved)
        {
            throw AppException.Conflict("FEEDBACK_RESOLVED", "已解决的反馈不能再编辑，如需修改请先调整状态为处理中。");
        }
        var title = ValidateTitle(req.Title);
        var content = ValidateContent(req.Content);
        entity.Title = title;
        entity.Content = content;
        entity.Category = ValidateCategoryForSave(req.Category, allowDefault: false, fallback: entity.Category);
        entity.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return await GetInternalAsync(entity.Id, user.Id, isAdmin, ct);
    }

    public async Task<FeedbackDto> UpdateStatusAsync(long id, UpdateFeedbackStatusRequest req, Actor actor, CancellationToken ct)
    {
        var (user, isAdmin) = await RequireAdminAsync(actor, ct);
        var entity = await _db.Feedbacks.FirstOrDefaultAsync(f => f.Id == id, ct)
            ?? throw AppException.NotFound("FEEDBACK_NOT_FOUND", "反馈不存在。");
        var status = ValidateStatusForSave(req.Status);
        var hasNote = req.HandlerNote is not null;
        var note = hasNote ? ServiceSupport.OptionalText(req.HandlerNote, "处理说明", 1000) : null;
        var now = _clock.UtcNow;
        ApplyStatus(entity, status, req.HandlerNote is null ? null : note, hasNote, user.Id, now);
        await _db.SaveChangesAsync(ct);
        return await GetInternalAsync(entity.Id, user.Id, isAdmin, ct);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.Feedbacks.FirstOrDefaultAsync(f => f.Id == id, ct)
            ?? throw AppException.NotFound("FEEDBACK_NOT_FOUND", "反馈不存在。");
        _db.Feedbacks.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<BatchUpdateResponse> BatchStatusAsync(FeedbackBatchStatusRequest req, Actor actor, CancellationToken ct)
    {
        var (user, _) = await RequireAdminAsync(actor, ct);
        var status = ValidateStatusForSave(req.Status);
        var hasNote = req.HandlerNote is not null;
        var note = hasNote ? ServiceSupport.OptionalText(req.HandlerNote, "处理说明", 1000) : null;
        var ids = (req.Ids ?? Array.Empty<long>()).Where(v => v > 0).Distinct().ToList();
        if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要批量处理的反馈。");
        var targets = await _db.Feedbacks.Where(f => ids.Contains(f.Id)).OrderBy(f => f.Id).ToListAsync(ct);
        if (targets.Count != ids.Count) throw AppException.NotFound("FEEDBACK_NOT_FOUND", "部分所选反馈不存在。");
        var now = _clock.UtcNow;
        foreach (var entity in targets)
        {
            ApplyStatus(entity, status, hasNote ? note : null, hasNote, user.Id, now);
        }
        await _db.SaveChangesAsync(ct);
        return new BatchUpdateResponse(targets.Count);
    }

    public async Task<BatchUpdateResponse> BatchDeleteAsync(FeedbackBatchDeleteRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var ids = (req.Ids ?? Array.Empty<long>()).Where(v => v > 0).Distinct().ToList();
        if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要删除的反馈。");
        var targets = await _db.Feedbacks.Where(f => ids.Contains(f.Id)).ToListAsync(ct);
        if (targets.Count != ids.Count) throw AppException.NotFound("FEEDBACK_NOT_FOUND", "部分所选反馈不存在。");
        _db.Feedbacks.RemoveRange(targets);
        await _db.SaveChangesAsync(ct);
        return new BatchUpdateResponse(targets.Count);
    }

    public async Task<FeedbackAnalyticsResponse> GetAnalyticsAsync(FeedbackQueryParams q, Actor actor, CancellationToken ct)
    {
        var (_, _, filter) = await PrepareAsync(q, actor, ct);
        var today = _clock.Today;
        var query = ApplyFilters(_db.Feedbacks.AsNoTracking(), filter);

        var summary = await query
            .GroupBy(_ => 1)
            .Select(g => new FeedbackSummaryAnalyticsDto(
                g.Count(),
                g.Count(f => f.Status == FeedbackStatuses.Pending),
                g.Count(f => f.Status == FeedbackStatuses.InProgress),
                g.Count(f => f.Status == FeedbackStatuses.Resolved),
                0))
            .FirstOrDefaultAsync(ct) ?? new FeedbackSummaryAnalyticsDto(0, 0, 0, 0, 0);
        summary = summary with
        {
            ResolvedRate = summary.Total == 0 ? 0 : Math.Round(summary.Resolved * 100.0 / summary.Total, 1),
        };

        var categoryGroups = await query
            .GroupBy(f => f.Category)
            .Select(g => new
            {
                Category = g.Key,
                Total = g.Count(),
                Pending = g.Count(f => f.Status == FeedbackStatuses.Pending),
                InProgress = g.Count(f => f.Status == FeedbackStatuses.InProgress),
                Resolved = g.Count(f => f.Status == FeedbackStatuses.Resolved),
            })
            .ToListAsync(ct);
        var categoryMap = categoryGroups.ToDictionary(x => x.Category);
        var categories = FeedbackCategories.All.Select(c =>
        {
            categoryMap.TryGetValue(c, out var g);
            return new FeedbackCategoryAnalyticsDto(
                c, FeedbackCategories.Label(c), g?.Total ?? 0, g?.Pending ?? 0, g?.InProgress ?? 0, g?.Resolved ?? 0);
        }).ToList();

        var deptGroups = await query
            .GroupBy(f => f.DepartmentId)
            .Select(g => new
            {
                DepartmentId = g.Key,
                Total = g.Count(),
                Pending = g.Count(f => f.Status == FeedbackStatuses.Pending),
                InProgress = g.Count(f => f.Status == FeedbackStatuses.InProgress),
                Resolved = g.Count(f => f.Status == FeedbackStatuses.Resolved),
            })
            .ToListAsync(ct);
        var deptIds = deptGroups.Select(x => x.DepartmentId).ToList();
        if (filter.DepartmentId.HasValue && !deptIds.Contains(filter.DepartmentId.Value)) deptIds.Add(filter.DepartmentId.Value);
        var departments = await _db.Departments.AsNoTracking()
            .Where(d => deptIds.Contains(d.Id))
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Name })
            .ToListAsync(ct);
        var deptMap = deptGroups.ToDictionary(x => x.DepartmentId);
        var departmentRows = departments.Select(d =>
        {
            deptMap.TryGetValue(d.Id, out var g);
            return new FeedbackDepartmentAnalyticsDto(
                d.Id, d.Name, g?.Total ?? 0, g?.Pending ?? 0, g?.InProgress ?? 0, g?.Resolved ?? 0);
        }).OrderByDescending(r => r.Total).ThenBy(r => r.DepartmentId).ToList();

        var submitterGroups = await query
            .GroupBy(f => f.SubmitterId)
            .Select(g => new
            {
                UserId = g.Key,
                Total = g.Count(),
                Pending = g.Count(f => f.Status == FeedbackStatuses.Pending),
                InProgress = g.Count(f => f.Status == FeedbackStatuses.InProgress),
                Resolved = g.Count(f => f.Status == FeedbackStatuses.Resolved),
            })
            .ToListAsync(ct);
        var submitterIds = submitterGroups.Select(x => x.UserId).ToList();
        if (filter.SubmitterId.HasValue && !submitterIds.Contains(filter.SubmitterId.Value)) submitterIds.Add(filter.SubmitterId.Value);
        var submitters = await _db.Users.AsNoTracking()
            .Where(u => submitterIds.Contains(u.Id))
            .Select(u => new
            {
                u.Id,
                u.Name,
                DepartmentName = u.Department != null ? u.Department.Name : null,
                SectionName = u.Section != null ? u.Section.Name : null,
            })
            .ToListAsync(ct);
        var submitterMap = submitterGroups.ToDictionary(x => x.UserId);
        var submitterRows = submitters.Select(u =>
        {
            submitterMap.TryGetValue(u.Id, out var g);
            return new FeedbackSubmitterAnalyticsDto(
                u.Id, u.Name, u.DepartmentName, u.SectionName,
                g?.Total ?? 0, g?.Pending ?? 0, g?.InProgress ?? 0, g?.Resolved ?? 0);
        }).OrderByDescending(r => r.Total).ThenBy(r => r.UserName, StringComparer.Ordinal).ThenBy(r => r.UserId).ToList();

        string? submitterName = null;
        if (filter.SubmitterId.HasValue)
        {
            submitterName = await _db.Users.AsNoTracking()
                .Where(u => u.Id == filter.SubmitterId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct);
        }
        string? departmentName = null;
        if (filter.DepartmentId.HasValue)
        {
            departmentName = await _db.Departments.AsNoTracking()
                .Where(d => d.Id == filter.DepartmentId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct);
        }
        string? sectionName = null;
        if (filter.SectionId.HasValue)
        {
            sectionName = await _db.Sections.AsNoTracking()
                .Where(s => s.Id == filter.SectionId.Value).Select(s => s.Name).FirstOrDefaultAsync(ct);
        }

        return new FeedbackAnalyticsResponse(
            today,
            filter.Keyword, filter.Category, filter.Status,
            filter.SubmitterId, submitterName,
            filter.DepartmentId, departmentName,
            filter.SectionId, sectionName,
            filter.SubmitterKeyword, filter.DepartmentKeyword,
            filter.From, filter.To,
            summary, categories, departmentRows, submitterRows);
    }

    public async Task<ExportFile> ExportAsync(FeedbackQueryParams q, string? format, string? lang, Actor actor, FeedbackExportService exporter, CancellationToken ct)
    {
        var normalizedFormat = (format ?? string.Empty).Trim().ToLowerInvariant();
        if (normalizedFormat is not ("xlsx" or "pdf"))
        {
            throw AppException.BadRequest("INVALID_EXPORT_FORMAT", "导出格式仅支持 xlsx 或 pdf。");
        }
        var (user, isAdmin, filter) = await PrepareAsync(q, actor, ct);
        var analytics = await GetAnalyticsAsync(q, actor, ct);
        var rows = await ApplyFilters(BaseQuery(), filter)
            .OrderByDescending(f => f.CreatedAt).ThenByDescending(f => f.Id)
            .ToListAsync(ct);
        var items = rows.Select(f => ToDto(f, user.Id, isAdmin)).ToList();
        var normalizedLang = ReportExportService.NormalizeLang(lang);
        return normalizedFormat == "xlsx"
            ? exporter.ExportExcel(items, analytics, normalizedLang)
            : exporter.ExportPdf(items, analytics, normalizedLang);
    }

    // ---------------- internals ----------------

    private IQueryable<Feedback> BaseQuery() => _db.Feedbacks.AsNoTracking()
        .Include(f => f.Submitter)
        .Include(f => f.Department)
        .Include(f => f.Section)
        .Include(f => f.ResolvedBy);

    private async Task<FeedbackDto> GetInternalAsync(long id, long viewerId, bool isAdmin, CancellationToken ct)
    {
        var entity = await BaseQuery().FirstOrDefaultAsync(f => f.Id == id, ct)
            ?? throw AppException.NotFound("FEEDBACK_NOT_FOUND", "反馈不存在。");
        return ToDto(entity, viewerId, isAdmin);
    }

    private static FeedbackDto ToDto(Feedback f, long viewerId, bool isAdmin)
    {
        var canEdit = f.Status != FeedbackStatuses.Resolved && (isAdmin || f.SubmitterId == viewerId);
        return new FeedbackDto(
            f.Id,
            f.Title,
            f.Content,
            f.Category,
            FeedbackCategories.Label(f.Category),
            f.Status,
            FeedbackStatuses.Label(f.Status),
            f.SubmitterId,
            f.Submitter?.Name ?? string.Empty,
            f.Submitter?.Username ?? string.Empty,
            f.DepartmentId,
            f.Department?.Name ?? string.Empty,
            f.SectionId,
            f.Section?.Name,
            DateTime.SpecifyKind(f.CreatedAt, DateTimeKind.Utc),
            DateTime.SpecifyKind(f.UpdatedAt, DateTimeKind.Utc),
            f.ResolvedAt.HasValue ? DateTime.SpecifyKind(f.ResolvedAt.Value, DateTimeKind.Utc) : null,
            f.ResolvedById,
            f.ResolvedBy?.Name,
            f.HandlerNote,
            canEdit,
            isAdmin);
    }

    private static void ApplyStatus(Feedback entity, string status, string? note, bool setNote, long actorId, DateTime now)
    {
        entity.Status = status;
        if (status == FeedbackStatuses.Resolved)
        {
            entity.ResolvedAt ??= now;
            entity.ResolvedById ??= actorId;
        }
        else
        {
            entity.ResolvedAt = null;
            entity.ResolvedById = null;
        }
        if (setNote) entity.HandlerNote = note;
        entity.UpdatedAt = now;
    }

    private async Task<(User User, bool IsAdmin, NormalizedFeedbackFilter Filter)> PrepareAsync(
        FeedbackQueryParams q, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var filter = await NormalizeFilterAsync(q, ct);
        return (user, isAdmin, filter);
    }

    private async Task<NormalizedFeedbackFilter> NormalizeFilterAsync(FeedbackQueryParams q, CancellationToken ct)
    {
        var keyword = string.IsNullOrWhiteSpace(q.Keyword) ? null : q.Keyword.Trim();
        if (keyword is { Length: > 100 }) keyword = keyword[..100];
        var submitterKeyword = string.IsNullOrWhiteSpace(q.SubmitterKeyword) ? null : q.SubmitterKeyword.Trim();
        if (submitterKeyword is { Length: > 64 }) submitterKeyword = submitterKeyword[..64];
        var departmentKeyword = string.IsNullOrWhiteSpace(q.DepartmentKeyword) ? null : q.DepartmentKeyword.Trim();
        if (departmentKeyword is { Length: > 64 }) departmentKeyword = departmentKeyword[..64];

        var category = NormalizeCategoryFilter(q.Category);
        var status = NormalizeStatusFilter(q.Status);

        if (q.SubmitterId.HasValue && !await _db.Users.AnyAsync(u => u.Id == q.SubmitterId.Value, ct))
        {
            throw AppException.BadRequest("USER_NOT_FOUND", "所选提交人不存在。");
        }
        if (q.DepartmentId.HasValue && !await _db.Departments.AnyAsync(d => d.Id == q.DepartmentId.Value, ct))
        {
            throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        }
        if (q.SectionId.HasValue && !await _db.Sections.AnyAsync(s => s.Id == q.SectionId.Value, ct))
        {
            throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        }
        if (q.From.HasValue && q.To.HasValue && q.From.Value > q.To.Value)
        {
            throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        }
        return new NormalizedFeedbackFilter(
            keyword, category, status, q.SubmitterId, q.DepartmentId, q.SectionId,
            submitterKeyword, departmentKeyword, q.From, q.To);
    }

    private IQueryable<Feedback> ApplyFilters(IQueryable<Feedback> query, NormalizedFeedbackFilter f)
    {
        if (f.Category is not null) query = query.Where(x => x.Category == f.Category);
        if (f.Status is not null) query = query.Where(x => x.Status == f.Status);
        if (f.SubmitterId.HasValue) query = query.Where(x => x.SubmitterId == f.SubmitterId.Value);
        if (f.DepartmentId.HasValue) query = query.Where(x => x.DepartmentId == f.DepartmentId.Value);
        if (f.SectionId.HasValue) query = query.Where(x => x.SectionId == f.SectionId.Value);
        if (f.SubmitterKeyword is not null)
        {
            var term = f.SubmitterKeyword;
            query = query.Where(x => x.Submitter != null && (x.Submitter.Name.Contains(term) || x.Submitter.Username.Contains(term)));
        }
        if (f.DepartmentKeyword is not null)
        {
            var term = f.DepartmentKeyword;
            query = query.Where(x => x.Department != null && x.Department.Name.Contains(term));
        }
        if (f.Keyword is not null)
        {
            var term = f.Keyword;
            query = query.Where(x =>
                x.Title.Contains(term) ||
                x.Content.Contains(term) ||
                (x.Submitter != null && (x.Submitter.Name.Contains(term) || x.Submitter.Username.Contains(term))) ||
                (x.Department != null && x.Department.Name.Contains(term)) ||
                (x.Section != null && x.Section.Name.Contains(term)));
        }
        if (f.From.HasValue)
        {
            var start = _clock.ToUtc(f.From.Value, TimeOnly.MinValue);
            query = query.Where(x => x.CreatedAt >= start);
        }
        if (f.To.HasValue)
        {
            var endExclusive = _clock.ToUtc(f.To.Value.AddDays(1), TimeOnly.MinValue);
            query = query.Where(x => x.CreatedAt < endExclusive);
        }
        return query;
    }

    private async Task<(User User, bool IsAdmin)> RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        if (!isAdmin) throw AppException.Forbidden("仅管理员可以处理或删除意见反馈。");
        return (user, isAdmin);
    }

    private static string ValidateTitle(string? value) => ServiceSupport.RequireText(value, "反馈标题", 200);

    private static string ValidateContent(string? value)
    {
        var content = ServiceSupport.OptionalRichText(value, "反馈内容", MaxContentLength);
        if (content is null) throw AppException.BadRequest("VALIDATION_ERROR", "反馈内容不能为空。");
        return content;
    }

    private static string ValidateCategoryForSave(string? value, bool allowDefault, string? fallback = null)
    {
        var category = (value ?? string.Empty).Trim().ToLowerInvariant();
        if (category.Length == 0)
        {
            if (allowDefault) return FeedbackCategories.Other;
            return fallback ?? FeedbackCategories.Other;
        }
        if (!FeedbackCategories.IsValid(category))
        {
            throw AppException.BadRequest("INVALID_FEEDBACK_CATEGORY", "反馈类型只能是 issue、suggestion 或 other。");
        }
        return category;
    }

    private static string ValidateStatusForSave(string? value)
    {
        var status = (value ?? string.Empty).Trim().ToLowerInvariant();
        if (!FeedbackStatuses.IsValid(status))
        {
            throw AppException.BadRequest("INVALID_FEEDBACK_STATUS", "反馈状态只能是 pending、in_progress 或 resolved。");
        }
        return status;
    }

    private static string? NormalizeCategoryFilter(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Equals("all", StringComparison.OrdinalIgnoreCase)) return null;
        var category = value.Trim().ToLowerInvariant();
        if (!FeedbackCategories.IsValid(category))
        {
            throw AppException.BadRequest("INVALID_FEEDBACK_CATEGORY", "反馈类型只能是 issue、suggestion 或 other。");
        }
        return category;
    }

    private static string? NormalizeStatusFilter(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Equals("all", StringComparison.OrdinalIgnoreCase)) return null;
        var status = value.Trim().ToLowerInvariant();
        if (!FeedbackStatuses.IsValid(status))
        {
            throw AppException.BadRequest("INVALID_FEEDBACK_STATUS", "反馈状态只能是 pending、in_progress 或 resolved。");
        }
        return status;
    }

    private sealed record NormalizedFeedbackFilter(
        string? Keyword,
        string? Category,
        string? Status,
        long? SubmitterId,
        long? DepartmentId,
        long? SectionId,
        string? SubmitterKeyword,
        string? DepartmentKeyword,
        DateOnly? From,
        DateOnly? To);
}
