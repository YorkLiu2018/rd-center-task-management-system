using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>会议类型公开选项（登录用户）：仅返回启用中的会议类型，供新建 / 编辑会议与筛选下拉使用。</summary>
[ApiController]
[Route("api/meeting-types")]
public sealed class MeetingTypesController : ControllerBase
{
    private readonly MeetingTypeService _meetingTypes;

    public MeetingTypesController(MeetingTypeService meetingTypes) => _meetingTypes = meetingTypes;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<MeetingTypeOptionDto>>> List(CancellationToken ct = default) =>
        Ok(await _meetingTypes.ListActiveAsync(ct));
}
