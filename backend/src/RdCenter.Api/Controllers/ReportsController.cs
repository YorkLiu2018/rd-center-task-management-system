using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/reports")]
public sealed class ReportsController : ControllerBase
{
    private readonly ReportService _reports;
    private readonly ReportExportService _exporter;

    public ReportsController(ReportService reports, ReportExportService exporter)
    {
        _reports = reports;
        _exporter = exporter;
    }

    [HttpGet("overview")]
    public async Task<ActionResult<WorkReportResponse>> Overview(
        [FromQuery] string? granularity = "day",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? userId = null,
        [FromQuery] string? role = null,
        [FromQuery] long? projectId = null,
        [FromQuery] string? assigneeKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        CancellationToken ct = default) =>
        Ok(await _reports.GetOverviewAsync(
            new ReportQuery(granularity, from, to, departmentId, sectionId, userId, role, projectId,
                assigneeKeyword, departmentKeyword), ct));

    /// <summary>一键导出系统报表：format=xlsx|pdf，lang=zh|en；导出内容包含汇总与全部筛选出的任务、工时明细。</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] string? format = "xlsx",
        [FromQuery] string? lang = "zh",
        [FromQuery] string? granularity = "day",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? userId = null,
        [FromQuery] string? role = null,
        [FromQuery] long? projectId = null,
        [FromQuery] string? assigneeKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        CancellationToken ct = default)
    {
        var normalizedFormat = (format ?? string.Empty).Trim().ToLowerInvariant();
        if (normalizedFormat is not ("xlsx" or "pdf"))
        {
            throw AppException.BadRequest("INVALID_EXPORT_FORMAT", "导出格式仅支持 xlsx 或 pdf。");
        }

        var data = await _reports.GetExportDataAsync(
            new ReportQuery(granularity, from, to, departmentId, sectionId, userId, role, projectId,
                assigneeKeyword, departmentKeyword), ct);
        var normalizedLang = ReportExportService.NormalizeLang(lang);
        var file = normalizedFormat == "xlsx"
            ? _exporter.ExportExcel(data, normalizedLang)
            : _exporter.ExportPdf(data, normalizedLang);
        return File(file.Content, file.ContentType, file.FileName);
    }
}
