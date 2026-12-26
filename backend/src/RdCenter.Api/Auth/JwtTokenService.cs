using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using RdCenter.Core.Domain;
using RdCenter.Core.Options;
using RdCenter.Core.Time;

namespace RdCenter.Api.Auth;

public sealed class JwtTokenService
{
    public const string UserIdClaim = "uid";
    public const string UsernameClaim = "uname";
    public const string DisplayNameClaim = "display_name";
    public const string RoleClaim = "role";
    public const string DepartmentClaim = "dept";
    public const string TokenVersionClaim = "tv";

    private readonly JwtOptions _options;
    private readonly IClock _clock;

    public JwtTokenService(JwtOptions options, IClock clock)
    {
        _options = options;
        _clock = clock;
    }

    /// <summary>签发令牌；roleClaim 写入权限级别（admin/manager/member），角色编码在每次请求时由服务层从数据库解析。</summary>
    public (string Token, DateTime ExpiresAt) CreateToken(User user, string? roleClaim = null)
    {
        var now = _clock.UtcNow;
        var expires = now.AddMinutes(Math.Clamp(_options.ExpiresMinutes, 5, 7 * 24 * 60));

        var claims = new List<Claim>
        {
            new(UserIdClaim, user.Id.ToString(CultureInfo.InvariantCulture)),
            new(UsernameClaim, user.Username),
            new(DisplayNameClaim, user.Name),
            new(RoleClaim, string.IsNullOrWhiteSpace(roleClaim) ? user.Role : roleClaim.Trim()),
            new(DepartmentClaim, user.DepartmentId.ToString(CultureInfo.InvariantCulture)),
            new(TokenVersionClaim, user.TokenVersion.ToString(CultureInfo.InvariantCulture)),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.Secret));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: now,
            expires: expires,
            signingCredentials: credentials);

        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}
