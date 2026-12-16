using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>系统配置：部门、科室的组织架构维护（管理员）。</summary>
public sealed class ConfigService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public ConfigService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<IReadOnlyList<DepartmentAdminDto>> ListDepartmentsAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var departments = await _db.Departments.AsNoTracking()
            .OrderBy(d => d.SortOrder).ThenBy(d => d.Id).ToListAsync(ct);
        var sectionCounts = await _db.Sections.AsNoTracking()
            .GroupBy(s => s.DepartmentId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        var userCounts = await _db.Users.AsNoTracking()
            .Where(u => u.Active)
            .GroupBy(u => u.DepartmentId)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        return departments.Select(d => new DepartmentAdminDto(
            d.Id, d.Name, d.Active, d.SortOrder,
            sectionCounts.GetValueOrDefault(d.Id), userCounts.GetValueOrDefault(d.Id))).ToList();
    }

    public async Task<DepartmentAdminDto> CreateDepartmentAsync(SaveDepartmentRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name, "部门名称");
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.Departments.AnyAsync(d => d.Name == name, ct))
        {
            throw AppException.Conflict("DEPARTMENT_EXISTS", "已存在同名部门。");
        }

        var department = new Department
        {
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            CreatedAt = _clock.UtcNow,
        };
        _db.Departments.Add(department);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("DEPARTMENT_EXISTS", "已存在同名部门。");
        }
        return new DepartmentAdminDto(department.Id, department.Name, department.Active, department.SortOrder, 0, 0);
    }

    public async Task<DepartmentAdminDto> UpdateDepartmentAsync(long id, SaveDepartmentRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var department = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("DEPARTMENT_NOT_FOUND", "部门不存在。");
        var name = ValidateName(req.Name, "部门名称");
        var sortOrder = ValidateSortOrder(req.SortOrder);

        if (await _db.Departments.AnyAsync(d => d.Id != id && d.Name == name, ct))
        {
            throw AppException.Conflict("DEPARTMENT_EXISTS", "已存在同名部门。");
        }
        var activeUsers = await _db.Users.CountAsync(u => u.DepartmentId == id && u.Active, ct);
        if (!req.Active && activeUsers > 0)
        {
            throw AppException.Conflict("DEPARTMENT_HAS_ACTIVE_USERS", $"该部门下仍有 {activeUsers} 名启用成员，请先调整成员后再停用。");
        }

        department.Name = name;
        department.Active = req.Active;
        department.SortOrder = sortOrder;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("DEPARTMENT_EXISTS", "已存在同名部门。");
        }

        var sectionCount = await _db.Sections.CountAsync(s => s.DepartmentId == id, ct);
        return new DepartmentAdminDto(department.Id, department.Name, department.Active, department.SortOrder, sectionCount, activeUsers);
    }

    public async Task<IReadOnlyList<SectionAdminDto>> ListSectionsAsync(long? departmentId, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var query = _db.Sections.AsNoTracking().Include(s => s.Department).AsQueryable();
        if (departmentId.HasValue) query = query.Where(s => s.DepartmentId == departmentId.Value);
        var rows = await query.ToListAsync(ct);
        var userCounts = await _db.Users.AsNoTracking()
            .Where(u => u.Active && u.SectionId != null)
            .GroupBy(u => u.SectionId!.Value)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

        return rows
            .OrderBy(s => s.Department!.SortOrder).ThenBy(s => s.DepartmentId)
            .ThenBy(s => s.SortOrder).ThenBy(s => s.Id)
            .Select(s => new SectionAdminDto(
                s.Id, s.DepartmentId, s.Department?.Name ?? string.Empty, s.Name, s.Active, s.SortOrder,
                userCounts.GetValueOrDefault(s.Id)))
            .ToList();
    }

    public async Task<SectionAdminDto> CreateSectionAsync(SaveSectionRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        var name = ValidateName(req.Name, "科室名称");
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.Sections.AnyAsync(s => s.DepartmentId == req.DepartmentId && s.Name == name, ct))
        {
            throw AppException.Conflict("SECTION_EXISTS", "该部门下已存在同名科室。");
        }

        var section = new Section
        {
            DepartmentId = department.Id,
            Name = name,
            SortOrder = sortOrder,
            Active = req.Active,
            CreatedAt = _clock.UtcNow,
        };
        _db.Sections.Add(section);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("SECTION_EXISTS", "该部门下已存在同名科室。");
        }
        return new SectionAdminDto(section.Id, department.Id, department.Name, section.Name, section.Active, section.SortOrder, 0);
    }

    public async Task<SectionAdminDto> UpdateSectionAsync(long id, SaveSectionRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var section = await _db.Sections.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw AppException.NotFound("SECTION_NOT_FOUND", "科室不存在。");
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        var name = ValidateName(req.Name, "科室名称");
        var sortOrder = ValidateSortOrder(req.SortOrder);

        if (await _db.Sections.AnyAsync(s => s.Id != id && s.DepartmentId == req.DepartmentId && s.Name == name, ct))
        {
            throw AppException.Conflict("SECTION_EXISTS", "该部门下已存在同名科室。");
        }

        var activeUsers = await _db.Users.CountAsync(u => u.SectionId == id && u.Active, ct);
        var departmentChanged = section.DepartmentId != req.DepartmentId;
        if (activeUsers > 0 && (departmentChanged || !req.Active))
        {
            throw AppException.Conflict("SECTION_HAS_ACTIVE_USERS", $"该科室下仍有 {activeUsers} 名启用成员，不能停用或调整所属部门。");
        }

        section.DepartmentId = department.Id;
        section.Name = name;
        section.SortOrder = sortOrder;
        section.Active = req.Active;
        await _db.SaveChangesAsync(ct);

        return new SectionAdminDto(section.Id, department.Id, department.Name, section.Name, section.Active, section.SortOrder, activeUsers);
    }

    private async Task RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (user.Role != Roles.Admin) throw AppException.Forbidden("仅管理员可以访问系统配置。");
    }

    private static string ValidateName(string? value, string label)
    {
        var name = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(name)) throw AppException.BadRequest("VALIDATION_ERROR", $"{label}不能为空。");
        if (name.Length > 100) throw AppException.BadRequest("VALIDATION_ERROR", $"{label}不能超过 100 个字符。");
        return name;
    }

    private static int ValidateSortOrder(int sortOrder)
    {
        if (sortOrder < 0 || sortOrder > 9999)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "排序值需在 0 到 9999 之间。");
        }
        return sortOrder;
    }
}
