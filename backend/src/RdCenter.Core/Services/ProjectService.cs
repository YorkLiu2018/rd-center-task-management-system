using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>客户项目：以项目为单位整体配置客户名称、项目代号、项目编号；任务可选择归属项目。</summary>
public sealed class ProjectService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public ProjectService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<IReadOnlyList<ProjectDto>> ListPublicAsync(bool includeInactive, CancellationToken ct)
    {
        var query = _db.Projects.AsNoTracking();
        if (!includeInactive) query = query.Where(p => p.Active);
        return await query
            .OrderBy(p => p.SortOrder).ThenBy(p => p.Id)
            .Select(p => new ProjectDto(p.Id, p.CustomerName, p.ProjectCode, p.ProjectNumber, p.Active, p.SortOrder))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ProjectAdminDto>> ListAdminAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var projects = await _db.Projects.AsNoTracking()
            .OrderBy(p => p.SortOrder).ThenBy(p => p.Id).ToListAsync(ct);
        var taskCounts = await _db.Tasks.AsNoTracking()
            .Where(t => t.ProjectId != null)
            .GroupBy(t => t.ProjectId!.Value)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return projects.Select(p => new ProjectAdminDto(
            p.Id, p.CustomerName, p.ProjectCode, p.ProjectNumber, p.Active, p.SortOrder,
            taskCounts.GetValueOrDefault(p.Id))).ToList();
    }

    public async Task<ProjectAdminDto> CreateAsync(SaveProjectRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var (customerName, projectCode, projectNumber) = Validate(req);
        await EnsureUniqueAsync(null, projectCode, projectNumber, ct);
        var project = new Project
        {
            CustomerName = customerName,
            ProjectCode = projectCode,
            ProjectNumber = projectNumber,
            Active = req.Active,
            SortOrder = ValidateSortOrder(req.SortOrder),
            CreatedAt = _clock.UtcNow,
        };
        _db.Projects.Add(project);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("PROJECT_CODE_EXISTS", "项目代号或项目编号已存在。");
        }
        return new ProjectAdminDto(project.Id, project.CustomerName, project.ProjectCode, project.ProjectNumber,
            project.Active, project.SortOrder, 0);
    }

    public async Task<ProjectAdminDto> UpdateAsync(long id, SaveProjectRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var project = await _db.Projects.FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw AppException.NotFound("PROJECT_NOT_FOUND", "项目不存在。");
        var (customerName, projectCode, projectNumber) = Validate(req);
        await EnsureUniqueAsync(id, projectCode, projectNumber, ct);
        project.CustomerName = customerName;
        project.ProjectCode = projectCode;
        project.ProjectNumber = projectNumber;
        project.Active = req.Active;
        project.SortOrder = ValidateSortOrder(req.SortOrder);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("PROJECT_CODE_EXISTS", "项目代号或项目编号已存在。");
        }
        var taskCount = await _db.Tasks.CountAsync(t => t.ProjectId == id, ct);
        return new ProjectAdminDto(project.Id, project.CustomerName, project.ProjectCode, project.ProjectNumber,
            project.Active, project.SortOrder, taskCount);
    }

    public async Task<BatchUpdateResponse> BatchUpdateAsync(BatchProjectUpdateRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var changes = req.Changes ?? throw AppException.BadRequest("VALIDATION_ERROR", "缺少批量修改内容。");
        if (!changes.SetActive && !changes.SetSortOrder)
            throw AppException.BadRequest("VALIDATION_ERROR", "请至少选择一项要批量修改的属性。");
        if (changes.SetActive && !changes.Active.HasValue)
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择批量修改后的状态。");
        int? sortOrder = changes.SetSortOrder ? ValidateSortOrder(changes.SortOrder ?? -1) : null;
        var ids = (req.Ids ?? Array.Empty<long>()).Distinct().ToList();
        if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要批量修改的项目。");
        var targets = await _db.Projects.Where(p => ids.Contains(p.Id)).OrderBy(p => p.Id).ToListAsync(ct);
        if (targets.Count != ids.Count) throw AppException.NotFound("PROJECT_NOT_FOUND", "部分所选项目不存在。");
        foreach (var project in targets)
        {
            if (changes.SetActive) project.Active = changes.Active!.Value;
            if (sortOrder.HasValue) project.SortOrder = sortOrder.Value;
        }
        await _db.SaveChangesAsync(ct);
        return new BatchUpdateResponse(targets.Count);
    }

    /// <summary>任务创建/更新时校验项目：可为空；不存在报错；已停用项目不允许新关联（保留原关联可编辑）。</summary>
    public async Task<long?> ResolveForTaskAsync(long? projectId, long? currentProjectId, CancellationToken ct)
    {
        if (!projectId.HasValue) return null;
        var project = await _db.Projects.AsNoTracking().FirstOrDefaultAsync(p => p.Id == projectId.Value, ct)
            ?? throw AppException.BadRequest("PROJECT_NOT_FOUND", "所选项目不存在。");
        if (!project.Active && project.Id != currentProjectId)
        {
            throw AppException.BadRequest("PROJECT_INACTIVE", "所选项目已停用，请选择其他启用中的项目。");
        }
        return project.Id;
    }

    private static (string CustomerName, string ProjectCode, string ProjectNumber) Validate(SaveProjectRequest req)
    {
        var customerName = ServiceSupport.RequireText(req.CustomerName, "客户名称", 100);
        var projectCode = ServiceSupport.RequireText(req.ProjectCode, "项目代号", 64);
        var projectNumber = ServiceSupport.RequireText(req.ProjectNumber, "项目编号", 64);
        return (customerName, projectCode, projectNumber);
    }

    private static int ValidateSortOrder(int sortOrder)
    {
        if (sortOrder < 0 || sortOrder > 9999)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "排序需为 0-9999 的整数。");
        }
        return sortOrder;
    }

    private async Task EnsureUniqueAsync(long? currentId, string projectCode, string projectNumber, CancellationToken ct)
    {
        var query = _db.Projects.AsNoTracking();
        if (currentId.HasValue) query = query.Where(p => p.Id != currentId.Value);
        if (await query.AnyAsync(p => p.ProjectCode == projectCode, ct))
        {
            throw AppException.Conflict("PROJECT_CODE_EXISTS", "项目代号已存在。");
        }
        if (await query.AnyAsync(p => p.ProjectNumber == projectNumber, ct))
        {
            throw AppException.Conflict("PROJECT_NUMBER_EXISTS", "项目编号已存在。");
        }
    }

    private async Task RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (await _db.GetRoleLevelAsync(user.Role, ct) != Roles.Admin)
        {
            throw AppException.Forbidden("仅管理员可以维护项目配置。");
        }
    }
}
