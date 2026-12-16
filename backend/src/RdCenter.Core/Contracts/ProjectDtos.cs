namespace RdCenter.Core.Contracts;

public sealed record ProjectDto(
    long Id,
    string CustomerName,
    string ProjectCode,
    string ProjectNumber,
    bool Active,
    int SortOrder);

public sealed record ProjectAdminDto(
    long Id,
    string CustomerName,
    string ProjectCode,
    string ProjectNumber,
    bool Active,
    int SortOrder,
    int TaskCount);

public sealed record SaveProjectRequest(
    string? CustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    int SortOrder,
    bool Active);
