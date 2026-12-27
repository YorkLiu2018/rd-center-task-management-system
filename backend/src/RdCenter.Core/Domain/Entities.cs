namespace RdCenter.Core.Domain;

public class Department
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }

    public ICollection<User> Users { get; set; } = new List<User>();
}

/// <summary>科室：隶属于部门，例如软件一科、电子硬件开发一科。</summary>
public class Section
{
    public long Id { get; set; }
    public long DepartmentId { get; set; }
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool Active { get; set; } = true;
    public DateTime CreatedAt { get; set; }

    public Department? Department { get; set; }
}

/// <summary>客户项目：以项目为单位整体配置客户名称、项目代号、项目编号，任务可选择归属项目。</summary>
public class Project
{
    public long Id { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public string ProjectCode { get; set; } = string.Empty;
    public string ProjectNumber { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class User
{
    public long Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    /// <summary>N+1 直接领导（必须是现有成员，不能是自己）。</summary>
    public long? DirectLeaderId { get; set; }
    /// <summary>N+2 间接领导（必须是现有成员，不能是自己）。</summary>
    public long? IndirectLeaderId { get; set; }
    /// <summary>角色编码：内置 admin / manager / member，或系统配置中自定义的角色编码（对应 roles.code）。</summary>
    public string Role { get; set; } = Roles.Member;
    public bool Active { get; set; } = true;
    public string PasswordHash { get; set; } = string.Empty;
    /// <summary>令牌版本：改密/复位密码时递增，旧 JWT 立即失效。</summary>
    public int TokenVersion { get; set; }
    public DateTime CreatedAt { get; set; }

    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public User? DirectLeader { get; set; }
    public User? IndirectLeader { get; set; }
    /// <summary>直接下属（N+1 领导为本成员）。</summary>
    public ICollection<User> DirectReports { get; set; } = new List<User>();
    /// <summary>间接下属（N+2 领导为本成员）。</summary>
    public ICollection<User> IndirectReports { get; set; } = new List<User>();
}

public class TaskItem
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public long AssigneeId { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public long? ProjectId { get; set; }
    /// <summary>todo | in_progress | blocked | done</summary>
    public string Status { get; set; } = TaskStatuses.Todo;
    /// <summary>计划工时（任务预估）。</summary>
    public decimal EstimatedHours { get; set; }
    /// <summary>冗余汇总字段：只允许由 work_logs 经数据库触发器聚合得出，任何接口/服务不得直接写入。</summary>
    public decimal ActualHours { get; set; }
    public DateOnly DueDate { get; set; }
    public long? ParentTaskId { get; set; }
    public string? BlockedReason { get; set; }
    /// <summary>进入阻塞状态的 UTC 时间；离开阻塞态时清空。</summary>
    public DateTime? BlockedAt { get; set; }
    public long CreatedById { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User? Assignee { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public Project? Project { get; set; }
    public TaskItem? ParentTask { get; set; }
    public ICollection<TaskItem> Children { get; set; } = new List<TaskItem>();
}

public class WorkLog
{
    public long Id { get; set; }
    public long UserId { get; set; }
    public long TaskId { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public DateOnly LogDate { get; set; }
    public decimal Hours { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User? User { get; set; }
    public TaskItem? Task { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
}

public class TaskStatusHistory
{
    public long Id { get; set; }
    public long TaskId { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public string? FromStatus { get; set; }
    public string ToStatus { get; set; } = string.Empty;
    public DateTime ChangedAt { get; set; }
    public long ChangedById { get; set; }
    public string? Note { get; set; }

    public TaskItem? Task { get; set; }
    public User? ChangedBy { get; set; }
    public Section? Section { get; set; }
}

/// <summary>看板物化聚合表：早会看板的高频读取只命中这里（以及可选缓存）。</summary>
public class BoardSnapshot
{
    public long UserId { get; set; }
    public DateOnly SnapshotDate { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public decimal PlannedHours { get; set; }
    public decimal ActualHours { get; set; }
    public string TaskSummaryJson { get; set; } = "{}";
    public DateTime GeneratedAt { get; set; }

    public User? User { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
}

/// <summary>系统配置键值（例如联系信息）。</summary>
public class SystemSetting
{
    public string SettingKey { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; }
}


/// <summary>负荷管理分组：用户可任意命名（科室、项目组、部门等），批量添加筛选出的成员进行负荷对比。</summary>
public class LoadGroup
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public long CreatedById { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User? CreatedBy { get; set; }
    public ICollection<LoadGroupMember> Members { get; set; } = new List<LoadGroupMember>();
}

public class LoadGroupMember
{
    public long LoadGroupId { get; set; }
    public long UserId { get; set; }
    public DateTime AddedAt { get; set; }

    public LoadGroup? LoadGroup { get; set; }
    public User? User { get; set; }
}

/// <summary>会议纪要：按部门 / 科室 / 项目组 / 其它类型记录会议内容、决议与待办。</summary>
public class MeetingMinute
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    /// <summary>department | section | project | other</summary>
    public string MeetingType { get; set; } = MeetingTypes.Other;
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public long? ProjectId { get; set; }
    public DateOnly MeetingDate { get; set; }
    public string? Location { get; set; }
    /// <summary>会议主持人（必填，明确每次会议的主持人）。</summary>
    public string Host { get; set; } = string.Empty;
    /// <summary>参会人员（逗号/顿号分隔的自由文本）。</summary>
    public string? Attendees { get; set; }
    public string? Content { get; set; }
    public string? Decisions { get; set; }
    public long CreatedById { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public Project? Project { get; set; }
    public User? CreatedBy { get; set; }
    public ICollection<MeetingTodo> Todos { get; set; } = new List<MeetingTodo>();
}

/// <summary>会议待办：由会议纪要派生，指派给具体成员；在负责人及其直接 / 间接领导的敏捷看板独立看板展示，直至关闭。</summary>
public class MeetingTodo
{
    public long Id { get; set; }
    public long MeetingId { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public long AssigneeId { get; set; }
    public DateOnly? DueDate { get; set; }
    /// <summary>open | in_progress | done | closed</summary>
    public string Status { get; set; } = MeetingTodoStatuses.Open;
    /// <summary>最新进展说明（每次更新状态时可由成员填写）。</summary>
    public string? ProgressNote { get; set; }
    public DateTime? ClosedAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public MeetingMinute? Meeting { get; set; }
    public User? Assignee { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public ICollection<MeetingTodoLog> Logs { get; set; } = new List<MeetingTodoLog>();
}

/// <summary>可配置的会议类型（全局配置，系统配置 → 会议类型 维护；仅启用的类型可在新建 / 编辑会议时选择）。</summary>
public class MeetingTypeConfig
{
    public long Id { get; set; }
    /// <summary>稳定编码：内置类型为 department/section/project/other，自定义类型为随机 mt_ 前缀编码。</summary>
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    /// <summary>内置类型不可删除（可改名 / 停用）。</summary>
    public bool IsSystem { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>附件元数据：文件本体存储于可配置的上传目录，数据库仅记录归属对象、权限与元信息。</summary>
public class Attachment
{
    public long Id { get; set; }
    /// <summary>task | meeting | meeting_todo</summary>
    public string EntityType { get; set; } = string.Empty;
    public long EntityId { get; set; }
    public long DepartmentId { get; set; }
    public string FileName { get; set; } = string.Empty;
    /// <summary>落盘文件名（随机 GUID + 扩展名），不直接使用用户文件名以避免路径穿越。</summary>
    public string StoredName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public long UploadedById { get; set; }
    public DateTime CreatedAt { get; set; }

    public User? UploadedBy { get; set; }
}

/// <summary>待办进展记录：追加式记录状态变化与进展说明。</summary>
public class MeetingTodoLog
{
    public long Id { get; set; }
    public long MeetingTodoId { get; set; }
    public long DepartmentId { get; set; }
    public string? FromStatus { get; set; }
    public string ToStatus { get; set; } = string.Empty;
    public string? Note { get; set; }
    public long CreatedById { get; set; }
    public DateTime CreatedAt { get; set; }

    public MeetingTodo? Todo { get; set; }
    public User? CreatedBy { get; set; }
}

/// <summary>可配置的系统角色（系统配置 → 角色管理 维护；level 决定权限模板：admin / manager / member）。</summary>
public class RoleConfig
{
    public long Id { get; set; }
    /// <summary>稳定编码：内置 admin / manager / member，自定义角色为随机 role_ 前缀编码。</summary>
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    /// <summary>权限级别模板：admin（管理员）/ manager（部门经理）/ member（成员）。</summary>
    public string Level { get; set; } = Roles.Member;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    /// <summary>内置角色不可删除、权限级别不可修改（可改名 / 停用 / 调整排序）。</summary>
    public bool IsSystem { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>意见反馈：登录用户提交的问题与改进建议，由系统管理员（开发者）处理与标记已解决。</summary>
public class Feedback
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    /// <summary>反馈详细内容（富文本，服务端白名单净化）。</summary>
    public string Content { get; set; } = string.Empty;
    /// <summary>issue（问题反馈）| suggestion（改进建议）| other（其他）</summary>
    public string Category { get; set; } = FeedbackCategories.Other;
    /// <summary>pending（待处理）| in_progress（处理中）| resolved（已解决）</summary>
    public string Status { get; set; } = FeedbackStatuses.Pending;
    public long SubmitterId { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public long? ResolvedById { get; set; }
    /// <summary>处理说明（可选，由管理员在状态处理时填写）。</summary>
    public string? HandlerNote { get; set; }

    public User? Submitter { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public User? ResolvedBy { get; set; }
}

/// <summary>经验教训内容分类配置（系统配置 → 经验教训配置；内置 knowledge / experience）。</summary>
public class LessonTypeConfig
{
    public long Id { get; set; }
    /// <summary>稳定编码：内置 knowledge（知识分享）/ experience（经验教训），自定义为 lt_ 前缀随机编码。</summary>
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public bool IsSystem { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>经验教训一级模块领域（如 MCU复杂驱动、AUTOSAR开发、项目管理、质量管理）。</summary>
public class LessonDomain
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public ICollection<LessonSubcategory> Subcategories { get; set; } = new List<LessonSubcategory>();
}

/// <summary>经验教训二级分类（隶属某个一级模块领域，如传感器、执行器、电源、Bootloader）。</summary>
public class LessonSubcategory
{
    public long Id { get; set; }
    public long DomainId { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public LessonDomain? Domain { get; set; }
}

/// <summary>经验教训标签选项（在系统配置中维护，供上传材料时选择；用户也可另外输入个性标签）。</summary>
public class LessonTagOption
{
    public long Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>经验教训 / 知识分享材料：全员可上传与下载查阅，包含富文本说明、附件、标签与评论。</summary>
public class LessonMaterial
{
    public long Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public string TypeCode { get; set; } = LessonTypeCodes.Experience;
    public long DomainId { get; set; }
    public long SubcategoryId { get; set; }
    /// <summary>材料具体描述（富文本，服务端白名单净化）。</summary>
    public string Description { get; set; } = string.Empty;
    public long UploaderId { get; set; }
    public long ReviewerId { get; set; }
    /// <summary>实际创建 / 提交该材料的账号。</summary>
    public long CreatedById { get; set; }
    public long DepartmentId { get; set; }
    public long? SectionId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public LessonDomain? Domain { get; set; }
    public LessonSubcategory? Subcategory { get; set; }
    public User? Uploader { get; set; }
    public User? Reviewer { get; set; }
    public User? CreatedBy { get; set; }
    public Department? Department { get; set; }
    public Section? Section { get; set; }
    public ICollection<LessonMaterialTag> TagLinks { get; set; } = new List<LessonMaterialTag>();
    public ICollection<LessonComment> Comments { get; set; } = new List<LessonComment>();
}

/// <summary>材料标签关联（标签以文本保存，既支持配置标签也支持用户个性标签）。</summary>
public class LessonMaterialTag
{
    public long Id { get; set; }
    public long LessonId { get; set; }
    public string Tag { get; set; } = string.Empty;
    public LessonMaterial? Lesson { get; set; }
}

/// <summary>经验教训材料评论（富文本，全部登录成员可查看，评论人或管理员可维护）。</summary>
public class LessonComment
{
    public long Id { get; set; }
    public long LessonId { get; set; }
    public long UserId { get; set; }
    public long DepartmentId { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public LessonMaterial? Lesson { get; set; }
    public User? User { get; set; }
    public Department? Department { get; set; }
}
