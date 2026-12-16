using Microsoft.AspNetCore.Mvc;
using RdCenter.Core.Contracts;
using RdCenter.Core.Services;

namespace RdCenter.Api.Controllers;

[ApiController]
public sealed class DepartmentsController : ControllerBase
{
    private readonly DepartmentService _departments;

    public DepartmentsController(DepartmentService departments) => _departments = departments;

    [HttpGet("api/departments")]
    public async Task<ActionResult<IReadOnlyList<DepartmentDto>>> List(CancellationToken ct) =>
        Ok(await _departments.ListAsync(ct));

    [HttpGet("api/sections")]
    public async Task<ActionResult<IReadOnlyList<SectionDto>>> ListSections(
        [FromQuery] long? departmentId = null, CancellationToken ct = default) =>
        Ok(await _departments.ListSectionsAsync(departmentId, ct));
}
