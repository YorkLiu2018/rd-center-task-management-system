using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;

namespace RdCenter.Core.Services;

/// <summary>
/// 可配置角色的解析与权限级别辅助：内置角色作为兜底，自定义角色从 roles 表读取；
/// 服务层统一按权限级别（admin / manager / member）判断权限，避免硬编码角色编码。
/// </summary>
public static class RoleSupport
{
    private static readonly IReadOnlyDictionary<string, (string Name, string Level)> BuiltIns =
        new Dictionary<string, (string Name, string Level)>(StringComparer.Ordinal)
        {
            [Roles.Admin] = ("管理员", Roles.Admin),
            [Roles.Manager] = ("部门经理", Roles.Manager),
            [Roles.Member] = ("成员", Roles.Member),
        };

    public static async Task<(string Name, string Level)> ResolveRoleAsync(
        this AppDbContext db, string? code, CancellationToken ct)
    {
        var normalized = (code ?? string.Empty).Trim();
        if (normalized.Length > 0)
        {
            var row = await db.RoleConfigs.AsNoTracking()
                .Where(r => r.Code == normalized)
                .Select(r => new { r.Name, r.Level })
                .FirstOrDefaultAsync(ct);
            if (row is not null) return (row.Name, NormalizeLevel(row.Level));
        }
        if (normalized.Length > 0 && BuiltIns.TryGetValue(normalized, out var builtIn))
        {
            return builtIn;
        }
        return ("未知角色", Roles.Member);
    }

    public static async Task<string> GetRoleLevelAsync(this AppDbContext db, string? code, CancellationToken ct)
    {
        var (_, level) = await db.ResolveRoleAsync(code, ct);
        return level;
    }

    /// <summary>全部角色名称与权限级别映射（用于成员/负荷/看板等展示）；内置角色始终作为兜底存在。</summary>
    public static async Task<Dictionary<string, (string Name, string Level)>> GetRoleInfoMapAsync(
        this AppDbContext db, CancellationToken ct)
    {
        var result = new Dictionary<string, (string Name, string Level)>(StringComparer.Ordinal);
        var rows = await db.RoleConfigs.AsNoTracking()
            .Select(r => new { r.Code, r.Name, r.Level })
            .ToListAsync(ct);
        foreach (var row in rows)
        {
            result[row.Code] = (row.Name, NormalizeLevel(row.Level));
        }
        foreach (var pair in BuiltIns)
        {
            if (!result.ContainsKey(pair.Key)) result[pair.Key] = pair.Value;
        }
        return result;
    }

    /// <summary>返回拥有指定权限级别的全部角色编码（包括已停用角色，确保既有成员权限不回退）。</summary>
    public static async Task<HashSet<string>> GetRoleCodesForLevelAsync(
        this AppDbContext db, string level, CancellationToken ct)
    {
        var normalizedLevel = NormalizeLevel(level);
        var codes = await db.RoleConfigs.AsNoTracking()
            .Where(r => r.Level == normalizedLevel)
            .Select(r => r.Code)
            .ToListAsync(ct);
        var set = new HashSet<string>(codes, StringComparer.Ordinal);
        foreach (var pair in BuiltIns)
        {
            if (string.Equals(pair.Value.Level, normalizedLevel, StringComparison.Ordinal)) set.Add(pair.Key);
        }
        return set;
    }

    /// <summary>校验可分配给成员的角色：必须存在于角色配置；新分配或改选时必须是启用角色。</summary>
    public static async Task<string> RequireAssignableRoleAsync(
        this AppDbContext db, string? roleCode, string? currentRoleCode, CancellationToken ct)
    {
        var code = (roleCode ?? string.Empty).Trim();
        if (code.Length == 0)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择角色。");
        }
        var row = await db.RoleConfigs.AsNoTracking()
            .Where(r => r.Code == code)
            .Select(r => new { r.Code, r.Active })
            .FirstOrDefaultAsync(ct);
        if (row is null)
        {
            if (BuiltIns.ContainsKey(code)) return code;
            throw AppException.BadRequest("VALIDATION_ERROR", "角色不合法。");
        }
        var keepExisting = !string.IsNullOrWhiteSpace(currentRoleCode)
            && string.Equals(code, currentRoleCode.Trim(), StringComparison.Ordinal);
        if (!row.Active && !keepExisting)
        {
            throw AppException.BadRequest("ROLE_INACTIVE", "所选角色已停用，请选择其他启用中的角色。");
        }
        return row.Code;
    }

    public static async Task<string?> ValidateRoleFilterAsync(
        this AppDbContext db, string? role, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(role)) return null;
        var code = role.Trim();
        if (BuiltIns.ContainsKey(code)) return code;
        if (await db.RoleConfigs.AsNoTracking().AnyAsync(r => r.Code == code, ct)) return code;
        throw AppException.BadRequest("VALIDATION_ERROR", "角色筛选不合法。");
    }

    public static string NormalizeLevel(string? level)
    {
        var value = (level ?? string.Empty).Trim().ToLowerInvariant();
        return value is Roles.Admin or Roles.Manager or Roles.Member ? value : Roles.Member;
    }
}
