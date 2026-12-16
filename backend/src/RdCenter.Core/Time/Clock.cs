using RdCenter.Core.Options;

namespace RdCenter.Core.Time;

public interface IClock
{
    DateTime UtcNow { get; }
    /// <summary>业务时区下的“今天”。</summary>
    DateOnly Today { get; }
    DateOnly ToLocalDate(DateTime utc);
    DateTime ToUtc(DateOnly localDate, TimeOnly localTime);
    DateTime AsUtc(DateTime value);
}

public sealed class SystemClock : IClock
{
    private readonly TimeZoneInfo _timeZone;

    public SystemClock(AppTimeOptions options)
    {
        _timeZone = ResolveTimeZone(options.TimeZone);
    }

    public DateTime UtcNow => DateTime.UtcNow;
    public DateOnly Today => ToLocalDate(UtcNow);

    public DateOnly ToLocalDate(DateTime utc)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(AsUtc(utc), _timeZone);
        return DateOnly.FromDateTime(local);
    }

    public DateTime ToUtc(DateOnly localDate, TimeOnly localTime)
    {
        var local = DateTime.SpecifyKind(localDate.ToDateTime(localTime), DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(local, _timeZone);
    }

    public DateTime AsUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
    };

    public static TimeZoneInfo ResolveTimeZone(string id)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (TimeZoneNotFoundException)
        {
            // 兼容 Windows / Linux 时区 ID 差异
            var alternate = id.Equals("Asia/Shanghai", StringComparison.OrdinalIgnoreCase)
                ? "China Standard Time"
                : id.Equals("China Standard Time", StringComparison.OrdinalIgnoreCase) ? "Asia/Shanghai" : null;
            if (alternate is not null)
            {
                try { return TimeZoneInfo.FindSystemTimeZoneById(alternate); }
                catch (TimeZoneNotFoundException) { }
            }
            throw new InvalidOperationException($"无法解析时区配置 App:TimeZone = '{id}'，请使用 Asia/Shanghai 或 China Standard Time。");
        }
    }
}
