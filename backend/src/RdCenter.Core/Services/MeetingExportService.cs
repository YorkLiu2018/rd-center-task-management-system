using ClosedXML.Excel;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using W = DocumentFormat.OpenXml.Wordprocessing;
using RdCenter.Core.Contracts;

namespace RdCenter.Core.Services;

/// <summary>会议纪要与待办导出：Excel（会议纪要 / 待办事项 / 待办进展三个工作表）与 Word (.docx) 报告。</summary>
public static class MeetingExportService
{
    public static string NormalizeLang(string? lang) =>
        string.Equals(lang?.Trim(), "en", StringComparison.OrdinalIgnoreCase) ? "en" : "zh";

    public static byte[] BuildExcel(IReadOnlyList<MeetingMinuteDto> meetings, DateOnly from, DateOnly to, string filterText, string lang)
    {
        var en = lang == "en";
        using var wb = new XLWorkbook();

        // 1) 会议纪要
        var ws = wb.Worksheets.Add(en ? "Meeting Minutes" : "会议纪要");
        var headers = en
            ? new[] { "Date", "Title", "Type", "Department", "Section", "Project", "Location", "Host", "Attendees", "Created By", "Content", "Decisions", "Todos", "Open Todos" }
            : new[] { "会议日期", "会议标题", "会议类型", "部门", "科室", "项目", "会议地点", "主持人", "参会人员", "创建人", "会议内容", "决议与结论", "待办总数", "未关闭待办" };
        WriteHeader(ws, headers);
        var r = 2;
        foreach (var m in meetings)
        {
            ws.Cell(r, 1).Value = m.MeetingDate.ToString("yyyy-MM-dd");
            ws.Cell(r, 2).Value = m.Title;
            ws.Cell(r, 3).Value = TypeLabel(m.MeetingType, m.MeetingTypeName, en);
            ws.Cell(r, 4).Value = m.DepartmentName;
            ws.Cell(r, 5).Value = m.SectionName ?? "";
            ws.Cell(r, 6).Value = ProjectLabel(m.CustomerName, m.ProjectCode, m.ProjectNumber);
            ws.Cell(r, 7).Value = m.Location ?? "";
            ws.Cell(r, 8).Value = m.Host;
            ws.Cell(r, 9).Value = m.Attendees ?? "";
            ws.Cell(r, 10).Value = m.CreatedByName;
            ws.Cell(r, 11).Value = m.Content ?? "";
            ws.Cell(r, 12).Value = m.Decisions ?? "";
            ws.Cell(r, 13).Value = m.Todos.Count;
            ws.Cell(r, 14).Value = m.Todos.Count(t => t.Status != "closed");
            r++;
        }
        if (r > 2) ws.Range(2, 1, r - 1, headers.Length).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        StyleSheet(ws, headers.Length, new[] { 12d, 28d, 12d, 14d, 14d, 28d, 16d, 14d, 24d, 12d, 48d, 40d, 9d, 11d });

        // 2) 待办事项
        var wsTodo = wb.Worksheets.Add(en ? "Action Items" : "待办事项");
        var todoHeaders = en
            ? new[] { "Meeting Date", "Meeting Title", "Action Item", "Description", "Assignee", "Assignee Dept", "Assignee Section", "Direct Leader", "Indirect Leader", "Due Date", "Status", "Latest Progress", "Created At", "Closed At" }
            : new[] { "会议日期", "会议标题", "待办事项", "详细说明", "负责人", "负责人部门", "负责人科室", "直接领导", "间接领导", "截止日期", "状态", "最新进展", "创建时间", "关闭时间" };
        WriteHeader(wsTodo, todoHeaders);
        var tr = 2;
        foreach (var m in meetings)
        {
            foreach (var t in m.Todos)
            {
                wsTodo.Cell(tr, 1).Value = m.MeetingDate.ToString("yyyy-MM-dd");
                wsTodo.Cell(tr, 2).Value = m.Title;
                wsTodo.Cell(tr, 3).Value = t.Title;
                wsTodo.Cell(tr, 4).Value = t.Description ?? "";
                wsTodo.Cell(tr, 5).Value = t.AssigneeName;
                wsTodo.Cell(tr, 6).Value = t.AssigneeDepartmentName ?? "";
                wsTodo.Cell(tr, 7).Value = t.AssigneeSectionName ?? "";
                wsTodo.Cell(tr, 8).Value = t.AssigneeDirectLeaderName ?? "";
                wsTodo.Cell(tr, 9).Value = t.AssigneeIndirectLeaderName ?? "";
                wsTodo.Cell(tr, 10).Value = t.DueDate?.ToString("yyyy-MM-dd") ?? "";
                wsTodo.Cell(tr, 11).Value = StatusLabel(t.Status, en);
                wsTodo.Cell(tr, 12).Value = t.ProgressNote ?? "";
                wsTodo.Cell(tr, 13).Value = FormatLocalTime(t.CreatedAt);
                wsTodo.Cell(tr, 14).Value = t.ClosedAt.HasValue ? FormatLocalTime(t.ClosedAt.Value) : "";
                tr++;
            }
        }
        if (tr > 2) wsTodo.Range(2, 1, tr - 1, todoHeaders.Length).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        StyleSheet(wsTodo, todoHeaders.Length, new[] { 12d, 26d, 30d, 36d, 12d, 14d, 14d, 12d, 12d, 12d, 10d, 36d, 18d, 18d });

        // 3) 待办进展
        var wsLog = wb.Worksheets.Add(en ? "Action Item Updates" : "待办进展");
        var logHeaders = en
            ? new[] { "Meeting Date", "Meeting Title", "Action Item", "Assignee", "From Status", "To Status", "Progress Note", "Updated By", "Updated At" }
            : new[] { "会议日期", "会议标题", "待办事项", "负责人", "变更前状态", "变更后状态", "进展说明", "更新人", "更新时间" };
        WriteHeader(wsLog, logHeaders);
        var lr = 2;
        foreach (var m in meetings)
        {
            foreach (var t in m.Todos)
            {
                foreach (var log in t.Logs ?? Array.Empty<MeetingTodoLogDto>())
                {
                    wsLog.Cell(lr, 1).Value = m.MeetingDate.ToString("yyyy-MM-dd");
                    wsLog.Cell(lr, 2).Value = m.Title;
                    wsLog.Cell(lr, 3).Value = t.Title;
                    wsLog.Cell(lr, 4).Value = t.AssigneeName;
                    wsLog.Cell(lr, 5).Value = log.FromStatus is null ? "" : StatusLabel(log.FromStatus, en);
                    wsLog.Cell(lr, 6).Value = StatusLabel(log.ToStatus, en);
                    wsLog.Cell(lr, 7).Value = log.Note ?? "";
                    wsLog.Cell(lr, 8).Value = log.CreatedByName;
                    wsLog.Cell(lr, 9).Value = FormatLocalTime(log.CreatedAt);
                    lr++;
                }
            }
        }
        if (lr > 2) wsLog.Range(2, 1, lr - 1, logHeaders.Length).Style.Alignment.Vertical = XLAlignmentVerticalValues.Top;
        StyleSheet(wsLog, logHeaders.Length, new[] { 12d, 26d, 30d, 12d, 12d, 12d, 40d, 12d, 18d });

        // 4) 说明 / 筛选条件
        var wsInfo = wb.Worksheets.Add(en ? "Info" : "导出说明");
        wsInfo.Cell(1, 1).Value = en ? "Meeting Minutes & Action Items Report" : "会议纪要与待办导出";
        wsInfo.Cell(1, 1).Style.Font.Bold = true;
        wsInfo.Cell(2, 1).Value = en ? "Period" : "查询期间";
        wsInfo.Cell(2, 2).Value = $"{from:yyyy-MM-dd} ~ {to:yyyy-MM-dd}";
        wsInfo.Cell(3, 1).Value = en ? "Filters" : "筛选条件";
        wsInfo.Cell(3, 2).Value = filterText;
        wsInfo.Cell(4, 1).Value = en ? "Meetings" : "会议数";
        wsInfo.Cell(4, 2).Value = meetings.Count;
        wsInfo.Cell(5, 1).Value = en ? "Action Items" : "待办数";
        wsInfo.Cell(5, 2).Value = meetings.Sum(m => m.Todos.Count);
        wsInfo.Column(1).Width = 14;
        wsInfo.Column(2).Width = 80;

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public static byte[] BuildWord(IReadOnlyList<MeetingMinuteDto> meetings, DateOnly from, DateOnly to, string filterText, string lang)
    {
        var en = lang == "en";
        using var ms = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(ms, WordprocessingDocumentType.Document))
        {
            var main = doc.AddMainDocumentPart();
            main.Document = new W.Document(new W.Body());
            var body = main.Document.Body!;

            body.Append(MakeParagraph(en ? "Meeting Minutes & Action Items" : "会议纪要与待办记录", bold: true, sizeHalfPoints: 36, spaceAfter: 120));
            body.Append(MakeParagraph($"{(en ? "Period" : "查询期间")}: {from:yyyy-MM-dd} ~ {to:yyyy-MM-dd}", sizeHalfPoints: 20));
            body.Append(MakeParagraph($"{(en ? "Filters" : "筛选条件")}: {filterText}", sizeHalfPoints: 20));
            body.Append(MakeParagraph($"{(en ? "Meetings" : "会议数")}: {meetings.Count}  |  {(en ? "Action Items" : "待办数")}: {meetings.Sum(m => m.Todos.Count)}", sizeHalfPoints: 20, spaceAfter: 240));

            if (meetings.Count == 0)
            {
                body.Append(MakeParagraph(en ? "No meeting minutes found for the selected filters." : "当前筛选条件下没有会议纪要。", sizeHalfPoints: 22));
            }

            foreach (var m in meetings)
            {
                var heading = $"{m.MeetingDate:yyyy-MM-dd}  {m.Title}";
                body.Append(MakeParagraph(heading, bold: true, sizeHalfPoints: 28, spaceBefore: 240, spaceAfter: 80));
                var meta = new List<string>
                {
                    $"{ (en ? "Type" : "类型")}: {TypeLabel(m.MeetingType, m.MeetingTypeName, en)}",
                    $"{ (en ? "Department" : "部门")}: {m.DepartmentName}",
                };
                if (!string.IsNullOrWhiteSpace(m.SectionName)) meta.Add($"{(en ? "Section" : "科室")}: {m.SectionName}");
                var project = ProjectLabel(m.CustomerName, m.ProjectCode, m.ProjectNumber);
                if (!string.IsNullOrWhiteSpace(project)) meta.Add($"{(en ? "Project" : "项目")}: {project}");
                if (!string.IsNullOrWhiteSpace(m.Location)) meta.Add($"{(en ? "Location" : "地点")}: {m.Location}");
                if (!string.IsNullOrWhiteSpace(m.Host)) meta.Add($"{(en ? "Host" : "主持人")}: {m.Host}");
                if (!string.IsNullOrWhiteSpace(m.Attendees)) meta.Add($"{(en ? "Attendees" : "参会人员")}: {m.Attendees}");
                meta.Add($"{(en ? "Created By" : "创建人")}: {m.CreatedByName}");
                body.Append(MakeParagraph(string.Join("    ", meta), sizeHalfPoints: 20, spaceAfter: 60));

                AppendSection(body, en ? "Content" : "会议内容", m.Content, en);
                AppendSection(body, en ? "Decisions" : "决议与结论", m.Decisions, en);

                body.Append(MakeParagraph(en ? "Action Items" : "待办事项", bold: true, sizeHalfPoints: 22, spaceBefore: 80, spaceAfter: 40));
                if (m.Todos.Count == 0)
                {
                    body.Append(MakeParagraph(en ? "  (none)" : "  （无）", sizeHalfPoints: 20));
                }
                foreach (var t in m.Todos)
                {
                    var due = t.DueDate.HasValue ? t.DueDate.Value.ToString("yyyy-MM-dd") : (en ? "No due date" : "未设置");
                    var line = $"• {t.Title}  |  {(en ? "Assignee" : "负责人")}: {t.AssigneeName}"
                        + (string.IsNullOrWhiteSpace(t.AssigneeDepartmentName) ? "" : $" ({t.AssigneeDepartmentName}{(string.IsNullOrWhiteSpace(t.AssigneeSectionName) ? "" : " · " + t.AssigneeSectionName)})")
                        + $"  |  {(en ? "Due" : "截止")}: {due}  |  {(en ? "Status" : "状态")}: {StatusLabel(t.Status, en)}";
                    body.Append(MakeParagraph(line, sizeHalfPoints: 20, spaceAfter: 20));
                    if (!string.IsNullOrWhiteSpace(t.Description)) body.Append(MakeParagraph($"    {(en ? "Detail" : "说明")}: {t.Description}", sizeHalfPoints: 19, spaceAfter: 20));
                    if (!string.IsNullOrWhiteSpace(t.ProgressNote)) body.Append(MakeParagraph($"    {(en ? "Latest Progress" : "最新进展")}: {t.ProgressNote}", sizeHalfPoints: 19, spaceAfter: 20));
                    if (t.Logs is { Count: > 0 })
                    {
                        foreach (var log in t.Logs)
                        {
                            var note = string.IsNullOrWhiteSpace(log.Note) ? "" : $" — {log.Note}";
                            body.Append(MakeParagraph(
                                $"    · {FormatLocalTime(log.CreatedAt)}  {log.CreatedByName}  {StatusLabel(log.FromStatus ?? "open", en)} → {StatusLabel(log.ToStatus, en)}{note}",
                                sizeHalfPoints: 18, spaceAfter: 10, color: "555555"));
                        }
                    }
                }
            }

            main.Document.Save();
        }
        return ms.ToArray();
    }

    private static void AppendSection(W.Body body, string label, string? text, bool en)
    {
        if (string.IsNullOrWhiteSpace(text)) return;
        body.Append(MakeParagraph(label, bold: true, sizeHalfPoints: 22, spaceBefore: 80, spaceAfter: 30));
        foreach (var line in text.Replace("\r\n", "\n").Split('\n'))
        {
            body.Append(MakeParagraph(line, sizeHalfPoints: 20, spaceAfter: 20));
        }
    }

    private static W.Paragraph MakeParagraph(string text, bool bold = false, int sizeHalfPoints = 21, int spaceBefore = 0, int spaceAfter = 0, string? color = null)
    {
        var runProps = new W.RunProperties();
        if (bold) runProps.Append(new W.Bold());
        if (!string.IsNullOrEmpty(color)) runProps.Append(new W.Color { Val = color });
        runProps.Append(new W.FontSize { Val = sizeHalfPoints.ToString() });
        runProps.Append(new W.FontSizeComplexScript { Val = sizeHalfPoints.ToString() });
        var run = new W.Run(runProps, new W.Text(text) { Space = SpaceProcessingModeValues.Preserve });
        var paraProps = new W.ParagraphProperties(
            new W.SpacingBetweenLines { Before = spaceBefore.ToString(), After = spaceAfter.ToString(), Line = "300", LineRule = W.LineSpacingRuleValues.Auto });
        return new W.Paragraph(paraProps, run);
    }

    private static void WriteHeader(IXLWorksheet ws, string[] headers)
    {
        for (var i = 0; i < headers.Length; i++)
        {
            ws.Cell(1, i + 1).Value = headers[i];
        }
        var range = ws.Range(1, 1, 1, headers.Length);
        range.Style.Font.Bold = true;
        range.Style.Fill.BackgroundColor = XLColor.FromHtml("#E8F1EE");
        ws.SheetView.FreezeRows(1);
    }

    private static void StyleSheet(IXLWorksheet ws, int columns, double[] widths)
    {
        for (var i = 0; i < columns && i < widths.Length; i++) ws.Column(i + 1).Width = widths[i];
        if (ws.LastRowUsed() is not null && ws.LastRowUsed()!.RowNumber() >= 2)
        {
            ws.Range(2, 1, ws.LastRowUsed()!.RowNumber(), columns).Style.Alignment.WrapText = true;
        }
        ws.Range(1, 1, Math.Max(1, ws.LastRowUsed()?.RowNumber() ?? 1), columns).Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        ws.Range(1, 1, Math.Max(1, ws.LastRowUsed()?.RowNumber() ?? 1), columns).Style.Border.InsideBorder = XLBorderStyleValues.Hair;
    }

    private static string ProjectLabel(string? customer, string? code, string? number) =>
        string.Join(" · ", new[] { customer, code, number }.Where(x => !string.IsNullOrWhiteSpace(x)));

    private static string TypeLabel(string type, string? configuredName, bool en)
    {
        var defaultZh = type switch
        {
            "department" => "部门会议",
            "section" => "科室会议",
            "project" => "项目组会议",
            "other" => "其它会议",
            _ => null,
        };
        if (en && defaultZh is not null && (string.IsNullOrWhiteSpace(configuredName) || configuredName == defaultZh))
        {
            return type switch
            {
                "department" => "Department Meeting",
                "section" => "Section Meeting",
                "project" => "Project Team Meeting",
                _ => "Other Meeting",
            };
        }
        if (!string.IsNullOrWhiteSpace(configuredName)) return configuredName;
        if (defaultZh is not null) return defaultZh;
        return type;
    }

    private static string StatusLabel(string status, bool en) => status switch
    {
        "open" => en ? "Open" : "待处理",
        "in_progress" => en ? "In Progress" : "处理中",
        "done" => en ? "Done" : "已完成",
        "closed" => en ? "Closed" : "已关闭",
        _ => status,
    };

    private static string FormatLocalTime(DateTime utc) => utc.AddHours(8).ToString("yyyy-MM-dd HH:mm");
}
