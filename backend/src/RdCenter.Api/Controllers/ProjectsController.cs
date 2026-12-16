using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
public sealed class ProjectsController : ControllerBase
{
    private readonly ProjectService _projects;

    public ProjectsController(ProjectService projects) => _projects = projects;

    /// <summary>项目选项：默认仅启用项目（任务表单/筛选）；includeInactive=true 用于历史报表筛选。</summary>
    [HttpGet("api/projects")]
    public async Task<ActionResult<IReadOnlyList<ProjectDto>>> List(
        [FromQuery] bool includeInactive = false, CancellationToken ct = default) =>
        Ok(await _projects.ListPublicAsync(includeInactive, ct));
}
