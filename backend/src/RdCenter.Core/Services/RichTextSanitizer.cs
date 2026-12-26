using System.Net;
using System.Text.RegularExpressions;

namespace RdCenter.Core.Services;

/// <summary>
/// 富文本字段的服务端基础净化（纵深防御）：移除脚本 / 内嵌框架 / 事件属性 / 危险协议，
/// 内联 style 仅保留受控的字体、字号、字体颜色与背景色声明；其余 style 属性一律清除。
/// 前端展示前还会按标签白名单再做一次严格净化；这里确保即使绕过前端直接调用 API 也不会落入危险 HTML。
/// </summary>
public static class RichTextSanitizer
{
    private static readonly Regex DangerousBlocks = new(
        @"<\s*(script|style|iframe|object|embed|form|svg|math|template|noscript|textarea|title)\b[^>]*>[\s\S]*?<\s*/\s*\1\s*>",
        RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.Compiled);

    private static readonly Regex DangerousStandaloneTags = new(
        @"<\s*/?\s*(script|style|iframe|object|embed|form|svg|math|template|noscript|textarea|title|meta|link|base)\b[^>]*>",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex HtmlComments = new(@"<!--[\s\S]*?-->", RegexOptions.Compiled);

    private static readonly Regex EventHandlers = new(
        @"\s+on[a-z]+\s*=\s*(?:""[^""]*""|'[^']*'|[^\s>]+)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex DangerousUrlAttributes = new(
        @"\s+(?:href|src|xlink:href|action|formaction)\s*=\s*(?:""[^""]*(?:javascript|vbscript|data)\s*:[^""]*""|'[^']*(?:javascript|vbscript|data)\s*:[^']*'|[^\s>]*(?:javascript|vbscript|data)\s*:[^\s>]*)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex InlineStyles = new(
        @"\s+style\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s>]+))",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex StyleDeclaration = new(
        @"^\s*([a-zA-Z-]+)\s*:\s*(.+?)\s*$", RegexOptions.Compiled);

    private static readonly Regex HexColor = new(@"^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$", RegexOptions.Compiled);

    private static readonly Regex RgbColor = new(
        @"^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    private static readonly Regex PxFontSize = new(@"^(\d{1,2})px$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

    /// <summary>允许的字体白名单（英文规范名 → 规范名），同时接受常用中文别名。</summary>
    private static readonly Dictionary<string, string> FontFamilies = BuildFontFamilies();

    private static readonly Regex AnyTag = new(@"<[^>]+>", RegexOptions.Compiled);

    private static Dictionary<string, string> BuildFontFamilies()
    {
        var canonical = new[]
        {
            "Microsoft YaHei", "SimSun", "SimHei", "KaiTi", "FangSong",
            "Arial", "Georgia", "Times New Roman", "Verdana", "Tahoma", "Courier New", "Consolas",
            "sans-serif", "serif", "monospace",
        };
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var name in canonical) map[name] = name;
        map["微软雅黑"] = "Microsoft YaHei";
        map["宋体"] = "SimSun";
        map["黑体"] = "SimHei";
        map["楷体"] = "KaiTi";
        map["仿宋"] = "FangSong";
        return map;
    }

    public static string Sanitize(string html)
    {
        if (string.IsNullOrEmpty(html)) return string.Empty;
        var text = html.Replace("\0", string.Empty);

        // 反复清理嵌套的危险块，直到不再变化。
        for (var i = 0; i < 5; i++)
        {
            var next = DangerousBlocks.Replace(text, string.Empty);
            if (next == text) break;
            text = next;
        }
        text = DangerousStandaloneTags.Replace(text, string.Empty);
        text = HtmlComments.Replace(text, string.Empty);
        text = EventHandlers.Replace(text, string.Empty);
        text = DangerousUrlAttributes.Replace(text, string.Empty);
        text = InlineStyles.Replace(text, SanitizeStyleAttribute);
        return text.Trim();
    }

    private static string SanitizeStyleAttribute(Match match)
    {
        var raw = match.Groups[1].Success ? match.Groups[1].Value
            : match.Groups[2].Success ? match.Groups[2].Value
            : match.Groups[3].Success ? match.Groups[3].Value
            : string.Empty;
        var safe = FilterStyleDeclarations(raw);
        return safe.Length == 0 ? string.Empty : $" style=\"{safe}\"";
    }

    /// <summary>过滤内联样式，仅保留受控的 font-family / font-size / color / background-color 声明。</summary>
    public static string FilterStyleDeclarations(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var kept = new List<string>(4);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var part in raw.Split(';'))
        {
            var declaration = StyleDeclaration.Match(part);
            if (!declaration.Success) continue;
            var property = declaration.Groups[1].Value.Trim().ToLowerInvariant();
            var value = declaration.Groups[2].Value.Trim();
            if (seen.Contains(property)) continue;
            string? normalized = null;
            switch (property)
            {
                case "color":
                case "background-color":
                    normalized = NormalizeColor(value);
                    break;
                case "font-size":
                    normalized = NormalizeFontSize(value);
                    break;
                case "font-family":
                    normalized = NormalizeFontFamily(value);
                    break;
            }
            if (normalized is null) continue;
            seen.Add(property);
            kept.Add($"{property}: {normalized}");
        }
        return string.Join("; ", kept);
    }

    private static string? NormalizeColor(string value)
    {
        if (HexColor.IsMatch(value)) return value.ToLowerInvariant();
        var rgb = RgbColor.Match(value);
        if (rgb.Success)
        {
            for (var i = 1; i <= 3; i++)
            {
                if (!int.TryParse(rgb.Groups[i].Value, out var channel) || channel > 255) return null;
            }
            return value.Replace(" ", string.Empty).ToLowerInvariant();
        }
        return null;
    }

    private static string? NormalizeFontSize(string value)
    {
        var match = PxFontSize.Match(value);
        if (!match.Success) return null;
        if (!int.TryParse(match.Groups[1].Value, out var px) || px < 8 || px > 72) return null;
        return $"{px}px";
    }

    private static string? NormalizeFontFamily(string value)
    {
        var trimmed = value.Trim().Trim('\'', '"').Trim();
        return FontFamilies.TryGetValue(trimmed, out var canonical) ? canonical : null;
    }

    public static string ToPlainText(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return string.Empty;
        var text = Regex.Replace(html, @"<\s*br\s*/?\s*>", "\n", RegexOptions.IgnoreCase);
        text = Regex.Replace(text, @"<\s*/\s*(p|div|li|h[1-6]|blockquote|tr)\s*>", "\n", RegexOptions.IgnoreCase);
        text = AnyTag.Replace(text, string.Empty);
        text = WebUtility.HtmlDecode(text).Replace('\u00a0', ' ');
        text = Regex.Replace(text, @"\r\n?", "\n");
        text = Regex.Replace(text, @"[ \t]+\n", "\n");
        text = Regex.Replace(text, @"\n{3,}", "\n\n");
        return text.Trim();
    }

    public static bool HasVisibleContent(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return false;
        var plain = AnyTag.Replace(html, string.Empty);
        plain = WebUtility.HtmlDecode(plain).Replace(' ', ' ');
        return !string.IsNullOrWhiteSpace(plain);
    }
}
