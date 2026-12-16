using RdCenter.Core.Services;

namespace RdCenter.Tests.Unit;

public class WorkloadCalculatorTests
{
    private static DateOnly D(int year, int month, int day) => new(year, month, day);

    [Fact]
    public void Week_StartsOnMonday_AndEndsOnSunday()
    {
        // 2026-12-15 是周二
        var tuesday = D(2026, 12, 15);
        Assert.Equal(D(2026, 12, 14), WorkloadCalculator.StartOfWeek(tuesday));
        Assert.Equal(D(2026, 12, 20), WorkloadCalculator.EndOfWeek(tuesday));
        // 周日属于同一周
        Assert.Equal(D(2026, 12, 14), WorkloadCalculator.StartOfWeek(D(2026, 12, 20)));
        // 周一是新一周
        Assert.Equal(D(2026, 12, 21), WorkloadCalculator.StartOfWeek(D(2026, 12, 21)));
    }

    [Theory]
    [InlineData(2026, 12, 14, true)]  // 周一
    [InlineData(2026, 12, 18, true)]  // 周五
    [InlineData(2026, 12, 19, false)] // 周六
    [InlineData(2026, 12, 20, false)] // 周日
    public void IsWorkday_OnlyMondayToFriday(int y, int m, int d, bool expected)
    {
        Assert.Equal(expected, WorkloadCalculator.IsWorkday(D(y, m, d)));
    }

    [Fact]
    public void CountWorkdays_CountsInclusiveRangeSkippingWeekends()
    {
        Assert.Equal(5, WorkloadCalculator.CountWorkdays(D(2026, 12, 14), D(2026, 12, 18)));
        Assert.Equal(4, WorkloadCalculator.CountWorkdays(D(2026, 12, 15), D(2026, 12, 18)));
        Assert.Equal(1, WorkloadCalculator.CountWorkdays(D(2026, 12, 18), D(2026, 12, 20)));
        Assert.Equal(0, WorkloadCalculator.CountWorkdays(D(2026, 12, 19), D(2026, 12, 20)));
        Assert.Equal(0, WorkloadCalculator.CountWorkdays(D(2026, 12, 18), D(2026, 12, 17)));
    }

    [Fact]
    public void RemainingHours_NeverNegative_RoundsToTwoDecimals()
    {
        Assert.Equal(5.25m, WorkloadCalculator.RemainingHours(8m, 2.75m));
        Assert.Equal(0m, WorkloadCalculator.RemainingHours(8m, 8m));
        Assert.Equal(0m, WorkloadCalculator.RemainingHours(8m, 10m));
        Assert.Equal(3.33m, WorkloadCalculator.RemainingHours(8m, 4.67m));
    }

    [Fact]
    public void DailyPlanned_SpreadsRemainingEvenlyAcrossWorkdaysUntilDueDate()
    {
        // 周二，12h 剩余，周五截止 -> 周二/三/四/五 共 4 个工作日 -> 每天 3h
        var today = D(2026, 12, 15);
        var due = D(2026, 12, 18);
        Assert.Equal(3m, WorkloadCalculator.DailyPlannedHours(12m, 0m, "in_progress", due, today));
    }

    [Fact]
    public void DailyPlanned_UsesRemainingHoursAfterActualLogged()
    {
        // 8h 预估，已填 3h，剩余 5h，周二到周五 4 个工作日 -> 1.25h/天
        Assert.Equal(1.25m, WorkloadCalculator.DailyPlannedHours(8m, 3m, "in_progress", D(2026, 12, 18), D(2026, 12, 15)));
    }

    [Fact]
    public void DailyPlanned_DueToday_PutsAllRemainingOnToday()
    {
        Assert.Equal(6.5m, WorkloadCalculator.DailyPlannedHours(8m, 1.5m, "in_progress", D(2026, 12, 15), D(2026, 12, 15)));
    }

    [Fact]
    public void DailyPlanned_OverdueTask_PutsAllRemainingOnToday()
    {
        // 截止日已过（12-10），今天 12-15 周二 -> 全部剩余压在今天
        Assert.Equal(5m, WorkloadCalculator.DailyPlannedHours(8m, 3m, "in_progress", D(2026, 12, 10), D(2026, 12, 15)));
        Assert.Equal(4m, WorkloadCalculator.DailyPlannedHours(8m, 4m, "blocked", D(2026, 12, 10), D(2026, 12, 15)));
    }

    [Fact]
    public void DailyPlanned_IgnoresDoneTasks()
    {
        Assert.Equal(0m, WorkloadCalculator.DailyPlannedHours(8m, 2m, "done", D(2026, 12, 18), D(2026, 12, 15)));
    }

    [Fact]
    public void DailyPlanned_ZeroWhenNoRemainingWork()
    {
        Assert.Equal(0m, WorkloadCalculator.DailyPlannedHours(8m, 8m, "in_progress", D(2026, 12, 18), D(2026, 12, 15)));
        Assert.Equal(0m, WorkloadCalculator.DailyPlannedHours(8m, 9m, "blocked", D(2026, 12, 18), D(2026, 12, 15)));
    }

    [Fact]
    public void DailyPlanned_ZeroOnWeekend()
    {
        // 周六不是工作日，不安排计划工时
        Assert.Equal(0m, WorkloadCalculator.DailyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 21), D(2026, 12, 19)));
        Assert.Equal(0m, WorkloadCalculator.DailyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 11), D(2026, 12, 19)));
    }

    [Fact]
    public void DailyPlanned_DueOnWeekend_StillSpreadsAcrossRemainingWeekdays()
    {
        // 周五 12-18，下周一 12-21 截止 -> 工作日只有周五、周一（2 天）-> 4h/天
        Assert.Equal(4m, WorkloadCalculator.DailyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 21), D(2026, 12, 18)));
        // 周日 12-20 截止，周五视角工作日只算周五 -> 8h 全在周五
        Assert.Equal(8m, WorkloadCalculator.DailyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 20), D(2026, 12, 18)));
    }

    [Fact]
    public void WeeklyPlanned_OnlyCountsWorkdaysWithinCurrentWeek()
    {
        // 周二 12-15，8h，下周二 12-22 截止：区间工作日 12-15,16,17,18,21,22 = 6 天 -> 每天 1.3333...
        // 本周剩余工作日 12-15..12-18 = 4 天 -> 5.33h
        var weekly = WorkloadCalculator.WeeklyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 22), D(2026, 12, 15));
        Assert.Equal(5.33m, weekly);
    }

    [Fact]
    public void WeeklyPlanned_DueWithinWeek_EqualsRemaining()
    {
        // 周二，周五截止，本周内完成 -> 周计划 = 剩余 5h
        var weekly = WorkloadCalculator.WeeklyPlannedHours(8m, 3m, "in_progress", D(2026, 12, 18), D(2026, 12, 15));
        Assert.Equal(5m, weekly);
    }

    [Fact]
    public void WeeklyPlanned_Overdue_EqualsRemaining()
    {
        var weekly = WorkloadCalculator.WeeklyPlannedHours(8m, 3m, "blocked", D(2026, 12, 10), D(2026, 12, 15));
        Assert.Equal(5m, weekly);
    }

    [Fact]
    public void WeeklyPlanned_IgnoresDoneAndWeekend()
    {
        Assert.Equal(0m, WorkloadCalculator.WeeklyPlannedHours(8m, 0m, "done", D(2026, 12, 18), D(2026, 12, 15)));
        Assert.Equal(0m, WorkloadCalculator.WeeklyPlannedHours(8m, 0m, "in_progress", D(2026, 12, 25), D(2026, 12, 19)));
    }
}
