namespace RdCenter.Core.Contracts;

public sealed record SummaryBucket(
    string Key,
    string Label,
    DateOnly StartDate,
    DateOnly EndDate,
    decimal Hours,
    int LogCount);

public sealed record SummaryUserRow(
    long UserId,
    string UserName,
    long DepartmentId,
    string DepartmentName,
    decimal Hours,
    int LogCount);

public sealed record WorkHoursSummaryResponse(
    string Granularity,
    DateOnly From,
    DateOnly To,
    decimal TotalHours,
    int TotalLogs,
    IReadOnlyList<SummaryBucket> Buckets,
    IReadOnlyList<SummaryUserRow> Users);
