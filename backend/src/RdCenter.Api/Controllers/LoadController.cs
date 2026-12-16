using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>负荷管理：任意分组维护与全员负荷对比 / 负荷看板数据（所有登录用户可查看，分组仅创建者或管理员可修改）。</summary>
[ApiController]
[Route("api/load")]
public sealed class LoadController : ControllerBase
{
    private readonly LoadService _load;

    public LoadController(LoadService load) => _load = load;

    [HttpGet("groups")]
    public async Task<ActionResult<IReadOnlyList<LoadGroupDto>>> ListGroups(CancellationToken ct) =>
        Ok(await _load.ListGroupsAsync(User.GetActor(), ct));

    [HttpGet("groups/{id:long}")]
    public async Task<ActionResult<LoadGroupDetailDto>> GetGroup(long id, CancellationToken ct) =>
        Ok(await _load.GetGroupAsync(id, User.GetActor(), ct));

    [HttpPost("groups")]
    public async Task<ActionResult<LoadGroupDetailDto>> CreateGroup(
        [FromBody] SaveLoadGroupRequest request, CancellationToken ct)
    {
        var created = await _load.CreateGroupAsync(request, User.GetActor(), ct);
        return Created($"/api/load/groups/{created.Id}", created);
    }

    [HttpPut("groups/{id:long}")]
    public async Task<ActionResult<LoadGroupDetailDto>> UpdateGroup(
        long id, [FromBody] SaveLoadGroupRequest request, CancellationToken ct) =>
        Ok(await _load.UpdateGroupAsync(id, request, User.GetActor(), ct));

    [HttpDelete("groups/{id:long}")]
    public async Task<IActionResult> DeleteGroup(long id, CancellationToken ct)
    {
        await _load.DeleteGroupAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("groups/{id:long}/members")]
    public async Task<ActionResult<LoadGroupDetailDto>> AddMembers(
        long id, [FromBody] AddLoadGroupMembersRequest request, CancellationToken ct) =>
        Ok(await _load.AddMembersAsync(id, request, User.GetActor(), ct));

    [HttpDelete("groups/{id:long}/members/{userId:long}")]
    public async Task<ActionResult<LoadGroupDetailDto>> RemoveMember(
        long id, long userId, CancellationToken ct) =>
        Ok(await _load.RemoveMemberAsync(id, userId, User.GetActor(), ct));

    [HttpGet("overview")]
    public async Task<ActionResult<LoadOverviewResponse>> Overview(
        [FromQuery] string? granularity = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] long? groupId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? projectId = null,
        [FromQuery] string? keyword = null,
        [FromQuery] string? sort = null,
        [FromQuery] long? directLeaderId = null,
        [FromQuery] long? indirectLeaderId = null,
        CancellationToken ct = default) =>
        Ok(await _load.GetOverviewAsync(granularity, from, to, groupId, departmentId, sectionId,
            projectId, keyword, sort, ct, directLeaderId, indirectLeaderId));
}
