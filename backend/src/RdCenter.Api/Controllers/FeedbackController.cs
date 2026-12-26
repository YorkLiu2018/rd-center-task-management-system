using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>
/// 意见反馈：登录用户可提交 / 查看列表、报表与导出；管理员（admin 权限级别）可调整状态、标记已解决、删除与批量操作。
/// </summary>
[ApiController]
[Route("api/feedback")]
public sealed class FeedbackController : ControllerBase
{
    private readonly FeedbackService _feedback;
    private readonly FeedbackExportService _exporter;

    public FeedbackController(FeedbackService feedback, FeedbackExportService exporter)
    {
        _feedback = feedback;
        _exporter = exporter;
    }

    [HttpGet]
    public async Task<ActionResult<PagedResult<FeedbackDto>>> List(
        [FromQuery] string? keyword = null,
        [FromQuery] string? category = null,
        [FromQuery] string? status = null,
        [FromQuery] long? submitterId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? submitterKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await _feedback.ListAsync(
            new FeedbackQueryParams(keyword, category, status, submitterId, departmentId, sectionId,
                submitterKeyword, departmentKeyword, from, to, page, pageSize), User.GetActor(), ct));

    /// <summary>意见反馈报表视图：复用列表筛选条件（关键词 / 类型 / 状态 / 提交人 / 部门 / 科室 / 提交日期）动态汇总。</summary>
    [HttpGet("analytics")]
    public async Task<ActionResult<FeedbackAnalyticsResponse>> Analytics(
        [FromQuery] string? keyword = null,
        [FromQuery] string? category = null,
        [FromQuery] string? status = null,
        [FromQuery] long? submitterId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? submitterKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        CancellationToken ct = default) =>
        Ok(await _feedback.GetAnalyticsAsync(
            new FeedbackQueryParams(keyword, category, status, submitterId, departmentId, sectionId,
                submitterKeyword, departmentKeyword, from, to, 1, 20), User.GetActor(), ct));

    /// <summary>导出意见反馈：format=xlsx|pdf，lang=zh|en；导出当前筛选条件下的明细与统计摘要。</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] string? format = "xlsx",
        [FromQuery] string? lang = "zh",
        [FromQuery] string? keyword = null,
        [FromQuery] string? category = null,
        [FromQuery] string? status = null,
        [FromQuery] long? submitterId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? submitterKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        CancellationToken ct = default)
    {
        var file = await _feedback.ExportAsync(
            new FeedbackQueryParams(keyword, category, status, submitterId, departmentId, sectionId,
                submitterKeyword, departmentKeyword, from, to, 1, 20),
            format, lang, User.GetActor(), _exporter, ct);
        return File(file.Content, file.ContentType, file.FileName);
    }

    /// <summary>返回当前筛选条件下的全部反馈 ID，用于列表「全选筛选结果 / 反选」。</summary>
    [HttpGet("ids")]
    public async Task<ActionResult<IReadOnlyList<long>>> Ids(
        [FromQuery] string? keyword = null,
        [FromQuery] string? category = null,
        [FromQuery] string? status = null,
        [FromQuery] long? submitterId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? submitterKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        CancellationToken ct = default) =>
        Ok(await _feedback.SearchIdsAsync(
            new FeedbackQueryParams(keyword, category, status, submitterId, departmentId, sectionId,
                submitterKeyword, departmentKeyword, from, to, 1, 20), User.GetActor(), ct));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<FeedbackDto>> GetById(long id, CancellationToken ct) =>
        Ok(await _feedback.GetAsync(id, User.GetActor(), ct));

    [HttpPost]
    public async Task<ActionResult<FeedbackDto>> Create([FromBody] SaveFeedbackRequest request, CancellationToken ct)
    {
        var created = await _feedback.CreateAsync(request, User.GetActor(), ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<FeedbackDto>> Update(long id, [FromBody] SaveFeedbackRequest request, CancellationToken ct) =>
        Ok(await _feedback.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpPatch("{id:long}/status")]
    public async Task<ActionResult<FeedbackDto>> UpdateStatus(long id, [FromBody] UpdateFeedbackStatusRequest request, CancellationToken ct) =>
        Ok(await _feedback.UpdateStatusAsync(id, request, User.GetActor(), ct));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await _feedback.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("batch-status")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchStatus([FromBody] FeedbackBatchStatusRequest request, CancellationToken ct) =>
        Ok(await _feedback.BatchStatusAsync(request, User.GetActor(), ct));

    [HttpPost("batch-delete")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchDelete([FromBody] FeedbackBatchDeleteRequest request, CancellationToken ct) =>
        Ok(await _feedback.BatchDeleteAsync(request, User.GetActor(), ct));
}
