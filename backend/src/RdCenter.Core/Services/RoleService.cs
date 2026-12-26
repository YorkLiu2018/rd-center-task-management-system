using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 角色配置：系统配置 → 角色管理（新增 / 改名 / 调整权限级别 / 启停 / 排序 / 删除未引用自定义角色）。
/// 角色编码稳定不变（内置 admin/manager/member，自定义 role_ 前缀）；权限按 Level（admin/manager/member）判定，
/// 成员管理中的角色下拉仅展示启用中的角色。
/// </summary>
public sealed class RoleService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public RoleService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    /// <summary>登录用户可见的全部角色（含停用角色，用于下拉过滤与历史成员角色名称展示）。</summary>
    public async Task<IReadOnlyList<RoleOptionDto>> ListOptionsAsync(CancellationToken ct) =>
        await _db.RoleConfigs.AsNoTracking()
            .OrderBy(r => r.SortOrder).ThenBy(r => r.Id)
            .Select(r => new RoleOptionDto(r.Id, r.Code, r.Name, r.Level, r.Active, r.SortOrder, r.IsSystem))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<RoleAdminDto>> ListAdminAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var rows = await _db.RoleConfigs.AsNoTracking()
            .OrderBy(r => r.SortOrder).ThenBy(r => r.Id)
            .ToListAsync(ct);
        var counts = await _db.Users.AsNoTracking()
            .GroupBy(u => u.Role)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return rows.Select(r => new RoleAdminDto(
            r.Id, r.Code, r.Name, r.Level, r.Active, r.SortOrder, r.IsSystem,
            counts.GetValueOrDefault(r.Code))).ToList();
    }

    public async Task<RoleAdminDto> CreateAsync(SaveRoleRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name);
        var level = ValidateLevel(req.Level);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.RoleConfigs.AnyAsync(r => r.Name == name, ct))
        {
            throw AppException.Conflict("ROLE_EXISTS", "已存在同名角色。");
        }
        var code = await GenerateCodeAsync(ct);
        var now = _clock.UtcNow;
        var entity = new RoleConfig
        {
            Code = code,
            Name = name,
            Level = level,
            Active = req.Active,
            SortOrder = sortOrder,
            IsSystem = false,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.RoleConfigs.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("ROLE_EXISTS", "已存在同名角色。");
        }
        return new RoleAdminDto(entity.Id, entity.Code, entity.Name, entity.Level, entity.Active, entity.SortOrder, entity.IsSystem, 0);
    }

    public async Task<RoleAdminDto> UpdateAsync(long id, SaveRoleRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.RoleConfigs.FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw AppException.NotFound("ROLE_NOT_FOUND", "角色不存在。");
        var name = ValidateName(req.Name);
        var level = ValidateLevel(req.Level);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.RoleConfigs.AnyAsync(r => r.Id != id && r.Name == name, ct))
        {
            throw AppException.Conflict("ROLE_EXISTS", "已存在同名角色。");
        }
        if (entity.IsSystem && !string.Equals(level, entity.Level, StringComparison.Ordinal))
        {
            throw AppException.Conflict("ROLE_SYSTEM_LEVEL_LOCKED", "内置角色的权限级别不能修改，可修改名称、启用状态或排序。");
        }
        if (entity.Active && !req.Active)
        {
            await EnsureOtherActiveExistsAsync(new[] { id }, ct);
        }
        var levelChanged = !string.Equals(level, entity.Level, StringComparison.Ordinal);
        if (levelChanged && entity.Level == Roles.Admin && level != Roles.Admin)
        {
            var adminCodes = await _db.GetRoleCodesForLevelAsync(Roles.Admin, ct);
            var roleUsers = await _db.Users.CountAsync(u => u.Active && u.Role == entity.Code, ct);
            var otherAdmins = await _db.Users.CountAsync(u => u.Active && adminCodes.Contains(u.Role) && u.Role != entity.Code, ct);
            if (otherAdmins == 0 && roleUsers > 0)
            {
                throw AppException.Conflict("LAST_ADMIN", "系统至少需要保留一名启用中的管理员。");
            }
        }

        entity.Name = name;
        entity.Level = level;
        entity.Active = req.Active;
        entity.SortOrder = sortOrder;
        entity.UpdatedAt = _clock.UtcNow;
        if (levelChanged)
        {
            // 权限级别变化后旧令牌中的角色声明可能过期，递增相关成员 TokenVersion 要求重新登录刷新权限。
            var users = await _db.Users.Where(u => u.Role == entity.Code).ToListAsync(ct);
            foreach (var user in users) user.TokenVersion += 1;
        }
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("ROLE_EXISTS", "已存在同名角色。");
        }
        var userCount = await _db.Users.AsNoTracking().CountAsync(u => u.Role == entity.Code, ct);
        return new RoleAdminDto(entity.Id, entity.Code, entity.Name, entity.Level, entity.Active, entity.SortOrder, entity.IsSystem, userCount);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.RoleConfigs.FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw AppException.NotFound("ROLE_NOT_FOUND", "角色不存在。");
        if (entity.IsSystem)
        {
            throw AppException.Conflict("ROLE_SYSTEM", "内置角色不能删除，可修改名称或停用。");
        }
        var userCount = await _db.Users.AsNoTracking().CountAsync(u => u.Role == entity.Code, ct);
        if (userCount > 0)
        {
            throw AppException.Conflict("ROLE_IN_USE", $"该角色已被 {userCount} 名成员引用，不能删除，请改为停用或先调整成员角色。");
        }
        if (entity.Active)
        {
            await EnsureOtherActiveExistsAsync(new[] { id }, ct);
        }
        _db.RoleConfigs.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<BatchUpdateResponse> BatchUpdateAsync(BatchRoleUpdateRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var changes = req.Changes ?? throw AppException.BadRequest("VALIDATION_ERROR", "缺少批量修改内容。");
        if (!changes.SetActive && !changes.SetSortOrder)
            throw AppException.BadRequest("VALIDATION_ERROR", "请至少选择一项要批量修改的属性。");
        if (changes.SetActive && !changes.Active.HasValue)
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择批量修改后的状态。");
        int? sortOrder = changes.SetSortOrder ? ValidateSortOrder(changes.SortOrder ?? -1) : null;
        var ids = (req.Ids ?? Array.Empty<long>()).Distinct().ToList();
        if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要批量修改的角色。");
        var targets = await _db.RoleConfigs.Where(r => ids.Contains(r.Id)).OrderBy(r => r.Id).ToListAsync(ct);
        if (targets.Count != ids.Count) throw AppException.NotFound("ROLE_NOT_FOUND", "部分所选角色不存在。");
        if (changes.SetActive && changes.Active == false)
        {
            await EnsureOtherActiveExistsAsync(ids, ct);
        }
        var now = _clock.UtcNow;
        foreach (var target in targets)
        {
            if (changes.SetActive) target.Active = changes.Active!.Value;
            if (sortOrder.HasValue) target.SortOrder = sortOrder.Value;
            target.UpdatedAt = now;
        }
        await _db.SaveChangesAsync(ct);
        return new BatchUpdateResponse(targets.Count);
    }

    private async Task EnsureOtherActiveExistsAsync(IReadOnlyCollection<long> excludedIds, CancellationToken ct)
    {
        var remaining = await _db.RoleConfigs.AsNoTracking()
            .CountAsync(r => r.Active && !excludedIds.Contains(r.Id), ct);
        if (remaining == 0)
        {
            throw AppException.Conflict("ROLE_REQUIRED", "至少保留一个启用的角色，供成员管理角色下拉选择。");
        }
    }

    private async Task<string> GenerateCodeAsync(CancellationToken ct)
    {
        for (var i = 0; i < 5; i++)
        {
            var code = "role_" + Guid.NewGuid().ToString("N")[..12];
            if (!await _db.RoleConfigs.AsNoTracking().AnyAsync(r => r.Code == code, ct)) return code;
        }
        throw new InvalidOperationException("无法生成唯一的角色编码。");
    }

    private async Task RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (await _db.GetRoleLevelAsync(user.Role, ct) != Roles.Admin)
        {
            throw AppException.Forbidden("仅管理员可以维护角色配置。");
        }
    }

    private static string ValidateName(string? value)
    {
        var name = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(name)) throw AppException.BadRequest("VALIDATION_ERROR", "角色名称不能为空。");
        if (name.Length > 64) throw AppException.BadRequest("VALIDATION_ERROR", "角色名称不能超过 64 个字符。");
        return name;
    }

    private static string ValidateLevel(string? value)
    {
        var level = (value ?? string.Empty).Trim().ToLowerInvariant();
        if (level is not (Roles.Admin or Roles.Manager or Roles.Member))
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "权限级别只能是 admin、manager 或 member。");
        }
        return level;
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
