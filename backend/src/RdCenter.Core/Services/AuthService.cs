using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;

namespace RdCenter.Core.Services;

public sealed class AuthService
{
    private readonly AppDbContext _db;
    private readonly PasswordHasher _hasher;

    public AuthService(AppDbContext db, PasswordHasher hasher)
    {
        _db = db;
        _hasher = hasher;
    }

    /// <summary>校验用户名/密码与账号状态；成功后返回用户、角色名称/权限级别与部门/科室信息，由 API 层签发 JWT。</summary>
    public async Task<(User User, string DepartmentName, string? SectionName, string RoleName, string RoleLevel)> AuthenticateAsync(string? username, string? password, CancellationToken ct)
    {
        var name = username?.Trim();
        if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(password))
        {
            throw AppException.Unauthorized("INVALID_CREDENTIALS", "请输入用户名和密码。");
        }

        var user = await _db.Users.AsNoTracking()
            .Include(u => u.Department)
            .Include(u => u.Section)
            .FirstOrDefaultAsync(u => u.Username == name, ct);

        if (user is null || !_hasher.Verify(password, user.PasswordHash) || !user.Active)
        {
            throw AppException.Unauthorized("INVALID_CREDENTIALS", "用户名或密码错误，或账号已停用。");
        }

        var (roleName, roleLevel) = await _db.ResolveRoleAsync(user.Role, ct);
        return (user, user.Department?.Name ?? string.Empty, user.Section?.Name, roleName, roleLevel);
    }

    public async Task<CurrentUserDto> GetCurrentUserAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking()
            .Include(u => u.Department)
            .Include(u => u.Section)
            .FirstOrDefaultAsync(u => u.Id == actor.UserId, ct);
        if (user is null || !user.Active)
        {
            throw AppException.Unauthorized("ACCOUNT_DISABLED", "账号不存在或已停用，请重新登录。");
        }

        var (roleName, roleLevel) = await _db.ResolveRoleAsync(user.Role, ct);
        return new CurrentUserDto(
            user.Id, user.Username, user.Name, user.Role, user.DepartmentId,
            user.Department?.Name ?? string.Empty, user.SectionId, user.Section?.Name, roleName, roleLevel);
    }
}
