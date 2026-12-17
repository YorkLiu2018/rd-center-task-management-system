namespace RdCenter.Core.Contracts;

public sealed record DepartmentAdminDto(
    long Id,
    string Name,
    bool Active,
    int SortOrder,
    int SectionCount,
    int ActiveUserCount);

public sealed record SaveDepartmentRequest(string? Name, int SortOrder, bool Active);

public sealed record BatchDepartmentChanges(bool SetActive = false, bool? Active = null, bool SetSortOrder = false, int? SortOrder = null);
public sealed record BatchDepartmentUpdateRequest(IReadOnlyList<long>? Ids, BatchDepartmentChanges? Changes);

public sealed record BatchSectionChanges(
    bool SetActive = false, bool? Active = null,
    bool SetSortOrder = false, int? SortOrder = null);
public sealed record BatchSectionUpdateRequest(IReadOnlyList<long>? Ids, BatchSectionChanges? Changes);

public sealed record BatchProjectChanges(bool SetActive = false, bool? Active = null, bool SetSortOrder = false, int? SortOrder = null);
public sealed record BatchProjectUpdateRequest(IReadOnlyList<long>? Ids, BatchProjectChanges? Changes);

public sealed record SectionAdminDto(
    long Id,
    long DepartmentId,
    string DepartmentName,
    string Name,
    bool Active,
    int SortOrder,
    int ActiveUserCount);

public sealed record SaveSectionRequest(long DepartmentId, string? Name, int SortOrder, bool Active);

public sealed record ContactDto(string DeveloperName, string Email, string Version = "");

public sealed record UpdateContactRequest(string? DeveloperName, string? Email);

/// <summary>
/// 首次登录默认管理员提示：仅当启用中的管理员仍使用内置默认初始密码时 Show=true，
/// 并返回默认账号、密码与归属信息；修改密码后 Show=false。
/// </summary>
public sealed record InitialAdminHintDto(
    bool Show,
    string? Username,
    string? Name,
    string? Password,
    string? DepartmentName,
    string? SectionName);
