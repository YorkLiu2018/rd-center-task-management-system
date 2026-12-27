using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>
/// 经验教训 / 知识分享：全员可上传材料、查阅与下载附件、评论；材料创建者 / 上传人 / 管理员可维护。
/// 支持高级查询与报表视图统计。
/// </summary>
[ApiController]
[Route("api/lessons")]
public sealed class LessonsController : ControllerBase
{
    private readonly LessonService _lessons;
    private readonly LessonConfigService _config;

    public LessonsController(LessonService lessons, LessonConfigService config)
    {
        _lessons = lessons;
        _config = config;
    }

    [HttpGet("options")]
    public async Task<ActionResult<LessonOptionsDto>> Options(CancellationToken ct = default) =>
        Ok(await _config.GetOptionsAsync(ct));

    [HttpGet]
    public async Task<ActionResult<PagedResult<LessonDto>>> List(
        [FromQuery] string? keyword = null,
        [FromQuery] string? type = null,
        [FromQuery] long? domainId = null,
        [FromQuery] long? subcategoryId = null,
        [FromQuery] string? tag = null,
        [FromQuery] long? uploaderId = null,
        [FromQuery] long? reviewerId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? uploaderKeyword = null,
        [FromQuery] string? reviewerKeyword = null,
        [FromQuery] string? tagKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] bool mineOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12,
        CancellationToken ct = default) =>
        Ok(await _lessons.ListAsync(
            new LessonQueryParams(keyword, type, domainId, subcategoryId, tag, uploaderId, reviewerId,
                departmentId, sectionId, uploaderKeyword, reviewerKeyword, tagKeyword, departmentKeyword,
                from, to, mineOnly, page, pageSize), User.GetActor(), ct));

    /// <summary>经验教训报表视图：复用列表筛选条件（关键词 / 分类 / 领域 / 二级分类 / 标签 / 上传人 / 审核人 / 部门 / 日期）动态汇总。</summary>
    [HttpGet("analytics")]
    public async Task<ActionResult<LessonAnalyticsResponse>> Analytics(
        [FromQuery] string? keyword = null,
        [FromQuery] string? type = null,
        [FromQuery] long? domainId = null,
        [FromQuery] long? subcategoryId = null,
        [FromQuery] string? tag = null,
        [FromQuery] long? uploaderId = null,
        [FromQuery] long? reviewerId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? uploaderKeyword = null,
        [FromQuery] string? reviewerKeyword = null,
        [FromQuery] string? tagKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] bool mineOnly = false,
        CancellationToken ct = default) =>
        Ok(await _lessons.GetAnalyticsAsync(
            new LessonQueryParams(keyword, type, domainId, subcategoryId, tag, uploaderId, reviewerId,
                departmentId, sectionId, uploaderKeyword, reviewerKeyword, tagKeyword, departmentKeyword,
                from, to, mineOnly, 1, 20), User.GetActor(), ct));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<LessonDto>> GetById(long id, CancellationToken ct) =>
        Ok(await _lessons.GetAsync(id, User.GetActor(), ct));

    [HttpPost]
    public async Task<ActionResult<LessonDto>> Create([FromBody] SaveLessonRequest request, CancellationToken ct)
    {
        var created = await _lessons.CreateAsync(request, User.GetActor(), ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<LessonDto>> Update(long id, [FromBody] SaveLessonRequest request, CancellationToken ct) =>
        Ok(await _lessons.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await _lessons.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("{id:long}/comments")]
    public async Task<ActionResult<LessonCommentDto>> AddComment(long id, [FromBody] SaveLessonCommentRequest request, CancellationToken ct) =>
        Ok(await _lessons.AddCommentAsync(id, request, User.GetActor(), ct));

    [HttpPut("{id:long}/comments/{commentId:long}")]
    public async Task<ActionResult<LessonCommentDto>> UpdateComment(
        long id, long commentId, [FromBody] SaveLessonCommentRequest request, CancellationToken ct) =>
        Ok(await _lessons.UpdateCommentAsync(id, commentId, request, User.GetActor(), ct));

    [HttpDelete("{id:long}/comments/{commentId:long}")]
    public async Task<IActionResult> DeleteComment(long id, long commentId, CancellationToken ct)
    {
        await _lessons.DeleteCommentAsync(id, commentId, User.GetActor(), ct);
        return NoContent();
    }
}
