using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/summaries")]
public sealed class SummariesController : ControllerBase
{
    private readonly SummaryService _summaries;

    public SummariesController(SummaryService summaries) => _summaries = summaries;

    [HttpGet("work-hours")]
    public async Task<ActionResult<WorkHoursSummaryResponse>> WorkHours(
        [FromQuery] string? granularity = "day",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? userId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? projectId = null,
        [FromQuery] string? userKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        CancellationToken ct = default) =>
        Ok(await _summaries.GetWorkHoursAsync(granularity, from, to, departmentId, userId, ct,
            sectionId, projectId, userKeyword, departmentKeyword));
}
