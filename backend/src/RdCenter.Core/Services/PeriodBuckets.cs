namespace RdCenter.Core.Services;

public sealed record PeriodSlot(string Key, string Label, DateOnly StartDate, DateOnly EndDate);

/// <summary>趋势与报表共用的周期分桶（日 / 周 / 月 / 年）。周以周一开始。</summary>
public static class PeriodBuckets
{
    public static bool IsValid(string granularity) => granularity is "day" or "week" or "month" or "year";

    public static string KeyFor(string granularity, DateOnly date) => granularity switch
    {
        "day" => date.ToString("yyyy-MM-dd"),
        "week" => WorkloadCalculator.StartOfWeek(date).ToString("yyyy-MM-dd"),
        "month" => date.ToString("yyyy-MM"),
        _ => date.Year.ToString("0000"),
    };

    public static List<PeriodSlot> Build(string granularity, DateOnly from, DateOnly to)
    {
        var slots = new List<PeriodSlot>();
        if (from > to) return slots;

        switch (granularity)
        {
            case "week":
                for (var cursor = WorkloadCalculator.StartOfWeek(from); cursor <= to; cursor = cursor.AddDays(7))
                {
                    var end = cursor.AddDays(6);
                    slots.Add(new PeriodSlot(
                        cursor.ToString("yyyy-MM-dd"),
                        $"{cursor.Month}月{cursor.Day}日–{end.Month}月{end.Day}日",
                        cursor, end));
                }
                break;

            case "month":
                var month = new DateOnly(from.Year, from.Month, 1);
                var lastMonth = new DateOnly(to.Year, to.Month, 1);
                while (month <= lastMonth)
                {
                    var end = new DateOnly(month.Year, month.Month, DateTime.DaysInMonth(month.Year, month.Month));
                    slots.Add(new PeriodSlot(month.ToString("yyyy-MM"), $"{month.Year}年{month.Month}月", month, end));
                    month = month.AddMonths(1);
                }
                break;

            case "year":
                for (var year = from.Year; year <= to.Year; year++)
                {
                    slots.Add(new PeriodSlot(
                        year.ToString("0000"),
                        $"{year}年",
                        new DateOnly(year, 1, 1),
                        new DateOnly(year, 12, 31)));
                }
                break;

            default:
                for (var day = from; day <= to; day = day.AddDays(1))
                {
                    slots.Add(new PeriodSlot(day.ToString("yyyy-MM-dd"), $"{day.Month}月{day.Day}日", day, day));
                }
                break;
        }

        return slots;
    }
}
