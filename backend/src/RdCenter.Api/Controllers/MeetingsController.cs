using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>会议纪要与待办：所有登录用户可查看；会议纪要由创建者或管理员维护，待办由负责人 / 创建者 / 管理员维护直至关闭。</summary>
[ApiController]
[Route("api/meetings")]
public sealed class MeetingsController : ControllerBase
{
    private readonly MeetingService _meetings;

    public MeetingsController(MeetingService meetings) => _meetings = meetings;

    [HttpGet]
    public async Task<ActionResult<PagedResult<MeetingMinuteDto>>> List(
        [FromQuery] string? granularity = "custom",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] string? meetingType = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? projectId = null,
        [FromQuery] long? assigneeId = null,
        [FromQuery] string? todoStatus = null,
        [FromQuery] string? keyword = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken ct = default) =>
        Ok(await _meetings.ListAsync(
            new MeetingQueryParams(granularity, from, to, meetingType, departmentId, sectionId, projectId,
                assigneeId, todoStatus, keyword, page, pageSize), User.GetActor(), ct));

    /// <summary>敏捷看板独立会议纪要与待办看板：本人待办（可维护）、直接 / 间接下属待办进展与相关会议纪要。</summary>
    [HttpGet("todo-board/{userId:long}")]
    public async Task<ActionResult<MeetingTodoBoardResponse>> TodoBoard(long userId, CancellationToken ct) =>
        Ok(await _meetings.GetTodoBoardAsync(userId, User.GetActor(), ct));

    /// <summary>会议纪要报表视图：复用列表的时间区间 / 类型 / 部门 / 科室 / 项目 / 待办负责人 / 待办状态 / 关键词筛选动态汇总。</summary>
    [HttpGet("analytics")]
    public async Task<ActionResult<MeetingAnalyticsResponse>> Analytics(
        [FromQuery] string? granularity = "custom",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] string? meetingType = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? projectId = null,
        [FromQuery] long? assigneeId = null,
        [FromQuery] string? todoStatus = null,
        [FromQuery] string? keyword = null,
        CancellationToken ct = default) =>
        Ok(await _meetings.GetAnalyticsAsync(
            new MeetingQueryParams(granularity, from, to, meetingType, departmentId, sectionId, projectId,
                assigneeId, todoStatus, keyword, 1, 100), User.GetActor(), ct));

    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] string? format = "xlsx",
        [FromQuery] string? lang = "zh",
        [FromQuery] string? granularity = "custom",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        [FromQuery] string? meetingType = null,
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? projectId = null,
        [FromQuery] long? assigneeId = null,
        [FromQuery] string? todoStatus = null,
        [FromQuery] string? keyword = null,
        CancellationToken ct = default)
    {
        var file = await _meetings.ExportAsync(
            new MeetingQueryParams(granularity, from, to, meetingType, departmentId, sectionId, projectId,
                assigneeId, todoStatus, keyword, 1, 100), format, lang, User.GetActor(), ct);
        return File(file.Content, file.ContentType, file.FileName);
    }

    [HttpGet("{id:long}")]
    public async Task<ActionResult<MeetingMinuteDto>> Get(long id, CancellationToken ct) =>
        Ok(await _meetings.GetByIdAsync(id, User.GetActor(), ct));

    [HttpPost]
    public async Task<ActionResult<MeetingMinuteDto>> Create([FromBody] SaveMeetingMinuteRequest request, CancellationToken ct)
    {
        var created = await _meetings.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/meetings/{created.Id}", created);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<MeetingMinuteDto>> Update(long id, [FromBody] SaveMeetingMinuteRequest request, CancellationToken ct) =>
        Ok(await _meetings.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id, CancellationToken ct)
    {
        await _meetings.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("{id:long}/todos")]
    public async Task<ActionResult<IReadOnlyList<MeetingTodoDto>>> AddTodo(long id, [FromBody] SaveMeetingTodoRequest request, CancellationToken ct) =>
        Ok(await _meetings.AddTodosAsync(id, request, User.GetActor(), ct));

    [HttpPut("todos/{todoId:long}")]
    public async Task<ActionResult<MeetingTodoDto>> UpdateTodo(long todoId, [FromBody] UpdateMeetingTodoRequest request, CancellationToken ct) =>
        Ok(await _meetings.UpdateTodoAsync(todoId, request, User.GetActor(), ct));

    [HttpPatch("todos/{todoId:long}/status")]
    public async Task<ActionResult<MeetingTodoDto>> UpdateTodoStatus(long todoId, [FromBody] UpdateMeetingTodoStatusRequest request, CancellationToken ct) =>
        Ok(await _meetings.UpdateTodoStatusAsync(todoId, request, User.GetActor(), ct));

    [HttpDelete("todos/{todoId:long}")]
    public async Task<IActionResult> DeleteTodo(long todoId, CancellationToken ct)
    {
        await _meetings.DeleteTodoAsync(todoId, User.GetActor(), ct);
        return NoContent();
    }
}
