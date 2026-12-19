namespace RdCenter.Core.Contracts;

public sealed record BoardTaskAnalyticsDto(
    int Total,
    int Todo,
    int InProgress,
    int Blocked,
    int Done,
    int Overdue,
    int Active);

public sealed record BoardTodoAnalyticsDto(
    int Total,
    int Open,
    int InProgress,
    int Done,
    int Closed,
    int Overdue);

public sealed record BoardDepartmentAnalyticsDto(
    long DepartmentId,
    string DepartmentName,
    int TaskTotal,
    int TaskTodo,
    int TaskInProgress,
    int TaskBlocked,
    int TaskDone,
    int TodoTotal,
    int TodoOpen,
    int TodoInProgress,
    int TodoDone,
    int TodoClosed);

public sealed record BoardAnalyticsResponse(
    DateOnly Date,
    long? DepartmentId,
    string? DepartmentName,
    BoardTaskAnalyticsDto Tasks,
    BoardTodoAnalyticsDto Todos,
    IReadOnlyList<BoardDepartmentAnalyticsDto> Departments);
