namespace RdCenter.Core.Contracts;

public sealed record MeetingTodoAnalyticsDto(
    int Total,
    int Open,
    int InProgress,
    int Done,
    int Closed,
    int Overdue);

public sealed record MeetingTypeAnalyticsDto(
    string MeetingType,
    string MeetingTypeName,
    int Count,
    int TodoTotal,
    int TodoOpen,
    int TodoInProgress,
    int TodoDone,
    int TodoClosed);

public sealed record MeetingDepartmentAnalyticsDto(
    long DepartmentId,
    string DepartmentName,
    int MeetingCount,
    int TodoTotal,
    int TodoOpen,
    int TodoInProgress,
    int TodoDone,
    int TodoClosed);

public sealed record MeetingAssigneeAnalyticsDto(
    long AssigneeId,
    string AssigneeName,
    string? DepartmentName,
    string? SectionName,
    int TodoTotal,
    int TodoOpen,
    int TodoInProgress,
    int TodoDone,
    int TodoClosed);

public sealed record MeetingAnalyticsResponse(
    DateOnly From,
    DateOnly To,
    long? DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    long? ProjectId,
    string? ProjectLabel,
    long? AssigneeId,
    string? AssigneeName,
    string? MeetingType,
    string? MeetingTypeName,
    string? TodoStatus,
    string? Keyword,
    int MeetingTotal,
    int TypeCount,
    int DepartmentCount,
    int ProjectCount,
    MeetingTodoAnalyticsDto Todos,
    IReadOnlyList<MeetingTypeAnalyticsDto> Types,
    IReadOnlyList<MeetingDepartmentAnalyticsDto> Departments,
    IReadOnlyList<MeetingAssigneeAnalyticsDto> Assignees);
