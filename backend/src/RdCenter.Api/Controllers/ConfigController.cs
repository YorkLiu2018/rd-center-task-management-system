using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RdCenter.Api.Auth;
using RdCenter.Core.Contracts;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

/// <summary>系统配置：部门 / 科室 / 联系信息（仅管理员；服务层仍回查数据库角色）。</summary>
[ApiController]
[Route("api/config")]
[Authorize(Roles = Roles.Admin)]
public sealed class ConfigController : ControllerBase
{
    private readonly ConfigService _config;
    private readonly SystemSettingService _settings;
    private readonly ProjectService _projects;
    private readonly MeetingTypeService _meetingTypes;
    private readonly RoleService _roles;
    private readonly LessonConfigService _lessonConfig;

    public ConfigController(ConfigService config, SystemSettingService settings, ProjectService projects, MeetingTypeService meetingTypes, RoleService roles, LessonConfigService lessonConfig)
    {
        _config = config;
        _settings = settings;
        _projects = projects;
        _meetingTypes = meetingTypes;
        _roles = roles;
        _lessonConfig = lessonConfig;
    }

    // ---------------- 经验教训配置 ----------------

    [HttpGet("lesson-types")]
    public async Task<ActionResult<IReadOnlyList<LessonTypeAdminDto>>> ListLessonTypes(CancellationToken ct) =>
        Ok(await _lessonConfig.ListTypesAsync(User.GetActor(), ct));

    [HttpPost("lesson-types")]
    public async Task<ActionResult<LessonTypeAdminDto>> CreateLessonType([FromBody] SaveLessonTypeRequest request, CancellationToken ct)
    {
        var created = await _lessonConfig.CreateTypeAsync(request, User.GetActor(), ct);
        return Created($"/api/config/lesson-types/{created.Id}", created);
    }

    [HttpPut("lesson-types/{id:long}")]
    public async Task<ActionResult<LessonTypeAdminDto>> UpdateLessonType(
        long id, [FromBody] SaveLessonTypeRequest request, CancellationToken ct) =>
        Ok(await _lessonConfig.UpdateTypeAsync(id, request, User.GetActor(), ct));

    [HttpDelete("lesson-types/{id:long}")]
    public async Task<IActionResult> DeleteLessonType(long id, CancellationToken ct)
    {
        await _lessonConfig.DeleteTypeAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpGet("lesson-domains")]
    public async Task<ActionResult<IReadOnlyList<LessonDomainAdminDto>>> ListLessonDomains(CancellationToken ct) =>
        Ok(await _lessonConfig.ListDomainsAsync(User.GetActor(), ct));

    [HttpPost("lesson-domains")]
    public async Task<ActionResult<LessonDomainAdminDto>> CreateLessonDomain([FromBody] SaveLessonDomainRequest request, CancellationToken ct)
    {
        var created = await _lessonConfig.CreateDomainAsync(request, User.GetActor(), ct);
        return Created($"/api/config/lesson-domains/{created.Id}", created);
    }

    [HttpPut("lesson-domains/{id:long}")]
    public async Task<ActionResult<LessonDomainAdminDto>> UpdateLessonDomain(
        long id, [FromBody] SaveLessonDomainRequest request, CancellationToken ct) =>
        Ok(await _lessonConfig.UpdateDomainAsync(id, request, User.GetActor(), ct));

    [HttpDelete("lesson-domains/{id:long}")]
    public async Task<IActionResult> DeleteLessonDomain(long id, CancellationToken ct)
    {
        await _lessonConfig.DeleteDomainAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpGet("lesson-subcategories")]
    public async Task<ActionResult<IReadOnlyList<LessonSubcategoryAdminDto>>> ListLessonSubcategories(
        [FromQuery] long? domainId = null, CancellationToken ct = default) =>
        Ok(await _lessonConfig.ListSubcategoriesAsync(domainId, User.GetActor(), ct));

    [HttpPost("lesson-subcategories")]
    public async Task<ActionResult<LessonSubcategoryAdminDto>> CreateLessonSubcategory([FromBody] SaveLessonSubcategoryRequest request, CancellationToken ct)
    {
        var created = await _lessonConfig.CreateSubcategoryAsync(request, User.GetActor(), ct);
        return Created($"/api/config/lesson-subcategories/{created.Id}", created);
    }

    [HttpPut("lesson-subcategories/{id:long}")]
    public async Task<ActionResult<LessonSubcategoryAdminDto>> UpdateLessonSubcategory(
        long id, [FromBody] SaveLessonSubcategoryRequest request, CancellationToken ct) =>
        Ok(await _lessonConfig.UpdateSubcategoryAsync(id, request, User.GetActor(), ct));

    [HttpDelete("lesson-subcategories/{id:long}")]
    public async Task<IActionResult> DeleteLessonSubcategory(long id, CancellationToken ct)
    {
        await _lessonConfig.DeleteSubcategoryAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpGet("lesson-tags")]
    public async Task<ActionResult<IReadOnlyList<LessonTagAdminDto>>> ListLessonTags(CancellationToken ct) =>
        Ok(await _lessonConfig.ListTagsAsync(User.GetActor(), ct));

    [HttpPost("lesson-tags")]
    public async Task<ActionResult<LessonTagAdminDto>> CreateLessonTag([FromBody] SaveLessonTagRequest request, CancellationToken ct)
    {
        var created = await _lessonConfig.CreateTagAsync(request, User.GetActor(), ct);
        return Created($"/api/config/lesson-tags/{created.Id}", created);
    }

    [HttpPut("lesson-tags/{id:long}")]
    public async Task<ActionResult<LessonTagAdminDto>> UpdateLessonTag(
        long id, [FromBody] SaveLessonTagRequest request, CancellationToken ct) =>
        Ok(await _lessonConfig.UpdateTagAsync(id, request, User.GetActor(), ct));

    [HttpDelete("lesson-tags/{id:long}")]
    public async Task<IActionResult> DeleteLessonTag(long id, CancellationToken ct)
    {
        await _lessonConfig.DeleteTagAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpGet("roles")]
    public async Task<ActionResult<IReadOnlyList<RoleAdminDto>>> ListRoles(CancellationToken ct) =>
        Ok(await _roles.ListAdminAsync(User.GetActor(), ct));

    [HttpPost("roles")]
    public async Task<ActionResult<RoleAdminDto>> CreateRole([FromBody] SaveRoleRequest request, CancellationToken ct)
    {
        var created = await _roles.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/config/roles/{created.Id}", created);
    }

    [HttpPut("roles/{id:long}")]
    public async Task<ActionResult<RoleAdminDto>> UpdateRole(
        long id, [FromBody] SaveRoleRequest request, CancellationToken ct) =>
        Ok(await _roles.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpDelete("roles/{id:long}")]
    public async Task<IActionResult> DeleteRole(long id, CancellationToken ct)
    {
        await _roles.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("roles/batch-update")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdateRoles(
        [FromBody] BatchRoleUpdateRequest request, CancellationToken ct) =>
        Ok(await _roles.BatchUpdateAsync(request, User.GetActor(), ct));

    [HttpGet("projects")]
    public async Task<ActionResult<IReadOnlyList<ProjectAdminDto>>> ListProjects(CancellationToken ct) =>
        Ok(await _projects.ListAdminAsync(User.GetActor(), ct));

    [HttpPost("projects")]
    public async Task<ActionResult<ProjectAdminDto>> CreateProject([FromBody] SaveProjectRequest request, CancellationToken ct)
    {
        var created = await _projects.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/config/projects/{created.Id}", created);
    }

    [HttpPut("projects/{id:long}")]
    public async Task<ActionResult<ProjectAdminDto>> UpdateProject(
        long id, [FromBody] SaveProjectRequest request, CancellationToken ct) =>
        Ok(await _projects.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpPost("projects/batch-update")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdateProjects(
        [FromBody] BatchProjectUpdateRequest request, CancellationToken ct) =>
        Ok(await _projects.BatchUpdateAsync(request, User.GetActor(), ct));

    [HttpGet("departments")]
    public async Task<ActionResult<IReadOnlyList<DepartmentAdminDto>>> ListDepartments(CancellationToken ct) =>
        Ok(await _config.ListDepartmentsAsync(User.GetActor(), ct));

    [HttpPost("departments")]
    public async Task<ActionResult<DepartmentAdminDto>> CreateDepartment([FromBody] SaveDepartmentRequest request, CancellationToken ct)
    {
        var created = await _config.CreateDepartmentAsync(request, User.GetActor(), ct);
        return Created($"/api/config/departments/{created.Id}", created);
    }

    [HttpPut("departments/{id:long}")]
    public async Task<ActionResult<DepartmentAdminDto>> UpdateDepartment(
        long id, [FromBody] SaveDepartmentRequest request, CancellationToken ct) =>
        Ok(await _config.UpdateDepartmentAsync(id, request, User.GetActor(), ct));

    [HttpPost("departments/batch-update")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdateDepartments(
        [FromBody] BatchDepartmentUpdateRequest request, CancellationToken ct) =>
        Ok(await _config.BatchUpdateDepartmentsAsync(request, User.GetActor(), ct));

    [HttpGet("sections")]
    public async Task<ActionResult<IReadOnlyList<SectionAdminDto>>> ListSections(
        [FromQuery] long? departmentId = null, CancellationToken ct = default) =>
        Ok(await _config.ListSectionsAsync(departmentId, User.GetActor(), ct));

    [HttpPost("sections")]
    public async Task<ActionResult<SectionAdminDto>> CreateSection([FromBody] SaveSectionRequest request, CancellationToken ct)
    {
        var created = await _config.CreateSectionAsync(request, User.GetActor(), ct);
        return Created($"/api/config/sections/{created.Id}", created);
    }

    [HttpPut("sections/{id:long}")]
    public async Task<ActionResult<SectionAdminDto>> UpdateSection(
        long id, [FromBody] SaveSectionRequest request, CancellationToken ct) =>
        Ok(await _config.UpdateSectionAsync(id, request, User.GetActor(), ct));

    [HttpPost("sections/batch-update")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdateSections(
        [FromBody] BatchSectionUpdateRequest request, CancellationToken ct) =>
        Ok(await _config.BatchUpdateSectionsAsync(request, User.GetActor(), ct));

    [HttpGet("meeting-types")]
    public async Task<ActionResult<IReadOnlyList<MeetingTypeAdminDto>>> ListMeetingTypes(CancellationToken ct) =>
        Ok(await _meetingTypes.ListAdminAsync(User.GetActor(), ct));

    [HttpPost("meeting-types")]
    public async Task<ActionResult<MeetingTypeAdminDto>> CreateMeetingType([FromBody] SaveMeetingTypeRequest request, CancellationToken ct)
    {
        var created = await _meetingTypes.CreateAsync(request, User.GetActor(), ct);
        return Created($"/api/config/meeting-types/{created.Id}", created);
    }

    [HttpPut("meeting-types/{id:long}")]
    public async Task<ActionResult<MeetingTypeAdminDto>> UpdateMeetingType(
        long id, [FromBody] SaveMeetingTypeRequest request, CancellationToken ct) =>
        Ok(await _meetingTypes.UpdateAsync(id, request, User.GetActor(), ct));

    [HttpDelete("meeting-types/{id:long}")]
    public async Task<IActionResult> DeleteMeetingType(long id, CancellationToken ct)
    {
        await _meetingTypes.DeleteAsync(id, User.GetActor(), ct);
        return NoContent();
    }

    [HttpPost("meeting-types/batch-update")]
    public async Task<ActionResult<BatchUpdateResponse>> BatchUpdateMeetingTypes(
        [FromBody] BatchMeetingTypeUpdateRequest request, CancellationToken ct) =>
        Ok(await _meetingTypes.BatchUpdateAsync(request, User.GetActor(), ct));

    [HttpGet("settings")]
    public async Task<ActionResult<ContactDto>> GetSettings(CancellationToken ct) =>
        Ok(await _settings.GetContactAsync(ct));

    [HttpPut("settings")]
    public async Task<ActionResult<ContactDto>> UpdateSettings([FromBody] UpdateContactRequest request, CancellationToken ct) =>
        Ok(await _settings.UpdateContactAsync(request, ct));
}
