namespace RdCenter.Core.Contracts;

public sealed record WorkLogDto(
    long Id,
    long TaskId,
    string TaskTitle,
    long UserId,
    string UserName,
    long DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    long? ProjectId,
    string? ProjectCustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    DateOnly LogDate,
    decimal Hours,
    string? Note,
    DateTime CreatedAt,
    DateTime UpdatedAt);

public sealed record CreateWorkLogRequest(long TaskId, DateOnly LogDate, decimal Hours, string? Note);

/// <summary>更新工时时不允许改任务归属（task_id 不可变），因此没有 TaskId 字段。</summary>
public sealed record UpdateWorkLogRequest(DateOnly LogDate, decimal Hours, string? Note);

public sealed record WorkLogQueryParams(
    long? UserId,
    long? TaskId,
    DateOnly? From,
    DateOnly? To,
    long? DepartmentId,
    long? SectionId,
    string? Keyword,
    long? ProjectId,
    int Page,
    int PageSize,
    string? UserKeyword = null,
    string? DepartmentKeyword = null,
    decimal? HoursMin = null,
    decimal? HoursMax = null);
