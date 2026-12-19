using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/tasks")]
public sealed class TasksController : ControllerBase
{
    private readonly TaskService _tasks;

    public TasksController(TaskService tasks) => _tasks = tasks;

    [HttpGet]
    public async Task<ActionResult<PagedResult<TaskDto>>> List(
        [FromQuery] long? assigneeId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? statuses = null,
        [FromQuery] string? search = null,
        [FromQuery] string? keyword = null,
        [FromQuery] string? assigneeKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? dueFrom = null,
        [FromQuery] DateOnly? dueTo = null,
        [FromQuery] bool? overdue = null,
        [FromQuery] long? projectId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        var query = new TaskQueryParams(
            assigneeId, departmentId, sectionId, status, statuses, search, keyword,
            assigneeKeyword, departmentKeyword, dueFrom, dueTo, overdue, projectId, page, pageSize);
        return Ok(await _tasks.ListAsync(query, ct));
    }

    /// <summary>任务管理报表视图：复用列表筛选条件（关键词 / 负责人 / 部门 / 科室 / 项目 / 状态 / 截止日期 / 逾期）动态汇总。</summary>
    [HttpGet("analytics")]
    public async Task<ActionResult<TaskAnalyticsResponse>> GetAnalytics(
        [FromQuery] long? assigneeId = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] string? status = null,
        [FromQuery] string? statuses = null,
        [FromQuery] string? search = null,
        [FromQuery] string? keyword = null,
        [FromQuery] string? assigneeKeyword = null,
        [FromQuery] string? departmentKeyword = null,
        [FromQuery] DateOnly? dueFrom = null,
        [FromQuery] DateOnly? dueTo = null,
        [FromQuery] bool? overdue = null,
        [FromQuery] long? projectId = null,
        CancellationToken ct = default)
    {
        var query = new TaskQueryParams(
            assigneeId, departmentId, sectionId, status, statuses, search, keyword,
            assigneeKeyword, departmentKeyword, dueFrom, dueTo, overdue, projectId, 1, 20);
        return Ok(await _tasks.GetAnalyticsAsync(query, ct));
    }

    [HttpGet("{id:long}")]
    public async Task<ActionResult<TaskDto>> GetById(long id, CancellationToken ct) =>
        Ok(await _tasks.GetAsync(id, ct));

    [HttpPost]
    public async Task<ActionResult<TaskDto>> Create([FromBody] CreateTaskRequest request, CancellationToken ct)
    {
        var created = await _tasks.CreateAsync(request, User.GetActor(), ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<TaskDto>> Update(long id, [FromBody] UpdateTaskRequest request, CancellationToken ct) =>
        Ok(await _tasks.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpPatch("{id:long}/status")]
    public async Task<ActionResult<TaskDto>> ChangeStatus(long id, [FromBody] ChangeTaskStatusRequest request, CancellationToken ct) =>
        Ok(await _tasks.ChangeStatusAsync(id, request, User.GetActor(), ct));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await _tasks.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }
}
