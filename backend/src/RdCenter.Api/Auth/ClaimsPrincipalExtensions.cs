using System.Security.Claims;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Api.Auth;

public static class ClaimsPrincipalExtensions
{
    public static Actor GetActor(this ClaimsPrincipal principal)
    {
        var raw = principal.FindFirst(JwtTokenService.UserIdClaim)?.Value;
        if (!long.TryParse(raw, out var id))
        {
            throw AppException.Unauthorized("UNAUTHORIZED", "登录状态无效，请重新登录。");
        }
        return new Actor(id);
    }
}
