using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Core.Services;

/// <summary>纯函数：把某用户的任务 + 本周每日实际工时，组装为看板快照 JSON 数据。</summary>
public static class BoardSnapshotBuilder
{
    public static BoardSnapshotData Build(
        User user,
        string departmentName,
        IReadOnlyList<TaskItem> tasks,
        IReadOnlyDictionary<DateOnly, decimal> actualByDate,
        DateTime generatedAtUtc,
        DateOnly date)
    {
        var utcNow = DateTime.SpecifyKind(generatedAtUtc, DateTimeKind.Utc);
        var weekStart = WorkloadCalculator.StartOfWeek(date);
        var weekEnd = WorkloadCalculator.EndOfWeek(date);
        var todayActual = actualByDate.TryGetValue(date, out var todayValue) ? todayValue : 0m;
        var weekActual = actualByDate.Where(kv => kv.Key >= weekStart && kv.Key <= weekEnd).Sum(kv => kv.Value);

        decimal todayPlanned = 0m;
        decimal weekPlanned = 0m;
        var cards = new List<BoardTaskCard>(tasks.Count);

        var ordered = tasks
            .OrderBy(t => StatusOrder(t.Status))
            .ThenBy(t => t.DueDate)
            .ThenBy(t => t.Id);

        foreach (var task in ordered)
        {
            var daily = WorkloadCalculator.DailyPlannedHours(task.EstimatedHours, task.ActualHours, task.Status, task.DueDate, date);
            var weekly = WorkloadCalculator.WeeklyPlannedHours(task.EstimatedHours, task.ActualHours, task.Status, task.DueDate, date);
            todayPlanned += daily;
            weekPlanned += weekly;

            decimal? blockedDuration = null;
            if (task.Status == TaskStatuses.Blocked && task.BlockedAt.HasValue)
            {
                var blockedAt = DateTime.SpecifyKind(task.BlockedAt.Value, DateTimeKind.Utc);
                blockedDuration = ServiceSupport.Round2((decimal)Math.Max(0, (utcNow - blockedAt).TotalHours));
            }

            cards.Add(new BoardTaskCard
            {
                Id = task.Id,
                Title = task.Title,
                Description = task.Description,
                Status = task.Status,
                StatusLabel = TaskStatuses.Label(task.Status),
                EstimatedHours = task.EstimatedHours,
                ActualHours = task.ActualHours,
                RemainingHours = WorkloadCalculator.RemainingHours(task.EstimatedHours, task.ActualHours),
                DailyPlannedHours = daily,
                DueDate = task.DueDate,
                ParentTaskId = task.ParentTaskId,
                ProjectId = task.ProjectId,
                CustomerName = task.Project?.CustomerName,
                ProjectCode = task.Project?.ProjectCode,
                ProjectNumber = task.Project?.ProjectNumber,
                Overdue = task.Status != TaskStatuses.Done && task.DueDate < date,
                BlockedReason = task.Status == TaskStatuses.Blocked ? task.BlockedReason : null,
                BlockedAt = task.Status == TaskStatuses.Blocked ? task.BlockedAt : null,
                BlockedDurationHours = blockedDuration,
                CreatedAt = DateTime.SpecifyKind(task.CreatedAt, DateTimeKind.Utc),
                UpdatedAt = DateTime.SpecifyKind(task.UpdatedAt, DateTimeKind.Utc),
            });
        }

        return new BoardSnapshotData
        {
            User = new BoardUserRef
            {
                Id = user.Id,
                Name = user.Name,
                Role = user.Role,
                DepartmentId = user.DepartmentId,
                DepartmentName = departmentName,
                SectionId = user.SectionId,
                SectionName = user.Section?.Name,
            },
            Date = date,
            GeneratedAt = utcNow,
            Today = new BoardToday
            {
                Date = date,
                PlannedHours = ServiceSupport.Round2(todayPlanned),
                ActualHours = ServiceSupport.Round2(todayActual),
            },
            Week = new BoardWeek
            {
                StartDate = weekStart,
                EndDate = weekEnd,
                PlannedHours = ServiceSupport.Round2(weekPlanned),
                ActualHours = ServiceSupport.Round2(weekActual),
            },
            Counts = new BoardCounts
            {
                Todo = tasks.Count(t => t.Status == TaskStatuses.Todo),
                InProgress = tasks.Count(t => t.Status == TaskStatuses.InProgress),
                Blocked = tasks.Count(t => t.Status == TaskStatuses.Blocked),
                Done = tasks.Count(t => t.Status == TaskStatuses.Done),
                Active = tasks.Count(t => t.Status != TaskStatuses.Done),
            },
            Tasks = cards,
        };
    }

    private static int StatusOrder(string status) => status switch
    {
        TaskStatuses.Blocked => 0,
        TaskStatuses.InProgress => 1,
        TaskStatuses.Todo => 2,
        TaskStatuses.Done => 3,
        _ => 4,
    };
}
