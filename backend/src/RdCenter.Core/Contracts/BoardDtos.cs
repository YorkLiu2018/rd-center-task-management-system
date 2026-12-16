namespace RdCenter.Core.Contracts;

public sealed class BoardSnapshotData
{
    public BoardUserRef User { get; set; } = new();
    public DateOnly Date { get; set; }
    public DateTime GeneratedAt { get; set; }
    public BoardToday Today { get; set; } = new();
    public BoardWeek Week { get; set; } = new();
    public BoardCounts Counts { get; set; } = new();
    public List<BoardTaskCard> Tasks { get; set; } = new();
}

public sealed class BoardUserRef
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
    public long DepartmentId { get; set; }
    public string DepartmentName { get; set; } = string.Empty;
    public long? SectionId { get; set; }
    public string? SectionName { get; set; }
}

public sealed class BoardToday
{
    public DateOnly Date { get; set; }
    public decimal PlannedHours { get; set; }
    public decimal ActualHours { get; set; }
}

public sealed class BoardWeek
{
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public decimal PlannedHours { get; set; }
    public decimal ActualHours { get; set; }
}

public sealed class BoardCounts
{
    public int Todo { get; set; }
    public int InProgress { get; set; }
    public int Blocked { get; set; }
    public int Done { get; set; }
    public int Active { get; set; }
}

public sealed class BoardTaskCard
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Status { get; set; } = string.Empty;
    public string StatusLabel { get; set; } = string.Empty;
    public decimal EstimatedHours { get; set; }
    public decimal ActualHours { get; set; }
    public decimal RemainingHours { get; set; }
    public decimal DailyPlannedHours { get; set; }
    public DateOnly DueDate { get; set; }
    public long? ParentTaskId { get; set; }
    public long? ProjectId { get; set; }
    public string? CustomerName { get; set; }
    public string? ProjectCode { get; set; }
    public string? ProjectNumber { get; set; }
    public bool Overdue { get; set; }
    public string? BlockedReason { get; set; }
    public DateTime? BlockedAt { get; set; }
    public decimal? BlockedDurationHours { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed record BoardOverviewItem(
    long UserId,
    string Name,
    string Role,
    long DepartmentId,
    string DepartmentName,
    long? SectionId,
    string? SectionName,
    decimal PlannedHours,
    decimal ActualHours,
    decimal WeekPlannedHours,
    decimal WeekActualHours,
    int ActiveTaskCount,
    int BlockedCount,
    IReadOnlyList<BlockedTaskBrief> BlockedTasks,
    DateTime? GeneratedAt,
    long? DirectLeaderId = null,
    long? IndirectLeaderId = null);

public sealed record BlockedTaskBrief(long TaskId, string Title, string? BlockedReason, decimal? BlockedDurationHours, DateTime? BlockedAt);

public sealed record BoardOverviewResponse(DateOnly Date, IReadOnlyList<BoardOverviewItem> Users);

public sealed record RefreshBoardResponse(int RefreshedUsers, DateOnly Date);
