using System.Reflection;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>系统级配置键值（当前用于“联系我们”的开发者与邮箱，可扩展）。</summary>
public sealed class SystemSettingService
{
    public const string ContactDeveloperKey = "contact.developer_name";
    public const string ContactEmailKey = "contact.email";
    public const string DefaultDeveloperName = "刘昌元";
    public const string DefaultEmail = "liuchangyuan@btl-auto.com";
    private static readonly Regex EmailPattern = new(@"^[^@\s]+@[^@\s]+\.[^@\s]+$", RegexOptions.Compiled);
    /// <summary>系统版本来自仓库根目录 VERSION（构建时写入程序集信息版本），随每次迭代发布更新。</summary>
    public static readonly string AppVersion = ResolveAppVersion();

    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public SystemSettingService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<ContactDto> GetContactAsync(CancellationToken ct)
    {
        var keys = new[] { ContactDeveloperKey, ContactEmailKey };
        var rows = await _db.SystemSettings.AsNoTracking()
            .Where(s => keys.Contains(s.SettingKey))
            .ToDictionaryAsync(s => s.SettingKey, s => s.Value, ct);

        var developer = rows.TryGetValue(ContactDeveloperKey, out var name) && !string.IsNullOrWhiteSpace(name) ? name : DefaultDeveloperName;
        var email = rows.TryGetValue(ContactEmailKey, out var mail) && !string.IsNullOrWhiteSpace(mail) ? mail : DefaultEmail;
        return new ContactDto(developer, email, AppVersion);
    }

    public async Task<ContactDto> UpdateContactAsync(UpdateContactRequest req, CancellationToken ct)
    {
        var developerName = req.DeveloperName?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(developerName) || developerName.Length > 64)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "开发者姓名不能为空，且不能超过 64 个字符。");
        }
        var email = req.Email?.Trim() ?? string.Empty;
        if (email.Length > 120 || !EmailPattern.IsMatch(email))
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "请输入合法的联系邮箱地址。");
        }

        var now = _clock.UtcNow;
        await UpsertAsync(ContactDeveloperKey, developerName, now, ct);
        await UpsertAsync(ContactEmailKey, email, now, ct);
        await _db.SaveChangesAsync(ct);
        return new ContactDto(developerName, email, AppVersion);
    }

    private static string ResolveAppVersion()
    {
        var informational = typeof(SystemSettingService).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
        if (!string.IsNullOrWhiteSpace(informational))
        {
            var plus = informational.IndexOf('+');
            return plus >= 0 ? informational[..plus] : informational;
        }
        var assemblyVersion = typeof(SystemSettingService).Assembly.GetName().Version;
        return assemblyVersion is null ? "0.0.0" : $"{assemblyVersion.Major}.{assemblyVersion.Minor}.{assemblyVersion.Build}";
    }

    private async Task UpsertAsync(string key, string value, DateTime now, CancellationToken ct)
    {
        var existing = await _db.SystemSettings.FirstOrDefaultAsync(s => s.SettingKey == key, ct);
        if (existing is null)
        {
            _db.SystemSettings.Add(new SystemSetting { SettingKey = key, Value = value, UpdatedAt = now });
        }
        else
        {
            existing.Value = value;
            existing.UpdatedAt = now;
        }
    }
}
