using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 个人任务与工时趋势：按周期展示任意成员的历史与当前数据。
/// 口径：任务按 due_date 归集（taskCount = 截止日在周期内的任务数；plannedHours = 这些任务 estimated_hours 之和）；
/// 工时按 work_logs.log_date 归集（actualHours / logCount）。查询按 (assignee_id, due_date) 与 (user_id, log_date) 索引走，仅限单人范围。
/// </summary>
public sealed class PersonTrendService
{
    private const int MaxRangeDays = 3660; // 10 年
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public PersonTrendService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<PersonTrendResponse> GetAsync(
        long userId, string? granularity, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var g = (granularity ?? "month").Trim().ToLowerInvariant();
        if (!PeriodBuckets.IsValid(g))
        {
            throw AppException.BadRequest("INVALID_GRANULARITY", "趋势粒度只能是 day、week、month 或 year。");
        }

        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, ct);
        if (user is null || !user.Active)
        {
            throw AppException.NotFound("USER_NOT_FOUND", "成员不存在或已停用。");
        }

        var today = _clock.Today;
        var end = to ?? today;
        var start = from ?? g switch
        {
            "day" => end.AddDays(-29),
            "week" => WorkloadCalculator.StartOfWeek(end).AddDays(-7 * 11),
            "month" => new DateOnly(end.Year, end.Month, 1).AddMonths(-11),
            _ => new DateOnly(end.Year - 4, 1, 1),
        };

        if (start > end) throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        if (end.DayNumber - start.DayNumber > MaxRangeDays)
        {
            throw AppException.BadRequest("DATE_RANGE_TOO_LARGE", "趋势查询范围不能超过 10 年，请缩小日期范围。");
        }

        var taskDaily = await _db.Tasks.AsNoTracking()
            .Where(t => t.AssigneeId == userId && t.DueDate >= start && t.DueDate <= end)
            .GroupBy(t => new { t.DueDate, t.Status })
            .Select(grp => new
            {
                grp.Key.DueDate,
                grp.Key.Status,
                Count = grp.Count(),
                Estimated = grp.Sum(x => x.EstimatedHours),
            })
            .ToListAsync(ct);

        var logDaily = await _db.WorkLogs.AsNoTracking()
            .Where(w => w.UserId == userId && w.LogDate >= start && w.LogDate <= end)
            .GroupBy(w => w.LogDate)
            .Select(grp => new
            {
                Date = grp.Key,
                Hours = grp.Sum(x => x.Hours),
                Count = grp.Count(),
            })
            .ToListAsync(ct);

        var taskDates = taskDaily
            .GroupBy(x => x.DueDate)
            .ToDictionary(
                grp => grp.Key,
                grp => (
                    TaskCount: grp.Sum(x => x.Count),
                    Completed: grp.Where(x => x.Status == TaskStatuses.Done).Sum(x => x.Count),
                    Estimated: grp.Sum(x => x.Estimated)));
        var logDates = logDaily.ToDictionary(x => x.Date, x => (x.Hours, x.Count));

        var accumulator = new Dictionary<string, (int TaskCount, int Completed, decimal Planned, decimal Actual, int Logs)>(StringComparer.Ordinal);
        foreach (var (date, value) in taskDates)
        {
            var key = PeriodBuckets.KeyFor(g, date);
            accumulator.TryGetValue(key, out var current);
            accumulator[key] = (
                current.TaskCount + value.TaskCount,
                current.Completed + value.Completed,
                current.Planned + value.Estimated,
                current.Actual,
                current.Logs);
        }
        foreach (var (date, value) in logDates)
        {
            var key = PeriodBuckets.KeyFor(g, date);
            accumulator.TryGetValue(key, out var current);
            accumulator[key] = (current.TaskCount, current.Completed, current.Planned, current.Actual + value.Hours, current.Logs + value.Count);
        }

        var buckets = PeriodBuckets.Build(g, start, end)
            .Select(slot =>
            {
                accumulator.TryGetValue(slot.Key, out var value);
                return new PersonTrendBucket(
                    slot.Key,
                    slot.Label,
                    slot.StartDate,
                    slot.EndDate,
                    value.TaskCount,
                    value.Completed,
                    ServiceSupport.Round2(value.Planned),
                    ServiceSupport.Round2(value.Actual),
                    value.Logs);
            })
            .ToList();

        return new PersonTrendResponse(
            user.Id,
            user.Name,
            g,
            start,
            end,
            buckets,
            buckets.Sum(b => b.TaskCount),
            buckets.Sum(b => b.CompletedTaskCount),
            ServiceSupport.Round2(buckets.Sum(b => b.PlannedHours)),
            ServiceSupport.Round2(buckets.Sum(b => b.ActualHours)));
    }
}
