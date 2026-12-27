using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 经验教训配置（系统配置 → 经验教训配置）：内容分类（知识分享 / 经验教训 + 自定义）、
/// 一级模块领域、二级分类、标签选项的维护，以及登录用户上传 / 筛选时使用的下拉选项。
/// </summary>
public sealed class LessonConfigService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public LessonConfigService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    // ---------------- 登录用户下拉选项 ----------------

    public async Task<LessonOptionsDto> GetOptionsAsync(CancellationToken ct)
    {
        var types = await _db.LessonTypes.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .Select(t => new LessonTypeOptionDto(t.Id, t.Code, t.Name, t.Active, t.SortOrder, t.IsSystem))
            .ToListAsync(ct);

        var domains = await _db.LessonDomains.AsNoTracking()
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Name, d.Active, d.SortOrder })
            .ToListAsync(ct);
        var subcategories = await _db.LessonSubcategories.AsNoTracking()
            .OrderBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new LessonSubcategoryOptionDto(s.Id, s.DomainId, s.Name, s.Active, s.SortOrder))
            .ToListAsync(ct);
        var subMap = subcategories.GroupBy(s => s.DomainId).ToDictionary(g => g.Key, g => g.ToList());
        var domainDtos = domains.Select(d => new LessonDomainOptionDto(
            d.Id, d.Name, d.Active, d.SortOrder,
            subMap.TryGetValue(d.Id, out var subs) ? subs : new List<LessonSubcategoryOptionDto>())).ToList();

        var tags = await _db.LessonTagOptions.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .Select(t => new LessonTagOptionDto(t.Id, t.Name, t.Active, t.SortOrder))
            .ToListAsync(ct);

        return new LessonOptionsDto(types, domainDtos, tags);
    }

    // ---------------- 内容分类（知识分享 / 经验教训） ----------------

    public async Task<IReadOnlyList<LessonTypeAdminDto>> ListTypesAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var rows = await _db.LessonTypes.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .ToListAsync(ct);
        var counts = await MaterialCountsByTypeAsync(ct);
        return rows.Select(t => new LessonTypeAdminDto(
            t.Id, t.Code, t.Name, t.Active, t.SortOrder, t.IsSystem, counts.GetValueOrDefault(t.Code))).ToList();
    }

    public async Task<LessonTypeAdminDto> CreateTypeAsync(SaveLessonTypeRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name, "分类名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonTypes.AnyAsync(t => t.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_TYPE_EXISTS", "已存在同名经验教训分类。");
        }
        var code = await GenerateTypeCodeAsync(ct);
        var now = _clock.UtcNow;
        var entity = new LessonTypeConfig
        {
            Code = code,
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            IsSystem = false,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LessonTypes.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_TYPE_EXISTS", "已存在同名经验教训分类。");
        }
        return new LessonTypeAdminDto(entity.Id, entity.Code, entity.Name, entity.Active, entity.SortOrder, entity.IsSystem, 0);
    }

    public async Task<LessonTypeAdminDto> UpdateTypeAsync(long id, SaveLessonTypeRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonTypes.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_TYPE_NOT_FOUND", "经验教训分类不存在。");
        var name = ValidateName(req.Name, "分类名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonTypes.AnyAsync(t => t.Id != id && t.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_TYPE_EXISTS", "已存在同名经验教训分类。");
        }
        if (entity.Active && !req.Active)
        {
            await EnsureOtherActiveTypeAsync(id, ct);
        }
        entity.Name = name;
        entity.SortOrder = sortOrder;
        entity.Active = req.Active;
        entity.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_TYPE_EXISTS", "已存在同名经验教训分类。");
        }
        var count = await _db.Lessons.AsNoTracking().CountAsync(l => l.TypeCode == entity.Code, ct);
        return new LessonTypeAdminDto(entity.Id, entity.Code, entity.Name, entity.Active, entity.SortOrder, entity.IsSystem, count);
    }

    public async Task DeleteTypeAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonTypes.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_TYPE_NOT_FOUND", "经验教训分类不存在。");
        if (entity.IsSystem)
        {
            throw AppException.Conflict("LESSON_TYPE_SYSTEM", "内置分类不能删除，可修改名称、排序或停用。");
        }
        var count = await _db.Lessons.AsNoTracking().CountAsync(l => l.TypeCode == entity.Code, ct);
        if (count > 0)
        {
            throw AppException.Conflict("LESSON_TYPE_IN_USE", $"该分类已被 {count} 份经验教训材料引用，不能删除，请改为停用或先调整材料分类。");
        }
        if (entity.Active)
        {
            await EnsureOtherActiveTypeAsync(id, ct);
        }
        _db.LessonTypes.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- 一级模块领域 ----------------

    public async Task<IReadOnlyList<LessonDomainAdminDto>> ListDomainsAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var rows = await _db.LessonDomains.AsNoTracking()
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
            .ToListAsync(ct);
        var subCounts = (await _db.LessonSubcategories.AsNoTracking()
            .GroupBy(s => s.DomainId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct)).ToDictionary(x => x.Key, x => x.Count);
        var materialCounts = (await _db.Lessons.AsNoTracking()
            .GroupBy(l => l.DomainId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct)).ToDictionary(x => x.Key, x => x.Count);
        return rows.Select(d => new LessonDomainAdminDto(
            d.Id, d.Name, d.Active, d.SortOrder,
            subCounts.GetValueOrDefault(d.Id), materialCounts.GetValueOrDefault(d.Id))).ToList();
    }

    public async Task<LessonDomainAdminDto> CreateDomainAsync(SaveLessonDomainRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name, "一级领域名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonDomains.AnyAsync(d => d.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_DOMAIN_EXISTS", "已存在同名一级模块领域。");
        }
        var now = _clock.UtcNow;
        var entity = new LessonDomain
        {
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LessonDomains.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_DOMAIN_EXISTS", "已存在同名一级模块领域。");
        }
        return new LessonDomainAdminDto(entity.Id, entity.Name, entity.Active, entity.SortOrder, 0, 0);
    }

    public async Task<LessonDomainAdminDto> UpdateDomainAsync(long id, SaveLessonDomainRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonDomains.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_DOMAIN_NOT_FOUND", "一级模块领域不存在。");
        var name = ValidateName(req.Name, "一级领域名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonDomains.AnyAsync(d => d.Id != id && d.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_DOMAIN_EXISTS", "已存在同名一级模块领域。");
        }
        if (entity.Active && !req.Active)
        {
            await EnsureOtherActiveDomainAsync(id, ct);
        }
        entity.Name = name;
        entity.SortOrder = sortOrder;
        entity.Active = req.Active;
        entity.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_DOMAIN_EXISTS", "已存在同名一级模块领域。");
        }
        var subCount = await _db.LessonSubcategories.AsNoTracking().CountAsync(s => s.DomainId == id, ct);
        var materialCount = await _db.Lessons.AsNoTracking().CountAsync(l => l.DomainId == id, ct);
        return new LessonDomainAdminDto(entity.Id, entity.Name, entity.Active, entity.SortOrder, subCount, materialCount);
    }

    public async Task DeleteDomainAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonDomains.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_DOMAIN_NOT_FOUND", "一级模块领域不存在。");
        var subCount = await _db.LessonSubcategories.AsNoTracking().CountAsync(s => s.DomainId == id, ct);
        if (subCount > 0)
        {
            throw AppException.Conflict("LESSON_DOMAIN_HAS_SUBCATEGORIES", $"该一级领域下仍有 {subCount} 个二级分类，请先删除或调整二级分类后再删除。");
        }
        var materialCount = await _db.Lessons.AsNoTracking().CountAsync(l => l.DomainId == id, ct);
        if (materialCount > 0)
        {
            throw AppException.Conflict("LESSON_DOMAIN_IN_USE", $"该一级领域已被 {materialCount} 份经验教训材料引用，不能删除，请改为停用。");
        }
        if (entity.Active)
        {
            await EnsureOtherActiveDomainAsync(id, ct);
        }
        _db.LessonDomains.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- 二级分类 ----------------

    public async Task<IReadOnlyList<LessonSubcategoryAdminDto>> ListSubcategoriesAsync(long? domainId, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        if (domainId.HasValue && !await _db.LessonDomains.AnyAsync(d => d.Id == domainId.Value, ct))
        {
            throw AppException.BadRequest("LESSON_DOMAIN_NOT_FOUND", "所选一级模块领域不存在。");
        }
        var query = _db.LessonSubcategories.AsNoTracking().Include(s => s.Domain).AsQueryable();
        if (domainId.HasValue) query = query.Where(s => s.DomainId == domainId.Value);
        var rows = await query.ToListAsync(ct);
        var materialCounts = (await _db.Lessons.AsNoTracking()
            .GroupBy(l => l.SubcategoryId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct)).ToDictionary(x => x.Key, x => x.Count);
        var domainSort = await _db.LessonDomains.AsNoTracking()
            .Select(d => new { d.Id, d.SortOrder })
            .ToDictionaryAsync(d => d.Id, d => d.SortOrder, ct);
        return rows
            .OrderBy(s => domainSort.GetValueOrDefault(s.DomainId))
            .ThenBy(s => s.DomainId)
            .ThenBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new LessonSubcategoryAdminDto(
                s.Id, s.DomainId, s.Domain?.Name ?? string.Empty, s.Name, s.Active, s.SortOrder,
                materialCounts.GetValueOrDefault(s.Id)))
            .ToList();
    }

    public async Task<LessonSubcategoryAdminDto> CreateSubcategoryAsync(SaveLessonSubcategoryRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var domain = await _db.LessonDomains.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DomainId, ct)
            ?? throw AppException.BadRequest("LESSON_DOMAIN_NOT_FOUND", "所选一级模块领域不存在。");
        var name = ValidateName(req.Name, "二级分类名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonSubcategories.AnyAsync(s => s.DomainId == domain.Id && s.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_SUBCATEGORY_EXISTS", "该一级领域下已存在同名二级分类。");
        }
        var now = _clock.UtcNow;
        var entity = new LessonSubcategory
        {
            DomainId = domain.Id,
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LessonSubcategories.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_SUBCATEGORY_EXISTS", "该一级领域下已存在同名二级分类。");
        }
        return new LessonSubcategoryAdminDto(entity.Id, entity.DomainId, domain.Name, entity.Name, entity.Active, entity.SortOrder, 0);
    }

    public async Task<LessonSubcategoryAdminDto> UpdateSubcategoryAsync(long id, SaveLessonSubcategoryRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonSubcategories.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_SUBCATEGORY_NOT_FOUND", "二级分类不存在。");
        var domain = await _db.LessonDomains.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DomainId, ct)
            ?? throw AppException.BadRequest("LESSON_DOMAIN_NOT_FOUND", "所选一级模块领域不存在。");
        var name = ValidateName(req.Name, "二级分类名称", 64);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonSubcategories.AnyAsync(s => s.Id != id && s.DomainId == domain.Id && s.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_SUBCATEGORY_EXISTS", "该一级领域下已存在同名二级分类。");
        }
        if (entity.DomainId != domain.Id)
        {
            var materialCount = await _db.Lessons.AsNoTracking().CountAsync(l => l.SubcategoryId == id, ct);
            if (materialCount > 0)
            {
                throw AppException.Conflict("LESSON_SUBCATEGORY_IN_USE", "该二级分类已被经验教训材料使用，不能更换所属一级领域。");
            }
        }
        entity.DomainId = domain.Id;
        entity.Name = name;
        entity.SortOrder = sortOrder;
        entity.Active = req.Active;
        entity.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_SUBCATEGORY_EXISTS", "该一级领域下已存在同名二级分类。");
        }
        var count = await _db.Lessons.AsNoTracking().CountAsync(l => l.SubcategoryId == id, ct);
        return new LessonSubcategoryAdminDto(entity.Id, entity.DomainId, domain.Name, entity.Name, entity.Active, entity.SortOrder, count);
    }

    public async Task DeleteSubcategoryAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonSubcategories.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_SUBCATEGORY_NOT_FOUND", "二级分类不存在。");
        var count = await _db.Lessons.AsNoTracking().CountAsync(l => l.SubcategoryId == id, ct);
        if (count > 0)
        {
            throw AppException.Conflict("LESSON_SUBCATEGORY_IN_USE", $"该二级分类已被 {count} 份经验教训材料引用，不能删除，请改为停用。");
        }
        _db.LessonSubcategories.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- 标签选项 ----------------

    public async Task<IReadOnlyList<LessonTagAdminDto>> ListTagsAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var rows = await _db.LessonTagOptions.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .ToListAsync(ct);
        var counts = (await _db.LessonMaterialTags.AsNoTracking()
            .GroupBy(t => t.Tag)
            .Select(g => new { Tag = g.Key, Count = g.Count() })
            .ToListAsync(ct)).ToDictionary(x => x.Tag, x => x.Count);
        return rows.Select(t => new LessonTagAdminDto(
            t.Id, t.Name, t.Active, t.SortOrder, counts.GetValueOrDefault(t.Name))).ToList();
    }

    public async Task<LessonTagAdminDto> CreateTagAsync(SaveLessonTagRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name, "标签名称", 40);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonTagOptions.AnyAsync(t => t.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_TAG_EXISTS", "已存在同名标签选项。");
        }
        var now = _clock.UtcNow;
        var entity = new LessonTagOption
        {
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.LessonTagOptions.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_TAG_EXISTS", "已存在同名标签选项。");
        }
        return new LessonTagAdminDto(entity.Id, entity.Name, entity.Active, entity.SortOrder, 0);
    }

    public async Task<LessonTagAdminDto> UpdateTagAsync(long id, SaveLessonTagRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonTagOptions.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_TAG_NOT_FOUND", "标签选项不存在。");
        var name = ValidateName(req.Name, "标签名称", 40);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.LessonTagOptions.AnyAsync(t => t.Id != id && t.Name == name, ct))
        {
            throw AppException.Conflict("LESSON_TAG_EXISTS", "已存在同名标签选项。");
        }
        if (!string.Equals(name, entity.Name, StringComparison.Ordinal))
        {
            var used = await _db.LessonMaterialTags.AsNoTracking().CountAsync(t => t.Tag == entity.Name, ct);
            if (used > 0)
            {
                throw AppException.Conflict("LESSON_TAG_IN_USE", "该标签已被经验教训材料使用，不能改名；可调整排序、启用状态或新建标签。");
            }
        }
        entity.Name = name;
        entity.SortOrder = sortOrder;
        entity.Active = req.Active;
        entity.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("LESSON_TAG_EXISTS", "已存在同名标签选项。");
        }
        var count = await _db.LessonMaterialTags.AsNoTracking().CountAsync(t => t.Tag == entity.Name, ct);
        return new LessonTagAdminDto(entity.Id, entity.Name, entity.Active, entity.SortOrder, count);
    }

    public async Task DeleteTagAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.LessonTagOptions.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("LESSON_TAG_NOT_FOUND", "标签选项不存在。");
        var count = await _db.LessonMaterialTags.AsNoTracking().CountAsync(t => t.Tag == entity.Name, ct);
        if (count > 0)
        {
            throw AppException.Conflict("LESSON_TAG_IN_USE", $"该标签已被 {count} 份经验教训材料使用，不能删除，请改为停用。");
        }
        _db.LessonTagOptions.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    // ---------------- internals ----------------

    private async Task<Dictionary<string, int>> MaterialCountsByTypeAsync(CancellationToken ct)
    {
        var rows = await _db.Lessons.AsNoTracking()
            .GroupBy(l => l.TypeCode)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToListAsync(ct);
        return rows.ToDictionary(x => x.Key, x => x.Count);
    }

    private async Task<string> GenerateTypeCodeAsync(CancellationToken ct)
    {
        for (var i = 0; i < 5; i++)
        {
            var code = "lt_" + Guid.NewGuid().ToString("N")[..12];
            if (!await _db.LessonTypes.AsNoTracking().AnyAsync(t => t.Code == code, ct)) return code;
        }
        throw new InvalidOperationException("无法生成唯一的经验教训分类编码。");
    }

    private async Task EnsureOtherActiveTypeAsync(long excludedId, CancellationToken ct)
    {
        var remaining = await _db.LessonTypes.AsNoTracking().CountAsync(t => t.Active && t.Id != excludedId, ct);
        if (remaining == 0)
        {
            throw AppException.Conflict("LESSON_TYPE_REQUIRED", "至少保留一个启用的经验教训分类，供上传材料时选择。");
        }
    }

    private async Task EnsureOtherActiveDomainAsync(long excludedId, CancellationToken ct)
    {
        var remaining = await _db.LessonDomains.AsNoTracking().CountAsync(d => d.Active && d.Id != excludedId, ct);
        if (remaining == 0)
        {
            throw AppException.Conflict("LESSON_DOMAIN_REQUIRED", "至少保留一个启用的一级模块领域，供上传材料时选择。");
        }
    }

    private async Task RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (await _db.GetRoleLevelAsync(user.Role, ct) != Roles.Admin)
        {
            throw AppException.Forbidden("仅管理员可以维护经验教训配置。");
        }
    }

    private static string ValidateName(string? value, string label, int maxLength)
    {
        var name = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(name)) throw AppException.BadRequest("VALIDATION_ERROR", $"{label}不能为空。");
        if (name.Length > maxLength) throw AppException.BadRequest("VALIDATION_ERROR", $"{label}不能超过 {maxLength} 个字符。");
        return name;
    }

    private static int ValidateSortOrder(int sortOrder)
    {
        if (sortOrder < 0 || sortOrder > 9999)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "排序需为 0-9999 的整数。");
        }
        return sortOrder;
    }
}
