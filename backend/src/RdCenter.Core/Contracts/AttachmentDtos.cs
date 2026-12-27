namespace RdCenter.Core.Contracts;

public static class AttachmentEntityTypes
{
    public const string Task = "task";
    public const string Meeting = "meeting";
    public const string MeetingTodo = "meeting_todo";
    public const string Lesson = "lesson";

    public static string? Normalize(string? value)
    {
        var normalized = value?.Trim().ToLowerInvariant();
        return normalized is Task or Meeting or MeetingTodo or Lesson ? normalized : null;
    }
}

public sealed record AttachmentDto(
    long Id,
    string EntityType,
    long EntityId,
    string FileName,
    string ContentType,
    long SizeBytes,
    long UploadedById,
    string UploadedByName,
    DateTime CreatedAt);

public sealed record AttachmentFileContent(
    Stream Stream,
    string FileName,
    string ContentType,
    long SizeBytes);
