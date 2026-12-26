using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 会议类型配置：系统配置中自由维护会议类型（新增 / 改名 / 启停 / 排序 / 删除未引用自定义类型），
/// 新建与编辑会议纪要只能选择启用中的会议类型；历史纪要保留原类型名称。
/// </summary>
public sealed class MeetingTypeService
{
    private readonly AppDbContext _db;
    private readonly IClock _clock;

    public MeetingTypeService(AppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task<IReadOnlyList<MeetingTypeOptionDto>> ListActiveAsync(CancellationToken ct) =>
        await _db.MeetingTypeConfigs.AsNoTracking()
            .Where(t => t.Active)
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .Select(t => new MeetingTypeOptionDto(t.Id, t.Code, t.Name, t.Active, t.SortOrder, t.IsSystem))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<MeetingTypeAdminDto>> ListAdminAsync(Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var rows = await _db.MeetingTypeConfigs.AsNoTracking()
            .OrderBy(t => t.SortOrder).ThenBy(t => t.Id)
            .ToListAsync(ct);
        var counts = await MeetingCountsAsync(ct);
        return rows.Select(t => new MeetingTypeAdminDto(
            t.Id, t.Code, t.Name, t.Active, t.SortOrder, t.IsSystem,
            counts.GetValueOrDefault(t.Code))).ToList();
    }

    public async Task<MeetingTypeAdminDto> CreateAsync(SaveMeetingTypeRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var name = ValidateName(req.Name);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.MeetingTypeConfigs.AnyAsync(t => t.Name == name, ct))
        {
            throw AppException.Conflict("MEETING_TYPE_EXISTS", "已存在同名会议类型。");
        }

        var code = await GenerateCodeAsync(ct);
        var now = _clock.UtcNow;
        var entity = new MeetingTypeConfig
        {
            Code = code,
            Name = name,
            Active = req.Active,
            SortOrder = sortOrder,
            IsSystem = false,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _db.MeetingTypeConfigs.Add(entity);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("MEETING_TYPE_EXISTS", "已存在同名会议类型。");
        }
        return new MeetingTypeAdminDto(entity.Id, entity.Code, entity.Name, entity.Active, entity.SortOrder, entity.IsSystem, 0);
    }

    public async Task<MeetingTypeAdminDto> UpdateAsync(long id, SaveMeetingTypeRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.MeetingTypeConfigs.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("MEETING_TYPE_NOT_FOUND", "会议类型不存在。");
        var name = ValidateName(req.Name);
        var sortOrder = ValidateSortOrder(req.SortOrder);
        if (await _db.MeetingTypeConfigs.AnyAsync(t => t.Id != id && t.Name == name, ct))
        {
            throw AppException.Conflict("MEETING_TYPE_EXISTS", "已存在同名会议类型。");
        }
        if (entity.Active && !req.Active)
        {
            await EnsureOtherActiveExistsAsync(new[] { id }, ct);
        }

        entity.Name = name;
        entity.Active = req.Active;
        entity.SortOrder = sortOrder;
        entity.UpdatedAt = _clock.UtcNow;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            throw AppException.Conflict("MEETING_TYPE_EXISTS", "已存在同名会议类型。");
        }
        var meetingCount = await _db.MeetingMinutes.AsNoTracking().CountAsync(m => m.MeetingType == entity.Code, ct);
        return new MeetingTypeAdminDto(entity.Id, entity.Code, entity.Name, entity.Active, entity.SortOrder, entity.IsSystem, meetingCount);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var entity = await _db.MeetingTypeConfigs.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw AppException.NotFound("MEETING_TYPE_NOT_FOUND", "会议类型不存在。");
        if (entity.IsSystem)
        {
            throw AppException.Conflict("MEETING_TYPE_SYSTEM", "内置会议类型不能删除，可修改名称或停用。");
        }
        var meetingCount = await _db.MeetingMinutes.AsNoTracking().CountAsync(m => m.MeetingType == entity.Code, ct);
        if (meetingCount > 0)
        {
            throw AppException.Conflict("MEETING_TYPE_IN_USE", $"该会议类型已被 {meetingCount} 条会议纪要引用，不能删除，请改为停用。");
        }
        if (entity.Active)
        {
            await EnsureOtherActiveExistsAsync(new[] { id }, ct);
        }
        _db.MeetingTypeConfigs.Remove(entity);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<BatchUpdateResponse> BatchUpdateAsync(BatchMeetingTypeUpdateRequest req, Actor actor, CancellationToken ct)
    {
        await RequireAdminAsync(actor, ct);
        var changes = req.Changes ?? throw AppException.BadRequest("VALIDATION_ERROR", "缺少批量修改内容。");
        if (!changes.SetActive && !changes.SetSortOrder)
            throw AppException.BadRequest("VALIDATION_ERROR", "请至少选择一项要批量修改的属性。");
        if (changes.SetActive && !changes.Active.HasValue)
            throw AppException.BadRequest("VALIDATION_ERROR", "请选择批量修改后的状态。");
        int? sortOrder = changes.SetSortOrder ? ValidateSortOrder(changes.SortOrder ?? -1) : null;
        var ids = (req.Ids ?? Array.Empty<long>()).Distinct().ToList();
        if (ids.Count == 0) throw AppException.BadRequest("VALIDATION_ERROR", "请先选择要批量修改的会议类型。");
        var targets = await _db.MeetingTypeConfigs.Where(t => ids.Contains(t.Id)).OrderBy(t => t.Id).ToListAsync(ct);
        if (targets.Count != ids.Count) throw AppException.NotFound("MEETING_TYPE_NOT_FOUND", "部分所选会议类型不存在。");
        if (changes.SetActive && changes.Active == false)
        {
            await EnsureOtherActiveExistsAsync(ids, ct);
        }
        var now = _clock.UtcNow;
        foreach (var target in targets)
        {
            if (changes.SetActive) target.Active = changes.Active!.Value;
            if (sortOrder.HasValue) target.SortOrder = sortOrder.Value;
            target.UpdatedAt = now;
        }
        await _db.SaveChangesAsync(ct);
        return new BatchUpdateResponse(targets.Count);
    }

    // ---------------- MeetingService 使用的解析与展示辅助 ----------------

    public async Task<Dictionary<string, string>> GetNameMapAsync(CancellationToken ct) =>
        await _db.MeetingTypeConfigs.AsNoTracking()
            .ToDictionaryAsync(t => t.Code, t => t.Name, ct);

    public async Task EnsureFilterTypeAsync(string? type, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(type)) return;
        var code = type.Trim().ToLowerInvariant();
        if (!await _db.MeetingTypeConfigs.AsNoTracking().AnyAsync(t => t.Code == code, ct))
        {
            throw AppException.BadRequest("INVALID_MEETING_TYPE", "所选会议类型不存在。");
        }
    }

    public async Task<string> ResolveForCreateAsync(string? type, CancellationToken ct)
    {
        var code = type?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(code))
        {
            throw AppException.BadRequest("INVALID_MEETING_TYPE", "请选择会议类型。");
        }
        var config = await _db.MeetingTypeConfigs.AsNoTracking().FirstOrDefaultAsync(t => t.Code == code, ct);
        if (config is null)
        {
            throw AppException.BadRequest("INVALID_MEETING_TYPE", "所选会议类型不存在或未配置。");
        }
        if (!config.Active)
        {
            throw AppException.BadRequest("INVALID_MEETING_TYPE", "所选会议类型已停用，请选择其他启用的会议类型。");
        }
        return config.Code;
    }

    /// <summary>更新会议：改选类型必须是启用中的配置；保留原类型（即使已停用）允许保存。</summary>
    public async Task<string> ResolveForUpdateAsync(string? type, string currentCode, CancellationToken ct)
    {
        var code = type?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(code))
        {
            throw AppException.BadRequest("INVALID_MEETING_TYPE", "请选择会议类型。");
        }
        if (string.Equals(code, currentCode, StringComparison.OrdinalIgnoreCase))
        {
            return currentCode;
        }
        return await ResolveForCreateAsync(code, ct);
    }

    private async Task EnsureOtherActiveExistsAsync(IReadOnlyCollection<long> excludedIds, CancellationToken ct)
    {
        var remaining = await _db.MeetingTypeConfigs.AsNoTracking()
            .CountAsync(t => t.Active && !excludedIds.Contains(t.Id), ct);
        if (remaining == 0)
        {
            throw AppException.Conflict("MEETING_TYPE_REQUIRED", "至少保留一个启用的会议类型，供新建会议时选择。");
        }
    }

    private async Task<Dictionary<string, int>> MeetingCountsAsync(CancellationToken ct) =>
        await _db.MeetingMinutes.AsNoTracking()
            .GroupBy(m => m.MeetingType)
            .Select(g => new { g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Key, x => x.Count, ct);

    private async Task<string> GenerateCodeAsync(CancellationToken ct)
    {
        for (var i = 0; i < 5; i++)
        {
            var code = "mt_" + Guid.NewGuid().ToString("N")[..12];
            if (!await _db.MeetingTypeConfigs.AsNoTracking().AnyAsync(t => t.Code == code, ct)) return code;
        }
        throw new InvalidOperationException("无法生成唯一的会议类型编码。");
    }

    private async Task RequireAdminAsync(Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        if (await _db.GetRoleLevelAsync(user.Role, ct) != Roles.Admin)
        {
            throw AppException.Forbidden("仅管理员可以维护会议类型配置。");
        }
    }

    private static string ValidateName(string? value)
    {
        var name = value?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(name)) throw AppException.BadRequest("VALIDATION_ERROR", "会议类型名称不能为空。");
        if (name.Length > 64) throw AppException.BadRequest("VALIDATION_ERROR", "会议类型名称不能超过 64 个字符。");
        return name;
    }

    private static int ValidateSortOrder(int sortOrder)
    {
        if (sortOrder < 0 || sortOrder > 9999)
        {
            throw AppException.BadRequest("VALIDATION_ERROR", "排序需为 0-9999 的整数。");
        }
        return sortOrder;
    }
}
