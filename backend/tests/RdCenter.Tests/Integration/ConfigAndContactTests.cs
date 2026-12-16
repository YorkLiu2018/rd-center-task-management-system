using System.Net;
using System.Net.Http.Json;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;

namespace RdCenter.Tests.Integration;

[Collection("integration")]
public class ConfigAndContactTests : IntegrationTestBase
{
    public ConfigAndContactTests(IntegrationTestFixture fixture) : base(fixture) { }

    [Fact]
    public async Task Admin_CanConfigureDepartmentsAndSections_WithGuardsAndPublicOptions()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        // 仅管理员可访问配置接口
        var forbidden = await alice.GetAsync("/api/config/departments");
        await ReadErrorAsync(forbidden, 403);
        var forbiddenWrite = await alice.PostAsJsonAsync("/api/config/departments", new { name = "越权部门", sortOrder = 1, active = true });
        await ReadErrorAsync(forbiddenWrite, 403);

        var departments = await GetAsync<IReadOnlyList<DepartmentAdminDto>>(admin, "/api/config/departments");
        Assert.Equal(2, departments.Count);
        Assert.Contains(departments, d => d.Name == "软件开发部" && d.SectionCount == 1 && d.ActiveUserCount == 4);
        Assert.Contains(departments, d => d.Name == "测试验证部" && d.SectionCount == 1 && d.ActiveUserCount == 2);

        // 新增部门 + 科室
        var createDept = await admin.PostAsJsonAsync("/api/config/departments", new { name = "电子硬件部", sortOrder = 30, active = true });
        var dept = await ReadAsync<DepartmentAdminDto>(createDept);
        Assert.Equal("电子硬件部", dept.Name);

        var duplicateDept = await admin.PostAsJsonAsync("/api/config/departments", new { name = "电子硬件部", sortOrder = 40, active = true });
        var duplicateDeptError = await ReadErrorAsync(duplicateDept, 409);
        Assert.Equal("DEPARTMENT_EXISTS", duplicateDeptError.Code);

        var createSection = await admin.PostAsJsonAsync("/api/config/sections", new { departmentId = dept.Id, name = "电子硬件开发一科", sortOrder = 10, active = true });
        var section = await ReadAsync<SectionAdminDto>(createSection);
        Assert.Equal("电子硬件开发一科", section.Name);
        Assert.Equal("电子硬件部", section.DepartmentName);

        var duplicateSection = await admin.PostAsJsonAsync("/api/config/sections", new { departmentId = dept.Id, name = "电子硬件开发一科", sortOrder = 20, active = true });
        var duplicateSectionError = await ReadErrorAsync(duplicateSection, 409);
        Assert.Equal("SECTION_EXISTS", duplicateSectionError.Code);

        var emptyName = await admin.PostAsJsonAsync("/api/config/sections", new { departmentId = dept.Id, name = "   ", sortOrder = 20, active = true });
        Assert.Equal(HttpStatusCode.BadRequest, emptyName.StatusCode);

        var badSort = await admin.PostAsJsonAsync("/api/config/sections", new { departmentId = dept.Id, name = "排序非法", sortOrder = -1, active = true });
        Assert.Equal(HttpStatusCode.BadRequest, badSort.StatusCode);

        // 新部门/科室出现在公开选项接口中
        var publicDepartments = await GetAsync<IReadOnlyList<DepartmentDto>>(alice, "/api/departments");
        Assert.Contains(publicDepartments, d => d.Id == dept.Id && d.Active);
        var publicSections = await GetAsync<IReadOnlyList<SectionDto>>(alice, $"/api/sections?departmentId={dept.Id}");
        var publicSection = Assert.Single(publicSections);
        Assert.Equal("电子硬件开发一科", publicSection.Name);

        // 在新科室下创建成员
        var createUser = await admin.PostAsJsonAsync("/api/users", new
        {
            username = "hwdev", name = "硬件工程师", departmentId = dept.Id, sectionId = section.Id,
            role = Roles.Member, password = "Password@1", active = true,
        });
        var user = await ReadAsync<UserDto>(createUser);
        Assert.Equal("电子硬件开发一科", user.SectionName);

        // 有启用成员的科室不能被停用或调整所属部门
        var deactivateSection = await admin.PutAsJsonAsync($"/api/config/sections/{section.Id}", new
        {
            departmentId = dept.Id, name = "电子硬件开发一科", sortOrder = 10, active = false,
        });
        var deactivateSectionError = await ReadErrorAsync(deactivateSection, 409);
        Assert.Equal("SECTION_HAS_ACTIVE_USERS", deactivateSectionError.Code);

        var moveSection = await admin.PutAsJsonAsync($"/api/config/sections/{section.Id}", new
        {
            departmentId = Seed.DeptDevId, name = "电子硬件开发一科", sortOrder = 10, active = true,
        });
        var moveSectionError = await ReadErrorAsync(moveSection, 409);
        Assert.Equal("SECTION_HAS_ACTIVE_USERS", moveSectionError.Code);

        // 有启用成员的部门不能被停用
        var deactivateDept = await admin.PutAsJsonAsync($"/api/config/departments/{dept.Id}", new { name = "电子硬件部", sortOrder = 30, active = false });
        var deactivateDeptError = await ReadErrorAsync(deactivateDept, 409);
        Assert.Equal("DEPARTMENT_HAS_ACTIVE_USERS", deactivateDeptError.Code);

        // 正常更新名称与排序
        var renameSection = await admin.PutAsJsonAsync($"/api/config/sections/{section.Id}", new
        {
            departmentId = dept.Id, name = "电子硬件开发一科（重新命名）", sortOrder = 20, active = true,
        });
        var renamed = await ReadAsync<SectionAdminDto>(renameSection);
        Assert.Equal("电子硬件开发一科（重新命名）", renamed.Name);
        Assert.Equal(20, renamed.SortOrder);
        Assert.Equal(1, renamed.ActiveUserCount);

        var renameDept = await admin.PutAsJsonAsync($"/api/config/departments/{dept.Id}", new { name = "电子硬件研发部", sortOrder = 25, active = true });
        var renamedDept = await ReadAsync<DepartmentAdminDto>(renameDept);
        Assert.Equal("电子硬件研发部", renamedDept.Name);
        Assert.Equal(25, renamedDept.SortOrder);
        Assert.Equal(1, renamedDept.SectionCount);

        // 无成员的部门/科室可以停用，并随后从公开选项中隐藏
        var emptyDept = await ReadAsync<DepartmentAdminDto>(await admin.PostAsJsonAsync("/api/config/departments", new { name = "临时部门", sortOrder = 99, active = true }));
        var emptySection = await ReadAsync<SectionAdminDto>(await admin.PostAsJsonAsync("/api/config/sections", new { departmentId = emptyDept.Id, name = "临时科室", sortOrder = 1, active = true }));
        var disableSection = await admin.PutAsJsonAsync($"/api/config/sections/{emptySection.Id}", new { departmentId = emptyDept.Id, name = "临时科室", sortOrder = 1, active = false });
        Assert.Equal(HttpStatusCode.OK, disableSection.StatusCode);
        var disableDept = await admin.PutAsJsonAsync($"/api/config/departments/{emptyDept.Id}", new { name = "临时部门", sortOrder = 99, active = false });
        Assert.Equal(HttpStatusCode.OK, disableDept.StatusCode);

        var publicAfter = await GetAsync<IReadOnlyList<DepartmentDto>>(alice, "/api/departments");
        Assert.DoesNotContain(publicAfter, d => d.Id == emptyDept.Id);
        var publicSectionsAfter = await GetAsync<IReadOnlyList<SectionDto>>(alice, $"/api/sections?departmentId={emptyDept.Id}");
        Assert.Empty(publicSectionsAfter);

        // 管理员列表仍包含停用项
        var adminAfter = await GetAsync<IReadOnlyList<DepartmentAdminDto>>(admin, "/api/config/departments");
        Assert.Contains(adminAfter, d => d.Id == emptyDept.Id && !d.Active);
    }

    [Fact]
    public async Task ContactInfo_DefaultsToDeveloper_AndAdminCanUpdateIt()
    {
        var admin = await ClientForAsync("admin");
        var alice = await ClientForAsync("alice");

        var defaults = await GetAsync<ContactDto>(alice, "/api/system/contact");
        Assert.Equal("刘昌元", defaults.DeveloperName);
        Assert.Equal("liuchangyuan@btl-auto.com", defaults.Email);

        var memberUpdate = await alice.PutAsJsonAsync("/api/config/settings", new { developerName = "越权", email = "hack@example.com" });
        await ReadErrorAsync(memberUpdate, 403);

        var adminGet = await GetAsync<ContactDto>(admin, "/api/config/settings");
        Assert.Equal("刘昌元", adminGet.DeveloperName);

        var update = await admin.PutAsJsonAsync("/api/config/settings", new { developerName = " 刘昌元（研发中心） ", email = " liuchangyuan@btl-auto.com " });
        var updated = await ReadAsync<ContactDto>(update);
        Assert.Equal("刘昌元（研发中心）", updated.DeveloperName);
        Assert.Equal("liuchangyuan@btl-auto.com", updated.Email);

        var reflected = await GetAsync<ContactDto>(alice, "/api/system/contact");
        Assert.Equal("刘昌元（研发中心）", reflected.DeveloperName);

        var badEmail = await admin.PutAsJsonAsync("/api/config/settings", new { developerName = "刘昌元", email = "not-an-email" });
        Assert.Equal(HttpStatusCode.BadRequest, badEmail.StatusCode);
        var emptyName = await admin.PutAsJsonAsync("/api/config/settings", new { developerName = "   ", email = "a@b.com" });
        Assert.Equal(HttpStatusCode.BadRequest, emptyName.StatusCode);

        var restore = await admin.PutAsJsonAsync("/api/config/settings", new { developerName = "刘昌元", email = "liuchangyuan@btl-auto.com" });
        Assert.Equal(HttpStatusCode.OK, restore.StatusCode);
    }
}
