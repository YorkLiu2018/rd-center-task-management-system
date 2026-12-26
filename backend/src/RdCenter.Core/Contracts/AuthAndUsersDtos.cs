namespace RdCenter.Core.Contracts;

public sealed record LoginRequest(string? Username, string? Password);

public sealed record LoginResponse(string Token, DateTime ExpiresAt, CurrentUserDto User);

public sealed record CurrentUserDto(
    long Id,
    string Username,
    string Name,
    string Role,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    string? RoleName = null,
    string? RoleLevel = null);

/// <summary>从 JWT 解析出的操作者身份；服务层仍会回查数据库确认账号有效、令牌版本与最新部门/科室/角色。</summary>
public sealed record Actor(long UserId);

public sealed record DepartmentDto(long Id, string Name, bool Active, int SortOrder);

public sealed record SectionDto(long Id, long DepartmentId, string DepartmentName, string Name, bool Active, int SortOrder);

public sealed record UserDto(
    long Id,
    string Username,
    string Name,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    string Role,
    bool Active,
    long? DirectLeaderId = null,
    string? DirectLeaderName = null,
    long? IndirectLeaderId = null,
    string? IndirectLeaderName = null);

public sealed record CreateUserRequest(
    string? Username,
    string? Name,
    long DepartmentId,
    long? SectionId,
    string? Role,
    string? Password,
    bool Active = true,
    long? DirectLeaderId = null,
    long? IndirectLeaderId = null);

public sealed record UpdateUserRequest(
    string? Name,
    long DepartmentId,
    long? SectionId,
    string? Role,
    bool Active,
    string? Password,
    long? DirectLeaderId = null,
    long? IndirectLeaderId = null);

/// <summary>成员批量修改的可选配置项：仅 Set* 为 true 的字段会被写入。</summary>
public sealed record UserBatchChanges(
    bool SetDepartment = false,
    long? DepartmentId = null,
    long? SectionId = null,
    bool SetRole = false,
    string? Role = null,
    bool SetActive = false,
    bool? Active = null,
    bool SetDirectLeader = false,
    long? DirectLeaderId = null,
    bool ClearDirectLeader = false,
    bool SetIndirectLeader = false,
    long? IndirectLeaderId = null,
    bool ClearIndirectLeader = false);

/// <summary>成员批量修改请求：SelectAll=true 时按筛选条件作用于全部匹配成员，否则仅作用于 Ids。</summary>
public sealed record BatchUserUpdateRequest(
    IReadOnlyList<long>? Ids,
    bool SelectAll,
    string? Keyword,
    long? DepartmentId,
    long? SectionId,
    string? Role,
    string? Status,
    long? ProjectId,
    long? DirectLeaderId,
    long? IndirectLeaderId,
    UserBatchChanges? Changes);

public sealed record BatchUpdateResponse(int Affected);

/// <summary>管理员修改/复位密码：mode=set 时使用 newPassword；mode=reset 时由服务端生成临时密码并在响应中返回一次。</summary>
public sealed record ResetPasswordRequest(string? Mode, string? NewPassword);

public sealed record ResetPasswordResponse(string Mode, string? TemporaryPassword);

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

public sealed record ErrorResponse(string Code, string Message, IReadOnlyDictionary<string, string[]>? Errors = null);

public sealed record HealthResponse(string Status, string Database, DateTime Time);
