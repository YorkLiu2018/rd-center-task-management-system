namespace RdCenter.Core.Domain;

/// <summary>任务状态常量与合法流转规则（服务端唯一权威）。</summary>
public static class TaskStatuses
{
    public const string Todo = "todo";
    public const string InProgress = "in_progress";
    public const string Blocked = "blocked";
    public const string Done = "done";

    public static readonly IReadOnlyList<string> All = new[] { Todo, InProgress, Blocked, Done };

    private static readonly IReadOnlyDictionary<string, IReadOnlyList<string>> TransitionMap =
        new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
        {
            [Todo] = new[] { InProgress },
            [InProgress] = new[] { Blocked, Done, Todo },
            [Blocked] = new[] { InProgress, Todo },
            [Done] = new[] { InProgress },
        };

    public static bool IsValid(string? status) => status is not null && TransitionMap.ContainsKey(status);

    public static IReadOnlyList<string> AllowedTransitions(string from) =>
        TransitionMap.TryGetValue(from, out var targets) ? targets : Array.Empty<string>();

    public static bool CanTransition(string from, string to) =>
        TransitionMap.TryGetValue(from, out var targets) && targets.Contains(to);

    public static string Label(string? status) => status switch
    {
        Todo => "待开始",
        InProgress => "进行中",
        Blocked => "已阻塞",
        Done => "已完成",
        _ => "未知状态",
    };
}

/// <summary>系统角色常量。第一轮只做最小角色模型，不做复杂 RBAC。</summary>
public static class Roles
{
    public const string Admin = "admin";
    public const string Manager = "manager";
    public const string Member = "member";

    public static readonly IReadOnlyList<string> All = new[] { Admin, Manager, Member };

    public static bool IsValid(string? role) => role is not null && All.Contains(role);

    public static string Label(string? role) => role switch
    {
        Admin => "管理员",
        Manager => "部门经理",
        Member => "成员",
        _ => "未知角色",
    };
}
