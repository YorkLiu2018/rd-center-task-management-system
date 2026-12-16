namespace RdCenter.Core.Contracts;

/// <summary>个人任务与工时趋势桶：任务按截止日期归集，工时按日志日期归集。</summary>
public sealed record PersonTrendBucket(
    string Key,
    string Label,
    DateOnly StartDate,
    DateOnly EndDate,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record PersonTrendResponse(
    long UserId,
    string UserName,
    string Granularity,
    DateOnly From,
    DateOnly To,
    IReadOnlyList<PersonTrendBucket> Buckets,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours);

public sealed record ReportQuery(
    string? Granularity,
    DateOnly? From,
    DateOnly? To,
    long? DepartmentId,
    long? SectionId,
    long? UserId,
    string? Role,
    long? ProjectId = null,
    string? AssigneeKeyword = null,
    string? DepartmentKeyword = null);

public sealed record ReportBucket(
    string Key,
    string Label,
    DateOnly StartDate,
    DateOnly EndDate,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record ReportDepartmentRow(
    long DepartmentId,
    string DepartmentName,
    int UserCount,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record ReportSectionRow(
    long SectionId,
    string SectionName,
    long DepartmentId,
    string DepartmentName,
    int UserCount,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record ReportProjectRow(
    long ProjectId,
    string CustomerName,
    string ProjectCode,
    string ProjectNumber,
    int UserCount,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record ReportUserRow(
    long UserId,
    string UserName,
    string Role,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount);

public sealed record ReportSummary(
    int TaskCount,
    int CompletedTaskCount,
    decimal PlannedHours,
    decimal ActualHours,
    int LogCount,
    int UserCount);

public sealed record WorkReportResponse(
    string Granularity,
    DateOnly From,
    DateOnly To,
    DateTime GeneratedAt,
    ReportSummary Summary,
    IReadOnlyList<ReportBucket> Buckets,
    IReadOnlyList<ReportDepartmentRow> Departments,
    IReadOnlyList<ReportSectionRow> Sections,
    IReadOnlyList<ReportProjectRow> Projects,
    IReadOnlyList<ReportUserRow> Users);
