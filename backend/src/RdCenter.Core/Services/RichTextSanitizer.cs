using System.Net;
using System.Text.RegularExpressions;

namespace RdCenter.Core.Services;

/// <summary>
/// 富文本字段的服务端基础净化（纵深防御）：移除脚本 / 内嵌框架 / 事件属性 / 危险协议 / 内联样式。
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
        @"\s+style\s*=\s*(?:""[^""]*""|'[^']*'|[^\s>]+)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly Regex AnyTag = new(@"<[^>]+>", RegexOptions.Compiled);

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
        text = InlineStyles.Replace(text, string.Empty);
        return text.Trim();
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
