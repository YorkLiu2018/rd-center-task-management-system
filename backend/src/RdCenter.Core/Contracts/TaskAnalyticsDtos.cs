namespace RdCenter.Core.Contracts;

public sealed record TaskStatusAnalyticsDto(
    int Total,
    int Todo,
    int InProgress,
    int Blocked,
    int Done,
    int Overdue,
    int Active);

public sealed record TaskOverdueAnalyticsDto(int Overdue, int OnTrack, int Done);

public sealed record TaskDepartmentAnalyticsDto(
    long DepartmentId,
    string DepartmentName,
    int Total,
    int Todo,
    int InProgress,
    int Blocked,
    int Done);

public sealed record TaskAssigneeAnalyticsDto(
    long UserId,
    string UserName,
    string? DepartmentName,
    string? SectionName,
    int Total,
    int Todo,
    int InProgress,
    int Blocked,
    int Done);

public sealed record TaskProjectAnalyticsDto(
    string Key,
    long? ProjectId,
    string ProjectLabel,
    int Total,
    int Todo,
    int InProgress,
    int Blocked,
    int Done);

public sealed record TaskAnalyticsResponse(
    DateOnly Date,
    long? DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    long? AssigneeId,
    string? AssigneeName,
    long? ProjectId,
    string? ProjectLabel,
    string? Keyword,
    string? Status,
    string? Statuses,
    bool? Overdue,
    DateOnly? DueFrom,
    DateOnly? DueTo,
    TaskStatusAnalyticsDto Tasks,
    TaskOverdueAnalyticsDto OverdueBreakdown,
    IReadOnlyList<TaskDepartmentAnalyticsDto> Departments,
    IReadOnlyList<TaskAssigneeAnalyticsDto> Assignees,
    IReadOnlyList<TaskProjectAnalyticsDto> Projects);
