using System.Net;
using System.Net.Http.Json;
using ClosedXML.Excel;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class TrendAndReportTests : IntegrationTestBase
{
    public TrendAndReportTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task PersonTrend_ShowsHistoricalAndCurrentBucketsByDayWeekMonthYear()
    {
        var alice = await ClientForAsync("alice");
        var pastDue = Today.AddDays(-40);
        var endRange = Today.AddDays(2);

        // 历史任务：先建（截止日必须 >= 今天，再通过允许历史日期的 PUT 改到过去），并补齐状态与历史日期工时
        var historyTask = await CreateTaskAsync(alice, Seed.AliceId, "历史任务趋势", 8m, dueInDays: 1);
        var moved = await alice.PutAsJsonAsync($"/api/tasks/{historyTask.Id}", new
        {
            title = "历史任务趋势", description = "历史数据", assigneeId = Seed.AliceId,
            estimatedHours = 8m, dueDate = pastDue, parentTaskId = (long?)null,
        });
        await ReadAsync<TaskDto>(moved);
        await LogAsync(alice, historyTask.Id, 2m, pastDue, "历史工时 1");
        await LogAsync(alice, historyTask.Id, 3m, pastDue.AddDays(1), "历史工时 2");
        await TransitionAsync(alice, historyTask.Id, TaskStatuses.InProgress);
        await TransitionAsync(alice, historyTask.Id, TaskStatuses.Done, note: "历史已完成");

        var currentTask = await CreateTaskAsync(alice, Seed.AliceId, "当前任务趋势", 4m, dueInDays: 2);
        await LogAsync(alice, currentTask.Id, 1m, Today, "当前工时");

        var baseUrl = $"/api/board/users/{Seed.AliceId}/trend";
        var rangeQuery = $"from={pastDue:yyyy-MM-dd}&to={endRange:yyyy-MM-dd}";

        // 按日：任务按截止日期归集，工时按日志日期归集
        var daily = await GetAsync<PersonTrendResponse>(alice, $"{baseUrl}?granularity=day&{rangeQuery}");
        Assert.Equal("day", daily.Granularity);
        Assert.Equal(Seed.AliceId, daily.UserId);
        Assert.Equal("陈思远", daily.UserName);
        Assert.Equal(2, daily.TaskCount);
        Assert.Equal(1, daily.CompletedTaskCount);
        Assert.Equal(12m, daily.PlannedHours);
        Assert.Equal(6m, daily.ActualHours);
        Assert.Equal(endRange.DayNumber - pastDue.DayNumber + 1, daily.Buckets.Count);

        var pastBucket = daily.Buckets.Single(b => b.StartDate == pastDue);
        Assert.Equal(1, pastBucket.TaskCount);
        Assert.Equal(1, pastBucket.CompletedTaskCount);
        Assert.Equal(8m, pastBucket.PlannedHours);
        Assert.Equal(2m, pastBucket.ActualHours);
        Assert.Equal(1, pastBucket.LogCount);

        var nextDayBucket = daily.Buckets.Single(b => b.StartDate == pastDue.AddDays(1));
        Assert.Equal(0, nextDayBucket.TaskCount);
        Assert.Equal(3m, nextDayBucket.ActualHours);
        Assert.Equal(1, nextDayBucket.LogCount);

        var todayBucket = daily.Buckets.Single(b => b.StartDate == Today);
        Assert.Equal(1m, todayBucket.ActualHours);
        Assert.Equal(1, todayBucket.LogCount);

        var futureBucket = daily.Buckets.Single(b => b.StartDate == endRange);
        Assert.Equal(1, futureBucket.TaskCount);
        Assert.Equal(4m, futureBucket.PlannedHours);

        // 按周：周一起始，合计与按日一致
        var weekly = await GetAsync<PersonTrendResponse>(alice, $"{baseUrl}?granularity=week&{rangeQuery}");
        Assert.Equal("week", weekly.Granularity);
        Assert.Equal(2, weekly.TaskCount);
        Assert.Equal(12m, weekly.PlannedHours);
        Assert.Equal(6m, weekly.ActualHours);
        Assert.Equal(2, weekly.Buckets.Sum(b => b.TaskCount));
        Assert.Equal(6m, weekly.Buckets.Sum(b => b.ActualHours));
        Assert.All(weekly.Buckets, b => Assert.Equal(DayOfWeek.Monday, b.StartDate.DayOfWeek));

        // 按月：合计一致，键为 yyyy-MM
        var monthly = await GetAsync<PersonTrendResponse>(alice, $"{baseUrl}?granularity=month&{rangeQuery}");
        Assert.Equal("month", monthly.Granularity);
        Assert.Equal(12m, monthly.PlannedHours);
        Assert.Equal(6m, monthly.ActualHours);
        Assert.Equal(2, monthly.Buckets.Sum(b => b.TaskCount));
        Assert.All(monthly.Buckets, b => Assert.Matches(@"^\d{4}-\d{2}$", b.Key));

        // 按年：覆盖起止年份
        var yearly = await GetAsync<PersonTrendResponse>(alice, $"{baseUrl}?granularity=year&{rangeQuery}");
        Assert.Equal("year", yearly.Granularity);
        Assert.Equal(endRange.Year - pastDue.Year + 1, yearly.Buckets.Count);
        Assert.Equal(12m, yearly.PlannedHours);
        Assert.Equal(6m, yearly.ActualHours);
        Assert.All(yearly.Buckets, b => Assert.Matches(@"^\d{4}$", b.Key));

        // 默认参数（month，近 12 个月）
        var defaults = await GetAsync<PersonTrendResponse>(alice, baseUrl);
        Assert.Equal("month", defaults.Granularity);
        Assert.Equal(12, defaults.Buckets.Count);
        Assert.Equal(Today, defaults.To);

        // 参数校验
        var badGranularity = await alice.GetAsync($"{baseUrl}?granularity=quarter");
        await ReadErrorAsync(badGranularity, 400);
        var reversed = await alice.GetAsync($"{baseUrl}?granularity=day&from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}");
        var reversedError = await ReadErrorAsync(reversed, 400);
        Assert.Equal("INVALID_DATE_RANGE", reversedError.Code);
        var tooLarge = await alice.GetAsync($"{baseUrl}?granularity=year&from={Today.AddDays(-3700):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        var tooLargeError = await ReadErrorAsync(tooLarge, 400);
        Assert.Equal("DATE_RANGE_TOO_LARGE", tooLargeError.Code);
        var missingUser = await alice.GetAsync("/api/board/users/999999/trend");
        await ReadErrorAsync(missingUser, 404);
        var anonymous = await AnonymousClient().GetAsync(baseUrl);
        await ReadErrorAsync(anonymous, 401);
    }

    [Fact]
    public async Task SystemReport_AggregatesWithFilters_AndExportsExcelAndPdf()
    {
        var alice = await ClientForAsync("alice");
        var grace = await ClientForAsync("grace");
        var bob = await ClientForAsync("bob");
        var manager = await ClientForAsync("manager");

        var anchor = Today.AddDays(-40);
        var rangeEnd = anchor.AddDays(2);

        // 历史任务 A（软件开发部/软件一科，alice）：8h，截止 anchor，2h+3h 工时，已完成
        var taskA = await CreateTaskAsync(alice, Seed.AliceId, "历史任务 A", 8m, dueInDays: 1);
        await ReadAsync<TaskDto>(await alice.PutAsJsonAsync($"/api/tasks/{taskA.Id}", new
        {
            title = "历史任务 A", description = "报表任务", assigneeId = Seed.AliceId,
            estimatedHours = 8m, dueDate = anchor, parentTaskId = (long?)null,
        }));
        await LogAsync(alice, taskA.Id, 2m, anchor, "任务 A 工时 1");
        await LogAsync(alice, taskA.Id, 3m, anchor.AddDays(1), "任务 A 工时 2");
        await TransitionAsync(alice, taskA.Id, TaskStatuses.InProgress);
        await TransitionAsync(alice, taskA.Id, TaskStatuses.Done, note: "完成");

        // QA 任务 B（测试验证部/测试一科，grace）：4h，截止 anchor，4h 工时，进行中
        var taskB = await CreateTaskAsync(grace, Seed.GraceId, "QA 任务 B", 4m, dueInDays: 1);
        await ReadAsync<TaskDto>(await grace.PutAsJsonAsync($"/api/tasks/{taskB.Id}", new
        {
            title = "QA 任务 B", description = "报表任务", assigneeId = Seed.GraceId,
            estimatedHours = 4m, dueDate = anchor, parentTaskId = (long?)null,
        }));
        await LogAsync(grace, taskB.Id, 4m, anchor, "任务 B 工时");
        await TransitionAsync(grace, taskB.Id, TaskStatuses.InProgress);

        // 任务 C（软件开发部/软件一科，bob）：6h，截止 anchor+2，1h 工时
        var taskC = await CreateTaskAsync(bob, Seed.BobId, "软件开发任务 C", 6m, dueInDays: 1);
        await ReadAsync<TaskDto>(await bob.PutAsJsonAsync($"/api/tasks/{taskC.Id}", new
        {
            title = "软件开发任务 C", description = "报表任务", assigneeId = Seed.BobId,
            estimatedHours = 6m, dueDate = anchor.AddDays(2), parentTaskId = (long?)null,
        }));
        await LogAsync(bob, taskC.Id, 1m, anchor.AddDays(2), "任务 C 工时");

        // 任务 M（软件开发部/软件一科，manager）：2h，截止 anchor，无工时
        var taskM = await CreateTaskAsync(manager, Seed.ManagerId, "管理任务 M", 2m, dueInDays: 1);
        await ReadAsync<TaskDto>(await manager.PutAsJsonAsync($"/api/tasks/{taskM.Id}", new
        {
            title = "管理任务 M", description = "报表任务", assigneeId = Seed.ManagerId,
            estimatedHours = 2m, dueDate = anchor, parentTaskId = (long?)null,
        }));

        string Query(string extra) =>
            $"granularity=day&from={anchor:yyyy-MM-dd}&to={rangeEnd:yyyy-MM-dd}&{extra}";

        // 全部数据
        var all = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query("")}");
        Assert.Equal("day", all.Granularity);
        Assert.Equal(3, all.Buckets.Count);
        Assert.Equal(4, all.Summary.TaskCount);
        Assert.Equal(1, all.Summary.CompletedTaskCount);
        Assert.Equal(20m, all.Summary.PlannedHours);
        Assert.Equal(10m, all.Summary.ActualHours);
        Assert.Equal(4, all.Summary.LogCount);
        Assert.Equal(4, all.Summary.UserCount);
        Assert.Equal(4, all.Users.Count);

        var anchorBucket = all.Buckets.Single(b => b.StartDate == anchor);
        Assert.Equal(3, anchorBucket.TaskCount);
        Assert.Equal(1, anchorBucket.CompletedTaskCount);
        Assert.Equal(14m, anchorBucket.PlannedHours);
        Assert.Equal(6m, anchorBucket.ActualHours);
        Assert.Equal(2, anchorBucket.LogCount);

        Assert.Equal(2, all.Departments.Count);
        var devRow = all.Departments.Single(d => d.DepartmentId == Seed.DeptDevId);
        Assert.Equal(3, devRow.UserCount);
        Assert.Equal(3, devRow.TaskCount);
        Assert.Equal(1, devRow.CompletedTaskCount);
        Assert.Equal(16m, devRow.PlannedHours);
        Assert.Equal(6m, devRow.ActualHours);
        Assert.Equal(3, devRow.LogCount);
        var qaRow = all.Departments.Single(d => d.DepartmentId == Seed.DeptQaId);
        Assert.Equal(1, qaRow.TaskCount);
        Assert.Equal(4m, qaRow.ActualHours);

        Assert.Equal(2, all.Sections.Count);
        var sectionRow = all.Sections.Single(s => s.SectionId == Seed.SectionDevId);
        Assert.Equal("软件一科", sectionRow.SectionName);
        Assert.Equal(16m, sectionRow.PlannedHours);
        var qaSectionRow = all.Sections.Single(s => s.SectionId == Seed.SectionQaId);
        Assert.Equal("测试一科", qaSectionRow.SectionName);
        Assert.Equal(4m, qaSectionRow.ActualHours);
        var aliceRow = all.Users.Single(u => u.UserId == Seed.AliceId);
        Assert.Equal("软件一科", aliceRow.SectionName);
        Assert.Equal(Roles.Member, aliceRow.Role);
        Assert.Equal(1, aliceRow.TaskCount);
        Assert.Equal(1, aliceRow.CompletedTaskCount);
        Assert.Equal(8m, aliceRow.PlannedHours);
        Assert.Equal(5m, aliceRow.ActualHours);
        Assert.Equal(2, aliceRow.LogCount);

        // 部门 / 科室 / 人员 / 角色过滤
        var dev = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query($"departmentId={Seed.DeptDevId}")}");
        Assert.Equal(3, dev.Summary.TaskCount);
        Assert.Equal(1, dev.Summary.CompletedTaskCount);
        Assert.Equal(16m, dev.Summary.PlannedHours);
        Assert.Equal(6m, dev.Summary.ActualHours);
        Assert.Equal(3, dev.Summary.UserCount);
        Assert.DoesNotContain(dev.Users, u => u.UserId == Seed.GraceId);
        Assert.DoesNotContain(dev.Departments, d => d.DepartmentId == Seed.DeptQaId);

        var qaSection = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query($"sectionId={Seed.SectionQaId}")}");
        Assert.Equal(1, qaSection.Summary.TaskCount);
        Assert.Equal(4m, qaSection.Summary.PlannedHours);
        Assert.Equal(4m, qaSection.Summary.ActualHours);
        Assert.Equal(Seed.GraceId, Assert.Single(qaSection.Users).UserId);
        Assert.Equal("测试一科", qaSection.Sections.Single().SectionName);

        var onlyAlice = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query($"userId={Seed.AliceId}")}");
        Assert.Equal(1, onlyAlice.Summary.TaskCount);
        Assert.Equal(1, onlyAlice.Summary.CompletedTaskCount);
        Assert.Equal(8m, onlyAlice.Summary.PlannedHours);
        Assert.Equal(5m, onlyAlice.Summary.ActualHours);
        Assert.Equal(Seed.AliceId, Assert.Single(onlyAlice.Users).UserId);

        var managers = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query("role=manager")}");
        Assert.Equal(1, managers.Summary.TaskCount);
        Assert.Equal(0, managers.Summary.CompletedTaskCount);
        Assert.Equal(2m, managers.Summary.PlannedHours);
        Assert.Equal(0m, managers.Summary.ActualHours);
        Assert.Equal(Seed.ManagerId, Assert.Single(managers.Users).UserId);
        Assert.Equal(Roles.Manager, managers.Users[0].Role);

        var admins = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?{Query("role=admin")}");
        Assert.Equal(0, admins.Summary.TaskCount);
        Assert.Empty(admins.Users);

        // 按月 / 按年 / 自定义日期（按日分桶）
        var monthly = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?granularity=month&from={anchor:yyyy-MM-dd}&to={rangeEnd:yyyy-MM-dd}");
        Assert.Equal("month", monthly.Granularity);
        Assert.Equal(4, monthly.Buckets.Sum(b => b.TaskCount));
        Assert.Equal(20m, monthly.Buckets.Sum(b => b.PlannedHours));
        Assert.Equal(10m, monthly.Buckets.Sum(b => b.ActualHours));

        var yearly = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?granularity=year&from={anchor:yyyy-MM-dd}&to={rangeEnd:yyyy-MM-dd}");
        Assert.Equal("year", yearly.Granularity);
        Assert.Equal(rangeEnd.Year - anchor.Year + 1, yearly.Buckets.Count);
        Assert.Equal(10m, yearly.Buckets.Sum(b => b.ActualHours));

        var custom = await GetAsync<WorkReportResponse>(alice, $"/api/reports/overview?granularity=custom&from={anchor:yyyy-MM-dd}&to={anchor.AddDays(1):yyyy-MM-dd}");
        Assert.Equal("custom", custom.Granularity);
        Assert.Equal(2, custom.Buckets.Count);
        Assert.Equal(3, custom.Summary.TaskCount);
        Assert.Equal(14m, custom.Summary.PlannedHours);
        Assert.Equal(9m, custom.Summary.ActualHours);
        Assert.Equal(3, custom.Summary.LogCount);
        Assert.Equal(3, custom.Summary.UserCount);

        // Excel 导出（部门过滤 + 中文）：包含全部工作表与筛选后的任务/工时明细
        var xlsxResponse = await alice.GetAsync($"/api/reports/export?format=xlsx&lang=zh&{Query($"departmentId={Seed.DeptDevId}")}");
        Assert.Equal(HttpStatusCode.OK, xlsxResponse.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", xlsxResponse.Content.Headers.ContentType?.MediaType);
        Assert.EndsWith(".xlsx", xlsxResponse.Content.Headers.ContentDisposition?.FileNameStar ?? xlsxResponse.Content.Headers.ContentDisposition?.FileName);
        var xlsxBytes = await xlsxResponse.Content.ReadAsByteArrayAsync();
        Assert.True(xlsxBytes.Length > 2000);
        Assert.Equal("PK", System.Text.Encoding.ASCII.GetString(xlsxBytes, 0, 2));

        using (var stream = new MemoryStream(xlsxBytes))
        using (var workbook = new XLWorkbook(stream))
        {
            var names = workbook.Worksheets.Select(w => w.Name).ToList();
            foreach (var expected in new[] { "汇总", "周期趋势", "按部门", "按科室", "按成员", "任务明细", "工时明细" })
            {
                Assert.Contains(expected, names);
            }

            var taskSheet = workbook.Worksheet("任务明细");
            var taskText = string.Join("\n", taskSheet.CellsUsed().Select(c => c.GetString()));
            Assert.Contains("历史任务 A", taskText);
            Assert.Contains("软件开发任务 C", taskText);
            Assert.Contains("管理任务 M", taskText);
            Assert.DoesNotContain("QA 任务 B", taskText);

            var logSheet = workbook.Worksheet("工时明细");
            var logRows = logSheet.RowsUsed().Count();
            Assert.Equal(1 + 3, logRows); // 表头 + 筛选出的 3 条工时
            var logText = string.Join("\n", logSheet.CellsUsed().Select(c => c.GetString()));
            Assert.Contains("任务 A 工时 1", logText);
            Assert.DoesNotContain("许安然", logText);

            var summaryText = string.Join("\n", workbook.Worksheet("汇总").CellsUsed().Select(c => c.GetString()));
            Assert.Contains("研发中心北辰管理系统 · 系统报表", summaryText);
        }

        // 英文 Excel 导出
        var xlsxEn = await alice.GetAsync($"/api/reports/export?format=xlsx&lang=en&{Query("")}");
        Assert.Equal(HttpStatusCode.OK, xlsxEn.StatusCode);
        using (var stream = new MemoryStream(await xlsxEn.Content.ReadAsByteArrayAsync()))
        using (var workbook = new XLWorkbook(stream))
        {
            Assert.Contains("Summary", workbook.Worksheets.Select(w => w.Name));
            Assert.Contains("Task Details", workbook.Worksheets.Select(w => w.Name));
        }

        // PDF 导出（全量）：合法 PDF 头部与大小
        var pdfResponse = await alice.GetAsync($"/api/reports/export?format=pdf&lang=zh&{Query("")}");
        Assert.Equal(HttpStatusCode.OK, pdfResponse.StatusCode);
        Assert.Equal("application/pdf", pdfResponse.Content.Headers.ContentType?.MediaType);
        var pdfBytes = await pdfResponse.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 2000, $"PDF 太小：{pdfBytes.Length}");
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(pdfBytes, 0, 4));

        var pdfEnResponse = await alice.GetAsync($"/api/reports/export?format=pdf&lang=en&{Query("")}");
        Assert.Equal(HttpStatusCode.OK, pdfEnResponse.StatusCode);
        Assert.True((await pdfEnResponse.Content.ReadAsByteArrayAsync()).Length > 2000);

        // 导出与查询参数校验
        var badFormat = await alice.GetAsync($"/api/reports/export?format=csv&{Query("")}");
        var badFormatError = await ReadErrorAsync(badFormat, 400);
        Assert.Equal("INVALID_EXPORT_FORMAT", badFormatError.Code);
        var badGranularity = await alice.GetAsync("/api/reports/overview?granularity=quarter");
        var badGranularityError = await ReadErrorAsync(badGranularity, 400);
        Assert.Equal("INVALID_GRANULARITY", badGranularityError.Code);
        var reversed = await alice.GetAsync($"/api/reports/overview?granularity=day&from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}");
        var reversedError = await ReadErrorAsync(reversed, 400);
        Assert.Equal("INVALID_DATE_RANGE", reversedError.Code);
        var tooLarge = await alice.GetAsync($"/api/reports/overview?granularity=day&from={Today.AddDays(-400):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        var tooLargeError = await ReadErrorAsync(tooLarge, 400);
        Assert.Equal("DATE_RANGE_TOO_LARGE", tooLargeError.Code);
        var tooLargeMonthly = await alice.GetAsync($"/api/reports/overview?granularity=month&from={Today.AddDays(-1900):yyyy-MM-dd}&to={Today:yyyy-MM-dd}");
        var tooLargeMonthlyError = await ReadErrorAsync(tooLargeMonthly, 400);
        Assert.Equal("DATE_RANGE_TOO_LARGE", tooLargeMonthlyError.Code);
        var badRole = await alice.GetAsync($"/api/reports/overview?{Query("role=owner")}");
        Assert.Equal(HttpStatusCode.BadRequest, badRole.StatusCode);
        var anonymousExport = await AnonymousClient().GetAsync($"/api/reports/export?format=xlsx");
        await ReadErrorAsync(anonymousExport, 401);
    }
}
