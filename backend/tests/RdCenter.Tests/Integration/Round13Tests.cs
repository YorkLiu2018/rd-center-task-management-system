using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class Round13Tests : IntegrationTestBase
{
    public Round13Tests(IntegrationTestFixture fixture) : base(fixture) { }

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

    private static object LessonPayload(
        string title, string type, long domainId, long subcategoryId, long uploaderId, long reviewerId,
        string description = "<p>材料描述</p>", string[]? tags = null) =>
        new
        {
            title,
            type,
            domainId,
            subcategoryId,
            description,
            uploaderId,
            reviewerId,
            tags = tags ?? Array.Empty<string>(),
        };

    private sealed record LessonConfigIds(
        long KnowledgeTypeId,
        long ExperienceTypeId,
        long McuDomainId,
        long AutosarDomainId,
        long QaDomainId,
        long SensorSubId,
        long PowerSubId,
        long BootloaderSubId,
        long BswSubId,
        long DefectSubId);

    private async Task<LessonConfigIds> GetConfigIdsAsync(HttpClient client)
    {
        var options = await GetAsync<LessonOptionsDto>(client, "/api/lessons/options");
        long DomainId(string name) => options.Domains.Single(d => d.Name == name).Id;
        long SubId(long domainId, string name) => options.Domains.Single(d => d.Id == domainId).Subcategories.Single(s => s.Name == name).Id;
        return new LessonConfigIds(
            options.Types.Single(t => t.Code == LessonTypeCodes.Knowledge).Id,
            options.Types.Single(t => t.Code == LessonTypeCodes.Experience).Id,
            DomainId("MCU复杂驱动"),
            DomainId("AUTOSAR开发"),
            DomainId("质量管理"),
            SubId(DomainId("MCU复杂驱动"), "传感器"),
            SubId(DomainId("MCU复杂驱动"), "电源"),
            SubId(DomainId("MCU复杂驱动"), "Bootloader"),
            SubId(DomainId("AUTOSAR开发"), "BSW 配置"),
            SubId(DomainId("质量管理"), "缺陷管理"));
    }

    [Fact]
    public async Task LessonConfig_OptionsCrudAndGuards_Work()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var manager = await ClientForAsync("manager");

        // 登录用户可读取下拉选项（内置分类 / 领域 / 二级分类 / 标签）
        var options = await GetAsync<LessonOptionsDto>(alice, "/api/lessons/options");
        Assert.Contains(options.Types, t => t.Code == LessonTypeCodes.Knowledge && t.Name == "知识分享" && t.Active && t.IsSystem);
        Assert.Contains(options.Types, t => t.Code == LessonTypeCodes.Experience && t.Name == "经验教训" && t.Active && t.IsSystem);
        Assert.Contains(options.Domains, d => d.Name == "MCU复杂驱动" && d.Active && d.Subcategories.Any(s => s.Name == "传感器"));
        Assert.Contains(options.Domains, d => d.Name == "AUTOSAR开发" && d.Subcategories.Any(s => s.Name == "BSW 配置"));
        Assert.Contains(options.Domains, d => d.Name == "项目管理");
        Assert.Contains(options.Domains, d => d.Name == "质量管理");
        Assert.Contains(options.Tags, t => t.Name == "电机控制" && t.Active);
        await ReadErrorAsync(await AnonymousClient().GetAsync("/api/lessons/options"), 401);

        // 非管理员不可维护配置
        await ReadErrorAsync(await alice.GetAsync("/api/config/lesson-domains"), 403);
        await ReadErrorAsync(await manager.PostAsJsonAsync("/api/config/lesson-domains", new { name = "越权", sortOrder = 1, active = true }), 403);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/config/lesson-tags", new { name = "越权标签", sortOrder = 1, active = true }), 403);

        // 一级领域 CRUD 与校验
        var newDomain = await ReadAsync<LessonDomainAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-domains",
            new { name = "测试领域", sortOrder = 50, active = true }));
        Assert.Equal("测试领域", newDomain.Name);
        Assert.Equal(0, newDomain.SubcategoryCount);
        Assert.Equal(0, newDomain.MaterialCount);
        var dupDomain = await admin.PostAsJsonAsync("/api/config/lesson-domains", new { name = "测试领域", sortOrder = 51, active = true });
        Assert.Equal("LESSON_DOMAIN_EXISTS", (await ReadErrorAsync(dupDomain, 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/lesson-domains", new { name = "", sortOrder = 1, active = true }), 400);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/lesson-domains", new { name = "非法排序领域", sortOrder = 10000, active = true }), 400);

        // 二级分类 CRUD 与校验
        var sub = await ReadAsync<LessonSubcategoryAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-subcategories",
            new { domainId = newDomain.Id, name = "子项A", sortOrder = 10, active = true }));
        Assert.Equal(newDomain.Id, sub.DomainId);
        Assert.Equal("测试领域", sub.DomainName);
        var dupSub = await admin.PostAsJsonAsync("/api/config/lesson-subcategories",
            new { domainId = newDomain.Id, name = "子项A", sortOrder = 11, active = true });
        Assert.Equal("LESSON_SUBCATEGORY_EXISTS", (await ReadErrorAsync(dupSub, 409)).Code);
        await ReadErrorAsync(await admin.PostAsJsonAsync("/api/config/lesson-subcategories",
            new { domainId = 999999, name = "无领域子项", sortOrder = 1, active = true }), 400);
        // 同名二级分类可以出现在不同一级领域下（如另一个领域也有「传感器」）
        var sameNameSub = await ReadAsync<LessonSubcategoryAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-subcategories",
            new { domainId = newDomain.Id, name = "传感器", sortOrder = 20, active = true }));
        Assert.Equal(newDomain.Id, sameNameSub.DomainId);
        Assert.Equal("传感器", sameNameSub.Name);

        // 标签选项与内容分类 CRUD
        var tag = await ReadAsync<LessonTagAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-tags",
            new { name = "自定义标签", sortOrder = 200, active = true }));
        Assert.Equal("自定义标签", tag.Name);
        Assert.Equal("LESSON_TAG_EXISTS", (await ReadErrorAsync(
            await admin.PostAsJsonAsync("/api/config/lesson-tags", new { name = "自定义标签", sortOrder = 201, active = true }), 409)).Code);
        var customType = await ReadAsync<LessonTypeAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-types",
            new { name = "案例复盘", sortOrder = 30, active = true }));
        Assert.StartsWith("lt_", customType.Code);
        Assert.False(customType.IsSystem);
        Assert.Equal("LESSON_TYPE_EXISTS", (await ReadErrorAsync(
            await admin.PostAsJsonAsync("/api/config/lesson-types", new { name = "案例复盘", sortOrder = 31, active = true }), 409)).Code);

        // 新增的选项出现在登录用户下拉选项中
        var optionsAfter = await GetAsync<LessonOptionsDto>(alice, "/api/lessons/options");
        Assert.Contains(optionsAfter.Types, t => t.Code == customType.Code && t.Name == "案例复盘" && t.Active);
        Assert.Contains(optionsAfter.Domains, d => d.Id == newDomain.Id && d.Name == "测试领域" && d.Subcategories.Any(s => s.Name == "子项A"));
        Assert.Contains(optionsAfter.Tags, t => t.Name == "自定义标签" && t.Active);

        // 内置分类不可删除
        var configIds = await GetConfigIdsAsync(admin);
        Assert.Equal("LESSON_TYPE_SYSTEM", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/lesson-types/{configIds.KnowledgeTypeId}"), 409)).Code);

        // 使用中领域/子分类/标签/分类的删除与变更守卫
        var material = await ReadAsync<LessonDto>(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("配置守卫材料", customType.Code, newDomain.Id, sub.Id, Seed.AliceId, Seed.AdminId,
                "<p>验证配置引用</p>", new[] { "自定义标签", "个人标签X" })));
        Assert.Equal(customType.Code, material.TypeCode);
        Assert.Equal("案例复盘", material.TypeName);

        Assert.Equal("LESSON_DOMAIN_HAS_SUBCATEGORIES", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/lesson-domains/{newDomain.Id}"), 409)).Code);
        Assert.Equal("LESSON_SUBCATEGORY_IN_USE", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/lesson-subcategories/{sub.Id}"), 409)).Code);
        Assert.Equal("LESSON_SUBCATEGORY_IN_USE", (await ReadErrorAsync(
            await admin.PutAsJsonAsync($"/api/config/lesson-subcategories/{sub.Id}", new { domainId = configIds.McuDomainId, name = "子项A", sortOrder = 10, active = true }), 409)).Code);
        Assert.Equal("LESSON_TYPE_IN_USE", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/lesson-types/{customType.Id}"), 409)).Code);
        Assert.Equal("LESSON_TAG_IN_USE", (await ReadErrorAsync(await admin.DeleteAsync($"/api/config/lesson-tags/{tag.Id}"), 409)).Code);
        Assert.Equal("LESSON_TAG_IN_USE", (await ReadErrorAsync(
            await admin.PutAsJsonAsync($"/api/config/lesson-tags/{tag.Id}", new { name = "改名标签", sortOrder = 200, active = true }), 409)).Code);
        // 使用中的标签可调整排序 / 启停
        var disableTag = await ReadAsync<LessonTagAdminDto>(await admin.PutAsJsonAsync($"/api/config/lesson-tags/{tag.Id}",
            new { name = "自定义标签", sortOrder = 210, active = false }));
        Assert.False(disableTag.Active);
        Assert.Equal(1, disableTag.MaterialCount);
        Assert.Equal(1, (await GetAsync<IReadOnlyList<LessonTagAdminDto>>(admin, "/api/config/lesson-tags")).Single(t => t.Name == "自定义标签").MaterialCount);

        // 未使用的二级分类 / 领域 / 标签 / 自定义分类可以删除
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/config/lesson-subcategories/{sameNameSub.Id}")).StatusCode);
        var tempDomain = await ReadAsync<LessonDomainAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-domains",
            new { name = "临时领域", sortOrder = 60, active = true }));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/config/lesson-domains/{tempDomain.Id}")).StatusCode);
        var unusedTag = await ReadAsync<LessonTagAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-tags",
            new { name = "未使用标签", sortOrder = 300, active = true }));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/config/lesson-tags/{unusedTag.Id}")).StatusCode);
        var unusedType = await ReadAsync<LessonTypeAdminDto>(await admin.PostAsJsonAsync("/api/config/lesson-types",
            new { name = "未使用分类", sortOrder = 40, active = true }));
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/config/lesson-types/{unusedType.Id}")).StatusCode);

        // 至少保留一个启用的一级领域
        var domains = await GetAsync<IReadOnlyList<LessonDomainAdminDto>>(admin, "/api/config/lesson-domains");
        foreach (var domain in domains.Where(d => d.Id != configIds.McuDomainId && d.Active))
        {
            await ReadAsync<LessonDomainAdminDto>(await admin.PutAsJsonAsync($"/api/config/lesson-domains/{domain.Id}",
                new { name = domain.Name, sortOrder = domain.SortOrder, active = false }));
        }
        var disableLastDomain = await admin.PutAsJsonAsync($"/api/config/lesson-domains/{configIds.McuDomainId}",
            new { name = "MCU复杂驱动", sortOrder = 10, active = false });
        Assert.Equal("LESSON_DOMAIN_REQUIRED", (await ReadErrorAsync(disableLastDomain, 409)).Code);

        // 至少保留一个启用的经验教训分类（内置 / 自定义分类均可改名、排序、启停）
        var disableKnowledge = await ReadAsync<LessonTypeAdminDto>(await admin.PutAsJsonAsync($"/api/config/lesson-types/{configIds.KnowledgeTypeId}",
            new { name = "知识分享", sortOrder = 10, active = false }));
        Assert.False(disableKnowledge.Active);
        var disableCustomType = await ReadAsync<LessonTypeAdminDto>(await admin.PutAsJsonAsync($"/api/config/lesson-types/{customType.Id}",
            new { name = "案例复盘", sortOrder = 30, active = false }));
        Assert.False(disableCustomType.Active);
        Assert.Equal(1, disableCustomType.MaterialCount);
        var disableExperience = await admin.PutAsJsonAsync($"/api/config/lesson-types/{configIds.ExperienceTypeId}",
            new { name = "经验教训", sortOrder = 20, active = false });
        Assert.Equal("LESSON_TYPE_REQUIRED", (await ReadErrorAsync(disableExperience, 409)).Code);

        // 二级分类列表支持按一级领域筛选
        var filteredSubs = await GetAsync<IReadOnlyList<LessonSubcategoryAdminDto>>(admin,
            $"/api/config/lesson-subcategories?domainId={configIds.McuDomainId}");
        Assert.All(filteredSubs, s => Assert.Equal(configIds.McuDomainId, s.DomainId));
        Assert.Contains(filteredSubs, s => s.Name == "传感器");
    }

    [Fact]
    public async Task LessonMaterials_FullLifecycleFiltersCommentsAttachmentsAndAnalytics()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");
        var bob = await ClientForAsync("bob");
        var manager = await ClientForAsync("manager");
        var manager2 = await ClientForAsync("manager2");
        var ids = await GetConfigIdsAsync(admin);

        // 创建校验
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId)), 400);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("空描述", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId,
                "<p><br></p>")), 400);
        var badType = await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("坏分类", "ghost", ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId));
        Assert.Equal("INVALID_LESSON_TYPE", (await ReadErrorAsync(badType, 400)).Code);
        var mismatch = await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("跨领域子分类", LessonTypeCodes.Experience, ids.McuDomainId, ids.BswSubId, Seed.AliceId, Seed.AdminId));
        Assert.Equal("LESSON_SUBCATEGORY_MISMATCH", (await ReadErrorAsync(mismatch, 400)).Code);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("缺上传人", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, 0, Seed.AdminId)), 400);
        await ReadErrorAsync(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("缺审核人", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, 0)), 400);
        var tooManyTags = await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("标签过多", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId,
                tags: Enumerable.Range(1, 11).Select(i => $"标签{i}").ToArray()));
        await ReadErrorAsync(tooManyTags, 400);
        var longTag = await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("标签过长", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId,
                tags: new[] { new string('长', 25) }));
        await ReadErrorAsync(longTag, 400);

        // 全员上传材料（含富文本样式、标签、上传人 / 审核人）
        var m1 = await ReadAsync<LessonDto>(await alice.PostAsJsonAsync("/api/lessons",
            LessonPayload("传感器采样漂移复盘", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId,
                Seed.AliceId, Seed.AdminId,
                "<p style=\"color: #ff0000; font-size: 18px\">根因分析<span style=\"position:fixed;color:#00aa00\">定位</span><script>alert(1)</script></p>",
                new[] { "电机控制", "自定义标签A", "自定义标签B", " 自定义标签A " })));
        Assert.Equal("经验教训", m1.TypeName);
        Assert.Equal("MCU复杂驱动", m1.DomainName);
        Assert.Equal("传感器", m1.SubcategoryName);
        Assert.Equal("陈思远", m1.UploaderName);
        Assert.Equal("林知远", m1.ReviewerName);
        Assert.Equal("陈思远", m1.CreatedByName);
        Assert.Equal(Seed.DeptDevId, m1.DepartmentId);
        Assert.Equal("软件开发部", m1.DepartmentName);
        Assert.Equal("软件一科", m1.SectionName);
        Assert.Equal(new[] { "电机控制", "自定义标签A", "自定义标签B" }, m1.Tags);
        Assert.Contains("color:#ff0000", m1.Description.Replace(" ", ""));
        Assert.Contains("font-size:18px", m1.Description.Replace(" ", ""));
        Assert.DoesNotContain("position", m1.Description, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<script", m1.Description, StringComparison.OrdinalIgnoreCase);
        Assert.True(m1.CanEdit);
        Assert.True(m1.CanDelete);
        Assert.Empty(m1.Attachments);
        Assert.Equal(0, m1.AttachmentCount);
        Assert.Equal(0, m1.CommentCount);
        Assert.NotNull(m1.Comments);
        Assert.Empty(m1.Comments);

        var m2 = await ReadAsync<LessonDto>(await bob.PostAsJsonAsync("/api/lessons",
            LessonPayload("Bootloader 刷写异常案例", LessonTypeCodes.Knowledge, ids.McuDomainId, ids.BootloaderSubId,
                Seed.BobId, Seed.ManagerId, "<p>知识分享内容</p>", new[] { "Bootloader", "自定义标签A" })));
        var m3 = await ReadAsync<LessonDto>(await manager.PostAsJsonAsync("/api/lessons",
            LessonPayload("BSW 配置经验", LessonTypeCodes.Experience, ids.AutosarDomainId, ids.BswSubId,
                Seed.ManagerId, Seed.AdminId, "<p>AUTOSAR 配置检查清单</p>", new[] { "功能安全" })));
        var m4 = await ReadAsync<LessonDto>(await admin.PostAsJsonAsync("/api/lessons",
            LessonPayload("缺陷管理复盘", LessonTypeCodes.Knowledge, ids.QaDomainId, ids.DefectSubId,
                Seed.AdminId, Seed.ManagerId, "<p>缺陷闭环流程分享</p>", new[] { "缺陷复盘" })));
        var m6 = await ReadAsync<LessonDto>(await manager2.PostAsJsonAsync("/api/lessons",
            LessonPayload("测试用例评审复盘", LessonTypeCodes.Experience, ids.QaDomainId, ids.DefectSubId,
                Seed.Manager2Id, Seed.AdminId, "<p>测试评审经验沉淀</p>", new[] { "测试用例" })));
        Assert.Equal("测试验证部", m6.DepartmentName);

        // 上传人 / 创建者 / 管理员编辑权限与删除权限
        var m5 = await ReadAsync<LessonDto>(await admin.PostAsJsonAsync("/api/lessons",
            LessonPayload("代上传材料", LessonTypeCodes.Knowledge, ids.AutosarDomainId, ids.BswSubId,
                Seed.BobId, Seed.AliceId, "<p>管理员代上传，上传人为赵一鸣</p>", new[] { "经验沉淀" })));
        Assert.Equal("赵一鸣", m5.UploaderName);
        Assert.Equal("林知远", m5.CreatedByName);
        await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/lessons/{m1.Id}",
            LessonPayload("无权编辑", LessonTypeCodes.Experience, ids.McuDomainId, ids.SensorSubId, Seed.AliceId, Seed.AdminId)), 403);
        var bobEditsM5 = await ReadAsync<LessonDto>(await bob.PutAsJsonAsync($"/api/lessons/{m5.Id}",
            LessonPayload("代上传材料（上传人更新）", LessonTypeCodes.Knowledge, ids.AutosarDomainId, ids.BswSubId,
                Seed.BobId, Seed.AliceId, "<p>上传人可编辑</p>", new[] { "经验沉淀", "个人标签" })));
        Assert.Equal("代上传材料（上传人更新）", bobEditsM5.Title);
        Assert.Contains("个人标签", bobEditsM5.Tags);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/lessons/{m5.Id}"), 403);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/lessons/{m5.Id}")).StatusCode);
        await ReadErrorAsync(await admin.GetAsync($"/api/lessons/{m5.Id}"), 404);

        var editedM2 = await ReadAsync<LessonDto>(await bob.PutAsJsonAsync($"/api/lessons/{m2.Id}",
            LessonPayload("Bootloader 刷写异常案例（修订）", LessonTypeCodes.Knowledge, ids.McuDomainId, ids.BootloaderSubId,
                Seed.BobId, Seed.ManagerId, "<p>修订后的知识分享内容</p>", new[] { "Bootloader", "自定义标签A", "Bootloader" })));
        Assert.Equal("Bootloader 刷写异常案例（修订）", editedM2.Title);
        Assert.Equal(new[] { "Bootloader", "自定义标签A" }, editedM2.Tags);
        Assert.Equal("<p>修订后的知识分享内容</p>", editedM2.Description);

        // 附件上传 / 下载 / 权限（全员可下载，仅创建者 / 上传人 / 管理员可上传删除）
        var upload = await alice.PostAsync("/api/attachments", FileForm("lesson", m1.Id, "传感器复盘.pdf", Encoding.UTF8.GetBytes("lesson-attachment-content")));
        var attachment = await ReadAsync<AttachmentDto>(upload);
        Assert.Equal("lesson", attachment.EntityType);
        Assert.Equal(m1.Id, attachment.EntityId);
        var m1WithAttachment = await GetAsync<LessonDto>(bob, $"/api/lessons/{m1.Id}");
        Assert.Equal(1, m1WithAttachment.AttachmentCount);
        Assert.Equal(attachment.Id, m1WithAttachment.Attachments[0].Id);
        var download = await bob.GetAsync($"/api/attachments/{attachment.Id}/download");
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal("lesson-attachment-content", await download.Content.ReadAsStringAsync());
        await ReadErrorAsync(await bob.PostAsync("/api/attachments", FileForm("lesson", m1.Id, "越权.txt", Encoding.UTF8.GetBytes("x"))), 403);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/attachments/{attachment.Id}"), 403);

        // 评论：富文本净化、编辑 / 删除权限（评论作者、材料创建者 / 上传人、管理员）
        var c1 = await ReadAsync<LessonCommentDto>(await bob.PostAsJsonAsync($"/api/lessons/{m1.Id}/comments",
            new { content = "<p>非常有参考价值<span style=\"color:#00aa00;position:fixed\">点赞</span><script>x</script></p>" }));
        Assert.Equal(Seed.BobId, c1.UserId);
        Assert.Equal("赵一鸣", c1.UserName);
        Assert.Equal("软件开发部", c1.DepartmentName);
        Assert.True(c1.CanEdit);
        Assert.True(c1.CanDelete);
        Assert.Contains("color:#00aa00", c1.Content.Replace(" ", ""));
        Assert.DoesNotContain("position", c1.Content, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("<script", c1.Content, StringComparison.OrdinalIgnoreCase);
        await ReadErrorAsync(await bob.PostAsJsonAsync($"/api/lessons/{m1.Id}/comments", new { content = "<p><br></p>" }), 400);

        var c2 = await ReadAsync<LessonCommentDto>(await alice.PostAsJsonAsync($"/api/lessons/{m1.Id}/comments",
            new { content = "<p>补充：已在同等平台验证</p>" }));
        Assert.Equal("陈思远", c2.UserName);
        Assert.True(c2.CanDelete);
        var updatedC1 = await ReadAsync<LessonCommentDto>(await bob.PutAsJsonAsync($"/api/lessons/{m1.Id}/comments/{c1.Id}",
            new { content = "<p>补充评论：参考价值很高</p>" }));
        Assert.Equal("<p>补充评论：参考价值很高</p>", updatedC1.Content);
        await ReadErrorAsync(await bob.PutAsJsonAsync($"/api/lessons/{m1.Id}/comments/{c2.Id}", new { content = "<p>篡改</p>" }), 403);
        await ReadErrorAsync(await bob.DeleteAsync($"/api/lessons/{m1.Id}/comments/{c2.Id}"), 403);
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync($"/api/lessons/{m1.Id}/comments/{c1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/lessons/{m1.Id}/comments/{c2.Id}")).StatusCode);

        var c3 = await ReadAsync<LessonCommentDto>(await bob.PostAsJsonAsync($"/api/lessons/{m1.Id}/comments", new { content = "<p>评论三</p>" }));
        await ReadAsync<LessonCommentDto>(await alice.PostAsJsonAsync($"/api/lessons/{m1.Id}/comments", new { content = "<p>评论四</p>" }));
        await ReadAsync<LessonCommentDto>(await admin.PostAsJsonAsync($"/api/lessons/{m2.Id}/comments", new { content = "<p>评论五</p>" }));
        var detail = await GetAsync<LessonDto>(alice, $"/api/lessons/{m1.Id}");
        Assert.Equal(2, detail.CommentCount);
        Assert.Equal(2, detail.Comments!.Count);
        Assert.Equal("评论三", RichTextSanitizer.ToPlainText(detail.Comments[0].Content));
        Assert.Equal("评论四", RichTextSanitizer.ToPlainText(detail.Comments[1].Content));
        Assert.Equal(1, detail.AttachmentCount);

        // 列表与高级查询
        var all = await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons");
        Assert.Equal(5, all.Total);
        Assert.Contains(all.Items, i => i.Id == m6.Id);
        Assert.Equal(m1.Id, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons?keyword=漂移")).Items.Single().Id);
        Assert.Equal(m3.Id, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons?keyword=BSW")).Items.Single().Id);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?keyword={Uri.EscapeDataString("自定义标签A")}")).Total);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons?type=knowledge")).Total);
        Assert.Equal(3, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons?type=experience")).Total);
        Assert.Equal(3, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?keyword={Uri.EscapeDataString("周明哲")}")).Total);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?domainId={ids.McuDomainId}")).Total);
        Assert.Equal(m2.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?subcategoryId={ids.BootloaderSubId}")).Items.Single().Id);
        Assert.Equal(1, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?domainId={ids.McuDomainId}&type=knowledge")).Total);
        Assert.Equal(m2.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?domainId={ids.McuDomainId}&type=knowledge")).Items.Single().Id);
        Assert.Equal(m1.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?domainId={ids.McuDomainId}&type=experience")).Items.Single().Id);
        Assert.Equal(m2.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?tag=Bootloader")).Items.Single().Id);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?tagKeyword={Uri.EscapeDataString("自定义")}")).Total);
        Assert.Equal(m1.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?uploaderId={Seed.AliceId}")).Items.Single().Id);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?reviewerId={Seed.ManagerId}")).Total);
        Assert.Equal(m2.Id, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons?uploaderKeyword=bob")).Items.Single().Id);
        Assert.Equal(2, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?reviewerKeyword={Uri.EscapeDataString("周明哲")}")).Total);
        Assert.Equal(m3.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?uploaderKeyword={Uri.EscapeDataString("周明哲")}")).Items.Single().Id);
        Assert.Equal(m6.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?departmentId={Seed.DeptQaId}")).Items.Single().Id);
        Assert.Equal(m6.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?sectionId={Seed.SectionQaId}")).Items.Single().Id);
        Assert.Equal(m6.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?departmentKeyword={Uri.EscapeDataString("测试")}")).Items.Single().Id);
        Assert.Equal(m1.Id, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?mineOnly=true")).Items.Single().Id);
        Assert.Equal(m2.Id, (await GetAsync<PagedResult<LessonDto>>(bob, "/api/lessons?mineOnly=true")).Items.Single().Id);
        Assert.Equal(5, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?from={Today:yyyy-MM-dd}&to={Today:yyyy-MM-dd}")).Total);
        Assert.Equal(0, (await GetAsync<PagedResult<LessonDto>>(alice, $"/api/lessons?to={Today.AddDays(-1):yyyy-MM-dd}")).Total);
        Assert.Equal("INVALID_LESSON_TYPE", (await ReadErrorAsync(await alice.GetAsync("/api/lessons?type=ghost"), 400)).Code);
        Assert.Equal("LESSON_SUBCATEGORY_MISMATCH", (await ReadErrorAsync(
            await alice.GetAsync($"/api/lessons?domainId={ids.McuDomainId}&subcategoryId={ids.BswSubId}"), 400)).Code);
        Assert.Equal("INVALID_DATE_RANGE", (await ReadErrorAsync(
            await alice.GetAsync($"/api/lessons?from={Today:yyyy-MM-dd}&to={Today.AddDays(-1):yyyy-MM-dd}"), 400)).Code);
        Assert.Equal("LESSON_DOMAIN_NOT_FOUND", (await ReadErrorAsync(await alice.GetAsync("/api/lessons?domainId=999999"), 400)).Code);
        Assert.Equal("UPLOADER_NOT_FOUND", (await ReadErrorAsync(await alice.GetAsync("/api/lessons?uploaderId=999999"), 400)).Code);
        Assert.Equal("REVIEWER_NOT_FOUND", (await ReadErrorAsync(await alice.GetAsync("/api/lessons?reviewerId=999999"), 400)).Code);

        // 报表视图：全量统计
        var analytics = await GetAsync<LessonAnalyticsResponse>(bob, "/api/lessons/analytics");
        Assert.Equal(5, analytics.Summary.Total);
        Assert.Equal(2, analytics.Summary.Knowledge);
        Assert.Equal(3, analytics.Summary.Experience);
        Assert.Equal(1, analytics.Summary.AttachmentCount);
        Assert.Equal(3, analytics.Summary.CommentCount);
        Assert.Equal(3, analytics.Summary.DomainCount);
        Assert.Equal(4, analytics.Summary.SubcategoryCount);
        Assert.Equal(7, analytics.Summary.TagCount);
        Assert.Equal(5, analytics.Summary.UploaderCount);
        var tKnowledge = analytics.Types.Single(t => t.TypeCode == LessonTypeCodes.Knowledge);
        Assert.Equal("知识分享", tKnowledge.Label);
        Assert.Equal(2, tKnowledge.Total);
        Assert.Equal(3, analytics.Types.Single(t => t.TypeCode == LessonTypeCodes.Experience).Total);
        Assert.Equal(3, analytics.Domains.Count);
        var mcuRow = analytics.Domains.Single(d => d.DomainId == ids.McuDomainId);
        Assert.Equal(2, mcuRow.Total);
        Assert.Equal(1, mcuRow.TypeCounts[LessonTypeCodes.Knowledge]);
        Assert.Equal(1, mcuRow.TypeCounts[LessonTypeCodes.Experience]);
        Assert.Equal(1, analytics.Domains.Single(d => d.DomainId == ids.AutosarDomainId).Total);
        Assert.Equal(2, analytics.Domains.Single(d => d.DomainId == ids.QaDomainId).Total);
        Assert.Equal(4, analytics.Subcategories.Count);
        var defectRow = analytics.Subcategories.Single(s => s.SubcategoryId == ids.DefectSubId);
        Assert.Equal(2, defectRow.Total);
        Assert.Equal("质量管理", defectRow.DomainName);
        Assert.Equal(1, defectRow.TypeCounts[LessonTypeCodes.Knowledge]);
        Assert.Equal(1, defectRow.TypeCounts[LessonTypeCodes.Experience]);
        Assert.Equal(1, analytics.Subcategories.Single(s => s.SubcategoryId == ids.SensorSubId).Total);
        Assert.Equal(2, analytics.Tags.Single(t => t.Tag == "自定义标签A").Total);
        Assert.Equal(1, analytics.Tags.Single(t => t.Tag == "电机控制").Total);
        Assert.Equal(5, analytics.Uploaders.Count);
        var bobUploader = analytics.Uploaders.Single(u => u.UserId == Seed.BobId);
        Assert.Equal("赵一鸣", bobUploader.UserName);
        Assert.Equal("软件开发部", bobUploader.DepartmentName);
        Assert.Equal(1, bobUploader.TypeCounts[LessonTypeCodes.Knowledge]);
        Assert.Null(analytics.Type);
        Assert.Null(analytics.DomainId);

        // 报表视图：筛选条件动态收窄与范围名称
        var filtered = await GetAsync<LessonAnalyticsResponse>(bob,
            $"/api/lessons/analytics?type=experience&domainId={ids.McuDomainId}&uploaderId={Seed.AliceId}");
        Assert.Equal(1, filtered.Summary.Total);
        Assert.Equal(0, filtered.Summary.Knowledge);
        Assert.Equal(1, filtered.Summary.Experience);
        Assert.Equal(1, filtered.Summary.AttachmentCount);
        Assert.Equal(2, filtered.Summary.CommentCount);
        Assert.Equal(1, filtered.Summary.DomainCount);
        Assert.Equal(1, filtered.Summary.SubcategoryCount);
        Assert.Equal(3, filtered.Summary.TagCount);
        Assert.Equal(1, filtered.Summary.UploaderCount);
        Assert.Equal("经验教训", filtered.TypeName);
        Assert.Equal("MCU复杂驱动", filtered.DomainName);
        Assert.Equal("陈思远", filtered.UploaderName);
        Assert.Single(filtered.Domains);
        Assert.Equal(1, filtered.Domains[0].TypeCounts[LessonTypeCodes.Experience]);
        Assert.Single(filtered.Subcategories);
        Assert.Equal("传感器", filtered.Subcategories[0].SubcategoryName);
        Assert.Equal(3, filtered.Tags.Count);
        Assert.Single(filtered.Uploaders);

        var qaAnalytics = await GetAsync<LessonAnalyticsResponse>(bob,
            $"/api/lessons/analytics?departmentId={Seed.DeptQaId}&subcategoryId={ids.DefectSubId}&reviewerId={Seed.AdminId}&uploaderId={Seed.Manager2Id}&tag={Uri.EscapeDataString("测试用例")}");
        Assert.Equal(1, qaAnalytics.Summary.Total);
        Assert.Equal("测试验证部", qaAnalytics.DepartmentName);
        Assert.Equal("缺陷管理", qaAnalytics.SubcategoryName);
        Assert.Equal("林知远", qaAnalytics.ReviewerName);
        Assert.Equal("测试用例", qaAnalytics.Tag);
        Assert.Equal("唐立新", qaAnalytics.UploaderName);

        var emptyAnalytics = await GetAsync<LessonAnalyticsResponse>(bob, "/api/lessons/analytics?keyword=not-exists-xyz");
        Assert.Equal(0, emptyAnalytics.Summary.Total);
        Assert.Empty(emptyAnalytics.Domains);
        Assert.Empty(emptyAnalytics.Subcategories);
        Assert.Empty(emptyAnalytics.Tags);
        Assert.Empty(emptyAnalytics.Uploaders);
        Assert.All(emptyAnalytics.Types, t => Assert.Equal(0, t.Total));

        // 删除材料：非创建者不可删；创建者删除后附件与评论级联清理，报表同步变化
        await ReadErrorAsync(await bob.DeleteAsync($"/api/lessons/{m1.Id}"), 403);
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync($"/api/lessons/{m1.Id}")).StatusCode);
        await ReadErrorAsync(await alice.GetAsync($"/api/lessons/{m1.Id}"), 404);
        await ReadErrorAsync(await alice.GetAsync($"/api/attachments/{attachment.Id}/download"), 404);
        Assert.Equal(4, (await GetAsync<PagedResult<LessonDto>>(alice, "/api/lessons")).Total);
        var afterDelete = await GetAsync<LessonAnalyticsResponse>(alice, "/api/lessons/analytics");
        Assert.Equal(4, afterDelete.Summary.Total);
        Assert.Equal(0, afterDelete.Summary.AttachmentCount);
        Assert.Equal(1, afterDelete.Summary.CommentCount);
        Assert.Equal(5, afterDelete.Summary.TagCount);
    }
}
