namespace RdCenter.Core.Options;

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";
    public string Issuer { get; set; } = "RdCenter.TaskManagement";
    public string Audience { get; set; } = "RdCenter.TaskManagement.Client";
    public string Secret { get; set; } = string.Empty;
    public int ExpiresMinutes { get; set; } = 480;
}

public sealed class BoardOptions
{
    public const string SectionName = "Board";
    public bool BackgroundRefreshEnabled { get; set; } = true;
    public int RefreshIntervalSeconds { get; set; } = 60;
    /// <summary>快照中保留最近多少天内完成的任务卡（避免已办任务无限膨胀快照 JSON）。</summary>
    public int CompletedLookbackDays { get; set; } = 14;
}

public sealed class CacheOptions
{
    public const string SectionName = "Cache";
    /// <summary>None | Redis</summary>
    public string Provider { get; set; } = "None";
    public string ConnectionString { get; set; } = string.Empty;
    public int TtlSeconds { get; set; } = 300;
    public string KeyPrefix { get; set; } = "rdcenter:board:";
}

public sealed class AppTimeOptions
{
    public const string SectionName = "App";
    /// <summary>业务日期所在时区，默认 Asia/Shanghai（也可填 Windows 时区 ID：China Standard Time）。</summary>
    public string TimeZone { get; set; } = "Asia/Shanghai";
}
