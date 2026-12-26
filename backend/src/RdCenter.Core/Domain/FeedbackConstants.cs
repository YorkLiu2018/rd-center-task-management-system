namespace RdCenter.Core.Domain;

/// <summary>意见反馈状态常量。</summary>
public static class FeedbackStatuses
{
    public const string Pending = "pending";
    public const string InProgress = "in_progress";
    public const string Resolved = "resolved";

    public static readonly IReadOnlyList<string> All = new[] { Pending, InProgress, Resolved };

    public static bool IsValid(string? status) => status is not null && All.Contains(status);

    public static string Label(string? status) => status switch
    {
        Pending => "待处理",
        InProgress => "处理中",
        Resolved => "已解决",
        _ => "未知状态",
    };
}

/// <summary>意见反馈分类常量。</summary>
public static class FeedbackCategories
{
    public const string Issue = "issue";
    public const string Suggestion = "suggestion";
    public const string Other = "other";

    public static readonly IReadOnlyList<string> All = new[] { Issue, Suggestion, Other };

    public static bool IsValid(string? category) => category is not null && All.Contains(category);

    public static string Label(string? category) => category switch
    {
        Issue => "问题反馈",
        Suggestion => "改进建议",
        Other => "其他",
        _ => "其他",
    };
}
