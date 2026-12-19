namespace RdCenter.Core.Contracts;

public sealed record MeetingTypeOptionDto(
    long Id,
    string Code,
    string Name,
    bool Active,
    int SortOrder,
    bool IsSystem);

public sealed record MeetingTypeAdminDto(
    long Id,
    string Code,
    string Name,
    bool Active,
    int SortOrder,
    bool IsSystem,
    int MeetingCount);

public sealed record SaveMeetingTypeRequest(string? Name, int SortOrder, bool Active);

public sealed record BatchMeetingTypeChanges(
    bool SetActive = false,
    bool? Active = null,
    bool SetSortOrder = false,
    int? SortOrder = null);

public sealed record BatchMeetingTypeUpdateRequest(IReadOnlyList<long>? Ids, BatchMeetingTypeChanges? Changes);
