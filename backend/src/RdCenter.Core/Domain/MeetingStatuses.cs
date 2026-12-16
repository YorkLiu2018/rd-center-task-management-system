namespace RdCenter.Core.Domain;

public static class MeetingTypes
{
    public const string Department = "department";
    public const string Section = "section";
    public const string Project = "project";
    public const string Other = "other";

    public static bool IsValid(string? value) =>
        value is Department or Section or Project or Other;
}

public static class MeetingTodoStatuses
{
    public const string Open = "open";
    public const string InProgress = "in_progress";
    public const string Done = "done";
    public const string Closed = "closed";

    public static bool IsValid(string? value) =>
        value is Open or InProgress or Done or Closed;
}
