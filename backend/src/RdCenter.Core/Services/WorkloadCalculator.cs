using RdCenter.Core.Domain;

namespace RdCenter.Core.Services;

/// <summary>
/// 计划工时的唯一计算规则：把每项未完成任务的“剩余计划工时”按工作日均摊到截止日期。
/// 任务模型没有“每日排期表”，因此看板上的“今日/本周计划工时”是由 estimated_hours + actual_hours + due_date 推导出的口径。
/// </summary>
public static class WorkloadCalculator
{
    public static DateOnly StartOfWeek(DateOnly date)
    {
        var offset = ((int)date.DayOfWeek + 6) % 7; // 周一=0 ... 周日=6
        return date.AddDays(-offset);
    }

    public static DateOnly EndOfWeek(DateOnly date) => StartOfWeek(date).AddDays(6);

    public static bool IsWorkday(DateOnly date) =>
        date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);

    public static int CountWorkdays(DateOnly from, DateOnly to)
    {
        if (to < from) return 0;
        var totalDays = to.DayNumber - from.DayNumber + 1;
        var fullWeeks = totalDays / 7;
        var count = fullWeeks * 5;
        var remainder = totalDays % 7;
        var cursor = from.AddDays(fullWeeks * 7);
        for (var i = 0; i < remainder; i++)
        {
            if (IsWorkday(cursor.AddDays(i))) count++;
        }
        return count;
    }

    public static decimal RemainingHours(decimal estimatedHours, decimal actualHours) =>
        Math.Round(Math.Max(0m, estimatedHours - actualHours), 2, MidpointRounding.AwayFromZero);

    /// <summary>指定日期当天的计划工时（仅未完成任务计入）。</summary>
    public static decimal DailyPlannedHours(
        decimal estimatedHours, decimal actualHours, string status, DateOnly dueDate, DateOnly date)
    {
        if (status == TaskStatuses.Done || !IsWorkday(date)) return 0m;
        var remaining = RemainingHours(estimatedHours, actualHours);
        if (remaining <= 0m) return 0m;

        if (dueDate < date)
        {
            // 已逾期：剩余计划全部压到今天
            return remaining;
        }

        var horizon = CountWorkdays(date, dueDate);
        if (horizon <= 0) return 0m;
        return Math.Round(remaining / horizon, 2, MidpointRounding.AwayFromZero);
    }

    /// <summary>以 date 为“今天”，该日期所在自然周（周一至周日）的计划工时。</summary>
    public static decimal WeeklyPlannedHours(
        decimal estimatedHours, decimal actualHours, string status, DateOnly dueDate, DateOnly date)
    {
        if (status == TaskStatuses.Done || !IsWorkday(date)) return 0m;
        var remaining = RemainingHours(estimatedHours, actualHours);
        if (remaining <= 0m) return 0m;

        if (dueDate < date)
        {
            return remaining;
        }

        var horizon = CountWorkdays(date, dueDate);
        if (horizon <= 0) return 0m;

        var end = EndOfWeek(date);
        var weeklyEnd = dueDate < end ? dueDate : end;
        var weeklyWorkdays = CountWorkdays(date, weeklyEnd);
        if (weeklyWorkdays <= 0) return 0m;

        return Math.Round(remaining / horizon * weeklyWorkdays, 2, MidpointRounding.AwayFromZero);
    }
}
