using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

public static class BoardJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static string Serialize(BoardSnapshotData data) => JsonSerializer.Serialize(data, Options);

    public static BoardSnapshotData Deserialize(string json) =>
        JsonSerializer.Deserialize<BoardSnapshotData>(json, Options) ?? new BoardSnapshotData();
}

internal static class ServiceSupport
{
    public static DateTime AsUtc(this DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
    };

    public static DateTime UtcNow(this IClock clock) => clock.UtcNow;

    public static async Task<User> RequireActiveUserAsync(this AppDbContext db, Actor actor, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == actor.UserId, ct);
        if (user is null || !user.Active)
        {
            throw AppException.Unauthorized("ACCOUNT_DISABLED", "账号不存在或已停用，请重新登录。");
        }
        return user;
    }

    public static string RequireText(string? value, string fieldLabel, int maxLength, string code = "VALIDATION_ERROR")
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed)) throw AppException.BadRequest(code, $"{fieldLabel}不能为空。");
        if (trimmed.Length > maxLength) throw AppException.BadRequest(code, $"{fieldLabel}不能超过 {maxLength} 个字符。");
        return trimmed;
    }

    public static string? OptionalText(string? value, string fieldLabel, int maxLength, string code = "VALIDATION_ERROR")
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        if (trimmed.Length > maxLength) throw AppException.BadRequest(code, $"{fieldLabel}不能超过 {maxLength} 个字符。");
        return trimmed;
    }

    /// <summary>富文本可选字段：基础净化、去除仅含空标签的内容，并按 HTML 字符数限制长度。</summary>
    public static string? OptionalRichText(string? value, string fieldLabel, int maxLength, string code = "VALIDATION_ERROR")
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var sanitized = RichTextSanitizer.Sanitize(value);
        if (!RichTextSanitizer.HasVisibleContent(sanitized)) return null;
        if (sanitized.Length > maxLength)
        {
            throw AppException.BadRequest(code, $"{fieldLabel}内容过长，请控制在 {maxLength} 个字符以内。");
        }
        return sanitized;
    }

    public static decimal RequireHours(decimal hours, decimal min, decimal max, string fieldLabel, bool quarterStep = true)
    {
        if (decimal.Round(hours, 2) != hours)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", $"{fieldLabel}最多保留两位小数。");
        }
        if (hours < min || hours > max)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", $"{fieldLabel}需在 {min:0.##} 到 {max:0.##} 小时之间。");
        }
        if (quarterStep && decimal.Remainder(hours, 0.25m) != 0m)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", $"{fieldLabel}必须是 0.25 的倍数。");
        }
        return hours;
    }

    public static decimal Round2(decimal value) => Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public static string FormatDateLabel(DateOnly date) => $"{date.Month}月{date.Day}日";
}
