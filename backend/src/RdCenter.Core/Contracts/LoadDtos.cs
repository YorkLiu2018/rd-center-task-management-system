namespace RdCenter.Core.Contracts;

public sealed record LoadGroupMemberDto(
    long UserId,
    string Username,
    string Name,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    string Role,
    bool Active);

public sealed record LoadGroupDto(
    long Id,
    string Name,
    string? Description,
    long CreatedById,
    string CreatedByName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    int MemberCount,
    bool CanEdit);

public sealed record LoadGroupDetailDto(
    long Id,
    string Name,
    string? Description,
    long CreatedById,
    string CreatedByName,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    bool CanEdit,
    IReadOnlyList<LoadGroupMemberDto> Members);

public sealed record SaveLoadGroupRequest(string? Name, string? Description);

public sealed record AddLoadGroupMembersRequest(IReadOnlyList<long>? UserIds);

public sealed record LoadPeriodDto(
    string Key,
    string Label,
    DateOnly StartDate,
    DateOnly EndDate,
    int Workdays);

public sealed record LoadCellDto(
    string PeriodKey,
    decimal PlannedHours,
    decimal ActualHours,
    decimal PlannedDailyAvg,
    decimal ActualDailyAvg,
    string PlannedLevel,
    string ActualLevel,
    int TaskCount,
    int LogCount);

public sealed record LoadUserRowDto(
    long UserId,
    string Username,
    string Name,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    string Role,
    decimal PlannedHours,
    decimal ActualHours,
    decimal PlannedDailyAvg,
    decimal ActualDailyAvg,
    int TaskCount,
    int CompletedTaskCount,
    int OpenTaskCount,
    string LoadLevel,
    IReadOnlyList<LoadCellDto> Cells);

public sealed record LoadSummaryDto(
    int UserCount,
    decimal PlannedHours,
    decimal ActualHours,
    decimal PlannedDailyAvg,
    decimal ActualDailyAvg,
    int TaskCount,
    int CompletedTaskCount,
    int OpenTaskCount);

public sealed record LoadOverviewResponse(
    string Granularity,
    DateOnly From,
    DateOnly To,
    int Workdays,
    long? GroupId,
    string? GroupName,
    IReadOnlyList<LoadPeriodDto> Periods,
    IReadOnlyList<LoadUserRowDto> Users,
    LoadSummaryDto Summary);
