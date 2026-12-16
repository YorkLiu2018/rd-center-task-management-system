using PdfSharp.Fonts;

namespace RdCenter.Core.Services;

/// <summary>
/// PDF 导出用的中文字体解析器：从 Windows 自带字体中挑选一套可用中文字体（等线 / 黑体 / 微软雅黑 / 宋体），
/// 不依赖 PDFsharp 的 GDI 构建，避免在 IIS / 服务账户下缺少字体解析器。
/// </summary>
public sealed class ChineseFontResolver : IFontResolver
{
    private const string RegularFace = "beichen-regular";
    private const string BoldFace = "beichen-bold";
    private static readonly object InitializeLock = new();
    private static ChineseFontResolver? _instance;

    private readonly byte[] _regular;
    private readonly byte[] _bold;

    private ChineseFontResolver(string regularPath, string boldPath)
    {
        _regular = File.ReadAllBytes(regularPath);
        _bold = File.ReadAllBytes(boldPath);
    }

    public static ChineseFontResolver Instance
    {
        get
        {
            if (_instance is not null) return _instance;
            lock (InitializeLock)
            {
                _instance ??= Create();
                return _instance;
            }
        }
    }

    private static ChineseFontResolver Create()
    {
        var fontsDir = Environment.GetFolderPath(Environment.SpecialFolder.Fonts);
        if (string.IsNullOrEmpty(fontsDir)) fontsDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Fonts");

        // 优先单文件 TrueType 字体（等线 / 黑体），兼容性最好；微软雅黑、宋体为 TTC 集合，作为后备。
        var candidates = new[]
        {
            ("Deng.ttf", "Dengb.ttf"),
            ("simhei.ttf", "simhei.ttf"),
            ("msyh.ttc", "msyhbd.ttc"),
            ("simsun.ttc", "simsun.ttc"),
        };
        foreach (var (regular, bold) in candidates)
        {
            var regularPath = Path.Combine(fontsDir, regular);
            var boldPath = Path.Combine(fontsDir, bold);
            if (File.Exists(regularPath) && File.Exists(boldPath))
            {
                return new ChineseFontResolver(regularPath, boldPath);
            }
        }

        throw new InvalidOperationException(
            "PDF 导出缺少可用的中文字体。请确认服务器 C:\\Windows\\Fonts 下存在等线（Deng.ttf / Dengb.ttf）、黑体（simhei.ttf）或微软雅黑（msyh.ttc / msyhbd.ttc）。");
    }

    public FontResolverInfo? ResolveTypeface(string familyName, bool isBold, bool isItalic) =>
        new(isBold ? BoldFace : RegularFace);

    public byte[]? GetFont(string faceName) => faceName == BoldFace ? _bold : _regular;
}
