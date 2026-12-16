namespace RdCenter.Core.Services;

/// <summary>
/// 负荷颜色阈值（按日工时口径，月/季/年/任意区间按区间内日均工时判定）：
/// 超过 13 小时为红色（danger），超过 10 小时为橙色（warning），低于 9 小时为绿色（under），其余为正常（normal）。
/// </summary>
public static class LoadLevels
{
    public const decimal DangerThreshold = 13m;
    public const decimal WarningThreshold = 10m;
    public const decimal UnderThreshold = 9m;

    public const string Danger = "danger";
    public const string Warning = "warning";
    public const string Under = "under";
    public const string Normal = "normal";

    public static string For(decimal dailyHours)
    {
        if (dailyHours > DangerThreshold) return Danger;
        if (dailyHours > WarningThreshold) return Warning;
        if (dailyHours < UnderThreshold) return Under;
        return Normal;
    }

    public static int Rank(string level) => level switch
    {
        Danger => 3,
        Warning => 2,
        Normal => 1,
        Under => 0,
        _ => 0,
    };
}
