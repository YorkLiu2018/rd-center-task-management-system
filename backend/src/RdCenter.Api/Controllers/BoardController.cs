using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;
using RdCenter.Core.Time;

namespace RdCenter.Api.Controllers;

[ApiController]
[Route("api/board")]
public sealed class BoardController : ControllerBase
{
    private readonly BoardService _board;
    private readonly PersonTrendService _trend;
    private readonly BoardAnalyticsService _analytics;
    private readonly IClock _clock;

    public BoardController(BoardService board, PersonTrendService trend, BoardAnalyticsService analytics, IClock clock)
    {
        _board = board;
        _trend = trend;
        _analytics = analytics;
        _clock = clock;
    }

    [HttpGet("users/{userId:long}")]
    public async Task<ActionResult<BoardSnapshotData>> GetUserBoard(
        long userId, [FromQuery] DateOnly? date = null, CancellationToken ct = default) =>
        Ok(await _board.GetUserBoardAsync(userId, date, ct));

    /// <summary>个人任务与工时趋势（年/月/周/日），查询任意启用成员的历史与当前任务/工时数据。</summary>
    [HttpGet("users/{userId:long}/trend")]
    public async Task<ActionResult<PersonTrendResponse>> GetUserTrend(
        long userId,
        [FromQuery] string? granularity = "month",
        [FromQuery] DateOnly? from = null,
        [FromQuery] DateOnly? to = null,
        CancellationToken ct = default) =>
        Ok(await _trend.GetAsync(userId, granularity, from, to, ct));

    [HttpGet("overview")]
    public async Task<ActionResult<BoardOverviewResponse>> GetOverview(
        [FromQuery] long? departmentId = null, [FromQuery] DateOnly? date = null, CancellationToken ct = default) =>
        Ok(await _board.GetOverviewAsync(departmentId, date, ct));

    /// <summary>敏捷看板报表视图：按任意人员 / 部门 / 科室 / 负荷分组高级查询任务与会议待办的数量及状态分布。</summary>
    [HttpGet("analytics")]
    public async Task<ActionResult<BoardAnalyticsResponse>> GetAnalytics(
        [FromQuery] long? departmentId = null,
        [FromQuery] long? sectionId = null,
        [FromQuery] long? assigneeId = null,
        [FromQuery] long? groupId = null,
        CancellationToken ct = default) =>
        Ok(await _analytics.GetAsync(departmentId, sectionId, assigneeId, groupId, ct));

    /// <summary>手动刷新当前账号权限范围内的当日看板快照（管理员全部、经理本部门、成员本人）。</summary>
    [HttpPost("refresh")]
    public async Task<ActionResult<RefreshBoardResponse>> Refresh(CancellationToken ct)
    {
        var count = await _board.RefreshForScopeAsync(User.GetActor(), ct);
        return Ok(new RefreshBoardResponse(count, _clock.Today));
    }
}
