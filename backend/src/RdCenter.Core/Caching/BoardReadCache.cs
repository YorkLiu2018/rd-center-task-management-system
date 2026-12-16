using System.Text.Json;
using Microsoft.Extensions.Logging;
using RdCenter.Core.Contracts;
using RdCenter.Core.Options;
using RdCenter.Core.Services;
using StackExchange.Redis;

namespace RdCenter.Core.Caching;

/// <summary>
/// 看板读缓存的抽象：120 人阶段默认 NoOp（直接读 board_snapshots），
/// 未来把 Cache:Provider 配成 Redis 即可接入，无需改业务代码。
/// </summary>
public interface IBoardReadCache
{
    Task<BoardSnapshotData?> GetAsync(long userId, DateOnly snapshotDate, CancellationToken ct);
    Task SetAsync(long userId, DateOnly snapshotDate, BoardSnapshotData data, CancellationToken ct);
    Task RemoveAsync(long userId, DateOnly snapshotDate, CancellationToken ct);
}

public sealed class NoOpBoardReadCache : IBoardReadCache
{
    public Task<BoardSnapshotData?> GetAsync(long userId, DateOnly snapshotDate, CancellationToken ct) =>
        Task.FromResult<BoardSnapshotData?>(null);

    public Task SetAsync(long userId, DateOnly snapshotDate, BoardSnapshotData data, CancellationToken ct) => Task.CompletedTask;

    public Task RemoveAsync(long userId, DateOnly snapshotDate, CancellationToken ct) => Task.CompletedTask;
}

public sealed class RedisBoardReadCache : IBoardReadCache, IDisposable
{
    private readonly CacheOptions _options;
    private readonly ILogger<RedisBoardReadCache> _logger;
    private readonly Lazy<ConnectionMultiplexer> _connection;

    public RedisBoardReadCache(CacheOptions options, ILogger<RedisBoardReadCache> logger)
    {
        _options = options;
        _logger = logger;
        _connection = new Lazy<ConnectionMultiplexer>(() =>
        {
            var config = ConfigurationOptions.Parse(_options.ConnectionString);
            config.AbortOnConnectFail = false;
            config.ConnectTimeout = 2000;
            return ConnectionMultiplexer.Connect(config);
        }, LazyThreadSafetyMode.ExecutionAndPublication);
    }

    private static string Key(CacheOptions options, long userId, DateOnly date) =>
        $"{options.KeyPrefix}{userId}:{date:yyyy-MM-dd}";

    public async Task<BoardSnapshotData?> GetAsync(long userId, DateOnly snapshotDate, CancellationToken ct)
    {
        try
        {
            var value = await _connection.Value.GetDatabase().StringGetAsync(Key(_options, userId, snapshotDate));
            if (value.IsNullOrEmpty) return null;
            return JsonSerializer.Deserialize<BoardSnapshotData>(value!.ToString(), BoardJson.Options);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Redis 不可用时降级为读数据库物化表，接口不失败。
            _logger.LogWarning(ex, "读取 Redis 看板缓存失败，已降级为读取 board_snapshots。");
            return null;
        }
    }

    public async Task SetAsync(long userId, DateOnly snapshotDate, BoardSnapshotData data, CancellationToken ct)
    {
        try
        {
            var payload = JsonSerializer.Serialize(data, BoardJson.Options);
            await _connection.Value.GetDatabase().StringSetAsync(
                Key(_options, userId, snapshotDate), payload, TimeSpan.FromSeconds(Math.Max(5, _options.TtlSeconds)));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "写入 Redis 看板缓存失败，忽略本次缓存写入。");
        }
    }

    public async Task RemoveAsync(long userId, DateOnly snapshotDate, CancellationToken ct)
    {
        try
        {
            await _connection.Value.GetDatabase().KeyDeleteAsync(Key(_options, userId, snapshotDate));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "删除 Redis 看板缓存失败，忽略本次缓存失效。");
        }
    }

    public void Dispose()
    {
        if (_connection.IsValueCreated) _connection.Value.Dispose();
    }
}
