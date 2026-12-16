using Microsoft.Extensions.Options;
using RdCenter.Core.Options;
using RdCenter.Core.Services;

namespace RdCenter.Api.BackgroundServices;

/// <summary>
/// 独立于 Web 请求的后台任务：启动时与每个周期重算当日全部启用成员的看板快照。
/// 关闭 Board:BackgroundRefreshEnabled 可禁用（集成测试使用）。
/// </summary>
public sealed class BoardSnapshotRefreshBackgroundService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly BoardOptions _options;
    private readonly ILogger<BoardSnapshotRefreshBackgroundService> _logger;

    public BoardSnapshotRefreshBackgroundService(
        IServiceScopeFactory scopeFactory,
        IOptions<BoardOptions> options,
        ILogger<BoardSnapshotRefreshBackgroundService> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.BackgroundRefreshEnabled)
        {
            _logger.LogInformation("看板快照后台刷新已禁用（Board:BackgroundRefreshEnabled=false）。");
            return;
        }

        var interval = TimeSpan.FromSeconds(Math.Max(5, _options.RefreshIntervalSeconds));
        await Task.Yield();

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var board = scope.ServiceProvider.GetRequiredService<BoardService>();
                var count = await board.RefreshAllActiveAsync(stoppingToken);
                _logger.LogInformation("看板快照后台刷新完成：{Count} 人，下次刷新约 {Seconds} 秒后。", count, interval.TotalSeconds);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "看板快照后台刷新失败，将在下个周期重试。");
            }

            try
            {
                await Task.Delay(interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}
