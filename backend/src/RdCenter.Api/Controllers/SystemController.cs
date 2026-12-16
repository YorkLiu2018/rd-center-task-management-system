using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/system")]
public sealed class SystemController : ControllerBase
{
    private readonly SystemSettingService _settings;
    private readonly InitialHintService _initialHint;

    public SystemController(SystemSettingService settings, InitialHintService initialHint)
    {
        _settings = settings;
        _initialHint = initialHint;
    }

    [AllowAnonymous]
    [HttpGet("contact")]
    public async Task<ActionResult<ContactDto>> Contact(CancellationToken ct) =>
        Ok(await _settings.GetContactAsync(ct));

    /// <summary>首次登录默认管理员提示（仅当管理员仍使用默认初始密码时返回账号与默认密码）。</summary>
    [AllowAnonymous]
    [HttpGet("initial-admin-hint")]
    public async Task<ActionResult<InitialAdminHintDto>> InitialAdminHint(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await _initialHint.GetAsync(ct));
    }
}
