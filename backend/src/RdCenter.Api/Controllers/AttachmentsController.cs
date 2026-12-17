using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>任务 / 会议纪要 / 待办附件：multipart 上传、鉴权下载与删除。</summary>
[ApiController]
[Route("api/attachments")]
public sealed class AttachmentsController : ControllerBase
{
    private readonly AttachmentService _attachments;

    public AttachmentsController(AttachmentService attachments) => _attachments = attachments;

    [HttpPost]
    [RequestSizeLimit(30 * 1024 * 1024)]
    public async Task<ActionResult<AttachmentDto>> Upload(
        [FromForm] string? entityType,
        [FromForm] long entityId,
        IFormFile? file,
        CancellationToken ct = default)
    {
        if (file is null || file.Length == 0)
        {
            throw AppException.BadRequest("ATTACHMENT_FILE_REQUIRED", "请选择要上传的附件文件。");
        }
        await using var stream = file.OpenReadStream();
        var dto = await _attachments.UploadAsync(
            entityType, entityId, file.FileName, file.ContentType, file.Length, stream, User.GetActor(), ct);
        return Ok(dto);
    }

    [HttpGet("{id:long}/download")]
    public async Task<IActionResult> Download(long id, CancellationToken ct = default)
    {
        var content = await _attachments.OpenAsync(id, User.GetActor(), ct);
        return File(content.Stream, content.ContentType, content.FileName);
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct = default)
    {
        await _attachments.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }
}
