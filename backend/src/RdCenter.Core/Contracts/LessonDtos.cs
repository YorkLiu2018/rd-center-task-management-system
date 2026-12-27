namespace RdCenter.Core.Contracts;

// ---------------- 选项（登录用户读取，用于下拉选择） ----------------

public sealed record LessonTypeOptionDto(long Id, string Code, string Name, bool Active, int SortOrder, bool IsSystem);

public sealed record LessonSubcategoryOptionDto(long Id, long DomainId, string Name, bool Active, int SortOrder);

public sealed record LessonDomainOptionDto(
    long Id, string Name, bool Active, int SortOrder, IReadOnlyList<LessonSubcategoryOptionDto> Subcategories);

public sealed record LessonTagOptionDto(long Id, string Name, bool Active, int SortOrder);

public sealed record LessonOptionsDto(
    IReadOnlyList<LessonTypeOptionDto> Types,
    IReadOnlyList<LessonDomainOptionDto> Domains,
    IReadOnlyList<LessonTagOptionDto> Tags);

// ---------------- 系统配置管理（管理员） ----------------

public sealed record LessonTypeAdminDto(long Id, string Code, string Name, bool Active, int SortOrder, bool IsSystem, int MaterialCount);

public sealed record SaveLessonTypeRequest(string? Name, int SortOrder, bool Active);

public sealed record LessonDomainAdminDto(long Id, string Name, bool Active, int SortOrder, int SubcategoryCount, int MaterialCount);

public sealed record SaveLessonDomainRequest(string? Name, int SortOrder, bool Active);

public sealed record LessonSubcategoryAdminDto(
    long Id, long DomainId, string DomainName, string Name, bool Active, int SortOrder, int MaterialCount);

public sealed record SaveLessonSubcategoryRequest(long DomainId, string? Name, int SortOrder, bool Active);

public sealed record LessonTagAdminDto(long Id, string Name, bool Active, int SortOrder, int MaterialCount);

public sealed record SaveLessonTagRequest(string? Name, int SortOrder, bool Active);

// ---------------- 材料列表 / 详情 / 评论 ----------------

public sealed record LessonQueryParams(
    string? Keyword,
    string? Type,
    long? DomainId,
    long? SubcategoryId,
    string? Tag,
    long? UploaderId,
    long? ReviewerId,
    long? DepartmentId,
    long? SectionId,
    string? UploaderKeyword,
    string? ReviewerKeyword,
    string? TagKeyword,
    string? DepartmentKeyword,
    DateOnly? From,
    DateOnly? To,
    bool MineOnly,
    int Page,
    int PageSize);

public sealed record SaveLessonRequest(
    string? Title,
    string? Type,
    long DomainId,
    long SubcategoryId,
    string? Description,
    long? UploaderId,
    long? ReviewerId,
    IReadOnlyList<string>? Tags);

public sealed record SaveLessonCommentRequest(string? Content);

public sealed record LessonCommentDto(
    long Id,
    long LessonId,
    long UserId,
    string UserName,
    string UserUsername,
    long DepartmentId,
    string DepartmentName,
    string? SectionName,
    string Content,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    bool CanEdit,
    bool CanDelete);

public sealed record LessonDto(
    long Id,
    string Title,
    string TypeCode,
    string TypeName,
    long DomainId,
    string DomainName,
    long SubcategoryId,
    string SubcategoryName,
    string Description,
    IReadOnlyList<string> Tags,
    long UploaderId,
    string UploaderName,
    string UploaderUsername,
    long ReviewerId,
    string ReviewerName,
    string ReviewerUsername,
    long CreatedById,
    string CreatedByName,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int AttachmentCount,
    int CommentCount,
    bool CanEdit,
    bool CanDelete,
    IReadOnlyList<AttachmentDto> Attachments,
    IReadOnlyList<LessonCommentDto>? Comments = null);

// ---------------- 报表视图 ----------------

public sealed record LessonSummaryAnalyticsDto(
    int Total,
    int Knowledge,
    int Experience,
    int AttachmentCount,
    int CommentCount,
    int DomainCount,
    int SubcategoryCount,
    int TagCount,
    int UploaderCount);

public sealed record LessonTypeAnalyticsDto(string TypeCode, string Label, int Total);

public sealed record LessonDomainAnalyticsDto(
    long DomainId, string DomainName, int Total, IReadOnlyDictionary<string, int> TypeCounts);

public sealed record LessonSubcategoryAnalyticsDto(
    long SubcategoryId,
    long DomainId,
    string DomainName,
    string SubcategoryName,
    int Total,
    IReadOnlyDictionary<string, int> TypeCounts);

public sealed record LessonTagAnalyticsDto(string Tag, int Total);

public sealed record LessonUploaderAnalyticsDto(
    long UserId,
    string UserName,
    string? DepartmentName,
    string? SectionName,
    int Total,
    IReadOnlyDictionary<string, int> TypeCounts);

public sealed record LessonAnalyticsResponse(
    DateOnly Date,
    string? Keyword,
    string? Type,
    string? TypeName,
    long? DomainId,
    string? DomainName,
    long? SubcategoryId,
    string? SubcategoryName,
    string? Tag,
    long? UploaderId,
    string? UploaderName,
    long? ReviewerId,
    string? ReviewerName,
    long? DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    string? UploaderKeyword,
    string? ReviewerKeyword,
    string? TagKeyword,
    string? DepartmentKeyword,
    DateOnly? From,
    DateOnly? To,
    bool MineOnly,
    LessonSummaryAnalyticsDto Summary,
    IReadOnlyList<LessonTypeAnalyticsDto> Types,
    IReadOnlyList<LessonDomainAnalyticsDto> Domains,
    IReadOnlyList<LessonSubcategoryAnalyticsDto> Subcategories,
    IReadOnlyList<LessonTagAnalyticsDto> Tags,
    IReadOnlyList<LessonUploaderAnalyticsDto> Uploaders);
