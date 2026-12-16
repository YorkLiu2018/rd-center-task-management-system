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
    string? SectionName);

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
    bool Active);

public sealed record CreateUserRequest(
    string? Username,
    string? Name,
    long DepartmentId,
    long? SectionId,
    string? Role,
    string? Password,
    bool Active = true);

public sealed record UpdateUserRequest(
    string? Name,
    long DepartmentId,
    long? SectionId,
    string? Role,
    bool Active,
    string? Password);

/// <summary>管理员修改/复位密码：mode=set 时使用 newPassword；mode=reset 时由服务端生成临时密码并在响应中返回一次。</summary>
public sealed record ResetPasswordRequest(string? Mode, string? NewPassword);

public sealed record ResetPasswordResponse(string Mode, string? TemporaryPassword);

public sealed record PagedResult<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total);

public sealed record ErrorResponse(string Code, string Message, IReadOnlyDictionary<string, string[]>? Errors = null);

public sealed record HealthResponse(string Status, string Database, DateTime Time);
