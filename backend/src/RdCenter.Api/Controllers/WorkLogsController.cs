using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/work-logs")]
public sealed class WorkLogsController : ControllerBase
{
    private readonly WorkLogService _workLogs;

    public WorkLogsController(WorkLogService workLogs) => _workLogs = workLogs;

    [HttpGet]
    public async Task<ActionResult<PagedResult<WorkLogDto>>> List(
        [FromQuery] long? userId = null,
        [FromQuery] long? taskId = null,
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? keyword = null,
        [FromQuery] long? projectId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? userKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] decimal? hoursMin = null,
        [FromQuery] decimal? hoursMax = null,
        CancellationToken ct = default) =>
        Ok(await _workLogs.ListAsync(
            new WorkLogQueryParams(userId, taskId, from, to, departmentId, sectionId, keyword, projectId, page, pageSize,
                userKeyword, departmentKeyword, hoursMin, hoursMax), ct));

    [HttpPost]
    public async Task<ActionResult<WorkLogDto>> Create([FromBody] CreateWorkLogRequest request, CancellationToken ct)
    {
        var created = await _workLogs.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/work-logs/{created.Id}", created);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<WorkLogDto>> Update(long id, [FromBody] UpdateWorkLogRequest request, CancellationToken ct) =>
        Ok(await _workLogs.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await _workLogs.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }
}
