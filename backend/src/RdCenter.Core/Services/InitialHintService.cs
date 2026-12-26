using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;

namespace RdCenter.Core.Services;

/// <summary>
/// 首次登录默认管理员提示：仅当某个启用中的管理员仍在使用系统内置默认初始密码时，
/// 才在登录页提示默认账号与密码；管理员修改密码后提示自动消失。
/// 不新增数据库字段：直接校验当前密码哈希是否仍等于默认初始密码。
/// </summary>
public sealed class InitialHintService
{
    /// <summary>生产环境 BootstrapAdmin 未显式配置密码时使用的默认初始密码。</summary>
    public const string DefaultBootstrapPassword = "Admin@123";

    /// <summary>本地 Development 演示数据使用的默认密码。</summary>
    public const string DemoPassword = "Demo@123";

    private static readonly string[] DefaultPasswords = { DefaultBootstrapPassword, DemoPassword };

    private readonly AppDbContext _db;
    private readonly PasswordHasher _hasher;

    public InitialHintService(AppDbContext db, PasswordHasher hasher)
    {
        _db = db;
        _hasher = hasher;
    }

    public async Task<InitialAdminHintDto> GetAsync(CancellationToken ct)
    {
        var adminCodes = await _db.GetRoleCodesForLevelAsync(Roles.Admin, ct);
        var admins = await _db.Users.AsNoTracking()
            .Where(u => adminCodes.Contains(u.Role) && u.Active)
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                u.Username,
                u.Name,
                u.PasswordHash,
                DepartmentName = u.Department != null ? u.Department.Name : null,
                SectionName = u.Section != null ? u.Section.Name : null,
            })
            .Take(5)
            .ToListAsync(ct);

        foreach (var admin in admins)
        {
            foreach (var candidate in DefaultPasswords)
            {
                if (_hasher.Verify(candidate, admin.PasswordHash))
                {
                    return new InitialAdminHintDto(
                        true,
                        admin.Username,
                        admin.Name,
                        candidate,
                        admin.DepartmentName,
                        admin.SectionName);
                }
            }
        }

        return new InitialAdminHintDto(false, null, null, null, null, null);
    }
}
