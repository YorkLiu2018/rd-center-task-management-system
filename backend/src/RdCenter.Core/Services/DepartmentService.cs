using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;

namespace RdCenter.Core.Services;

/// <summary>公开（登录可见）的部门/科室选项：仅返回启用中的记录。</summary>
public sealed class DepartmentService
{
    private readonly AppDbContext _db;

    public DepartmentService(AppDbContext db) => _db = db;

    public async Task<IReadOnlyList<DepartmentDto>> ListAsync(CancellationToken ct) =>
        await _db.Departments.AsNoTracking()
            .Where(d => d.Active)
            .OrderBy(d => d.SortOrder)
            .ThenBy(d => d.Id)
            .Select(d => new DepartmentDto(d.Id, d.Name, d.Active, d.SortOrder))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<SectionDto>> ListSectionsAsync(long? departmentId, CancellationToken ct)
    {
        var query = _db.Sections.AsNoTracking()
            .Include(s => s.Department)
            .Where(s => s.Active && s.Department!.Active);
        if (departmentId.HasValue) query = query.Where(s => s.DepartmentId == departmentId.Value);

        var rows = await query.ToListAsync(ct);
        return rows
            .OrderBy(s => s.Department!.SortOrder)
            .ThenBy(s => s.DepartmentId)
            .ThenBy(s => s.SortOrder)
            .ThenBy(s => s.Id)
            .Select(s => new SectionDto(
                s.Id, s.DepartmentId, s.Department?.Name ?? string.Empty, s.Name, s.Active, s.SortOrder))
            .ToList();
    }
}
