namespace RdCenter.Core.Contracts;

public sealed record TaskHistoryDto(
    long Id,
    string? FromStatus,
    string? ToStatus,
    DateTime ChangedAt,
    long ChangedById,
    string ChangedByName,
    string? Note);

public sealed record TaskDto(
    long Id,
    string Title,
    string? Description,
    long AssigneeId,
    string AssigneeName,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    long? ProjectId,
    string? CustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    string Status,
    string StatusLabel,
    decimal EstimatedHours,
    decimal ActualHours,
    decimal RemainingHours,
    int ProgressPercent,
    DateOnly DueDate,
    long? ParentTaskId,
    string? ParentTaskTitle,
    string? BlockedReason,
    DateTime? BlockedAt,
    decimal? BlockedDurationHours,
    bool Overdue,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    IReadOnlyList<TaskHistoryDto>? StatusHistory = null,
    IReadOnlyList<AttachmentDto>? Attachments = null);

public sealed record CreateTaskRequest(
    string? Title,
    string? Description,
    long AssigneeId,
    decimal EstimatedHours,
    DateOnly DueDate,
    long? ParentTaskId,
    long? ProjectId = null);

public sealed record UpdateTaskRequest(
    string? Title,
    string? Description,
    long AssigneeId,
    decimal EstimatedHours,
    DateOnly DueDate,
    long? ParentTaskId,
    long? ProjectId = null);

public sealed record ChangeTaskStatusRequest(
    string? ToStatus,
    string? BlockedReason,
    string? Note);

/// <summary>任务高级 / 模糊查询条件（由控制器从 query string 组装）。</summary>
public sealed record TaskQueryParams(
    long? AssigneeId,
    long? DepartmentId,
    long? SectionId,
    string? Status,
    string? Statuses,
    string? Search,
    string? Keyword,
    string? AssigneeKeyword,
    string? DepartmentKeyword,
    DateOnly? DueFrom,
    DateOnly? DueTo,
    bool? Overdue,
    long? ProjectId,
    int Page,
    int PageSize);
