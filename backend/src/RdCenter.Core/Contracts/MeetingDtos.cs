namespace RdCenter.Core.Contracts;

public sealed record MeetingTodoLogDto(
    long Id,
    string? FromStatus,
    string ToStatus,
    string? Note,
    long CreatedById,
    string CreatedByName,
    DateTime CreatedAt);

public sealed record MeetingTodoDto(
    long Id,
    long MeetingId,
    string MeetingTitle,
    DateOnly MeetingDate,
    string MeetingType,
    string MeetingTypeName,
    long DepartmentId,
    string? DepartmentName,
    long? SectionId,
    string? SectionName,
    long? ProjectId,
    string? CustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    string Title,
    string? Description,
    long AssigneeId,
    string AssigneeName,
    string? AssigneeDepartmentName,
    string? AssigneeSectionName,
    string? AssigneeDirectLeaderName,
    string? AssigneeIndirectLeaderName,
    DateOnly? DueDate,
    string Status,
    string? ProgressNote,
    DateTime? ClosedAt,
    bool Overdue,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    bool CanEdit,
    bool CanClose,
    bool CanReassign,
    IReadOnlyList<MeetingTodoLogDto>? Logs = null,
    IReadOnlyList<AttachmentDto>? Attachments = null);

public sealed record MeetingMinuteDto(
    long Id,
    string Title,
    string MeetingType,
    string MeetingTypeName,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    long? ProjectId,
    string? CustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    DateOnly MeetingDate,
    string? Location,
    string Host,
    string? Attendees,
    string? Content,
    string? Decisions,
    long CreatedById,
    string CreatedByName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    bool CanEdit,
    IReadOnlyList<MeetingTodoDto> Todos,
    IReadOnlyList<AttachmentDto>? Attachments = null);

public sealed record MeetingTodoBriefDto(
    long Id,
    string Title,
    long AssigneeId,
    string AssigneeName,
    DateOnly? DueDate,
    string Status,
    string? ProgressNote);

public sealed record MeetingMinuteBriefDto(
    long Id,
    string Title,
    string MeetingType,
    string MeetingTypeName,
    DateOnly MeetingDate,
    string? Location,
    string Host,
    string? Content,
    string? Decisions,
    string DepartmentName,
    string? SectionName,
    string? CustomerName,
    string? ProjectCode,
    string? ProjectNumber,
    string CreatedByName,
    IReadOnlyList<MeetingTodoBriefDto> Todos,
    IReadOnlyList<AttachmentDto>? Attachments = null);

public sealed record MeetingTodoBoardResponse(
    long UserId,
    string UserName,
    long? DirectLeaderId,
    string? DirectLeaderName,
    long? IndirectLeaderId,
    string? IndirectLeaderName,
    int OpenCount,
    int InProgressCount,
    int DoneCount,
    int ClosedCount,
    int OverdueCount,
    IReadOnlyList<MeetingTodoDto> OwnTodos,
    IReadOnlyList<MeetingTodoDto> DirectReportTodos,
    IReadOnlyList<MeetingTodoDto> IndirectReportTodos,
    IReadOnlyList<MeetingMinuteBriefDto> Minutes);

public sealed record MeetingQueryParams(
    string? Granularity,
    DateOnly? From,
    DateOnly? To,
    string? MeetingType,
    long? DepartmentId,
    long? SectionId,
    long? ProjectId,
    long? AssigneeId,
    string? TodoStatus,
    string? Keyword,
    int Page = 1,
    int PageSize = 20);

public sealed record SaveMeetingTodoRequest(
    string? Title,
    string? Description,
    IReadOnlyList<long>? AssigneeIds,
    DateOnly? DueDate);

public sealed record SaveMeetingMinuteRequest(
    string? Title,
    string? MeetingType,
    long DepartmentId,
    long? SectionId,
    long? ProjectId,
    DateOnly MeetingDate,
    string? Location,
    string? Host,
    string? Attendees,
    string? Content,
    string? Decisions,
    IReadOnlyList<SaveMeetingTodoRequest>? Todos = null);

public sealed record UpdateMeetingTodoRequest(
    string? Title,
    string? Description,
    long? AssigneeId,
    DateOnly? DueDate);

public sealed record UpdateMeetingTodoStatusRequest(string? Status, string? Note);

public sealed record MeetingExportFile(byte[] Content, string ContentType, string FileName);
