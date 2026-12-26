using ClosedXML.Excel;
using MigraDoc.DocumentObjectModel;
using MigraDoc.DocumentObjectModel.Tables;
using MigraDoc.Rendering;
using PdfSharp.Fonts;
using RdCenter.Core.Domain;
using BorderStyle = ClosedXML.Excel.XLBorderStyleValues;
using PdfColor = MigraDoc.DocumentObjectModel.Color;
using PdfColors = MigraDoc.DocumentObjectModel.Colors;
using XlColor = ClosedXML.Excel.XLColor;
using PdfSection = MigraDoc.DocumentObjectModel.Section;

namespace RdCenter.Core.Services;

public sealed record ExportFile(byte[] Content, string FileName, string ContentType);

/// <summary>系统报表导出：Excel（ClosedXML，多工作表含汇总与全部任务/工时明细）与 PDF（PDFsharp/MigraDoc，A4 横向）。</summary>
public sealed class ReportExportService
{
    public const string XlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    public const string PdfContentType = "application/pdf";
    private const string PdfFontName = "Microsoft YaHei";
    private static bool _windowsFontsEnabled;
    private static readonly object FontLock = new();

    public static string NormalizeLang(string? lang) =>
        string.Equals(lang?.Trim(), "en", StringComparison.OrdinalIgnoreCase) ? "en" : "zh";

    public ExportFile ExportExcel(ReportExportData data, string lang)
    {
        var r = data.Report;
        using var workbook = new XLWorkbook();
        var stamp = r.GeneratedAt.ToUniversalTime().ToString("yyyyMMdd-HHmm");

        // 1. 汇总
        var summary = workbook.Worksheets.Add(L(lang, "汇总", "Summary"));
        var accent = XlColor.FromArgb(14, 40, 37);
        summary.Cell(1, 1).Value = Title(lang);
        summary.Range(1, 1, 1, 6).Merge();
        summary.Cell(1, 1).Style.Font.Bold = true;
        summary.Cell(1, 1).Style.Font.FontSize = 16;
        summary.Cell(1, 1).Style.Font.FontColor = accent;
        summary.Cell(2, 1).Value = $"{L(lang, "生成时间", "Generated")}: {r.GeneratedAt:yyyy-MM-dd HH:mm} UTC";
        summary.Cell(3, 1).Value = $"{L(lang, "筛选条件", "Filters")}: {FilterText(data, lang)}";
        summary.Cell(5, 1).Value = L(lang, "核心指标", "Key Metrics");
        summary.Cell(5, 1).Style.Font.Bold = true;
        summary.Cell(5, 1).Style.Font.FontSize = 12;
        var headers = new[]
        {
            L(lang, "任务总数", "Total Tasks"),
            L(lang, "已完成任务", "Completed Tasks"),
            L(lang, "计划工时 (h)", "Planned Hours (h)"),
            L(lang, "实际工时 (h)", "Actual Hours (h)"),
            L(lang, "工时记录数", "Work Logs"),
            L(lang, "参与人数", "Members"),
        };
        for (var c = 0; c < headers.Length; c++) WriteHeaderCell(summary.Cell(6, c + 1), headers[c]);
        var values = new object[]
        {
            r.Summary.TaskCount, r.Summary.CompletedTaskCount, r.Summary.PlannedHours,
            r.Summary.ActualHours, r.Summary.LogCount, r.Summary.UserCount,
        };
        for (var c = 0; c < values.Length; c++)
        {
            var cell = summary.Cell(7, c + 1);
            cell.Value = values[c] is decimal d ? d : Convert.ToDouble(values[c]);
            cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            cell.Style.Border.OutsideBorder = BorderStyle.Thin;
            if (values[c] is decimal) cell.Style.NumberFormat.Format = "0.00";
        }
        summary.Columns(1, 6).Width = 20;
        summary.Row(3).Style.Alignment.WrapText = true;

        // 2. 周期趋势
        var trend = workbook.Worksheets.Add(L(lang, "周期趋势", "Period Trend"));
        var trendHeaders = new[]
        {
            L(lang, "周期", "Period"), L(lang, "开始日期", "Start"), L(lang, "结束日期", "End"),
            L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
            L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
        };
        WriteHeaderRow(trend, 1, trendHeaders);
        var rowIndex = 2;
        foreach (var b in r.Buckets)
        {
            WriteRow(trend, rowIndex++, new object?[]
            {
                b.Label, b.StartDate.ToString("yyyy-MM-dd"), b.EndDate.ToString("yyyy-MM-dd"),
                b.TaskCount, b.CompletedTaskCount, b.PlannedHours, b.ActualHours, b.LogCount,
            });
        }
        FinishSheet(trend, trendHeaders.Length);

        // 3. 按部门
        var deptSheet = workbook.Worksheets.Add(L(lang, "按部门", "By Department"));
        var deptHeaders = new[]
        {
            L(lang, "部门", "Department"), L(lang, "人数", "Members"), L(lang, "任务总数", "Tasks"),
            L(lang, "已完成", "Completed"), L(lang, "计划工时 (h)", "Planned (h)"),
            L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
        };
        WriteHeaderRow(deptSheet, 1, deptHeaders);
        rowIndex = 2;
        foreach (var d in r.Departments)
        {
            WriteRow(deptSheet, rowIndex++, new object?[]
            {
                d.DepartmentName, d.UserCount, d.TaskCount, d.CompletedTaskCount, d.PlannedHours, d.ActualHours, d.LogCount,
            });
        }
        FinishSheet(deptSheet, deptHeaders.Length);

        // 4. 按科室
        var sectionSheet = workbook.Worksheets.Add(L(lang, "按科室", "By Section"));
        var sectionHeaders = new[]
        {
            L(lang, "科室", "Section"), L(lang, "所属部门", "Department"), L(lang, "人数", "Members"),
            L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
            L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
        };
        WriteHeaderRow(sectionSheet, 1, sectionHeaders);
        rowIndex = 2;
        foreach (var s in r.Sections)
        {
            WriteRow(sectionSheet, rowIndex++, new object?[]
            {
                s.SectionName, s.DepartmentName, s.UserCount, s.TaskCount, s.CompletedTaskCount,
                s.PlannedHours, s.ActualHours, s.LogCount,
            });
        }
        FinishSheet(sectionSheet, sectionHeaders.Length);

        // 按项目
        var projectSheet = workbook.Worksheets.Add(L(lang, "按项目", "By Project"));
        var projectHeaders = new[]
        {
            L(lang, "客户名称", "Customer"), L(lang, "项目代号", "Project Code"), L(lang, "项目编号", "Project Number"),
            L(lang, "人数", "Members"), L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
            L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
        };
        WriteHeaderRow(projectSheet, 1, projectHeaders);
        rowIndex = 2;
        foreach (var pr in r.Projects)
        {
            WriteRow(projectSheet, rowIndex++, new object?[]
            {
                pr.CustomerName, pr.ProjectCode, pr.ProjectNumber, pr.UserCount, pr.TaskCount, pr.CompletedTaskCount,
                pr.PlannedHours, pr.ActualHours, pr.LogCount,
            });
        }
        FinishSheet(projectSheet, projectHeaders.Length);

        // 按成员
        var userSheet = workbook.Worksheets.Add(L(lang, "按成员", "By Member"));
        var userHeaders = new[]
        {
            L(lang, "成员", "Member"), L(lang, "角色", "Role"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
            L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
            L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
        };
        WriteHeaderRow(userSheet, 1, userHeaders);
        rowIndex = 2;
        foreach (var u in r.Users)
        {
            WriteRow(userSheet, rowIndex++, new object?[]
            {
                u.UserName, RoleLabel(u.Role, lang, data.RoleNames), u.DepartmentName, u.SectionName ?? "",
                u.TaskCount, u.CompletedTaskCount, u.PlannedHours, u.ActualHours, u.LogCount,
            });
        }
        FinishSheet(userSheet, userHeaders.Length);

        // 6. 任务明细
        var taskSheet = workbook.Worksheets.Add(L(lang, "任务明细", "Task Details"));
        var taskHeaders = new[]
        {
            L(lang, "任务ID", "Task ID"), L(lang, "任务标题", "Title"), L(lang, "负责人", "Assignee"),
            L(lang, "角色", "Role"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
            L(lang, "项目", "Project"),
            L(lang, "状态", "Status"), L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"),
            L(lang, "截止日期", "Due Date"),
        };
        WriteHeaderRow(taskSheet, 1, taskHeaders);
        rowIndex = 2;
        foreach (var t in data.Tasks)
        {
            WriteRow(taskSheet, rowIndex++, new object?[]
            {
                t.Id, t.Title, t.AssigneeName, RoleLabel(t.Role, lang, data.RoleNames), t.DepartmentName, t.SectionName ?? "",
                t.ProjectName, StatusLabel(t.Status, lang), t.EstimatedHours, t.ActualHours, t.DueDate.ToString("yyyy-MM-dd"),
            });
        }
        FinishSheet(taskSheet, taskHeaders.Length, wideColumn: 2);

        // 7. 工时明细
        var logSheet = workbook.Worksheets.Add(L(lang, "工时明细", "Work Log Details"));
        var logHeaders = new[]
        {
            L(lang, "记录ID", "Log ID"), L(lang, "日期", "Date"), L(lang, "成员", "Member"),
            L(lang, "角色", "Role"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
            L(lang, "项目", "Project"), L(lang, "任务", "Task"), L(lang, "工时 (h)", "Hours"), L(lang, "备注", "Note"),
        };
        WriteHeaderRow(logSheet, 1, logHeaders);
        rowIndex = 2;
        foreach (var log in data.Logs)
        {
            WriteRow(logSheet, rowIndex++, new object?[]
            {
                log.Id, log.LogDate.ToString("yyyy-MM-dd"), log.UserName, RoleLabel(log.Role, lang, data.RoleNames),
                log.DepartmentName, log.SectionName ?? "", log.ProjectName, log.TaskTitle, log.Hours, log.Note ?? "",
            });
        }
        FinishSheet(logSheet, logHeaders.Length, wideColumn: 8);

        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return new ExportFile(stream.ToArray(), $"beichen-report-{stamp}.xlsx", XlsxContentType);
    }

    public ExportFile ExportPdf(ReportExportData data, string lang)
    {
        EnsurePdfFonts();
        var r = data.Report;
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

        var meta = section.AddParagraph($"{L(lang, "生成时间", "Generated")}: {r.GeneratedAt:yyyy-MM-dd HH:mm} UTC    |    {L(lang, "筛选条件", "Filters")}: {FilterText(data, lang)}");
        meta.Format.Font.Size = 8.5;
        meta.Format.Font.Color = PdfColors.DimGray;
        meta.Format.SpaceAfter = Unit.FromPoint(8);

        AddSectionTitle(section, L(lang, "核心指标", "Key Metrics"));
        AddTable(section,
            new[]
            {
                L(lang, "任务总数", "Total Tasks"), L(lang, "已完成任务", "Completed Tasks"),
                L(lang, "计划工时 (h)", "Planned Hours (h)"), L(lang, "实际工时 (h)", "Actual Hours (h)"),
                L(lang, "工时记录数", "Work Logs"), L(lang, "参与人数", "Members"),
            },
            new[]
            {
                new[]
                {
                    r.Summary.TaskCount.ToString(), r.Summary.CompletedTaskCount.ToString(),
                    r.Summary.PlannedHours.ToString("0.##"), r.Summary.ActualHours.ToString("0.##"),
                    r.Summary.LogCount.ToString(), r.Summary.UserCount.ToString(),
                },
            },
            new[] { 4.6, 4.6, 4.6, 4.6, 4.6, 4.8 });

        AddSectionTitle(section, L(lang, "周期趋势", "Period Trend"));
        AddTable(section,
            new[]
            {
                L(lang, "周期", "Period"), L(lang, "开始", "Start"), L(lang, "结束", "End"),
                L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
                L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
            },
            r.Buckets.Select(b => new[]
            {
                b.Label, b.StartDate.ToString("yyyy-MM-dd"), b.EndDate.ToString("yyyy-MM-dd"),
                b.TaskCount.ToString(), b.CompletedTaskCount.ToString(), b.PlannedHours.ToString("0.##"),
                b.ActualHours.ToString("0.##"), b.LogCount.ToString(),
            }),
            new[] { 4.4, 2.8, 2.8, 2.0, 2.0, 2.8, 2.8, 2.2 });

        AddSectionTitle(section, L(lang, "按部门统计", "By Department"));
        AddTable(section,
            new[]
            {
                L(lang, "部门", "Department"), L(lang, "人数", "Members"), L(lang, "任务总数", "Tasks"),
                L(lang, "已完成", "Completed"), L(lang, "计划工时 (h)", "Planned (h)"),
                L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
            },
            r.Departments.Select(d => new[]
            {
                d.DepartmentName, d.UserCount.ToString(), d.TaskCount.ToString(), d.CompletedTaskCount.ToString(),
                d.PlannedHours.ToString("0.##"), d.ActualHours.ToString("0.##"), d.LogCount.ToString(),
            }),
            new[] { 5.4, 2.2, 2.6, 2.6, 3.4, 3.4, 2.6 });

        AddSectionTitle(section, L(lang, "按科室统计", "By Section"));
        AddTable(section,
            new[]
            {
                L(lang, "科室", "Section"), L(lang, "部门", "Department"), L(lang, "人数", "Members"),
                L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
                L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
            },
            r.Sections.Select(s => new[]
            {
                s.SectionName, s.DepartmentName, s.UserCount.ToString(), s.TaskCount.ToString(),
                s.CompletedTaskCount.ToString(), s.PlannedHours.ToString("0.##"), s.ActualHours.ToString("0.##"), s.LogCount.ToString(),
            }),
            new[] { 4.2, 4.0, 1.9, 2.2, 2.2, 2.8, 2.8, 2.2 });

        AddSectionTitle(section, L(lang, "按项目统计", "By Project"));
        if (r.Projects.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[]
                {
                    L(lang, "客户名称", "Customer"), L(lang, "项目代号", "Project Code"), L(lang, "项目编号", "Project Number"),
                    L(lang, "人数", "Members"), L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
                    L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
                },
                r.Projects.Select(pr => new[]
                {
                    pr.CustomerName, pr.ProjectCode, pr.ProjectNumber, pr.UserCount.ToString(), pr.TaskCount.ToString(),
                    pr.CompletedTaskCount.ToString(), pr.PlannedHours.ToString("0.##"), pr.ActualHours.ToString("0.##"),
                    pr.LogCount.ToString(),
                }),
                new[] { 4.6, 3.6, 3.6, 1.8, 2.2, 2.0, 2.6, 2.6, 2.2 });
        }

        AddSectionTitle(section, L(lang, "成员工时与任务", "Members"));
        AddTable(section,
            new[]
            {
                L(lang, "成员", "Member"), L(lang, "角色", "Role"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
                L(lang, "任务总数", "Tasks"), L(lang, "已完成", "Completed"),
                L(lang, "计划工时 (h)", "Planned (h)"), L(lang, "实际工时 (h)", "Actual (h)"), L(lang, "工时记录数", "Logs"),
            },
            r.Users.Select(u => new[]
            {
                u.UserName, RoleLabel(u.Role, lang, data.RoleNames), u.DepartmentName, u.SectionName ?? "",
                u.TaskCount.ToString(), u.CompletedTaskCount.ToString(), u.PlannedHours.ToString("0.##"),
                u.ActualHours.ToString("0.##"), u.LogCount.ToString(),
            }),
            new[] { 2.6, 2.4, 3.4, 3.2, 1.7, 1.7, 2.3, 2.3, 1.9 });

        AddSectionTitle(section, L(lang, "任务明细", "Task Details"));
        if (data.Tasks.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[]
                {
                    L(lang, "ID", "ID"), L(lang, "任务标题", "Title"), L(lang, "负责人", "Assignee"),
                    L(lang, "角色", "Role"), L(lang, "部门", "Department"), L(lang, "科室", "Section"),
                    L(lang, "项目", "Project"), L(lang, "状态", "Status"),
                    L(lang, "计划(h)", "Planned(h)"), L(lang, "实际(h)", "Actual(h)"), L(lang, "截止日期", "Due Date"),
                },
                data.Tasks.Select(t => new[]
                {
                    t.Id.ToString(), t.Title, t.AssigneeName, RoleLabel(t.Role, lang, data.RoleNames), t.DepartmentName,
                    t.SectionName ?? "", t.ProjectName, StatusLabel(t.Status, lang), t.EstimatedHours.ToString("0.##"),
                    t.ActualHours.ToString("0.##"), t.DueDate.ToString("yyyy-MM-dd"),
                }),
                new[] { 1.0, 5.2, 1.9, 1.9, 2.0, 2.0, 2.6, 1.8, 1.5, 1.5, 2.0 }, detailFontSize: 7.0);
        }

        AddSectionTitle(section, L(lang, "工时明细", "Work Log Details"));
        if (data.Logs.Count == 0)
        {
            AddEmptyNote(section, lang);
        }
        else
        {
            AddTable(section,
                new[]
                {
                    L(lang, "ID", "ID"), L(lang, "日期", "Date"), L(lang, "成员", "Member"), L(lang, "角色", "Role"),
                    L(lang, "部门", "Department"), L(lang, "科室", "Section"), L(lang, "项目", "Project"),
                    L(lang, "任务", "Task"), L(lang, "工时(h)", "Hours"), L(lang, "备注", "Note"),
                },
                data.Logs.Select(l => new[]
                {
                    l.Id.ToString(), l.LogDate.ToString("yyyy-MM-dd"), l.UserName, RoleLabel(l.Role, lang, data.RoleNames),
                    l.DepartmentName, l.SectionName ?? "", l.ProjectName, l.TaskTitle, l.Hours.ToString("0.##"), l.Note ?? "",
                }),
                new[] { 1.0, 1.9, 1.8, 1.8, 1.9, 1.9, 2.4, 4.2, 1.3, 4.0 }, detailFontSize: 7.0);
        }

        var renderer = new PdfDocumentRenderer { Document = document };
        renderer.RenderDocument();
        using var output = new MemoryStream();
        renderer.PdfDocument.Save(output, false);
        var stamp = r.GeneratedAt.ToUniversalTime().ToString("yyyyMMdd-HHmm");
        return new ExportFile(output.ToArray(), $"beichen-report-{stamp}.pdf", PdfContentType);
    }

    private static void EnsurePdfFonts()
    {
        if (_windowsFontsEnabled) return;
        lock (FontLock)
        {
            if (_windowsFontsEnabled) return;
            var resolver = ChineseFontResolver.Instance;
            GlobalFontSettings.FontResolver = resolver;
            _windowsFontsEnabled = true;
        }
    }

    private static string Title(string lang) => L(lang,
        "研发中心北辰管理系统 · 系统报表",
        "R&D Center Beichen Management System · System Report");

    private static string L(string lang, string zh, string en) => lang == "en" ? en : zh;

    private static string RoleLabel(string role, string lang, IReadOnlyDictionary<string, string>? names = null)
    {
        if (names is not null && names.TryGetValue(role, out var custom) && !string.IsNullOrWhiteSpace(custom))
        {
            return lang == "en"
                ? role switch
                {
                    Roles.Admin => "Administrator",
                    Roles.Manager => "Department Manager",
                    Roles.Member => "Member",
                    _ => custom,
                }
                : custom;
        }
        return role switch
        {
            Roles.Admin => L(lang, "管理员", "Administrator"),
            Roles.Manager => L(lang, "部门经理", "Department Manager"),
            _ => L(lang, "成员", "Member"),
        };
    }

    private static string StatusLabel(string status, string lang) => status switch
    {
        TaskStatuses.Todo => L(lang, "待开始", "To Do"),
        TaskStatuses.InProgress => L(lang, "进行中", "In Progress"),
        TaskStatuses.Blocked => L(lang, "已阻塞", "Blocked"),
        TaskStatuses.Done => L(lang, "已完成", "Done"),
        _ => status,
    };

    private static string GranularityLabel(string granularity, string lang) => granularity switch
    {
        "day" => L(lang, "按日", "Daily"),
        "month" => L(lang, "按月", "Monthly"),
        "year" => L(lang, "按年", "Yearly"),
        "custom" => L(lang, "自定义日期（按日）", "Custom range (daily)"),
        _ => granularity,
    };

    private static string FilterText(ReportExportData data, string lang)
    {
        var r = data.Report;
        var all = L(lang, "全部", "All");
        var parts = new List<string>
        {
            $"{L(lang, "周期", "Period")}: {r.From:yyyy-MM-dd} ~ {r.To:yyyy-MM-dd}",
            $"{L(lang, "粒度", "Granularity")}: {GranularityLabel(r.Granularity, lang)}",
            $"{L(lang, "部门", "Department")}: {data.FilterDepartmentName ?? all}",
            $"{L(lang, "科室", "Section")}: {data.FilterSectionName ?? all}",
            $"{L(lang, "项目", "Project")}: {data.FilterProjectName ?? all}",
            $"{L(lang, "成员", "Member")}: {data.FilterUserName ?? all}",
            $"{L(lang, "角色", "Role")}: {(data.FilterRole is null ? all : RoleLabel(data.FilterRole, lang, data.RoleNames))}",
        };
        return string.Join("    ", parts);
    }

    // ---------- Excel helpers ----------
    private static void WriteHeaderRow(IXLWorksheet sheet, int row, string[] headers)
    {
        for (var c = 0; c < headers.Length; c++) WriteHeaderCell(sheet.Cell(row, c + 1), headers[c]);
    }

    private static void WriteHeaderCell(IXLCell cell, string text)
    {
        cell.Value = text;
        cell.Style.Font.Bold = true;
        cell.Style.Font.FontColor = XLColor.White;
        cell.Style.Fill.BackgroundColor = XLColor.FromArgb(27, 107, 99);
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        cell.Style.Border.OutsideBorder = BorderStyle.Thin;
        cell.Style.Border.OutsideBorderColor = XLColor.FromArgb(210, 220, 214);
    }

    private static void WriteRow(IXLWorksheet sheet, int row, object?[] values)
    {
        for (var c = 0; c < values.Length; c++)
        {
            var cell = sheet.Cell(row, c + 1);
            var value = values[c];
            switch (value)
            {
                case null:
                    cell.Value = string.Empty;
                    break;
                case decimal dec:
                    cell.Value = dec;
                    cell.Style.NumberFormat.Format = "0.00";
                    break;
                case int i:
                    cell.Value = i;
                    break;
                default:
                    cell.Value = value.ToString() ?? string.Empty;
                    break;
            }
            cell.Style.Border.OutsideBorder = BorderStyle.Thin;
            cell.Style.Border.OutsideBorderColor = XLColor.FromArgb(226, 232, 227);
        }
    }

    private static void FinishSheet(IXLWorksheet sheet, int columns, int? wideColumn = null)
    {
        sheet.SheetView.FreezeRows(1);
        sheet.Columns(1, columns).AdjustToContents(12, 46);
        if (wideColumn.HasValue && wideColumn.Value <= columns)
        {
            sheet.Column(wideColumn.Value).Width = Math.Min(48, Math.Max(26, sheet.Column(wideColumn.Value).Width));
            sheet.Column(wideColumn.Value).Style.Alignment.WrapText = true;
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
