using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public sealed class UserService
{
    private static readonly Regex UsernamePattern = new("^[A-Za-z0-9_.-]{3,32}$", RegexOptions.Compiled);
    private const string TempUpper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private const string TempLower = "abcdefghijkmnpqrstuvwxyz";
    private const string TempDigits = "23456789";

    private readonly AppDbContext _db;
    private readonly PasswordHasher _hasher;
    private readonly IClock _clock;
    private readonly BoardService _board;

    public UserService(AppDbContext db, PasswordHasher hasher, IClock clock, BoardService board)
    {
        _db = db;
        _hasher = hasher;
        _clock = clock;
        _board = board;
    }

    public async Task<IReadOnlyList<UserDto>> ListAsync(bool activeOnly, long? departmentId, Actor actor, CancellationToken ct)
    {
        if (!activeOnly)
        {
            var actorUser = await _db.RequireActiveUserAsync(actor, ct);
            if (actorUser.Role != Roles.Admin) throw AppException.Forbidden("仅管理员可查看已停用账号。");
        }

        var query = _db.Users.AsNoTracking().Include(u => u.Department).Include(u => u.Section).AsQueryable();
        if (activeOnly) query = query.Where(u => u.Active);
        if (departmentId.HasValue) query = query.Where(u => u.DepartmentId == departmentId.Value);

        var rows = await query.OrderBy(u => u.DepartmentId).ThenBy(u => u.SectionId).ThenBy(u => u.Name).ToListAsync(ct);
        return rows.Select(ToDto).ToList();
    }

    /// <summary>成员分页 + 模糊查询（姓名/用户名/部门/科室），供成员管理、负责人搜索与报表筛选使用。</summary>
    public async Task<PagedResult<UserDto>> SearchAsync(
        Actor actor, string? keyword, long? departmentId, long? sectionId, string? role,
        string? status, long? projectId, int page, int pageSize, CancellationToken ct)
    {
        var actorUser = await _db.RequireActiveUserAsync(actor, ct);
        var normalizedStatus = (status ?? "active").Trim().ToLowerInvariant();
        if (normalizedStatus is not ("active" or "inactive" or "all"))
        {
            throw AppException.BadRequest("INVALID_ACTIVE_FILTER", "成员状态筛选只能是 active、inactive 或 all。");
        }
        if (normalizedStatus != "active" && actorUser.Role != Roles.Admin)
        {
            throw AppException.Forbidden("仅管理员可查询已停用成员。");
        }

        string? normalizedRole = null;
        if (!string.IsNullOrWhiteSpace(role))
        {
            normalizedRole = role.Trim();
            if (!Roles.IsValid(normalizedRole)) throw AppException.BadRequest("VALIDATION_ERROR", "角色筛选不合法。");
        }

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Users.AsNoTracking().Include(u => u.Department).Include(u => u.Section).AsQueryable();
        if (normalizedStatus == "active") query = query.Where(u => u.Active);
        else if (normalizedStatus == "inactive") query = query.Where(u => !u.Active);
        if (departmentId.HasValue) query = query.Where(u => u.DepartmentId == departmentId.Value);
        if (sectionId.HasValue) query = query.Where(u => u.SectionId == sectionId.Value);
        if (normalizedRole is not null) query = query.Where(u => u.Role == normalizedRole);
        if (projectId.HasValue)
        {
            var pid = projectId.Value;
            query = query.Where(u => _db.Tasks.Any(t => t.AssigneeId == u.Id && t.ProjectId == pid));
        }

        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var term = keyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(u =>
                u.Name.Contains(term) ||
                u.Username.Contains(term) ||
                (u.Section != null && u.Section.Name.Contains(term)) ||
                (u.Department != null && u.Department.Name.Contains(term)));
        }

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderBy(u => u.DepartmentId)
            .ThenBy(u => u.SectionId)
            .ThenBy(u => u.Name)
            .ThenBy(u => u.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return new PagedResult<UserDto>(rows.Select(ToDto).ToList(), page, pageSize, total);
    }

    public async Task<UserDto> CreateAsync(CreateUserRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);

        var username = req.Username?.Trim() ?? string.Empty;
        if (!UsernamePattern.IsMatch(username))
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "用户名需为 3-32 位字母、数字、下划线、点或短横线。");
        }
        var name = ServiceSupport.RequireText(req.Name, "姓名", 64);
        var role = req.Role?.Trim();
        if (!Roles.IsValid(role)) throw AppException.BadRequest("VALIDATION_ERROR", "角色不合法。");
        var password = ValidatePassword(req.Password);
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        if (!department.Active) throw AppException.BadRequest("DEPARTMENT_INACTIVE", "所选部门已停用。");
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);

        if (await _db.Users.AnyAsync(u => u.Username == username, ct))
        {
            throw AppException.Conflict("USERNAME_EXISTS", "该用户名已被使用。");
        }

        var user = new User
        {
            Username = username,
            Name = name,
            DepartmentId = department.Id,
            SectionId = section.Id,
            Role = role!,
            Active = req.Active,
            PasswordHash = _hasher.Hash(password),
            TokenVersion = 0,
            CreatedAt = _clock.UtcNow,
        };
        _db.Users.Add(user);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("USERNAME_EXISTS", "该用户名已被使用。");
        }

        return new UserDto(user.Id, user.Username, user.Name, user.DepartmentId, department.Name,
            user.SectionId, section.Name, user.Role, user.Active);
    }

    public async Task<UserDto> UpdateAsync(long id, UpdateUserRequest req, Actor actor, CancellationToken ct)
    {
        var admin = await RequireAdminAsync(actor, ct);
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id, ct)
            ?? throw AppException.NotFound("USER_NOT_FOUND", "成员不存在。");

        var name = ServiceSupport.RequireText(req.Name, "姓名", 64);
        var role = req.Role?.Trim();
        if (!Roles.IsValid(role)) throw AppException.BadRequest("VALIDATION_ERROR", "角色不合法。");
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        if (id == admin.Id && !req.Active)
        {
            throw AppException.BadRequest("CANNOT_DEACTIVATE_SELF", "不能停用当前登录的管理员账号。");
        }

        var losesActiveAdmin = user.Role == Roles.Admin && user.Active && (role != Roles.Admin || !req.Active);
        if (losesActiveAdmin)
        {
            var otherActiveAdmins = await _db.Users.CountAsync(u => u.Id != id && u.Role == Roles.Admin && u.Active, ct);
            if (otherActiveAdmins == 0)
            {
                throw AppException.Conflict("LAST_ADMIN", "系统至少需要保留一名启用中的管理员。");
            }
        }

        var departmentChanged = user.DepartmentId != department.Id;
        if (departmentChanged && !department.Active)
        {
            throw AppException.BadRequest("DEPARTMENT_INACTIVE", "所选部门已停用。");
        }
        if (departmentChanged) user.DepartmentId = department.Id;
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);
        var sectionChanged = user.SectionId != section.Id;

        string? newHash = null;
        if (!string.IsNullOrWhiteSpace(req.Password))
        {
            newHash = _hasher.Hash(ValidatePassword(req.Password));
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            user.Name = name;
            user.DepartmentId = department.Id;
            user.SectionId = section.Id;
            user.Role = role!;
            user.Active = req.Active;
            if (newHash is not null)
            {
                user.PasswordHash = newHash;
                user.TokenVersion += 1;
            }

            await _db.SaveChangesAsync(ct);

            if (departmentChanged || sectionChanged)
            {
                // 人员调部门/科室后，同步其任务、任务历史、工时与看板快照的归属，保持组织维度口径一致。
                var taskIds = await _db.Tasks.AsNoTracking().Where(t => t.AssigneeId == id).Select(t => t.Id).ToListAsync(ct);
                await _db.Tasks.Where(t => t.AssigneeId == id)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(t => t.DepartmentId, department.Id)
                        .SetProperty(t => t.SectionId, section.Id), ct);
                if (taskIds.Count > 0)
                {
                    await _db.TaskStatusHistories.Where(h => taskIds.Contains(h.TaskId))
                        .ExecuteUpdateAsync(s => s
                            .SetProperty(h => h.DepartmentId, department.Id)
                            .SetProperty(h => h.SectionId, section.Id), ct);
                }
                await _db.WorkLogs.Where(w => w.UserId == id)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(w => w.DepartmentId, department.Id)
                        .SetProperty(w => w.SectionId, section.Id), ct);
                await _db.BoardSnapshots.Where(s => s.UserId == id)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(s => s.DepartmentId, department.Id)
                        .SetProperty(s => s.SectionId, section.Id), ct);
            }

            await tx.CommitAsync(ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }

        if ((departmentChanged || sectionChanged) && user.Active)
        {
            await _board.RefreshUsersAsync(new[] { id }, _clock.Today, ct);
        }

        return new UserDto(user.Id, user.Username, user.Name, user.DepartmentId, department.Name,
            user.SectionId, section.Name, user.Role, user.Active);
    }

    /// <summary>管理员修改指定密码（mode=set）或复位为随机临时密码（mode=reset）；同时递增 TokenVersion 使旧令牌立即失效。</summary>
    public async Task<ResetPasswordResponse> ResetPasswordAsync(long userId, ResetPasswordRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw AppException.NotFound("USER_NOT_FOUND", "成员不存在。");

        var mode = req.Mode?.Trim().ToLowerInvariant();
        if (mode is not ("set" or "reset"))
        {
            throw AppException.BadRequest("INVALID_RESET_MODE", "密码操作模式只能是 set（指定新密码）或 reset（复位临时密码）。");
        }

        string? temporaryPassword = null;
        string password;
        if (mode == "set")
        {
            password = ValidatePassword(req.NewPassword);
        }
        else
        {
            temporaryPassword = GenerateTemporaryPassword();
            password = temporaryPassword;
        }

        user.PasswordHash = _hasher.Hash(password);
        user.TokenVersion += 1;
        await _db.SaveChangesAsync(ct);
        return new ResetPasswordResponse(mode, temporaryPassword);
    }

    private async Task<Section> ResolveSectionAsync(long departmentId, long? sectionId, CancellationToken ct)
    {
        if (!sectionId.HasValue) throw AppException.BadRequest("SECTION_REQUIRED", "请选择所属科室。");
        var section = await _db.Sections.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sectionId.Value, ct)
            ?? throw AppException.BadRequest("SECTION_NOT_FOUND", "所选科室不存在。");
        if (section.DepartmentId != departmentId)
        {
            throw AppException.BadRequest("SECTION_DEPARTMENT_MISMATCH", "所选科室不属于该部门。");
        }
        if (!section.Active) throw AppException.BadRequest("SECTION_INACTIVE", "所选科室已停用。");
        return section;
    }

    private async Task<User> RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (user.Role != Roles.Admin) throw AppException.Forbidden("仅管理员可以管理成员账号。");
        return user;
    }

    private static string ValidatePassword(string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 8 || password.Length > 72)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "密码长度需为 8-72 位。");
        }
        return password;
    }

    private static string GenerateTemporaryPassword(int length = 12)
    {
        const string all = TempUpper + TempLower + TempDigits;
        var chars = new char[length];
        chars[0] = TempUpper[RandomNumberGenerator.GetInt32(TempUpper.Length)];
        chars[1] = TempLower[RandomNumberGenerator.GetInt32(TempLower.Length)];
        chars[2] = TempDigits[RandomNumberGenerator.GetInt32(TempDigits.Length)];
        for (var i = 3; i < length; i++)
        {
            chars[i] = all[RandomNumberGenerator.GetInt32(all.Length)];
        }
        for (var i = length - 1; i > 0; i--)
        {
            var j = RandomNumberGenerator.GetInt32(i + 1);
            (chars[i], chars[j]) = (chars[j], chars[i]);
        }
        return new string(chars);
    }

    private static UserDto ToDto(User u) =>
        new(u.Id, u.Username, u.Name, u.DepartmentId, u.Department?.Name ?? string.Empty,
            u.SectionId, u.Section?.Name, u.Role, u.Active);
}
