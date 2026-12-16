using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Time;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/health")]
public sealed class HealthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public HealthController(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<HealthResponse>> Get(CancellationToken ct)
    {
        var ok = await _db.Database.CanConnectAsync(ct);
        var body = new HealthResponse(ok ? "ok" : "degraded", ok ? "ok" : "unreachable", _clock.UtcNow);
        return ok ? Ok(body) : StatusCode(503, body);
    }
}
