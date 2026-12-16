using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public sealed class SummaryService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public SummaryService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<WorkHoursSummaryResponse> GetWorkHoursAsync(
        string? granularity, DateOnly? from, DateOnly? to, long? departmentId, long? userId, CancellationToken ct,
        long? sectionId = null, long? projectId = null, string? userKeyword = null, string? departmentKeyword = null)
    {
        var g = (granularity ?? "day").Trim().ToLowerInvariant();
        if (g is not ("day" or "week" or "month"))
        {
            throw AppException.BadRequest("INVALID_GRANULARITY", "统计粒度只能是 day、week 或 month。");
        }

        var today = _clock.Today;
        var end = to ?? today;
        var start = from ?? g switch
        {
            "day" => end.AddDays(-13),
            "week" => end.AddDays(-55),
            _ => new DateOnly(end.Year, end.Month, 1).AddMonths(-5),
        };

        if (start > end) throw AppException.BadRequest("INVALID_DATE_RANGE", "开始日期不能晚于结束日期。");
        if (end.DayNumber - start.DayNumber > 366)
        {
            throw AppException.BadRequest("DATE_RANGE_TOO_LARGE", "查询范围不能超过 366 天，请缩小日期范围。");
        }

        var query = _db.WorkLogs.AsNoTracking().Where(w => w.LogDate >= start && w.LogDate <= end);
        if (departmentId.HasValue) query = query.Where(w => w.DepartmentId == departmentId.Value);
        if (userId.HasValue) query = query.Where(w => w.UserId == userId.Value);
        if (sectionId.HasValue) query = query.Where(w => w.SectionId == sectionId.Value);
        if (projectId.HasValue) query = query.Where(w => w.Task != null && w.Task.ProjectId == projectId.Value);
        if (!string.IsNullOrWhiteSpace(userKeyword))
        {
            var term = userKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(w => w.User != null && (w.User.Name.Contains(term) || w.User.Username.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(departmentKeyword))
        {
            var term = departmentKeyword.Trim();
            if (term.Length > 64) term = term[..64];
            query = query.Where(w => w.Department != null && w.Department.Name.Contains(term));
        }

        var dateStats = await query
            .GroupBy(w => w.LogDate)
            .Select(grp => new { Date = grp.Key, Hours = grp.Sum(x => x.Hours), Count = grp.Count() })
            .ToListAsync(ct);
        var userStats = await query
            .GroupBy(w => w.UserId)
            .Select(grp => new { UserId = grp.Key, Hours = grp.Sum(x => x.Hours), Count = grp.Count() })
            .ToListAsync(ct);

        var buckets = BuildBuckets(g, start, end, dateStats.ToDictionary(x => x.Date, x => (x.Hours, x.Count)));

        var userIds = userStats.Select(x => x.UserId).ToList();
        var users = await _db.Users.AsNoTracking()
            .Include(u => u.Department)
            .Where(u => userIds.Contains(u.Id))
            .ToListAsync(ct);
        var userMap = users.ToDictionary(u => u.Id);

        var userRows = userStats
            .Select(stat =>
            {
                userMap.TryGetValue(stat.UserId, out var u);
                return new SummaryUserRow(
                    stat.UserId,
                    u?.Name ?? "未知成员",
                    u?.DepartmentId ?? 0,
                    u?.Department?.Name ?? string.Empty,
                    ServiceSupport.Round2(stat.Hours),
                    stat.Count);
            })
            .OrderByDescending(r => r.Hours)
            .ThenBy(r => r.UserId)
            .ToList();

        return new WorkHoursSummaryResponse(
            g,
            start,
            end,
            ServiceSupport.Round2(dateStats.Sum(x => x.Hours)),
            dateStats.Sum(x => x.Count),
            buckets,
            userRows);
    }

    private static List<SummaryBucket> BuildBuckets(
        string granularity, DateOnly start, DateOnly end,
        IReadOnlyDictionary<DateOnly, (decimal Hours, int Count)> daily)
    {
        var buckets = new List<SummaryBucket>();
        var index = new Dictionary<string, int>(StringComparer.Ordinal);

        if (granularity == "day")
        {
            for (var d = start; d <= end; d = d.AddDays(1))
            {
                var key = d.ToString("yyyy-MM-dd");
                index[key] = buckets.Count;
                buckets.Add(new SummaryBucket(key, ServiceSupport.FormatDateLabel(d), d, d, 0m, 0));
            }
        }
        else if (granularity == "week")
        {
            for (var cursor = WorkloadCalculator.StartOfWeek(start); cursor <= end; cursor = cursor.AddDays(7))
            {
                var weekEnd = cursor.AddDays(6);
                var key = cursor.ToString("yyyy-MM-dd");
                index[key] = buckets.Count;
                buckets.Add(new SummaryBucket(
                    key,
                    $"{ServiceSupport.FormatDateLabel(cursor)}–{ServiceSupport.FormatDateLabel(weekEnd)}",
                    cursor, weekEnd, 0m, 0));
            }
        }
        else
        {
            var cursor = new DateOnly(start.Year, start.Month, 1);
            var lastMonth = new DateOnly(end.Year, end.Month, 1);
            while (cursor <= lastMonth)
            {
                var monthEnd = new DateOnly(cursor.Year, cursor.Month, DateTime.DaysInMonth(cursor.Year, cursor.Month));
                var key = cursor.ToString("yyyy-MM");
                index[key] = buckets.Count;
                buckets.Add(new SummaryBucket(
                    key, $"{cursor.Year}年{cursor.Month}月", cursor, monthEnd, 0m, 0));
                cursor = cursor.AddMonths(1);
            }
        }

        var accum = new Dictionary<int, (decimal Hours, int Count)>();
        foreach (var (date, value) in daily)
        {
            var key = granularity switch
            {
                "day" => date.ToString("yyyy-MM-dd"),
                "week" => WorkloadCalculator.StartOfWeek(date).ToString("yyyy-MM-dd"),
                _ => date.ToString("yyyy-MM"),
            };
            if (!index.TryGetValue(key, out var bucketIndex)) continue;
            accum.TryGetValue(bucketIndex, out var current);
            accum[bucketIndex] = (current.Hours + value.Hours, current.Count + value.Count);
        }

        for (var i = 0; i < buckets.Count; i++)
        {
            if (accum.TryGetValue(i, out var value))
            {
                var b = buckets[i];
                buckets[i] = b with { Hours = ServiceSupport.Round2(value.Hours), LogCount = value.Count };
            }
        }

        return buckets;
    }
}
