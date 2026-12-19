using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class RichTextAttachmentTests : IntegrationTestBase
{
    public RichTextAttachmentTests(IntegrationTestFixture fixture) : base(fixture) { }

    private static MultipartFormDataContent FileForm(
        string entityType, long entityId, string fileName, byte[] bytes, string contentType = "text/plain")
    {
        var form = new MultipartFormDataContent();
        form.Add(new StringContent(entityType), "entityType");
        form.Add(new StringContent(entityId.ToString()), "entityId");
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        form.Add(file, "file", fileName);
        return form;
    }

    [Fact]
    public async Task RichText_IsSanitizedAndLongContentIsPreserved()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var longText = new string('长', 9000);
        var dirty = $"<h3>目标</h3><p><strong>重点</strong><em>说明</em><script>alert('x')</script>" +
                    "<a href=\"javascript:alert(1)\" onclick=\"steal()\">危险链接</a><a href=\"https://example.com\" target=\"_blank\">安全链接</a></p>" +
                    $"<ul><li>条目一</li><li>条目二</li></ul><p>{longText}</p>";
        var createTask = await admin.PostAsJsonAsync("/api/tasks", new
        {
            title = "富文本任务",
            description = dirty,
            assigneeId = Seed.AliceId,
            estimatedHours = 8m,
            dueDate = Today.AddDays(2),
            parentTaskId = (long?)null,
            projectId = (long?)null,
        });
        var task = await ReadAsync<TaskDto>(createTask);
        Assert.NotNull(task.Description);
        Assert.Contains("<h3>目标</h3>", task.Description);
        Assert.Contains("<strong>重点</strong>", task.Description);
        Assert.Contains("<a href=\"https://example.com\"", task.Description);
        Assert.Contains(longText, task.Description);
        Assert.DoesNotContain("<script", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("onclick", task.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("javascript:", task.Description, StringComparison.OrdinalIgnoreCase);

        var createMeeting = await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "富文本会议",
            meetingType = "department",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = "3F",
            host = "陈思远",
            attendees = "陈思远、赵一鸣",
            content = dirty,
            decisions = "<p>决议：<b>按计划推进</b><script>alert(2)</script></p>",
            todos = new[]
            {
                new
                {
                    title = "富文本待办",
                    description = "<p>请<strong>优先</strong>处理<iframe src=\"https://evil\"></iframe></p>",
                    assigneeIds = new[] { Seed.BobId },
                    dueDate = Today.AddDays(3),
                },
            },
        });
        var meeting = await ReadAsync<MeetingMinuteDto>(createMeeting);
        Assert.NotNull(meeting.Content);
        Assert.Contains("<h3>目标</h3>", meeting.Content);
        Assert.Contains(longText, meeting.Content);
        Assert.DoesNotContain("<script", meeting.Content, StringComparison.OrdinalIgnoreCase);
        Assert.NotNull(meeting.Decisions);
        Assert.Contains("按计划推进", meeting.Decisions);
        Assert.DoesNotContain("script", meeting.Decisions, StringComparison.OrdinalIgnoreCase);
        var todo = Assert.Single(meeting.Todos);
        Assert.NotNull(todo.Description);
        Assert.Contains("<strong>优先</strong>", todo.Description);
        Assert.DoesNotContain("iframe", todo.Description, StringComparison.OrdinalIgnoreCase);

        // 仅含空标签的富文本保存为 null
        var emptyTask = await ReadAsync<TaskDto>(await admin.PostAsJsonAsync("/api/tasks", new
        {
            title = "空富文本任务",
            description = "<p><br></p><script>x</script>",
            assigneeId = Seed.AliceId,
            estimatedHours = 1m,
            dueDate = Today.AddDays(1),
            parentTaskId = (long?)null,
            projectId = (long?)null,
        }));
        Assert.Null(emptyTask.Description);
    }

    [Fact]
    public async Task Attachments_UploadDownloadAndPermissions_ForTaskMeetingAndTodo()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var task = await CreateTaskAsync(admin, Seed.AliceId, "带附件的任务");
        var payload = Encoding.UTF8.GetBytes("hello attachment 内容");

        var upload = await alice.PostAsync("/api/attachments",
            FileForm("task", task.Id, "测试文档.txt", payload));
        var attachment = await ReadAsync<AttachmentDto>(upload);
        Assert.Equal("task", attachment.EntityType);
        Assert.Equal(task.Id, attachment.EntityId);
        Assert.Equal("测试文档.txt", attachment.FileName);
        Assert.Equal(payload.Length, attachment.SizeBytes);
        Assert.Equal("陈思远", attachment.UploadedByName);

        var taskDetail = await GetAsync<TaskDto>(admin, $"/api/tasks/{task.Id}");
        Assert.Single(taskDetail.Attachments!);
        Assert.Equal(attachment.Id, taskDetail.Attachments![0].Id);

        // 任意启用成员均可下载
        var download = await bob.GetAsync($"/api/attachments/{attachment.Id}/download");
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal(payload, await download.Content.ReadAsByteArrayAsync());
        Assert.Equal("测试文档.txt", download.Content.Headers.ContentDisposition?.FileNameStar ?? download.Content.Headers.ContentDisposition?.FileName?.Trim('"'));

        // 非负责人成员不能为该任务上传或删除附件
        await ReadErrorAsync(await bob.PostAsync("/api/attachments", FileForm("task", task.Id, "hack.txt", payload)), 403);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/attachments/{attachment.Id}"), 403);

        // 会议纪要与待办附件
        var meetingResp = await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "附件会议",
            meetingType = "department",
            departmentId = Seed.DeptDevId,
            sectionId = Seed.SectionDevId,
            projectId = (long?)null,
            meetingDate = Today,
            location = (string?)null,
            host = "陈思远",
            attendees = (string?)null,
            content = "<p>会议内容</p>",
            decisions = (string?)null,
            todos = new[]
            {
                new
                {
                    title = "附件待办",
                    description = "<p>待办说明</p>",
                    assigneeIds = new[] { Seed.BobId },
                    dueDate = Today.AddDays(2),
                },
            },
        });
        var meeting = await ReadAsync<MeetingMinuteDto>(meetingResp);
        var todo = Assert.Single(meeting.Todos);

        var meetingAttachment = await ReadAsync<AttachmentDto>(await alice.PostAsync("/api/attachments",
            FileForm("meeting", meeting.Id, "会议资料.pdf", Encoding.UTF8.GetBytes("%PDF-1.4 demo"), "application/pdf")));
        Assert.Equal("meeting", meetingAttachment.EntityType);
        await ReadErrorAsync(await bob.PostAsync("/api/attachments", FileForm("meeting", meeting.Id, "x.txt", payload)), 403);

        var todoAttachment = await ReadAsync<AttachmentDto>(await bob.PostAsync("/api/attachments",
            FileForm("meeting_todo", todo.Id, "待办清单.md", Encoding.UTF8.GetBytes("# 清单"), "text/markdown")));
        Assert.Equal("meeting_todo", todoAttachment.EntityType);
        await ReadErrorAsync(await admin.PostAsync("/api/attachments", FileForm("task", 999999L, "x.txt", payload)), 404);
        await ReadErrorAsync(await bob.PostAsync("/api/attachments", FileForm("unknown", todo.Id, "x.txt", payload)), 400);

        var refreshed = await GetAsync<MeetingMinuteDto>(alice, $"/api/meetings/{meeting.Id}");
        Assert.Single(refreshed.Attachments!);
        Assert.Single(refreshed.Todos[0].Attachments!);
        var board = await GetAsync<MeetingTodoBoardResponse>(bob, $"/api/meetings/todo-board/{Seed.BobId}");
        Assert.Single(board.OwnTodos[0].Attachments!);
        Assert.Single(board.Minutes.Single(m => m.Id == meeting.Id).Attachments!);

        // 删除附件：创建者 / 负责人可删，删除后不可下载
        var delResp = await bob.DeleteAsync($"/api/attachments/{todoAttachment.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delResp.StatusCode);
        await ReadErrorAsync(await bob.GetAsync($"/api/attachments/{todoAttachment.Id}/download"), 404);

        // 下载需要登录
        await ReadErrorAsync(await AnonymousClient().GetAsync($"/api/attachments/{attachment.Id}/download"), 401);
    }

    [Fact]
    public async Task Attachments_RejectInvalidFilesAndCleanUpWhenEntityDeleted()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var task = await CreateTaskAsync(admin, Seed.AliceId, "附件校验任务");
        var payload = Encoding.UTF8.GetBytes("data");

        var badType = await alice.PostAsync("/api/attachments", FileForm("task", task.Id, "virus.exe", payload, "application/octet-stream"));
        Assert.Equal("ATTACHMENT_TYPE_NOT_ALLOWED", (await ReadErrorAsync(badType, 400)).Code);

        var tooLarge = await alice.PostAsync("/api/attachments",
            FileForm("task", task.Id, "big.txt", new byte[65537]));
        Assert.Equal("ATTACHMENT_TOO_LARGE", (await ReadErrorAsync(tooLarge, 400)).Code);

        var noFile = new MultipartFormDataContent
        {
            { new StringContent("task"), "entityType" },
            { new StringContent(task.Id.ToString()), "entityId" },
        };
        await ReadErrorAsync(await alice.PostAsync("/api/attachments", noFile), 400);

        var uploaded = await ReadAsync<AttachmentDto>(await alice.PostAsync("/api/attachments",
            FileForm("task", task.Id, "a.txt", payload)));
        var delTask = await admin.DeleteAsync($"/api/tasks/{task.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delTask.StatusCode);
        await ReadErrorAsync(await admin.GetAsync($"/api/attachments/{uploaded.Id}/download"), 404);
        var remainingTaskAttachments = await WithDbAsync(db => db.Attachments.CountAsync(a => a.EntityType == "task" && a.EntityId == task.Id));
        Assert.Equal(0, remainingTaskAttachments);

        // 删除会议纪要同时清理会议与待办附件
        var meeting = await ReadAsync<MeetingMinuteDto>(await alice.PostAsJsonAsync("/api/meetings", new
        {
            title = "待删除会议",
            meetingType = "other",
            departmentId = Seed.DeptDevId,
            sectionId = (long?)null,
            projectId = (long?)null,
            meetingDate = Today,
            location = (string?)null,
            host = "陈思远",
            attendees = (string?)null,
            content = (string?)null,
            decisions = (string?)null,
            todos = new[]
            {
                new { title = "待办", description = (string?)null, assigneeIds = new[] { Seed.BobId }, dueDate = (DateOnly?)null },
            },
        }));
        var todo = Assert.Single(meeting.Todos);
        var meetingAttachment = await ReadAsync<AttachmentDto>(await alice.PostAsync("/api/attachments",
            FileForm("meeting", meeting.Id, "m.txt", payload)));
        var todoAttachment = await ReadAsync<AttachmentDto>(await alice.PostAsync("/api/attachments",
            FileForm("meeting_todo", todo.Id, "t.txt", payload)));

        // 待办关闭后负责人不能再修改附件，但创建者可以
        await ReadAsync<MeetingTodoDto>(await alice.PatchAsJsonAsync($"/api/meetings/todos/{todo.Id}/status",
            new { status = "closed", note = "关闭" }));
        var bob = await ClientForAsync("bob");
        var closedUpload = await bob.PostAsync("/api/attachments", FileForm("meeting_todo", todo.Id, "x.txt", payload));
        Assert.Equal("TODO_CLOSED", (await ReadErrorAsync(closedUpload, 400)).Code);

        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/meetings/{meeting.Id}")).StatusCode);
        await ReadErrorAsync(await admin.GetAsync($"/api/attachments/{meetingAttachment.Id}/download"), 404);
        await ReadErrorAsync(await admin.GetAsync($"/api/attachments/{todoAttachment.Id}/download"), 404);
        var remaining = await WithDbAsync(db => db.Attachments.CountAsync(a =>
            (a.EntityType == "meeting" && a.EntityId == meeting.Id) ||
            (a.EntityType == "meeting_todo" && a.EntityId == todo.Id)));
        Assert.Equal(0, remaining);
    }

    [Fact]
    public async Task ContactInfo_ExposesCurrentAppVersion()
    {
        var alice = await ClientForAsync("alice");
        var contact = await GetAsync<ContactDto>(alice, "/api/system/contact");
        Assert.False(string.IsNullOrWhiteSpace(contact.Version));
        Assert.Matches(@"^\d+\.\d+\.\d+", contact.Version);
        Assert.NotEqual("0.0.0", contact.Version);
    }
}
