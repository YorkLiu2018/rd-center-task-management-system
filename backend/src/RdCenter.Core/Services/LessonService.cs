using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 经验教训 / 知识分享：全员可上传、查阅、下载附件与评论；
/// 材料创建者 / 上传人 / 管理员可编辑，创建者 / 管理员可删除；支持高级查询与报表视图统计。
/// </summary>
public sealed class LessonService
{
    private const int MaxDescriptionLength = 50000;
    private const int MaxCommentLength = 10000;
    private const int MaxTags = 10;
    private const int MaxTagLength = 24;

    private readonly AppDbContext _db;
    private readonly IClock _clock;
    private readonly AttachmentService _attachments;

    public LessonService(AppDbContext db, IClock clock, AttachmentService attachments)
    {
        _db = db;
        _clock = clock;
        _attachments = attachments;
    }

    // ---------------- 列表 / 详情 ----------------

    public async Task<PagedResult<LessonDto>> ListAsync(LessonQueryParams q, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var filter = await NormalizeFilterAsync(q, ct);
        var page = Math.Max(1, q.Page);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);
        var query = ApplyFilters(BaseQuery(), filter, actor.UserId);
        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .ToListAsync(ct);
        var items = await MapListAsync(rows, user.Id, isAdmin, ct);
        return new PagedResult<LessonDto>(items, page, pageSize, total);
    }

    public async Task<LessonDto> GetAsync(long id, Actor actor, CancellationToken ct)
    {
        var viewer = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(viewer.Role, ct) == Roles.Admin;
        var lesson = await DetailedQuery().AsSplitQuery().FirstOrDefaultAsync(l => l.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_NOT_FOUND", "经验教训材料不存在。");
        return await MapDetailAsync(lesson, viewer.Id, isAdmin, ct);
    }

    // ---------------- 新建 / 编辑 / 删除 ----------------

    public async Task<LessonDto> CreateAsync(SaveLessonRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var title = ServiceSupport.RequireText(req.Title, "材料标题", 200);
        var description = RequireDescription(req.Description);
        var typeCode = await ResolveTypeForSaveAsync(req.Type, null, ct);
        var (domain, subcategory) = await ResolveDomainSubForSaveAsync(req.DomainId, req.SubcategoryId, null, null, ct);
        var uploader = await ResolveUploaderForCreateAsync(req.UploaderId, ct);
        var reviewer = await ResolveReviewerForCreateAsync(req.ReviewerId, ct);
        var tags = NormalizeTags(req.Tags);
        var now = _clock.UtcNow;

        var entity = new LessonMaterial
        {
            Title = title,
            TypeCode = typeCode,
            DomainId = domain.Id,
            SubcategoryId = subcategory.Id,
            Description = description,
            UploaderId = uploader.Id,
            ReviewerId = reviewer.Id,
            CreatedById = user.Id,
            DepartmentId = uploader.DepartmentId,
            SectionId = uploader.SectionId,
            CreatedAt = now,
            UpdatedAt = now,
        };
        foreach (var tag in tags)
        {
            entity.TagLinks.Add(new LessonMaterialTag { Tag = tag });
        }
        _db.Lessons.Add(entity);
        await _db.SaveChangesAsync(ct);
        return await GetAsync(entity.Id, actor, ct);
    }

    public async Task<LessonDto> UpdateAsync(long id, SaveLessonRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var entity = await _db.Lessons.Include(l => l.TagLinks).FirstOrDefaultAsync(l => l.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_NOT_FOUND", "经验教训材料不存在。");
        if (!isAdmin && entity.CreatedById != user.Id && entity.UploaderId != user.Id)
        {
            throw AppException.Forbidden("只有材料上传人、创建者或管理员可以编辑该材料。");
        }

        var title = ServiceSupport.RequireText(req.Title, "材料标题", 200);
        var description = RequireDescription(req.Description);
        var typeCode = await ResolveTypeForSaveAsync(req.Type, entity.TypeCode, ct);
        var (domain, subcategory) = await ResolveDomainSubForSaveAsync(
            req.DomainId, req.SubcategoryId, entity.DomainId, entity.SubcategoryId, ct);

        var newUploader = await ResolveUploaderForUpdateAsync(req.UploaderId, entity.UploaderId, ct);
        var newReviewer = await ResolveReviewerForUpdateAsync(req.ReviewerId, entity.ReviewerId, ct);
        var tags = NormalizeTags(req.Tags);

        entity.Title = title;
        entity.TypeCode = typeCode;
        entity.DomainId = domain.Id;
        entity.SubcategoryId = subcategory.Id;
        entity.Description = description;
        if (newUploader is not null && newUploader.Id != entity.UploaderId)
        {
            entity.UploaderId = newUploader.Id;
            entity.DepartmentId = newUploader.DepartmentId;
            entity.SectionId = newUploader.SectionId;
        }
        if (newReviewer is not null && newReviewer.Id != entity.ReviewerId)
        {
            entity.ReviewerId = newReviewer.Id;
        }
        entity.UpdatedAt = _clock.UtcNow;

        // 标签按名称（忽略大小写）做差量更新，避免唯一索引冲突。
        var targetLower = tags.Select(t => t.ToLowerInvariant()).ToHashSet();
        var existingLinks = entity.TagLinks.ToList();
        var existingLower = existingLinks.Select(t => t.Tag.ToLowerInvariant()).ToHashSet();
        foreach (var link in existingLinks.Where(l => !targetLower.Contains(l.Tag.ToLowerInvariant())))
        {
            entity.TagLinks.Remove(link);
            _db.LessonMaterialTags.Remove(link);
        }
        foreach (var tag in tags.Where(t => !existingLower.Contains(t.ToLowerInvariant())))
        {
            entity.TagLinks.Add(new LessonMaterialTag { LessonId = entity.Id, Tag = tag });
        }

        await _db.SaveChangesAsync(ct);
        return await GetAsync(entity.Id, actor, ct);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var entity = await _db.Lessons.FirstOrDefaultAsync(l => l.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_NOT_FOUND", "经验教训材料不存在。");
        if (!isAdmin && entity.CreatedById != user.Id)
        {
            throw AppException.Forbidden("只有材料创建者或管理员可以删除该材料。");
        }
        await _attachments.DeleteForEntitiesAsync(AttachmentEntityTypes.Lesson, new[] { id }, ct);
        _db.Lessons.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- 评论 ----------------

    public async Task<LessonCommentDto> AddCommentAsync(long lessonId, SaveLessonCommentRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var lesson = await _db.Lessons.AsNoTracking()
            .Where(l => l.Id == lessonId)
            .Select(l => new { l.Id, l.CreatedById, l.UploaderId })
            .FirstOrDefaultAsync(ct)
            ?? throw AppException.NotFound("LESSON_NOT_FOUND", "经验教训材料不存在。");
        var content = RequireCommentContent(req.Content);
        var now = _clock.UtcNow;
        var comment = new LessonComment
        {
            LessonId = lessonId,
            UserId = user.Id,
            DepartmentId = user.DepartmentId,
            Content = content,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LessonComments.Add(comment);
        await _db.SaveChangesAsync(ct);
        var loaded = await CommentQuery().FirstAsync(c => c.Id == comment.Id, ct);
        return MapComment(loaded, user.Id, isAdmin, lesson.CreatedById, lesson.UploaderId);
    }

    public async Task<LessonCommentDto> UpdateCommentAsync(
        long lessonId, long commentId, SaveLessonCommentRequest req, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var comment = await _db.LessonComments.Include(c => c.Lesson)
            .FirstOrDefaultAsync(c => c.Id == commentId && c.LessonId == lessonId, ct)
            ?? throw AppException.NotFound("LESSON_COMMENT_NOT_FOUND", "评论不存在。");
        if (!isAdmin && comment.UserId != user.Id)
        {
            throw AppException.Forbidden("只能编辑自己的评论。");
        }
        comment.Content = RequireCommentContent(req.Content);
        comment.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        var loaded = await CommentQuery().FirstAsync(c => c.Id == commentId, ct);
        return MapComment(loaded, user.Id, isAdmin, comment.Lesson!.CreatedById, comment.Lesson.UploaderId);
    }

    public async Task DeleteCommentAsync(long lessonId, long commentId, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var isAdmin = await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;
        var comment = await _db.LessonComments.Include(c => c.Lesson)
            .FirstOrDefaultAsync(c => c.Id == commentId && c.LessonId == lessonId, ct)
            ?? throw AppException.NotFound("LESSON_COMMENT_NOT_FOUND", "评论不存在。");
        var allowed = isAdmin || comment.UserId == user.Id
            || comment.Lesson!.CreatedById == user.Id || comment.Lesson.UploaderId == user.Id;
        if (!allowed)
        {
            throw AppException.Forbidden("只有评论作者、材料创建者 / 上传人或管理员可以删除该评论。");
        }
        _db.LessonComments.Remove(comment);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- 报表视图 ----------------

    public async Task<LessonAnalyticsResponse> GetAnalyticsAsync(LessonQueryParams q, Actor actor, CancellationToken ct)
    {
        await _db.RequireActiveUserAsync(actor, ct);
        var filter = await NormalizeFilterAsync(q, ct);
        var today = _clock.Today;
        var query = ApplyFilters(_db.Lessons.AsNoTracking(), filter, actor.UserId);
        var lessonIds = query.Select(l => l.Id);

        var total = await query.CountAsync(ct);
        var knowledge = await query.CountAsync(l => l.TypeCode == LessonTypeCodes.Knowledge, ct);
        var experience = await query.CountAsync(l => l.TypeCode == LessonTypeCodes.Experience, ct);
        var attachmentCount = await _db.Attachments.AsNoTracking()
            .CountAsync(a => a.EntityType == AttachmentEntityTypes.Lesson && lessonIds.Contains(a.EntityId), ct);
        var commentCount = await _db.LessonComments.AsNoTracking()
            .CountAsync(c => lessonIds.Contains(c.LessonId), ct);
        var domainCount = await query.Select(l => l.DomainId).Distinct().CountAsync(ct);
        var subcategoryCount = await query.Select(l => l.SubcategoryId).Distinct().CountAsync(ct);
        var uploaderCount = await query.Select(l => l.UploaderId).Distinct().CountAsync(ct);
        var tagCount = await _db.LessonMaterialTags.AsNoTracking()
            .Where(t => lessonIds.Contains(t.LessonId))
            .Select(t => t.Tag).Distinct().CountAsync(ct);
        var summary = new LessonSummaryAnalyticsDto(
            total, knowledge, experience, attachmentCount, commentCount,
            domainCount, subcategoryCount, tagCount, uploaderCount);

        // 分类配置与统计
        var typeConfigs = await _db.LessonTypes.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id).ToListAsync(ct);
        var typeNameMap = typeConfigs.ToDictionary(t => t.Code, t => t.Name, StringComparer.Ordinal);
        var typeGroups = await query
            .GroupBy(l => l.TypeCode)
            .Select(g => new { Code = g.Key, Total = g.Count() })
            .ToListAsync(ct);
        var typeCountMap = typeGroups.ToDictionary(x => x.Code, x => x.Total, StringComparer.Ordinal);
        var types = typeConfigs.Select(t => new LessonTypeAnalyticsDto(
            t.Code, t.Name, typeCountMap.GetValueOrDefault(t.Code))).ToList();
        foreach (var extra in typeGroups.Where(g => !typeNameMap.ContainsKey(g.Code)))
        {
            types.Add(new LessonTypeAnalyticsDto(extra.Code, extra.Code, extra.Total));
            typeNameMap[extra.Code] = extra.Code;
        }

        // 按一级领域（含各分类计数）
        var domainTypeGroups = await query
            .GroupBy(l => new { l.DomainId, l.TypeCode })
            .Select(g => new { g.Key.DomainId, g.Key.TypeCode, Total = g.Count() })
            .ToListAsync(ct);
        var domainIds = domainTypeGroups.Select(g => g.DomainId).Distinct().ToList();
        if (filter.DomainId.HasValue && !domainIds.Contains(filter.DomainId.Value)) domainIds.Add(filter.DomainId.Value);
        var domains = await _db.LessonDomains.AsNoTracking()
            .Where(d => domainIds.Contains(d.Id))
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Name, d.SortOrder })
            .ToListAsync(ct);
        var domainTotals = domainTypeGroups.GroupBy(g => g.DomainId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Total));
        var domainTypeMap = domainTypeGroups.GroupBy(g => g.DomainId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(x => x.TypeCode, x => x.Total));
        var domainRows = domains.Select(d => new LessonDomainAnalyticsDto(
            d.Id, d.Name, domainTotals.GetValueOrDefault(d.Id),
            domainTypeMap.TryGetValue(d.Id, out var counts)
                ? counts
                : new Dictionary<string, int>(StringComparer.Ordinal))).ToList();

        // 按二级分类（含所属一级领域与各分类计数）
        var subTypeGroups = await query
            .GroupBy(l => new { l.SubcategoryId, l.TypeCode })
            .Select(g => new { g.Key.SubcategoryId, g.Key.TypeCode, Total = g.Count() })
            .ToListAsync(ct);
        var subIds = subTypeGroups.Select(g => g.SubcategoryId).Distinct().ToList();
        if (filter.SubcategoryId.HasValue && !subIds.Contains(filter.SubcategoryId.Value)) subIds.Add(filter.SubcategoryId.Value);
        var subRowsRaw = await _db.LessonSubcategories.AsNoTracking()
            .Include(s => s.Domain)
            .Where(s => subIds.Contains(s.Id))
            .ToListAsync(ct);
        var subTotals = subTypeGroups.GroupBy(g => g.SubcategoryId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Total));
        var subTypeMap = subTypeGroups.GroupBy(g => g.SubcategoryId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(x => x.TypeCode, x => x.Total));
        var domainSortMap = domains.ToDictionary(d => d.Id, d => d.SortOrder);
        var subcategoryRows = subRowsRaw
            .OrderBy(s => domainSortMap.GetValueOrDefault(s.DomainId, s.Domain?.SortOrder ?? 0))
            .ThenBy(s => s.DomainId)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .Select(s => new LessonSubcategoryAnalyticsDto(
                s.Id, s.DomainId, s.Domain?.Name ?? string.Empty, s.Name,
                subTotals.GetValueOrDefault(s.Id),
                subTypeMap.TryGetValue(s.Id, out var counts)
                    ? counts
                    : new Dictionary<string, int>(StringComparer.Ordinal)))
            .ToList();

        // 标签分布
        var tagRows = await _db.LessonMaterialTags.AsNoTracking()
            .Where(t => lessonIds.Contains(t.LessonId))
            .GroupBy(t => t.Tag)
            .Select(g => new { Tag = g.Key, Total = g.Count() })
            .OrderByDescending(x => x.Total).ThenBy(x => x.Tag)
            .Take(100)
            .ToListAsync(ct);
        var tags = tagRows.Select(t => new LessonTagAnalyticsDto(t.Tag, t.Total)).ToList();

        // 按上传人
        var uploaderTypeGroups = await query
            .GroupBy(l => new { l.UploaderId, l.TypeCode })
            .Select(g => new { g.Key.UploaderId, g.Key.TypeCode, Total = g.Count() })
            .ToListAsync(ct);
        var uploaderIds = uploaderTypeGroups.Select(g => g.UploaderId).Distinct().ToList();
        if (filter.UploaderId.HasValue && !uploaderIds.Contains(filter.UploaderId.Value)) uploaderIds.Add(filter.UploaderId.Value);
        var uploaders = await _db.Users.AsNoTracking()
            .Where(u => uploaderIds.Contains(u.Id))
            .Select(u => new
            {
                u.Id,
                u.Name,
                DepartmentName = u.Department != null ? u.Department.Name : null,
                SectionName = u.Section != null ? u.Section.Name : null,
            })
            .ToListAsync(ct);
        var uploaderTotals = uploaderTypeGroups.GroupBy(g => g.UploaderId)
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Total));
        var uploaderTypeMap = uploaderTypeGroups.GroupBy(g => g.UploaderId)
            .ToDictionary(g => g.Key, g => g.ToDictionary(x => x.TypeCode, x => x.Total));
        var uploaderRows = uploaders.Select(u => new LessonUploaderAnalyticsDto(
            u.Id, u.Name, u.DepartmentName, u.SectionName, uploaderTotals.GetValueOrDefault(u.Id),
            uploaderTypeMap.TryGetValue(u.Id, out var counts)
                ? counts
                : new Dictionary<string, int>(StringComparer.Ordinal)))
            .OrderByDescending(r => r.Total)
            .ThenBy(r => r.UserName, StringComparer.Ordinal)
            .ThenBy(r => r.UserId)
            .ToList();

        // 当前筛选范围名称
        string? typeName = filter.Type is not null ? typeNameMap.GetValueOrDefault(filter.Type, filter.Type) : null;
        string? domainName = null;
        if (filter.DomainId.HasValue)
        {
            domainName = await _db.LessonDomains.AsNoTracking()
                .Where(d => d.Id == filter.DomainId.Value).Select(d => d.Name).FirstOrDefaultAsync(ct);
        }
        string? subcategoryName = null;
        if (filter.SubcategoryId.HasValue)
        {
            subcategoryName = await _db.LessonSubcategories.AsNoTracking()
                .Where(s => s.Id == filter.SubcategoryId.Value).Select(s => s.Name).FirstOrDefaultAsync(ct);
        }
        string? uploaderName = null;
        if (filter.UploaderId.HasValue)
        {
            uploaderName = await _db.Users.AsNoTracking()
                .Where(u => u.Id == filter.UploaderId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct);
        }
        string? reviewerName = null;
        if (filter.ReviewerId.HasValue)
        {
            reviewerName = await _db.Users.AsNoTracking()
                .Where(u => u.Id == filter.ReviewerId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct);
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

        return new LessonAnalyticsResponse(
            today,
            filter.Keyword, filter.Type, typeName,
            filter.DomainId, domainName,
            filter.SubcategoryId, subcategoryName,
            filter.Tag,
            filter.UploaderId, uploaderName,
            filter.ReviewerId, reviewerName,
            filter.DepartmentId, departmentName,
            filter.SectionId, sectionName,
            filter.UploaderKeyword, filter.ReviewerKeyword, filter.TagKeyword, filter.DepartmentKeyword,
            filter.From, filter.To, filter.MineOnly,
            summary, types, domainRows, subcategoryRows, tags, uploaderRows);
    }

    // ---------------- internals ----------------

    private IQueryable<LessonMaterial> BaseQuery() => _db.Lessons.AsNoTracking()
        .Include(l => l.Domain)
        .Include(l => l.Subcategory)
        .Include(l => l.Uploader)
        .Include(l => l.Reviewer)
        .Include(l => l.CreatedBy)
        .Include(l => l.Department)
        .Include(l => l.Section);

    private IQueryable<LessonMaterial> DetailedQuery() => BaseQuery()
        .Include(l => l.Comments).ThenInclude(c => c.User).ThenInclude(u => u!.Section)
        .Include(l => l.Comments).ThenInclude(c => c.Department);

    private IQueryable<LessonComment> CommentQuery() => _db.LessonComments.AsNoTracking()
        .Include(c => c.User).ThenInclude(u => u!.Section)
        .Include(c => c.Department);

    private async Task<List<LessonDto>> MapListAsync(List<LessonMaterial> rows, long viewerId, bool isAdmin, CancellationToken ct)
    {
        if (rows.Count == 0) return new List<LessonDto>();
        var ids = rows.Select(r => r.Id).ToList();
        var tagRows = await _db.LessonMaterialTags.AsNoTracking()
            .Where(t => ids.Contains(t.LessonId))
            .OrderBy(t => t.Id)
            .ToListAsync(ct);
        var tagMap = tagRows.GroupBy(t => t.LessonId).ToDictionary(g => g.Key, g => g.Select(t => t.Tag).ToList());
        var commentCounts = (await _db.LessonComments.AsNoTracking()
            .Where(c => ids.Contains(c.LessonId))
            .GroupBy(c => c.LessonId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct)).ToDictionary(x => x.Key, x => x.Count);
        var attachmentMap = await _attachments.LoadForEntitiesAsync(AttachmentEntityTypes.Lesson, ids, ct);
        var typeNameMap = await GetTypeNameMapAsync(ct);
        var result = new List<LessonDto>(rows.Count);
        foreach (var l in rows)
        {
            var attachments = attachmentMap.TryGetValue(l.Id, out var list) ? list : new List<AttachmentDto>();
            result.Add(ToDto(l, typeNameMap.GetValueOrDefault(l.TypeCode, l.TypeCode),
                tagMap.TryGetValue(l.Id, out var tags) ? tags : new List<string>(),
                attachments, commentCounts.GetValueOrDefault(l.Id), null, viewerId, isAdmin));
        }
        return result;
    }

    private async Task<LessonDto> MapDetailAsync(LessonMaterial l, long viewerId, bool isAdmin, CancellationToken ct)
    {
        var tags = await _db.LessonMaterialTags.AsNoTracking()
            .Where(t => t.LessonId == l.Id).OrderBy(t => t.Id)
            .Select(t => t.Tag).ToListAsync(ct);
        var attachmentMap = await _attachments.LoadForEntitiesAsync(AttachmentEntityTypes.Lesson, new[] { l.Id }, ct);
        var attachments = attachmentMap.TryGetValue(l.Id, out var list) ? list : new List<AttachmentDto>();
        var typeNameMap = await GetTypeNameMapAsync(ct);
        var comments = l.Comments
            .OrderBy(c => c.CreatedAt).ThenBy(c => c.Id)
            .Select(c => MapComment(c, viewerId, isAdmin, l.CreatedById, l.UploaderId))
            .ToList();
        return ToDto(l, typeNameMap.GetValueOrDefault(l.TypeCode, l.TypeCode), tags, attachments,
            comments.Count, comments, viewerId, isAdmin);
    }

    private static LessonDto ToDto(
        LessonMaterial l, string typeName, IReadOnlyList<string> tags, IReadOnlyList<AttachmentDto> attachments,
        int commentCount, IReadOnlyList<LessonCommentDto>? comments, long viewerId, bool isAdmin) =>
        new(
            l.Id,
            l.Title,
            l.TypeCode,
            typeName,
            l.DomainId,
            l.Domain?.Name ?? string.Empty,
            l.SubcategoryId,
            l.Subcategory?.Name ?? string.Empty,
            l.Description,
            tags,
            l.UploaderId,
            l.Uploader?.Name ?? string.Empty,
            l.Uploader?.Username ?? string.Empty,
            l.ReviewerId,
            l.Reviewer?.Name ?? string.Empty,
            l.Reviewer?.Username ?? string.Empty,
            l.CreatedById,
            l.CreatedBy?.Name ?? string.Empty,
            l.DepartmentId,
            l.Department?.Name ?? string.Empty,
            l.SectionId,
            l.Section?.Name,
            DateTime.SpecifyKind(l.CreatedAt, DateTimeKind.Utc),
            DateTime.SpecifyKind(l.UpdatedAt, DateTimeKind.Utc),
            attachments.Count,
            commentCount,
            isAdmin || l.CreatedById == viewerId || l.UploaderId == viewerId,
            isAdmin || l.CreatedById == viewerId,
            attachments,
            comments);

    private static LessonCommentDto MapComment(
        LessonComment c, long viewerId, bool isAdmin, long lessonCreatedById, long lessonUploaderId) =>
        new(
            c.Id,
            c.LessonId,
            c.UserId,
            c.User?.Name ?? string.Empty,
            c.User?.Username ?? string.Empty,
            c.DepartmentId,
            c.Department?.Name ?? string.Empty,
            c.User?.Section?.Name,
            c.Content,
            DateTime.SpecifyKind(c.CreatedAt, DateTimeKind.Utc),
            DateTime.SpecifyKind(c.UpdatedAt, DateTimeKind.Utc),
            isAdmin || c.UserId == viewerId,
            isAdmin || c.UserId == viewerId || lessonCreatedById == viewerId || lessonUploaderId == viewerId);

    private async Task<Dictionary<string, string>> GetTypeNameMapAsync(CancellationToken ct) =>
        await _db.LessonTypes.AsNoTracking()
            .Select(t => new { t.Code, t.Name })
            .ToDictionaryAsync(t => t.Code, t => t.Name, ct);

    private async Task<NormalizedLessonFilter> NormalizeFilterAsync(LessonQueryParams q, CancellationToken ct)
    {
        var keyword = NormalizeKeyword(q.Keyword, 100);
        var uploaderKeyword = NormalizeKeyword(q.UploaderKeyword, 64);
        var reviewerKeyword = NormalizeKeyword(q.ReviewerKeyword, 64);
        var departmentKeyword = NormalizeKeyword(q.DepartmentKeyword, 64);
        var tagKeyword = NormalizeKeyword(q.TagKeyword, 64);
        var tag = NormalizeKeyword(q.Tag, 40);

        string? type = null;
        if (!string.IsNullOrWhiteSpace(q.Type) && !q.Type.Trim().Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            type = q.Type.Trim().ToLowerInvariant();
            if (!await _db.LessonTypes.AsNoTracking().AnyAsync(t => t.Code == type, ct))
            {
                throw AppException.BadRequest("INVALID_LESSON_TYPE", "经验教训分类不合法。");
            }
        }

        if (q.DomainId.HasValue && !await _db.LessonDomains.AsNoTracking().AnyAsync(d => d.Id == q.DomainId.Value, ct))
        {
            throw AppException.BadRequest("LESSON_DOMAIN_NOT_FOUND", "所选一级模块领域不存在。");
        }
        if (q.SubcategoryId.HasValue)
        {
            var sub = await _db.LessonSubcategories.AsNoTracking()
                .Where(s => s.Id == q.SubcategoryId.Value)
                .Select(s => new { s.Id, s.DomainId })
                .FirstOrDefaultAsync(ct)
                ?? throw AppException.BadRequest("LESSON_SUBCATEGORY_NOT_FOUND", "所选二级分类不存在。");
            if (q.DomainId.HasValue && sub.DomainId != q.DomainId.Value)
            {
                throw AppException.BadRequest("LESSON_SUBCATEGORY_MISMATCH", "所选二级分类不属于所选一级模块领域。");
            }
        }
        if (q.UploaderId.HasValue && !await _db.Users.AsNoTracking().AnyAsync(u => u.Id == q.UploaderId.Value, ct))
        {
            throw AppException.BadRequest("UPLOADER_NOT_FOUND", "所选上传人不存在。");
        }
        if (q.ReviewerId.HasValue && !await _db.Users.AsNoTracking().AnyAsync(u => u.Id == q.ReviewerId.Value, ct))
        {
            throw AppException.BadRequest("REVIEWER_NOT_FOUND", "所选审核人不存在。");
        }
        if (q.DepartmentId.HasValue && !await _db.Departments.AsNoTracking().AnyAsync(d => d.Id == q.DepartmentId.Value, ct))
        {
            throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        }
        if (q.SectionId.HasValue && !await _db.Sections.AsNoTracking().AnyAsync(s => s.Id == q.SectionId.Value, ct))
        {
            throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        }
        if (q.From.HasValue && q.To.HasValue && q.From.Value > q.To.Value)
        {
            throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        }

        return new NormalizedLessonFilter(
            keyword, type, q.DomainId, q.SubcategoryId, tag,
            q.UploaderId, q.ReviewerId, q.DepartmentId, q.SectionId,
            uploaderKeyword, reviewerKeyword, tagKeyword, departmentKeyword,
            q.From, q.To, q.MineOnly);
    }

    private IQueryable<LessonMaterial> ApplyFilters(IQueryable<LessonMaterial> query, NormalizedLessonFilter f, long actorId)
    {
        if (f.Type is not null) query = query.Where(l => l.TypeCode == f.Type);
        if (f.DomainId.HasValue) query = query.Where(l => l.DomainId == f.DomainId.Value);
        if (f.SubcategoryId.HasValue) query = query.Where(l => l.SubcategoryId == f.SubcategoryId.Value);
        if (f.Tag is not null) query = query.Where(l => l.TagLinks.Any(t => t.Tag == f.Tag));
        if (f.UploaderId.HasValue) query = query.Where(l => l.UploaderId == f.UploaderId.Value);
        if (f.ReviewerId.HasValue) query = query.Where(l => l.ReviewerId == f.ReviewerId.Value);
        if (f.DepartmentId.HasValue) query = query.Where(l => l.DepartmentId == f.DepartmentId.Value);
        if (f.SectionId.HasValue) query = query.Where(l => l.SectionId == f.SectionId.Value);
        if (f.UploaderKeyword is not null)
        {
            var term = f.UploaderKeyword;
            query = query.Where(l => l.Uploader != null && (l.Uploader.Name.Contains(term) || l.Uploader.Username.Contains(term)));
        }
        if (f.ReviewerKeyword is not null)
        {
            var term = f.ReviewerKeyword;
            query = query.Where(l => l.Reviewer != null && (l.Reviewer.Name.Contains(term) || l.Reviewer.Username.Contains(term)));
        }
        if (f.TagKeyword is not null)
        {
            var term = f.TagKeyword;
            query = query.Where(l => l.TagLinks.Any(t => t.Tag.Contains(term)));
        }
        if (f.DepartmentKeyword is not null)
        {
            var term = f.DepartmentKeyword;
            query = query.Where(l => l.Department != null && l.Department.Name.Contains(term));
        }
        if (f.Keyword is not null)
        {
            var term = f.Keyword;
            query = query.Where(l =>
                l.Title.Contains(term) ||
                l.Description.Contains(term) ||
                (l.Uploader != null && (l.Uploader.Name.Contains(term) || l.Uploader.Username.Contains(term))) ||
                (l.Reviewer != null && (l.Reviewer.Name.Contains(term) || l.Reviewer.Username.Contains(term))) ||
                (l.CreatedBy != null && (l.CreatedBy.Name.Contains(term) || l.CreatedBy.Username.Contains(term))) ||
                (l.Domain != null && l.Domain.Name.Contains(term)) ||
                (l.Subcategory != null && l.Subcategory.Name.Contains(term)) ||
                (l.Department != null && l.Department.Name.Contains(term)) ||
                l.TagLinks.Any(t => t.Tag.Contains(term)));
        }
        if (f.MineOnly)
        {
            query = query.Where(l => l.CreatedById == actorId || l.UploaderId == actorId);
        }
        if (f.From.HasValue)
        {
            var start = _clock.ToUtc(f.From.Value, TimeOnly.MinValue);
            query = query.Where(l => l.CreatedAt >= start);
        }
        if (f.To.HasValue)
        {
            var endExclusive = _clock.ToUtc(f.To.Value.AddDays(1), TimeOnly.MinValue);
            query = query.Where(l => l.CreatedAt < endExclusive);
        }
        return query;
    }

    private static string RequireDescription(string? value)
    {
        var description = ServiceSupport.OptionalRichText(value, "材料描述", MaxDescriptionLength);
        if (description is null) throw AppException.BadRequest("VALIDATION_ERROR", "材料描述不能为空。");
        return description;
    }

    private static string RequireCommentContent(string? value)
    {
        var content = ServiceSupport.OptionalRichText(value, "评论内容", MaxCommentLength);
        if (content is null) throw AppException.BadRequest("VALIDATION_ERROR", "评论内容不能为空。");
        return content;
    }

    private async Task<string> ResolveTypeForSaveAsync(string? value, string? currentTypeCode, CancellationToken ct)
    {
        var code = value?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(code)) throw AppException.BadRequest("VALIDATION_ERROR", "请选择经验教训分类。");
        var type = await _db.LessonTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Code == code, ct)
            ?? throw AppException.BadRequest("INVALID_LESSON_TYPE", "经验教训分类不合法。");
        var keepCurrent = currentTypeCode is not null && string.Equals(code, currentTypeCode, StringComparison.Ordinal);
        if (!type.Active && !keepCurrent)
        {
            throw AppException.BadRequest("LESSON_TYPE_INACTIVE", "所选经验教训分类已停用，请选择其他启用分类。");
        }
        return code;
    }

    private async Task<(LessonDomain Domain, LessonSubcategory Subcategory)> ResolveDomainSubForSaveAsync(
        long domainId, long subcategoryId, long? currentDomainId, long? currentSubcategoryId, CancellationToken ct)
    {
        var domain = await _db.LessonDomains.AsNoTracking().FirstOrDefaultAsync(d => d.Id == domainId, ct)
            ?? throw AppException.BadRequest("LESSON_DOMAIN_NOT_FOUND", "所选一级模块领域不存在。");
        var keepDomain = currentDomainId.HasValue && domainId == currentDomainId.Value;
        if (!domain.Active && !keepDomain)
        {
            throw AppException.BadRequest("LESSON_DOMAIN_INACTIVE", "所选一级模块领域已停用，请选择其他启用领域。");
        }
        var subcategory = await _db.LessonSubcategories.AsNoTracking().FirstOrDefaultAsync(s => s.Id == subcategoryId, ct)
            ?? throw AppException.BadRequest("LESSON_SUBCATEGORY_NOT_FOUND", "所选二级分类不存在。");
        if (subcategory.DomainId != domain.Id)
        {
            throw AppException.BadRequest("LESSON_SUBCATEGORY_MISMATCH", "所选二级分类不属于所选一级模块领域。");
        }
        var keepSub = currentSubcategoryId.HasValue && subcategoryId == currentSubcategoryId.Value;
        if (!subcategory.Active && !keepSub)
        {
            throw AppException.BadRequest("LESSON_SUBCATEGORY_INACTIVE", "所选二级分类已停用，请选择其他启用分类。");
        }
        return (domain, subcategory);
    }

    private async Task<User> ResolveUploaderForCreateAsync(long? uploaderId, CancellationToken ct)
    {
        if (!uploaderId.HasValue || uploaderId.Value <= 0)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择上传人。");
        }
        return await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uploaderId.Value && u.Active, ct)
            ?? throw AppException.BadRequest("UPLOADER_NOT_FOUND", "所选上传人不存在或已停用。");
    }

    private async Task<User> ResolveReviewerForCreateAsync(long? reviewerId, CancellationToken ct)
    {
        if (!reviewerId.HasValue || reviewerId.Value <= 0)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择审核人。");
        }
        return await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == reviewerId.Value && u.Active, ct)
            ?? throw AppException.BadRequest("REVIEWER_NOT_FOUND", "所选审核人不存在或已停用。");
    }

    private async Task<User?> ResolveUploaderForUpdateAsync(long? uploaderId, long currentUploaderId, CancellationToken ct)
    {
        if (!uploaderId.HasValue || uploaderId.Value <= 0)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择上传人。");
        }
        if (uploaderId.Value == currentUploaderId) return null;
        return await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == uploaderId.Value && u.Active, ct)
            ?? throw AppException.BadRequest("UPLOADER_NOT_FOUND", "所选上传人不存在或已停用。");
    }

    private async Task<User?> ResolveReviewerForUpdateAsync(long? reviewerId, long currentReviewerId, CancellationToken ct)
    {
        if (!reviewerId.HasValue || reviewerId.Value <= 0)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择审核人。");
        }
        if (reviewerId.Value == currentReviewerId) return null;
        return await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == reviewerId.Value && u.Active, ct)
            ?? throw AppException.BadRequest("REVIEWER_NOT_FOUND", "所选审核人不存在或已停用。");
    }

    private static List<string> NormalizeTags(IReadOnlyList<string>? rawTags)
    {
        if (rawTags is null || rawTags.Count == 0) return new List<string>();
        var result = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var raw in rawTags)
        {
            if (raw is null) continue;
            var cleaned = new string(raw.Where(ch => !char.IsControl(ch)).ToArray()).Trim();
            if (cleaned.Length == 0) continue;
            if (cleaned.Length > MaxTagLength)
            {
                throw AppException.BadRequest("VALIDATION_ERROR", $"单个标签不能超过 {MaxTagLength} 个字符。");
            }
            if (!seen.Add(cleaned)) continue;
            result.Add(cleaned);
            if (result.Count > MaxTags)
            {
                throw AppException.BadRequest("VALIDATION_ERROR", $"每份材料最多添加 {MaxTags} 个标签。");
            }
        }
        return result;
    }

    private static string? NormalizeKeyword(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        return trimmed.Length > maxLength ? trimmed[..maxLength] : trimmed;
    }

    private sealed record NormalizedLessonFilter(
        string? Keyword,
        string? Type,
        long? DomainId,
        long? SubcategoryId,
        string? Tag,
        long? UploaderId,
        long? ReviewerId,
        long? DepartmentId,
        long? SectionId,
        string? UploaderKeyword,
        string? ReviewerKeyword,
        string? TagKeyword,
        string? DepartmentKeyword,
        DateOnly? From,
        DateOnly? To,
        bool MineOnly);
}
