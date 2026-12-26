namespace RdCenter.Core.Contracts;

/// <summary>意见反馈高级查询条件（由控制器从 query string 组装，列表 / 报表 / 导出 / 全选 ID 共用）。</summary>
public sealed record FeedbackQueryParams(
    string? Keyword,
    string? Category,
    string? Status,
    long? SubmitterId,
    long? DepartmentId,
    long? SectionId,
    string? SubmitterKeyword,
    string? DepartmentKeyword,
    DateOnly? From,
    DateOnly? To,
    int Page,
    int PageSize);

public sealed record FeedbackDto(
    long Id,
    string Title,
    string Content,
    string Category,
    string CategoryLabel,
    string Status,
    string StatusLabel,
    long SubmitterId,
    string SubmitterName,
    string SubmitterUsername,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    DateTime? ResolvedAt,
    long? ResolvedById,
    string? ResolvedByName,
    string? HandlerNote,
    bool CanEdit,
    bool CanManage);

public sealed record SaveFeedbackRequest(string? Title, string? Content, string? Category);

public sealed record UpdateFeedbackStatusRequest(string? Status, string? HandlerNote);

public sealed record FeedbackBatchStatusRequest(IReadOnlyList<long>? Ids, string? Status, string? HandlerNote);

public sealed record FeedbackBatchDeleteRequest(IReadOnlyList<long>? Ids);

public sealed record FeedbackSummaryAnalyticsDto(
    int Total,
    int Pending,
    int InProgress,
    int Resolved,
    double ResolvedRate);

public sealed record FeedbackCategoryAnalyticsDto(
    string Category,
    string Label,
    int Total,
    int Pending,
    int InProgress,
    int Resolved);

public sealed record FeedbackDepartmentAnalyticsDto(
    long DepartmentId,
    string DepartmentName,
    int Total,
    int Pending,
    int InProgress,
    int Resolved);

public sealed record FeedbackSubmitterAnalyticsDto(
    long UserId,
    string UserName,
    string? DepartmentName,
    string? SectionName,
    int Total,
    int Pending,
    int InProgress,
    int Resolved);

public sealed record FeedbackAnalyticsResponse(
    DateOnly Date,
    string? Keyword,
    string? Category,
    string? Status,
    long? SubmitterId,
    string? SubmitterName,
    long? DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    string? SubmitterKeyword,
    string? DepartmentKeyword,
    DateOnly? From,
    DateOnly? To,
    FeedbackSummaryAnalyticsDto Summary,
    IReadOnlyList<FeedbackCategoryAnalyticsDto> Categories,
    IReadOnlyList<FeedbackDepartmentAnalyticsDto> Departments,
    IReadOnlyList<FeedbackSubmitterAnalyticsDto> Submitters);
