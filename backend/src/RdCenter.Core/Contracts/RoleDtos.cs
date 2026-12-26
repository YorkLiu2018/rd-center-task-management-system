namespace RdCenter.Core.Contracts;

public sealed record RoleOptionDto(
    long Id,
    string Code,
    string Name,
    string Level,
    bool Active,
    int SortOrder,
    bool IsSystem);

public sealed record RoleAdminDto(
    long Id,
    string Code,
    string Name,
    string Level,
    bool Active,
    int SortOrder,
    bool IsSystem,
    int UserCount);

public sealed record SaveRoleRequest(string? Name, string? Level, int SortOrder, bool Active);

public sealed record BatchRoleChanges(
    bool SetActive = false,
    bool? Active = null,
    bool SetSortOrder = false,
    int? SortOrder = null);

public sealed record BatchRoleUpdateRequest(IReadOnlyList<long>? Ids, BatchRoleChanges? Changes);
