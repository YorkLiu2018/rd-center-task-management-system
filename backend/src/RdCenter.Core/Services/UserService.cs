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
            if (!await IsAdminAsync(actorUser, ct)) throw AppException.Forbidden("仅管理员可查看已停用账号。");
        }

        var query = _db.Users.AsNoTracking()
            .Include(u => u.Department).Include(u => u.Section)
            .Include(u => u.DirectLeader).Include(u => u.IndirectLeader)
            .AsQueryable();
        if (activeOnly) query = query.Where(u => u.Active);
        if (departmentId.HasValue) query = query.Where(u => u.DepartmentId == departmentId.Value);

        var rows = await query.OrderBy(u => u.DepartmentId).ThenBy(u => u.SectionId).ThenBy(u => u.Name).ToListAsync(ct);
        return rows.Select(ToDto).ToList();
    }

    /// <summary>成员分页 + 模糊查询（姓名/用户名/部门/科室），并支持直接领导 / 间接领导、项目等高级筛选。</summary>
    public async Task<PagedResult<UserDto>> SearchAsync(
        Actor actor, string? keyword, long? departmentId, long? sectionId, string? role,
        string? status, long? projectId, int page, int pageSize, CancellationToken ct,
        long? directLeaderId = null, long? indirectLeaderId = null)
    {
        var actorUser = await _db.RequireActiveUserAsync(actor, ct);
        var normalizedStatus = NormalizeStatus(status);
        if (normalizedStatus != "active" && !await IsAdminAsync(actorUser, ct))
        {
            throw AppException.Forbidden("仅管理员可查询已停用成员。");
        }
        var normalizedRole = await _db.ValidateRoleFilterAsync(role, ct);

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = BuildSearchQuery(keyword, departmentId, sectionId, normalizedRole, normalizedStatus, projectId,
            directLeaderId, indirectLeaderId);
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

    /// <summary>返回当前筛选条件下的全部成员 ID（管理员），用于成员管理「全选筛选结果」与反选。</summary>
    public async Task<IReadOnlyList<long>> SearchIdsAsync(
        Actor actor, string? keyword, long? departmentId, long? sectionId, string? role,
        string? status, long? projectId, long? directLeaderId, long? indirectLeaderId, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var normalizedStatus = NormalizeStatus(status);
        var normalizedRole = await _db.ValidateRoleFilterAsync(role, ct);
        var query = BuildSearchQuery(keyword, departmentId, sectionId, normalizedRole, normalizedStatus, projectId,
            directLeaderId, indirectLeaderId);
        return await query.OrderBy(u => u.Id).Select(u => u.Id).ToListAsync(ct);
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
        var role = await _db.RequireAssignableRoleAsync(req.Role, null, ct);
        var password = ValidatePassword(req.Password);
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        if (!department.Active) throw AppException.BadRequest("DEPARTMENT_INACTIVE", "所选部门已停用。");
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);
        var directLeader = await ResolveLeaderAsync(req.DirectLeaderId, null, "直接领导", ct);
        var indirectLeader = await ResolveLeaderAsync(req.IndirectLeaderId, null, "间接领导", ct);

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
            DirectLeaderId = directLeader?.Id,
            IndirectLeaderId = indirectLeader?.Id,
            Role = role,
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
            user.SectionId, section.Name, user.Role, user.Active,
            user.DirectLeaderId, directLeader?.Name, user.IndirectLeaderId, indirectLeader?.Name);
    }

    public async Task<UserDto> UpdateAsync(long id, UpdateUserRequest req, Actor actor, CancellationToken ct)
    {
        var admin = await RequireAdminAsync(actor, ct);
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id, ct)
            ?? throw AppException.NotFound("USER_NOT_FOUND", "成员不存在。");

        var name = ServiceSupport.RequireText(req.Name, "姓名", 64);
        var role = await _db.RequireAssignableRoleAsync(req.Role, user.Role, ct);
        var department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == req.DepartmentId, ct)
            ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
        if (id == admin.Id && !req.Active)
        {
            throw AppException.BadRequest("CANNOT_DEACTIVATE_SELF", "不能停用当前登录的管理员账号。");
        }

        var adminCodes = await _db.GetRoleCodesForLevelAsync(Roles.Admin, ct);
        var losesActiveAdmin = adminCodes.Contains(user.Role) && user.Active && (!adminCodes.Contains(role) || !req.Active);
        if (losesActiveAdmin)
        {
            var otherActiveAdmins = await _db.Users.CountAsync(u => u.Id != id && adminCodes.Contains(u.Role) && u.Active, ct);
            if (otherActiveAdmins == 0)
            {
                throw AppException.Conflict("LAST_ADMIN", "系统至少需要保留一名启用中的管理员。");
            }
        }
        var oldLevel = await _db.GetRoleLevelAsync(user.Role, ct);
        var newLevel = await _db.GetRoleLevelAsync(role, ct);

        var departmentChanged = user.DepartmentId != department.Id;
        if (departmentChanged && !department.Active)
        {
            throw AppException.BadRequest("DEPARTMENT_INACTIVE", "所选部门已停用。");
        }
        if (departmentChanged) user.DepartmentId = department.Id;
        var section = await ResolveSectionAsync(department.Id, req.SectionId, ct);
        var sectionChanged = user.SectionId != section.Id;
        var directLeader = await ResolveLeaderAsync(req.DirectLeaderId, id, "直接领导", ct);
        var indirectLeader = await ResolveLeaderAsync(req.IndirectLeaderId, id, "间接领导", ct);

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
            user.DirectLeaderId = directLeader?.Id;
            user.IndirectLeaderId = indirectLeader?.Id;
            user.Role = role;
            user.Active = req.Active;
            if (newHash is not null)
            {
                user.PasswordHash = newHash;
            }
            if (newHash is not null || !string.Equals(oldLevel, newLevel, StringComparison.Ordinal) || !req.Active)
            {
                user.TokenVersion += 1;
            }

            await _db.SaveChangesAsync(ct);

            if (departmentChanged || sectionChanged)
            {
                await SyncOrgChangeAsync(id, department.Id, section.Id, ct);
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
            user.SectionId, section.Name, user.Role, user.Active,
            user.DirectLeaderId, directLeader?.Name, user.IndirectLeaderId, indirectLeader?.Name);
    }

    /// <summary>
    /// 管理员批量修改成员配置：支持按勾选 IDs 或当前筛选结果（SelectAll）批量调整部门/科室、角色、状态、
    /// N+1 直接领导与 N+2 间接领导；仍保留不能停用自己与至少一名启用管理员的保护。
    /// </summary>
    public async Task<BatchUpdateResponse> BatchUpdateAsync(BatchUserUpdateRequest req, Actor actor, CancellationToken ct)
    {
        var admin = await RequireAdminAsync(actor, ct);
        var changes = req.Changes ?? throw AppException.BadRequest("VALIDATION_ERROR", "缺少批量修改内容。");
        var hasChange = changes.SetDepartment || changes.SetRole || changes.SetActive
            || changes.SetDirectLeader || changes.SetIndirectLeader;
        if (!hasChange) throw AppException.BadRequest("VALIDATION_ERROR", "请至少选择一项要批量修改的属性。");

        IQueryable<User> targetsQuery;
        if (req.SelectAll)
        {
            var normalizedStatus = NormalizeStatus(string.IsNullOrWhiteSpace(req.Status) ? "all" : req.Status);
            var normalizedRole = await _db.ValidateRoleFilterAsync(req.Role, ct);
            targetsQuery = BuildSearchQuery(req.Keyword, req.DepartmentId, req.SectionId, normalizedRole,
                normalizedStatus, req.ProjectId, req.DirectLeaderId, req.IndirectLeaderId, asNoTracking: false);
        }
        else
        {
            var ids = (req.Ids ?? Array.Empty<long>()).Distinct().ToList();
            if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要批量修改的成员。");
            targetsQuery = _db.Users.Include(u => u.DirectLeader).Include(u => u.IndirectLeader).Where(u => ids.Contains(u.Id));
        }

        var targets = await targetsQuery.OrderBy(u => u.Id).ToListAsync(ct);
        if (targets.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "当前条件下没有可修改的成员。");

        Department? department = null;
        Section? section = null;
        if (changes.SetDepartment)
        {
            if (!changes.DepartmentId.HasValue) throw AppException.BadRequest("VALIDATION_ERROR", "请选择批量修改后的部门。");
            department = await _db.Departments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == changes.DepartmentId.Value, ct)
                ?? throw AppException.BadRequest("DEPARTMENT_NOT_FOUND", "所选部门不存在。");
            if (!department.Active) throw AppException.BadRequest("DEPARTMENT_INACTIVE", "所选部门已停用。");
            section = await ResolveSectionAsync(department.Id, changes.SectionId, ct);
        }

        string? role = null;
        if (changes.SetRole)
        {
            role = await _db.RequireAssignableRoleAsync(changes.Role, null, ct);
        }

        bool? active = null;
        if (changes.SetActive)
        {
            if (!changes.Active.HasValue) throw AppException.BadRequest("VALIDATION_ERROR", "请选择批量修改后的账号状态。");
            active = changes.Active.Value;
        }

        User? directLeaderNew = null;
        var clearDirect = changes.SetDirectLeader && changes.ClearDirectLeader;
        if (changes.SetDirectLeader && !clearDirect)
        {
            if (!changes.DirectLeaderId.HasValue) throw AppException.BadRequest("VALIDATION_ERROR", "请选择直接领导或勾选清空。");
            directLeaderNew = await ResolveLeaderAsync(changes.DirectLeaderId, null, "直接领导", ct);
            if (targets.Any(t => t.Id == directLeaderNew!.Id))
            {
                throw AppException.BadRequest("LEADER_SELF", "直接领导不能是被修改成员本人。");
            }
        }
        User? indirectLeaderNew = null;
        var clearIndirect = changes.SetIndirectLeader && changes.ClearIndirectLeader;
        if (changes.SetIndirectLeader && !clearIndirect)
        {
            if (!changes.IndirectLeaderId.HasValue) throw AppException.BadRequest("VALIDATION_ERROR", "请选择间接领导或勾选清空。");
            indirectLeaderNew = await ResolveLeaderAsync(changes.IndirectLeaderId, null, "间接领导", ct);
            if (targets.Any(t => t.Id == indirectLeaderNew!.Id))
            {
                throw AppException.BadRequest("LEADER_SELF", "间接领导不能是被修改成员本人。");
            }
        }

        if (active == false && targets.Any(t => t.Id == admin.Id))
        {
            throw AppException.BadRequest("CANNOT_DEACTIVATE_SELF", "不能停用当前登录的管理员账号。");
        }
        var adminCodes = await _db.GetRoleCodesForLevelAsync(Roles.Admin, ct);
        bool LosesAdmin(User t) => adminCodes.Contains(t.Role) && t.Active
            && ((active == false) || (role is not null && !adminCodes.Contains(role)));
        var losesActiveAdmin = targets.Any(LosesAdmin);
        if (losesActiveAdmin)
        {
            var activeAdmins = await _db.Users.CountAsync(u => adminCodes.Contains(u.Role) && u.Active, ct);
            var losing = targets.Count(LosesAdmin);
            if (activeAdmins - losing < 1)
            {
                throw AppException.Conflict("LAST_ADMIN", "系统至少需要保留一名启用中的管理员。");
            }
        }
        var levelByRole = await _db.RoleConfigs.AsNoTracking()
            .Select(r => new { r.Code, r.Level })
            .ToDictionaryAsync(x => x.Code, x => x.Level, ct);

        var orgChanged = new List<(long UserId, long DepartmentId, long SectionId, bool Active)>();
        var now = _clock.UtcNow;
        foreach (var user in targets)
        {
            if (changes.SetActive)
            {
                if (active == false && user.Active) user.TokenVersion += 1;
                user.Active = active!.Value;
            }
            if (changes.SetRole)
            {
                var beforeLevel = RoleSupport.NormalizeLevel(levelByRole.GetValueOrDefault(user.Role, user.Role));
                var afterLevel = RoleSupport.NormalizeLevel(levelByRole.GetValueOrDefault(role!, role!));
                if (!string.Equals(beforeLevel, afterLevel, StringComparison.Ordinal)) user.TokenVersion += 1;
                user.Role = role!;
            }
            if (changes.SetDepartment)
            {
                if (user.DepartmentId != department!.Id || user.SectionId != section!.Id)
                {
                    user.DepartmentId = department.Id;
                    user.SectionId = section!.Id;
                    orgChanged.Add((user.Id, department.Id, section!.Id, user.Active));
                }
            }
            if (changes.SetDirectLeader)
            {
                user.DirectLeaderId = clearDirect ? null : directLeaderNew!.Id;
            }
            if (changes.SetIndirectLeader)
            {
                user.IndirectLeaderId = clearIndirect ? null : indirectLeaderNew!.Id;
            }
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            await _db.SaveChangesAsync(ct);
            foreach (var item in orgChanged)
            {
                await SyncOrgChangeAsync(item.UserId, item.DepartmentId, item.SectionId, ct);
            }
            await tx.CommitAsync(ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }

        var refresh = orgChanged.Where(x => x.Active).Select(x => x.UserId).ToArray();
        if (refresh.Length > 0)
        {
            await _board.RefreshUsersAsync(refresh, _clock.Today, ct);
        }

        return new BatchUpdateResponse(targets.Count);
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

    private IQueryable<User> BuildSearchQuery(
        string? keyword, long? departmentId, long? sectionId, string? normalizedRole,
        string normalizedStatus, long? projectId, long? directLeaderId, long? indirectLeaderId,
        bool asNoTracking = true)
    {
        var query = _db.Users
            .Include(u => u.Department).Include(u => u.Section)
            .Include(u => u.DirectLeader).Include(u => u.IndirectLeader)
            .AsQueryable();
        if (asNoTracking) query = query.AsNoTracking();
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
        if (directLeaderId.HasValue) query = query.Where(u => u.DirectLeaderId == directLeaderId.Value);
        if (indirectLeaderId.HasValue) query = query.Where(u => u.IndirectLeaderId == indirectLeaderId.Value);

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
        return query;
    }

    private static string NormalizeStatus(string? status)
    {
        var normalizedStatus = (status ?? "active").Trim().ToLowerInvariant();
        if (normalizedStatus is not ("active" or "inactive" or "all"))
        {
            throw AppException.BadRequest("INVALID_ACTIVE_FILTER", "成员状态筛选只能是 active、inactive 或 all。");
        }
        return normalizedStatus;
    }

    private async Task SyncOrgChangeAsync(long userId, long departmentId, long sectionId, CancellationToken ct)
    {
        // 人员调部门/科室后，同步其任务、任务历史、工时与看板快照的归属，保持组织维度口径一致。
        var taskIds = await _db.Tasks.AsNoTracking().Where(t => t.AssigneeId == userId).Select(t => t.Id).ToListAsync(ct);
        await _db.Tasks.Where(t => t.AssigneeId == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.DepartmentId, departmentId)
                .SetProperty(t => t.SectionId, sectionId), ct);
        if (taskIds.Count > 0)
        {
            await _db.TaskStatusHistories.Where(h => taskIds.Contains(h.TaskId))
                .ExecuteUpdateAsync(s => s
                    .SetProperty(h => h.DepartmentId, departmentId)
                    .SetProperty(h => h.SectionId, sectionId), ct);
        }
        await _db.WorkLogs.Where(w => w.UserId == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(w => w.DepartmentId, departmentId)
                .SetProperty(w => w.SectionId, sectionId), ct);
        await _db.BoardSnapshots.Where(s => s.UserId == userId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(s => s.DepartmentId, departmentId)
                .SetProperty(s => s.SectionId, sectionId), ct);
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

    private async Task<User?> ResolveLeaderAsync(long? leaderId, long? selfId, string label, CancellationToken ct)
    {
        if (!leaderId.HasValue) return null;
        if (selfId.HasValue && leaderId.Value == selfId.Value)
        {
            throw AppException.BadRequest("LEADER_SELF", $"{label}不能是成员本人。");
        }
        var leader = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == leaderId.Value, ct)
            ?? throw AppException.BadRequest("LEADER_NOT_FOUND", $"所选{label}不存在。");
        if (!leader.Active) throw AppException.BadRequest("LEADER_INACTIVE", $"所选{label}已停用。");
        return leader;
    }

    private async Task<User> RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (!await IsAdminAsync(user, ct)) throw AppException.Forbidden("仅管理员可以管理成员账号。");
        return user;
    }

    private async Task<bool> IsAdminAsync(User user, CancellationToken ct) =>
        await _db.GetRoleLevelAsync(user.Role, ct) == Roles.Admin;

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
            u.SectionId, u.Section?.Name, u.Role, u.Active,
            u.DirectLeaderId, u.DirectLeader?.Name, u.IndirectLeaderId, u.IndirectLeader?.Name);
}
