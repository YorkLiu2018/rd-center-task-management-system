using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>角色选项（登录用户）：返回全部已配置角色及启用状态，成员管理角色下拉仅展示启用中的角色。</summary>
[ApiController]
[Route("api/roles")]
public sealed class RolesController : ControllerBase
{
    private readonly RoleService _roles;

    public RolesController(RoleService roles) => _roles = roles;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<RoleOptionDto>>> List(CancellationToken ct = default) =>
        Ok(await _roles.ListOptionsAsync(ct));
}
