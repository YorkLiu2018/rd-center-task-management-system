using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/users")]
public sealed class UsersController : ControllerBase
{
    private readonly UserService _users;

    public UsersController(UserService users) => _users = users;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<UserDto>>> List(
        [FromQuery] bool activeOnly = true, [FromQuery] long? departmentId = null, CancellationToken ct = default) =>
        Ok(await _users.ListAsync(activeOnly, departmentId, User.GetActor(), ct));

    /// <summary>成员分页 + 模糊查询：keyword 匹配姓名/用户名/部门/科室；status=active|inactive|all（非 active 需管理员）。</summary>
    [HttpGet("search")]
    public async Task<ActionResult<PagedResult<UserDto>>> Search(
        [FromQuery] string? keyword = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? role = null,
        [FromQuery] string? status = "active",
        [FromQuery] long? projectId = null,
        [FromQuery] long? directLeaderId = null,
        [FromQuery] long? indirectLeaderId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default) =>
        Ok(await _users.SearchAsync(User.GetActor(), keyword, departmentId, sectionId, role, status, projectId, page, pageSize, ct, directLeaderId, indirectLeaderId));

    /// <summary>返回当前筛选条件下的全部成员 ID，用于成员管理「全选筛选结果 / 反选」后批量修改。</summary>
    [HttpGet("search-ids")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<IReadOnlyList<long>>> SearchIds(
        [FromQuery] string? keyword = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? role = null,
        [FromQuery] string? status = "all",
        [FromQuery] long? projectId = null,
        [FromQuery] long? directLeaderId = null,
        [FromQuery] long? indirectLeaderId = null,
        CancellationToken ct = default) =>
        Ok(await _users.SearchIdsAsync(User.GetActor(), keyword, departmentId, sectionId, role, status, projectId, directLeaderId, indirectLeaderId, ct));

    /// <summary>管理员批量修改成员配置（部门 / 科室、角色、启用状态、N+1 直接领导、N+2 间接领导）。</summary>
    [HttpPost("batch-update")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdate([FromBody] BatchUserUpdateRequest request, CancellationToken ct) =>
        Ok(await _users.BatchUpdateAsync(request, User.GetActor(), ct));

    [HttpPost]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<UserDto>> Create([FromBody] CreateUserRequest request, CancellationToken ct)
    {
        var created = await _users.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/users/{created.Id}", created);
    }

    [HttpPut("{id:long}")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<UserDto>> Update(long id, [FromBody] UpdateUserRequest request, CancellationToken ct) =>
        Ok(await _users.UpdateAsync(id, request, User.GetActor(), ct));

    /// <summary>管理员修改指定密码（mode=set）或复位为随机临时密码（mode=reset）；旧令牌立即失效。</summary>
    [HttpPost("{id:long}/reset-password")]
    [Authorize(Roles = Roles.Admin)]
    public async Task<ActionResult<ResetPasswordResponse>> ResetPassword(
        long id, [FromBody] ResetPasswordRequest request, CancellationToken ct) =>
        Ok(await _users.ResetPasswordAsync(id, request, User.GetActor(), ct));
}
