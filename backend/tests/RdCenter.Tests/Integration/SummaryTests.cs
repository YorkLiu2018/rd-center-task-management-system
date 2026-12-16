using System.Net;
using System.Net.Http.Json;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class SummaryTests : IntegrationTestBase
{
    public SummaryTests(IntegrationTestFixture fixture) : base(fixture) { }

    private static DateOnly PastMondayAnchor(DateOnly today)
    {
        // 取上一年 1 月的第一个周一，保证是固定工作日且一定早于今天
        var anchor = new DateOnly(today.Year - 1, 1, 1);
        while (anchor.DayOfWeek != DayOfWeek.Monday) anchor = anchor.AddDays(1);
        return anchor;
    }

    [Fact]
    public async Task WorkHoursSummary_AggregatesByDayWeekMonth_WithDepartmentAndUserFilters()
    {
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var grace = await ClientForAsync("grace");

        var aliceTask = await CreateTaskAsync(alice, Seed.AliceId, "alice 汇总任务");
        var bobTask = await CreateTaskAsync(bob, Seed.BobId, "bob 汇总任务");
        var graceTask = await CreateTaskAsync(grace, Seed.GraceId, "grace 汇总任务");

        var week1 = PastMondayAnchor(Today);   // 周一
        var week2 = week1.AddDays(7);          // 下周一
        var rangeFrom = week1;
        var rangeTo = week1.AddDays(13);       // 第二周周日，共 14 天

        await LogAsync(alice, aliceTask.Id, 2m, week1, "w1 alice");
        await LogAsync(bob, bobTask.Id, 1.5m, week1, "w1 bob");
        await LogAsync(grace, graceTask.Id, 3m, week1, "w1 grace");
        await LogAsync(alice, aliceTask.Id, 2.5m, week2, "w2 alice");
        await LogAsync(bob, bobTask.Id, 2m, week2, "w2 bob");

        var query = $"/api/summaries/work-hours?from={rangeFrom:yyyy-MM-dd}&to={rangeTo:yyyy-MM-dd}";

        // 按日：14 个桶（含 0 值日期），总计 11h / 5 条
        var daily = await GetAsync<WorkHoursSummaryResponse>(alice, query + "&granularity=day");
        Assert.Equal("day", daily.Granularity);
        Assert.Equal(14, daily.Buckets.Count);
        Assert.Equal(11m, daily.TotalHours);
        Assert.Equal(5, daily.TotalLogs);
        Assert.Equal(6.5m, daily.Buckets.Single(b => b.StartDate == week1).Hours);
        Assert.Equal(4.5m, daily.Buckets.Single(b => b.StartDate == week2).Hours);
        Assert.All(daily.Buckets.Where(b => b.StartDate != week1 && b.StartDate != week2), b => Assert.Equal(0m, b.Hours));
        Assert.Equal(3, daily.Users.Count);
        Assert.Equal(4.5m, daily.Users.Single(u => u.UserId == Seed.AliceId).Hours);
        Assert.Equal(3.5m, daily.Users.Single(u => u.UserId == Seed.BobId).Hours);
        Assert.Equal(3m, daily.Users.Single(u => u.UserId == Seed.GraceId).Hours);
        Assert.Equal("软件开发部", daily.Users.Single(u => u.UserId == Seed.AliceId).DepartmentName);

        // 按周：2 个桶（周一为一周开始）
        var weekly = await GetAsync<WorkHoursSummaryResponse>(alice, query + "&granularity=week");
        Assert.Equal(2, weekly.Buckets.Count);
        Assert.Equal(6.5m, weekly.Buckets[0].Hours);
        Assert.Equal(4.5m, weekly.Buckets[1].Hours);
        Assert.Equal(week1, weekly.Buckets[0].StartDate);
        Assert.Equal(week2, weekly.Buckets[1].StartDate);
        Assert.Contains("–", weekly.Buckets[0].Label);

        // 按月：跨年时按自然月分桶；两周若跨月则至少两个桶，总计仍为 11h
        var monthly = await GetAsync<WorkHoursSummaryResponse>(alice, query + "&granularity=month");
        Assert.Equal(11m, monthly.TotalHours);
        Assert.Equal(11m, monthly.Buckets.Sum(b => b.Hours));
        Assert.All(monthly.Buckets, b => Assert.Matches(@"^\d{4}-\d{2}$", b.Key));

        // 部门过滤：只看软件开发部 -> 去掉 grace 的 3h
        var deptFiltered = await GetAsync<WorkHoursSummaryResponse>(alice, query + $"&granularity=day&departmentId={Seed.DeptDevId}");
        Assert.Equal(8m, deptFiltered.TotalHours);
        Assert.Equal(2, deptFiltered.Users.Count);
        Assert.DoesNotContain(deptFiltered.Users, u => u.UserId == Seed.GraceId);

        // 人员过滤
        var userFiltered = await GetAsync<WorkHoursSummaryResponse>(alice, query + $"&granularity=day&userId={Seed.BobId}");
        Assert.Equal(3.5m, userFiltered.TotalHours);
        var onlyBob = Assert.Single(userFiltered.Users);
        Assert.Equal(Seed.BobId, onlyBob.UserId);

        // 其他部门 + 指定人员组合：无数据时返回空用户与 0 桶
        var none = await GetAsync<WorkHoursSummaryResponse>(alice, query + $"&granularity=day&departmentId={Seed.DeptQaId}&userId={Seed.BobId}");
        Assert.Equal(0m, none.TotalHours);
        Assert.Empty(none.Users);
        Assert.Equal(14, none.Buckets.Count);
    }

    [Fact]
    public async Task WorkHoursSummary_ValidatesGranularityAndDateRange()
    {
        var alice = await ClientForAsync("alice");

        var badGranularity = await alice.GetAsync("/api/summaries/work-hours?granularity=quarter");
        await ReadErrorAsync(badGranularity, 400);

        var reversed = await alice.GetAsync($"/api/summaries/work-hours?granularity=day&from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}");
        var reversedError = await ReadErrorAsync(reversed, 400);
        Assert.Equal("INVALID_DATE_RANGE", reversedError.Code);

        var tooLarge = await alice.GetAsync($"/api/summaries/work-hours?granularity=day&from={Today.AddDays(-400):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        var tooLargeError = await ReadErrorAsync(tooLarge, 400);
        Assert.Equal("DATE_RANGE_TOO_LARGE", tooLargeError.Code);

        // 默认参数：最近 14 天（day），不传 from/to 也可用
        var defaults = await GetAsync<WorkHoursSummaryResponse>(alice, "/api/summaries/work-hours");
        Assert.Equal(Today, defaults.To);
        Assert.Equal(Today.AddDays(-13), defaults.From);
        Assert.Equal(14, defaults.Buckets.Count);
        Assert.Equal(0m, defaults.TotalHours);

        // 未登录不可访问
        var anon = await AnonymousClient().GetAsync("/api/summaries/work-hours");
        await ReadErrorAsync(anon, 401);

        // 非法 DateOnly 查询参数由模型绑定返回统一 400 JSON
        var malformed = await alice.GetAsync("/api/summaries/work-hours?from=not-a-date");
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
    }
}
