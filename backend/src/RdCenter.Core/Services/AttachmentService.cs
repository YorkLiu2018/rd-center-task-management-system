using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RdCenter.Core.Contracts;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Options;
using RdCenter.Core.Time;

namespace RdCenter.Core.Services;

/// <summary>
/// 附件服务：文件本体存储于可配置目录（随机文件名），数据库记录归属对象与元信息；
/// 上传 / 删除权限与任务、会议纪要、待办的维护权限保持一致，所有启用成员可下载。
/// </summary>
public sealed class AttachmentService
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
        ".txt", ".md", ".csv", ".rtf", ".log", ".json", ".xml", ".yaml", ".yml", ".sql",
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp",
        ".zip", ".rar", ".7z", ".tar", ".gz",
        ".drawio", ".vsdx", ".msg", ".eml", ".mp4", ".mov", ".mp3", ".wav",
    };

    private const int MaxOriginalNameLength = 200;
    private const int MaxContentTypeLength = 128;

    private readonly AppDbContext _db;
    private readonly IClock _clock;
    private readonly AttachmentOptions _options;

    public AttachmentService(AppDbContext db, IClock clock, IOptions<AttachmentOptions> options)
    {
        _db = db;
        _clock = clock;
        _options = options.Value;
    }

    public string UploadDirectory
    {
        get
        {
            if (!string.IsNullOrWhiteSpace(_options.UploadDirectory))
            {
                return Path.GetFullPath(_options.UploadDirectory.Trim());
            }
            if (OperatingSystem.IsWindows())
            {
                var common = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
                if (!string.IsNullOrWhiteSpace(common))
                {
                    return Path.Combine(common, "RdCenterTaskManagement", "uploads");
                }
            }
            return Path.Combine(AppContext.BaseDirectory, "uploads");
        }
    }

    public async Task<AttachmentDto> UploadAsync(
        string? entityType,
        long entityId,
        string? fileName,
        string? contentType,
        long length,
        Stream content,
        Actor actor,
        CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var type = AttachmentEntityTypes.Normalize(entityType)
            ?? throw AppException.BadRequest("INVALID_ENTITY_TYPE", "附件所属对象类型不合法。");
        var departmentId = await AuthorizeEntityAsync(type, entityId, user, modifying: true, ct);

        if (length <= 0) throw AppException.BadRequest("ATTACHMENT_EMPTY", "不能上传空文件。");
        var maxBytes = _options.MaxFileSizeBytes > 0 ? _options.MaxFileSizeBytes : 20L * 1024 * 1024;
        if (length > maxBytes)
        {
            throw AppException.BadRequest("ATTACHMENT_TOO_LARGE",
                $"附件大小不能超过 {FormatMegabytes(maxBytes)}。");
        }

        var safeName = NormalizeFileName(fileName);
        var extension = Path.GetExtension(safeName).ToLowerInvariant();
        if (string.IsNullOrEmpty(extension) || !AllowedExtensions.Contains(extension))
        {
            throw AppException.BadRequest("ATTACHMENT_TYPE_NOT_ALLOWED",
                "不支持该附件类型。请上传常见文档、表格、演示文稿、图片、文本或压缩包（如 pdf、docx、xlsx、pptx、png、zip 等）。");
        }

        var maxPerEntity = _options.MaxPerEntity > 0 ? _options.MaxPerEntity : 20;
        var existingCount = await _db.Attachments.AsNoTracking()
            .CountAsync(a => a.EntityType == type && a.EntityId == entityId, ct);
        if (existingCount >= maxPerEntity)
        {
            throw AppException.BadRequest("ATTACHMENT_LIMIT_EXCEEDED",
                $"每个任务 / 会议 / 待办 / 经验教训材料最多上传 {maxPerEntity} 个附件，请先删除不再需要的附件。");
        }

        var root = UploadDirectory;
        Directory.CreateDirectory(root);
        var storedName = $"{Guid.NewGuid():N}{extension}";
        var fullPath = Path.Combine(root, storedName);
        try
        {
            await using (var output = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await content.CopyToAsync(output, ct);
            }
        }
        catch
        {
            TryDeleteFile(fullPath);
            throw;
        }

        var now = _clock.UtcNow;
        var attachment = new Attachment
        {
            EntityType = type,
            EntityId = entityId,
            DepartmentId = departmentId,
            FileName = safeName,
            StoredName = storedName,
            ContentType = NormalizeContentType(contentType),
            SizeBytes = length,
            UploadedById = user.Id,
            CreatedAt = now,
        };
        _db.Attachments.Add(attachment);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch
        {
            TryDeleteFile(fullPath);
            throw;
        }

        return new AttachmentDto(
            attachment.Id, attachment.EntityType, attachment.EntityId, attachment.FileName,
            attachment.ContentType, attachment.SizeBytes, attachment.UploadedById, user.Name, now.AsUtc());
    }

    public async Task<AttachmentFileContent> OpenAsync(long id, Actor actor, CancellationToken ct)
    {
        await _db.RequireActiveUserAsync(actor, ct);
        var attachment = await _db.Attachments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw AppException.NotFound("ATTACHMENT_NOT_FOUND", "附件不存在。");
        var fullPath = Path.Combine(UploadDirectory, attachment.StoredName);
        if (!File.Exists(fullPath))
        {
            throw AppException.NotFound("ATTACHMENT_FILE_MISSING", "附件文件不存在或已被移除。");
        }
        var stream = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return new AttachmentFileContent(stream, attachment.FileName, attachment.ContentType, attachment.SizeBytes);
    }

    public async Task DeleteAsync(long id, Actor actor, CancellationToken ct)
    {
        var user = await _db.RequireActiveUserAsync(actor, ct);
        var attachment = await _db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw AppException.NotFound("ATTACHMENT_NOT_FOUND", "附件不存在。");
        await AuthorizeEntityAsync(attachment.EntityType, attachment.EntityId, user, modifying: true, ct);
        var fullPath = Path.Combine(UploadDirectory, attachment.StoredName);
        _db.Attachments.Remove(attachment);
        await _db.SaveChangesAsync(ct);
        TryDeleteFile(fullPath);
    }

    public async Task<Dictionary<long, List<AttachmentDto>>> LoadForEntitiesAsync(
        string entityType, IReadOnlyCollection<long> entityIds, CancellationToken ct)
    {
        var result = new Dictionary<long, List<AttachmentDto>>();
        if (entityIds.Count == 0) return result;
        var ids = entityIds.Distinct().ToList();
        var rows = await _db.Attachments.AsNoTracking()
            .Include(a => a.UploadedBy)
            .Where(a => a.EntityType == entityType && ids.Contains(a.EntityId))
            .OrderBy(a => a.CreatedAt).ThenBy(a => a.Id)
            .ToListAsync(ct);
        foreach (var row in rows)
        {
            if (!result.TryGetValue(row.EntityId, out var list))
            {
                list = new List<AttachmentDto>();
                result[row.EntityId] = list;
            }
            list.Add(ToDto(row));
        }
        return result;
    }

    public async Task DeleteForEntitiesAsync(
        string entityType, IReadOnlyCollection<long> entityIds, CancellationToken ct)
    {
        if (entityIds.Count == 0) return;
        var ids = entityIds.Distinct().ToList();
        var rows = await _db.Attachments
            .Where(a => a.EntityType == entityType && ids.Contains(a.EntityId))
            .ToListAsync(ct);
        if (rows.Count == 0) return;
        var paths = rows.Select(a => Path.Combine(UploadDirectory, a.StoredName)).ToList();
        _db.Attachments.RemoveRange(rows);
        await _db.SaveChangesAsync(ct);
        foreach (var path in paths) TryDeleteFile(path);
    }

    // ---------------- internals ----------------

    private static AttachmentDto ToDto(Attachment a) => new(
        a.Id, a.EntityType, a.EntityId, a.FileName, a.ContentType, a.SizeBytes,
        a.UploadedById, a.UploadedBy?.Name ?? "未知用户", a.CreatedAt.AsUtc());

    /// <summary>校验归属对象存在且当前用户有权修改其附件，返回附件应记录的 department_id。</summary>
    private async Task<long> AuthorizeEntityAsync(string type, long entityId, User user, bool modifying, CancellationToken ct)
    {
        var level = await _db.GetRoleLevelAsync(user.Role, ct);
        switch (type)
        {
            case AttachmentEntityTypes.Task:
            {
                var task = await _db.Tasks.AsNoTracking().FirstOrDefaultAsync(t => t.Id == entityId, ct)
                    ?? throw AppException.NotFound("TASK_NOT_FOUND", "任务不存在。");
                var allowed = level == Roles.Admin
                    || (level == Roles.Manager && task.DepartmentId == user.DepartmentId)
                    || (level == Roles.Member && task.AssigneeId == user.Id);
                if (modifying && !allowed)
                {
                    throw AppException.Forbidden("无权修改该任务的附件：成员只能操作自己的任务，部门经理只能操作本部门任务。");
                }
                return task.DepartmentId;
            }
            case AttachmentEntityTypes.Meeting:
            {
                var meeting = await _db.MeetingMinutes.AsNoTracking()
                    .Select(m => new { m.Id, m.DepartmentId, m.CreatedById })
                    .FirstOrDefaultAsync(m => m.Id == entityId, ct)
                    ?? throw AppException.NotFound("MEETING_NOT_FOUND", "会议纪要不存在。");
                var allowed = level == Roles.Admin || meeting.CreatedById == user.Id;
                if (modifying && !allowed)
                {
                    throw AppException.Forbidden("只有会议创建者或管理员可以修改会议纪要的附件。");
                }
                return meeting.DepartmentId;
            }
            case AttachmentEntityTypes.MeetingTodo:
            {
                var todo = await _db.MeetingTodos.AsNoTracking()
                    .Where(t => t.Id == entityId)
                    .Select(t => new
                    {
                        t.Id, t.DepartmentId, t.AssigneeId, t.Status,
                        MeetingCreatedById = t.Meeting != null ? t.Meeting.CreatedById : 0L,
                    })
                    .FirstOrDefaultAsync(ct)
                    ?? throw AppException.NotFound("MEETING_TODO_NOT_FOUND", "待办不存在。");
                var isManager = level == Roles.Admin || todo.MeetingCreatedById == user.Id;
                var isAssignee = todo.AssigneeId == user.Id;
                if (modifying)
                {
                    if (todo.Status == MeetingTodoStatuses.Closed && !isManager)
                    {
                        throw AppException.BadRequest("TODO_CLOSED", "待办已关闭，不能再修改附件。");
                    }
                    if (!isManager && !isAssignee)
                    {
                        throw AppException.Forbidden("只有待办负责人、会议创建者或管理员可以修改该待办的附件。");
                    }
                }
                return todo.DepartmentId;
            }
            case AttachmentEntityTypes.Lesson:
            {
                var lesson = await _db.Lessons.AsNoTracking()
                    .Where(l => l.Id == entityId)
                    .Select(l => new { l.Id, l.DepartmentId, l.CreatedById, l.UploaderId })
                    .FirstOrDefaultAsync(ct)
                    ?? throw AppException.NotFound("LESSON_NOT_FOUND", "经验教训材料不存在。");
                var allowed = level == Roles.Admin || lesson.CreatedById == user.Id || lesson.UploaderId == user.Id;
                if (modifying && !allowed)
                {
                    throw AppException.Forbidden("只有材料上传人、创建者或管理员可以修改该材料的附件。");
                }
                return lesson.DepartmentId;
            }
            default:
                throw AppException.BadRequest("INVALID_ENTITY_TYPE", "附件所属对象类型不合法。");
        }
    }

    private static string NormalizeFileName(string? fileName)
    {
        var raw = (fileName ?? string.Empty).Replace('\\', '/');
        var name = raw.Contains('/') ? raw[(raw.LastIndexOf('/') + 1)..] : raw;
        var cleaned = new string(name.Where(ch => !char.IsControl(ch)).ToArray()).Trim();
        if (string.IsNullOrWhiteSpace(cleaned)) cleaned = "附件";
        if (cleaned.Length > MaxOriginalNameLength)
        {
            var extension = Path.GetExtension(cleaned);
            var keep = Math.Max(1, MaxOriginalNameLength - extension.Length);
            cleaned = cleaned[..keep] + extension;
        }
        return cleaned;
    }

    private static string NormalizeContentType(string? contentType)
    {
        var value = contentType?.Trim();
        if (string.IsNullOrWhiteSpace(value)
            || value.Length > MaxContentTypeLength
            || value.Contains('\r') || value.Contains('\n'))
        {
            return "application/octet-stream";
        }
        return value;
    }

    private static string FormatMegabytes(long bytes)
    {
        var mb = bytes / (1024d * 1024d);
        return mb >= 1 ? $"{mb:0.#} MB" : $"{Math.Max(1, bytes / 1024)} KB";
    }

    private void TryDeleteFile(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
