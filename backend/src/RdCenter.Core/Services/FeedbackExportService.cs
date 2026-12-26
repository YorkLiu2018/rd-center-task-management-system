using ClosedXML.Excel;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;
using MigraDoc.Rendering;
using PdfSharp.Fonts;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using BorderStyle = ClosedXML.Excel.XLBorderStyleValues;
using PdfColor = MigraDoc.DocumentObjectModel.Color;
using PdfColors = MigraDoc.DocumentObjectModel.Colors;
using XlColor = ClosedXML.Excel.XLColor;
using PdfSection = MigraDoc.DocumentObjectModel.Section;

namespace RdCenter.Core.Services;

/// <summary>意见反馈导出：Excel（ClosedXML：意见列表 + 统计摘要）与 PDF（PDFsharp/MigraDoc，A4 横向）。</summary>
public sealed class FeedbackExportService
{
    private const string PdfFontName = "Microsoft YaHei";
    private const int PdfContentPreviewLength = 220;
    private static bool _windowsFontsEnabled;
    private static readonly object FontLock = new();

    public ExportFile ExportExcel(IReadOnlyList<FeedbackDto> items, FeedbackAnalyticsResponse analytics, string lang)
    {
        using var workbook = new XLWorkbook();
        var stamp = DateTime.UtcNow.ToString("yyyyMMdd-HHmm");

        // 1. 意见列表
        var listSheet = workbook.Worksheets.Add(L(lang, "意见反馈列表", "Feedback List"));
        var listHeaders = new[]
        {
            L(lang, "ID", "ID"), L(lang, "标题", "Title"), L(lang, "类型", "Category"), L(lang, "状态", "Status"),
            L(lang, "提交人", "Submitter"), L(lang, "提交人账号", "Submitter Username"),
            L(lang, "部门", "Department"), L(lang, "科室", "Section"),
            L(lang, "提交时间 (UTC)", "Submitted (UTC)"), L(lang, "解决时间 (UTC)", "Resolved (UTC)"),
            L(lang, "处理人", "Handler"), L(lang, "处理说明", "Handler Note"), L(lang, "反馈内容", "Content"),
        };
        WriteHeaderRow(listSheet, 1, listHeaders);
        var row = 2;
        foreach (var item in items)
        {
            WriteRow(listSheet, row++, new object?[]
            {
                item.Id, item.Title, CategoryLabel(item.Category, lang), StatusLabel(item.Status, lang),
                item.SubmitterName, item.SubmitterUsername, item.DepartmentName, item.SectionName ?? "",
                FormatTime(item.CreatedAt), FormatTime(item.ResolvedAt),
                item.ResolvedByName ?? "", item.HandlerNote ?? "", RichTextSanitizer.ToPlainText(item.Content),
            });
        }
        FinishSheet(listSheet, listHeaders.Length, new[] { 2, 12, 13 });

        // 2. 统计摘要
        var summarySheet = workbook.Worksheets.Add(L(lang, "统计摘要", "Summary"));
        var summaryRow = 1;
        summarySheet.Cell(summaryRow, 1).Value = Title(lang);
        summarySheet.Cell(summaryRow, 1).Style.Font.Bold = true;
        summarySheet.Cell(summaryRow, 1).Style.Font.FontSize = 14;
        summaryRow++;
        summarySheet.Cell(summaryRow, 1).Value = $"{L(lang, "生成时间", "Generated")}: {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC";
        summaryRow++;
        summarySheet.Cell(summaryRow, 1).Value = $"{L(lang, "筛选条件", "Filters")}: {FilterText(analytics, lang)}";
        summaryRow += 2;

        WriteSectionTitle(summarySheet, summaryRow++, L(lang, "核心指标", "Key Metrics"));
        var metricHeaders = new[]
        {
            L(lang, "反馈总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"),
            L(lang, "已解决", "Resolved"), L(lang, "解决率", "Resolved Rate"),
        };
        WriteHeaderRow(summarySheet, summaryRow++, metricHeaders);
        WriteRow(summarySheet, summaryRow++, new object?[]
        {
            analytics.Summary.Total, analytics.Summary.Pending, analytics.Summary.InProgress,
            analytics.Summary.Resolved, $"{analytics.Summary.ResolvedRate:0.#}%",
        });
        summaryRow++;

        WriteSectionTitle(summarySheet, summaryRow++, L(lang, "按类型统计", "By Category"));
        WriteHeaderRow(summarySheet, summaryRow++, new[]
        {
            L(lang, "类型", "Category"), L(lang, "总数", "Total"), L(lang, "待处理", "Pending"),
            L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved"),
        });
        foreach (var c in analytics.Categories)
        {
            WriteRow(summarySheet, summaryRow++, new object?[]
            {
                CategoryLabel(c.Category, lang), c.Total, c.Pending, c.InProgress, c.Resolved,
            });
        }
        summaryRow++;

        WriteSectionTitle(summarySheet, summaryRow++, L(lang, "按部门统计", "By Department"));
        WriteHeaderRow(summarySheet, summaryRow++, new[]
        {
            L(lang, "部门", "Department"), L(lang, "总数", "Total"), L(lang, "待处理", "Pending"),
            L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved"),
        });
        if (analytics.Departments.Count == 0)
        {
            summarySheet.Cell(summaryRow++, 1).Value = L(lang, "所选范围内没有相关记录。", "No records in the selected range.");
        }
        else
        {
            foreach (var d in analytics.Departments)
            {
                WriteRow(summarySheet, summaryRow++, new object?[]
                {
                    d.DepartmentName, d.Total, d.Pending, d.InProgress, d.Resolved,
                });
            }
        }
        summaryRow++;

        WriteSectionTitle(summarySheet, summaryRow++, L(lang, "按提交人统计", "By Submitter"));
        WriteHeaderRow(summarySheet, summaryRow++, new[]
        {
            L(lang, "提交人", "Submitter"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
            L(lang, "总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved"),
        });
        if (analytics.Submitters.Count == 0)
        {
            summarySheet.Cell(summaryRow++, 1).Value = L(lang, "所选范围内没有相关记录。", "No records in the selected range.");
        }
        else
        {
            foreach (var s in analytics.Submitters)
            {
                WriteRow(summarySheet, summaryRow++, new object?[]
                {
                    s.UserName, s.DepartmentName ?? "", s.SectionName ?? "", s.Total, s.Pending, s.InProgress, s.Resolved,
                });
            }
        }
        summarySheet.Columns(1, 7).AdjustToContents(12, 40);

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return new ExportFile(stream.ToArray(), $"beichen-feedback-{stamp}.xlsx", ReportExportService.XlsxContentType);
    }

    public ExportFile ExportPdf(IReadOnlyList<FeedbackDto> items, FeedbackAnalyticsResponse analytics, string lang)
    {
        EnsurePdfFonts();
        var document = new Document();
        document.Info.Title = Title(lang);
        var normal = document.Styles[StyleNames.Normal]!;
        normal.Font.Name = PdfFontName;
        normal.Font.Size = 8.5;

        var section = document.AddSection();
        section.PageSetup.PageFormat = PageFormat.A4;
        section.PageSetup.Orientation = Orientation.Landscape;
        section.PageSetup.TopMargin = Unit.FromCentimeter(1.2);
        section.PageSetup.BottomMargin = Unit.FromCentimeter(1.2);
        section.PageSetup.LeftMargin = Unit.FromCentimeter(1.2);
        section.PageSetup.RightMargin = Unit.FromCentimeter(1.2);

        var title = section.AddParagraph(Title(lang));
        title.Format.Font.Size = 16;
        title.Format.Font.Bold = true;
        title.Format.Font.Color = PdfColor.FromRgb(14, 40, 37);
        title.Format.SpaceAfter = Unit.FromPoint(4);

        var meta = section.AddParagraph(
            $"{L(lang, "生成时间", "Generated")}: {DateTime.UtcNow:yyyy-MM-dd HH:mm} UTC    |    {L(lang, "筛选条件", "Filters")}: {FilterText(analytics, lang)}");
        meta.Format.Font.Size = 8.5;
        meta.Format.Font.Color = PdfColors.DimGray;
        meta.Format.SpaceAfter = Unit.FromPoint(8);

        AddSectionTitle(section, L(lang, "核心指标", "Key Metrics"));
        AddTable(section,
            new[]
            {
                L(lang, "反馈总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"),
                L(lang, "已解决", "Resolved"), L(lang, "解决率", "Resolved Rate"),
            },
            new[]
            {
                new[]
                {
                    analytics.Summary.Total.ToString(), analytics.Summary.Pending.ToString(),
                    analytics.Summary.InProgress.ToString(), analytics.Summary.Resolved.ToString(),
                    $"{analytics.Summary.ResolvedRate:0.#}%",
                },
            },
            new[] { 5.4, 5.4, 5.4, 5.4, 5.4 });

        AddSectionTitle(section, L(lang, "按类型统计", "By Category"));
        AddTable(section,
            new[] { L(lang, "类型", "Category"), L(lang, "总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved") },
            analytics.Categories.Select(c => new[]
            {
                CategoryLabel(c.Category, lang), c.Total.ToString(), c.Pending.ToString(),
                c.InProgress.ToString(), c.Resolved.ToString(),
            }),
            new[] { 5.4, 5.4, 5.4, 5.4, 5.4 });

        AddSectionTitle(section, L(lang, "按部门统计", "By Department"));
        if (analytics.Departments.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[] { L(lang, "部门", "Department"), L(lang, "总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved") },
                analytics.Departments.Select(d => new[]
                {
                    d.DepartmentName, d.Total.ToString(), d.Pending.ToString(), d.InProgress.ToString(), d.Resolved.ToString(),
                }),
                new[] { 5.4, 5.4, 5.4, 5.4, 5.4 });
        }

        AddSectionTitle(section, L(lang, "按提交人统计", "By Submitter"));
        if (analytics.Submitters.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[]
                {
                    L(lang, "提交人", "Submitter"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
                    L(lang, "总数", "Total"), L(lang, "待处理", "Pending"), L(lang, "处理中", "In Progress"), L(lang, "已解决", "Resolved"),
                },
                analytics.Submitters.Select(s => new[]
                {
                    s.UserName, s.DepartmentName ?? "", s.SectionName ?? "", s.Total.ToString(),
                    s.Pending.ToString(), s.InProgress.ToString(), s.Resolved.ToString(),
                }),
                new[] { 3.6, 4.2, 4.0, 3.0, 3.0, 3.0, 3.0 });
        }

        AddSectionTitle(section, L(lang, "反馈明细", "Feedback Details"));
        if (items.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[]
                {
                    L(lang, "ID", "ID"), L(lang, "标题", "Title"), L(lang, "类型", "Category"), L(lang, "状态", "Status"),
                    L(lang, "提交人", "Submitter"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
                    L(lang, "提交时间 (UTC)", "Submitted (UTC)"), L(lang, "解决时间 (UTC)", "Resolved (UTC)"),
                    L(lang, "处理人", "Handler"), L(lang, "处理说明", "Handler Note"), L(lang, "内容摘要", "Content Preview"),
                },
                items.Select(f => new[]
                {
                    f.Id.ToString(), f.Title, CategoryLabel(f.Category, lang), StatusLabel(f.Status, lang),
                    f.SubmitterName, f.DepartmentName, f.SectionName ?? "", FormatTime(f.CreatedAt),
                    FormatTime(f.ResolvedAt), f.ResolvedByName ?? "", f.HandlerNote ?? "",
                    Preview(RichTextSanitizer.ToPlainText(f.Content), PdfContentPreviewLength),
                }),
                new[] { 0.9, 3.0, 1.4, 1.3, 1.5, 1.9, 1.7, 2.2, 2.2, 1.4, 3.0, 6.5 }, detailFontSize: 7.0);
        }

        var renderer = new PdfDocumentRenderer { Document = document };
        renderer.RenderDocument();
        using var output = new MemoryStream();
        renderer.PdfDocument.Save(output, false);
        var stamp = DateTime.UtcNow.ToString("yyyyMMdd-HHmm");
        return new ExportFile(output.ToArray(), $"beichen-feedback-{stamp}.pdf", ReportExportService.PdfContentType);
    }

    // ---------------- helpers ----------------

    private static void EnsurePdfFonts()
    {
        if (_windowsFontsEnabled) return;
        lock (FontLock)
        {
            if (_windowsFontsEnabled) return;
            GlobalFontSettings.FontResolver = ChineseFontResolver.Instance;
            _windowsFontsEnabled = true;
        }
    }

    private static string Title(string lang) => L(lang, "研发中心北辰管理系统 · 意见反馈导出", "R&D Center Beichen Management System · Feedback Export");

    private static string L(string lang, string zh, string en) => lang == "en" ? en : zh;

    private static string FormatTime(DateTime? value) =>
        value.HasValue ? value.Value.ToUniversalTime().ToString("yyyy-MM-dd HH:mm") : string.Empty;

    private static string Preview(string text, int maxLength)
    {
        if (text.Length <= maxLength) return text;
        return text[..maxLength] + "…";
    }

    private static string CategoryLabel(string category, string lang) => category switch
    {
        FeedbackCategories.Issue => L(lang, "问题反馈", "Issue"),
        FeedbackCategories.Suggestion => L(lang, "改进建议", "Suggestion"),
        _ => L(lang, "其他", "Other"),
    };

    private static string StatusLabel(string status, string lang) => status switch
    {
        FeedbackStatuses.Pending => L(lang, "待处理", "Pending"),
        FeedbackStatuses.InProgress => L(lang, "处理中", "In Progress"),
        FeedbackStatuses.Resolved => L(lang, "已解决", "Resolved"),
        _ => status,
    };

    private static string FilterText(FeedbackAnalyticsResponse a, string lang)
    {
        var all = L(lang, "全部", "All");
        var parts = new List<string>();
        if (!string.IsNullOrWhiteSpace(a.Keyword)) parts.Add($"{L(lang, "关键词", "Keyword")}: {a.Keyword}");
        parts.Add($"{L(lang, "类型", "Category")}: {(a.Category is null ? all : CategoryLabel(a.Category, lang))}");
        parts.Add($"{L(lang, "状态", "Status")}: {(a.Status is null ? all : StatusLabel(a.Status, lang))}");
        parts.Add($"{L(lang, "提交人", "Submitter")}: {a.SubmitterName ?? a.SubmitterKeyword ?? all}");
        parts.Add($"{L(lang, "部门", "Department")}: {a.DepartmentName ?? a.DepartmentKeyword ?? all}");
        parts.Add($"{L(lang, "科室", "Section")}: {a.SectionName ?? all}");
        parts.Add(a.From.HasValue || a.To.HasValue
            ? $"{L(lang, "提交日期", "Submitted Date")}: {a.From?.ToString("yyyy-MM-dd") ?? "…"} ~ {a.To?.ToString("yyyy-MM-dd") ?? "…"}"
            : $"{L(lang, "提交日期", "Submitted Date")}: {all}");
        return string.Join("    ", parts);
    }

    // ---------- Excel helpers ----------

    private static void WriteSectionTitle(IXLWorksheet sheet, int row, string text)
    {
        var cell = sheet.Cell(row, 1);
        cell.Value = text;
        cell.Style.Font.Bold = true;
        cell.Style.Font.FontSize = 11;
        cell.Style.Font.FontColor = XLColor.FromArgb(27, 107, 99);
    }

    private static void WriteHeaderRow(IXLWorksheet sheet, int row, string[] headers)
    {
        for (var c = 0; c < headers.Length; c++)
        {
            var cell = sheet.Cell(row, c + 1);
            cell.Value = headers[c];
            cell.Style.Font.Bold = true;
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Fill.BackgroundColor = XLColor.FromArgb(27, 107, 99);
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            cell.Style.Border.OutsideBorder = BorderStyle.Thin;
            cell.Style.Border.OutsideBorderColor = XLColor.FromArgb(210, 220, 214);
        }
    }

    private static void WriteRow(IXLWorksheet sheet, int row, object?[] values)
    {
        for (var c = 0; c < values.Length; c++)
        {
            var cell = sheet.Cell(row, c + 1);
            switch (values[c])
            {
                case null:
                    cell.Value = string.Empty;
                    break;
                case int i:
                    cell.Value = i;
                    break;
                case long l:
                    cell.Value = l;
                    break;
                default:
                    cell.Value = values[c]!.ToString() ?? string.Empty;
                    break;
            }
            cell.Style.Border.OutsideBorder = BorderStyle.Thin;
            cell.Style.Border.OutsideBorderColor = XLColor.FromArgb(226, 232, 227);
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        }
    }

    private static void FinishSheet(IXLWorksheet sheet, int columns, int[] wideColumns)
    {
        sheet.SheetView.FreezeRows(1);
        sheet.Columns(1, columns).AdjustToContents(10, 42);
        foreach (var column in wideColumns)
        {
            if (column > columns) continue;
            sheet.Column(column).Width = Math.Min(46, Math.Max(24, sheet.Column(column).Width));
            sheet.Column(column).Style.Alignment.WrapText = true;
        }
        sheet.Rows().Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
    }

    // ---------- PDF helpers ----------

    private static void AddSectionTitle(PdfSection section, string text)
    {
        var paragraph = section.AddParagraph(text);
        paragraph.Format.Font.Size = 10.5;
        paragraph.Format.Font.Bold = true;
        paragraph.Format.Font.Color = PdfColor.FromRgb(27, 107, 99);
        paragraph.Format.SpaceBefore = Unit.FromPoint(8);
        paragraph.Format.SpaceAfter = Unit.FromPoint(3);
        paragraph.Format.KeepWithNext = true;
    }

    private static void AddEmptyNote(PdfSection section, string lang)
    {
        var paragraph = section.AddParagraph(L(lang, "所选范围内没有相关记录。", "No records in the selected range."));
        paragraph.Format.Font.Size = 8;
        paragraph.Format.Font.Color = PdfColors.Gray;
        paragraph.Format.SpaceAfter = Unit.FromPoint(4);
    }

    private static void AddTable(PdfSection section, string[] headers, IEnumerable<string[]> rows, double[] widthsCm, double detailFontSize = 8)
    {
        var table = section.AddTable();
        table.Borders.Width = 0.4;
        table.Borders.Color = PdfColor.FromRgb(205, 216, 210);
        table.Rows.LeftIndent = 0;
        foreach (var width in widthsCm) table.AddColumn(Unit.FromCentimeter(width));

        var headerRow = table.AddRow();
        headerRow.Format.Font.Bold = true;
        headerRow.Format.Font.Size = detailFontSize;
        headerRow.Format.Font.Color = PdfColors.White;
        headerRow.Shading.Color = PdfColor.FromRgb(27, 107, 99);
        headerRow.Format.KeepWithNext = true;
        for (var i = 0; i < headers.Length; i++)
        {
            var cell = headerRow.Cells[i];
            cell.VerticalAlignment = VerticalAlignment.Center;
            var p = cell.AddParagraph(headers[i]);
            p.Format.SpaceBefore = Unit.FromPoint(1.5);
            p.Format.SpaceAfter = Unit.FromPoint(1.5);
        }

        var rowNumber = 0;
        foreach (var values in rows)
        {
            var row = table.AddRow();
            row.Format.Font.Size = detailFontSize;
            row.Format.Font.Bold = false;
            row.Format.Font.Color = PdfColors.Black;
            if (rowNumber % 2 == 1) row.Shading.Color = PdfColor.FromRgb(246, 249, 246);
            rowNumber++;
            for (var i = 0; i < values.Length && i < widthsCm.Length; i++)
            {
                var p = row.Cells[i].AddParagraph(values[i] ?? string.Empty);
                p.Format.SpaceBefore = Unit.FromPoint(1.2);
                p.Format.SpaceAfter = Unit.FromPoint(1.2);
            }
        }
    }
}
