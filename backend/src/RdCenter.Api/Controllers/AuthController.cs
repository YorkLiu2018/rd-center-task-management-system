using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly AuthService _auth;
    private readonly JwtTokenService _jwt;

    public AuthController(AuthService auth, JwtTokenService jwt)
    {
        _auth = auth;
        _jwt = jwt;
    }

    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request, CancellationToken ct)
    {
        var (user, departmentName, sectionName, roleName, roleLevel) = await _auth.AuthenticateAsync(request.Username, request.Password, ct);
        var (token, expiresAt) = _jwt.CreateToken(user, roleLevel);
        var dto = new CurrentUserDto(user.Id, user.Username, user.Name, user.Role, user.DepartmentId,
            departmentName, user.SectionId, sectionName, roleName, roleLevel);
        return Ok(new LoginResponse(token, expiresAt, dto));
    }

    [HttpGet("me")]
    public async Task<ActionResult<CurrentUserDto>> Me(CancellationToken ct) =>
        Ok(await _auth.GetCurrentUserAsync(User.GetActor(), ct));
}
