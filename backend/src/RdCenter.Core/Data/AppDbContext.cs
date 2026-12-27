using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Domain;

namespace RdCenter.Core.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Project> Projects => Set<Project>();
    public DbSet<LoadGroup> LoadGroups => Set<LoadGroup>();
    public DbSet<LoadGroupMember> LoadGroupMembers => Set<LoadGroupMember>();
    public DbSet<Section> Sections => Set<Section>();
    public DbSet<User> Users => Set<User>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<WorkLog> WorkLogs => Set<WorkLog>();
    public DbSet<TaskStatusHistory> TaskStatusHistories => Set<TaskStatusHistory>();
    public DbSet<BoardSnapshot> BoardSnapshots => Set<BoardSnapshot>();
    public DbSet<SystemSetting> SystemSettings => Set<SystemSetting>();
    public DbSet<MeetingMinute> MeetingMinutes => Set<MeetingMinute>();
    public DbSet<MeetingTodo> MeetingTodos => Set<MeetingTodo>();
    public DbSet<MeetingTodoLog> MeetingTodoLogs => Set<MeetingTodoLog>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<MeetingTypeConfig> MeetingTypeConfigs => Set<MeetingTypeConfig>();
    public DbSet<RoleConfig> RoleConfigs => Set<RoleConfig>();
    public DbSet<Feedback> Feedbacks => Set<Feedback>();
    public DbSet<LessonTypeConfig> LessonTypes => Set<LessonTypeConfig>();
    public DbSet<LessonDomain> LessonDomains => Set<LessonDomain>();
    public DbSet<LessonSubcategory> LessonSubcategories => Set<LessonSubcategory>();
    public DbSet<LessonTagOption> LessonTagOptions => Set<LessonTagOption>();
    public DbSet<LessonMaterial> Lessons => Set<LessonMaterial>();
    public DbSet<LessonMaterialTag> LessonMaterialTags => Set<LessonMaterialTag>();
    public DbSet<LessonComment> LessonComments => Set<LessonComment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Department>(e =>
        {
            e.ToTable("departments");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_departments_name");
        });

        modelBuilder.Entity<Project>(e =>
        {
            e.ToTable("projects");
            e.HasKey(x => x.Id);
            e.Property(x => x.CustomerName).HasMaxLength(100).IsRequired();
            e.Property(x => x.ProjectCode).HasMaxLength(64).IsRequired();
            e.Property(x => x.ProjectNumber).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.ProjectCode).IsUnique().HasDatabaseName("ux_projects_project_code");
            e.HasIndex(x => x.ProjectNumber).IsUnique().HasDatabaseName("ux_projects_project_number");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_projects_active_sort_order");
        });

        modelBuilder.Entity<Section>(e =>
        {
            e.ToTable("sections");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.HasIndex(x => new { x.DepartmentId, x.Name }).IsUnique().HasDatabaseName("ux_sections_department_id_name");
            e.HasIndex(x => new { x.DepartmentId, x.Active }).HasDatabaseName("ix_sections_department_id_active");
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("users");
            e.HasKey(x => x.Id);
            e.Property(x => x.Username).HasMaxLength(64).IsRequired();
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.Property(x => x.Role).HasMaxLength(32).IsRequired();
            e.Property(x => x.PasswordHash).HasMaxLength(256).IsRequired();
            e.HasIndex(x => x.Username).IsUnique().HasDatabaseName("ux_users_username");
            e.HasIndex(x => new { x.DepartmentId, x.Active }).HasDatabaseName("ix_users_department_id_active");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_users_section_id");
            e.HasIndex(x => x.DirectLeaderId).HasDatabaseName("ix_users_direct_leader_id");
            e.HasIndex(x => x.IndirectLeaderId).HasDatabaseName("ix_users_indirect_leader_id");
            e.HasOne(x => x.Department).WithMany(d => d.Users).HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.DirectLeader).WithMany(u => u.DirectReports).HasForeignKey(x => x.DirectLeaderId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.IndirectLeader).WithMany(u => u.IndirectReports).HasForeignKey(x => x.IndirectLeaderId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<TaskItem>(e =>
        {
            e.ToTable("tasks");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasColumnType("longtext");
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.EstimatedHours).HasColumnType("decimal(7,2)");
            e.Property(x => x.ActualHours).HasColumnType("decimal(7,2)");
            e.Property(x => x.BlockedReason).HasMaxLength(500);
            e.HasIndex(x => new { x.AssigneeId, x.Status }).HasDatabaseName("ix_tasks_assignee_id_status");
            e.HasIndex(x => new { x.AssigneeId, x.DueDate }).HasDatabaseName("ix_tasks_assignee_id_due_date");
            e.HasIndex(x => x.DueDate).HasDatabaseName("ix_tasks_due_date");
            e.HasIndex(x => new { x.DepartmentId, x.Status }).HasDatabaseName("ix_tasks_department_id_status");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_tasks_section_id");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_tasks_project_id");
            e.HasIndex(x => x.ParentTaskId).HasDatabaseName("ix_tasks_parent_task_id");
            e.HasIndex(x => new { x.Status, x.UpdatedAt }).HasDatabaseName("ix_tasks_status_updated_at");
            e.HasOne(x => x.Assignee).WithMany().HasForeignKey(x => x.AssigneeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.ParentTask).WithMany(x => x.Children).HasForeignKey(x => x.ParentTaskId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<WorkLog>(e =>
        {
            e.ToTable("work_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Hours).HasColumnType("decimal(5,2)");
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.UserId, x.LogDate }).HasDatabaseName("ix_work_logs_user_id_log_date");
            e.HasIndex(x => new { x.DepartmentId, x.LogDate }).HasDatabaseName("ix_work_logs_department_id_log_date");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_work_logs_section_id");
            e.HasIndex(x => x.TaskId).HasDatabaseName("ix_work_logs_task_id");
            e.HasIndex(x => x.LogDate).HasDatabaseName("ix_work_logs_log_date");
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Task).WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<TaskStatusHistory>(e =>
        {
            e.ToTable("task_status_history");
            e.HasKey(x => x.Id);
            e.Property(x => x.FromStatus).HasMaxLength(20);
            e.Property(x => x.ToStatus).HasMaxLength(20).IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasIndex(x => new { x.TaskId, x.ChangedAt }).HasDatabaseName("ix_task_status_history_task_id_changed_at");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_task_status_history_department_id");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_task_status_history_section_id");
            e.HasOne(x => x.Task).WithMany().HasForeignKey(x => x.TaskId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.ChangedBy).WithMany().HasForeignKey(x => x.ChangedById).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<BoardSnapshot>(e =>
        {
            e.ToTable("board_snapshots");
            e.HasKey(x => new { x.UserId, x.SnapshotDate });
            e.Property(x => x.PlannedHours).HasColumnType("decimal(8,2)");
            e.Property(x => x.ActualHours).HasColumnType("decimal(8,2)");
            e.Property(x => x.TaskSummaryJson).HasColumnType("json").IsRequired();
            e.HasIndex(x => new { x.DepartmentId, x.SnapshotDate }).HasDatabaseName("ix_board_snapshots_department_id_snapshot_date");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_board_snapshots_section_id");
            e.HasIndex(x => x.SnapshotDate).HasDatabaseName("ix_board_snapshots_snapshot_date");
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<LoadGroup>(e =>
        {
            e.ToTable("load_groups");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.Property(x => x.Description).HasMaxLength(255);
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_load_groups_name");
            e.HasIndex(x => x.CreatedById).HasDatabaseName("ix_load_groups_created_by_id");
            e.HasOne(x => x.CreatedBy).WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<LoadGroupMember>(e =>
        {
            e.ToTable("load_group_members");
            e.HasKey(x => new { x.LoadGroupId, x.UserId });
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_load_group_members_user_id");
            e.HasOne(x => x.LoadGroup).WithMany(g => g.Members).HasForeignKey(x => x.LoadGroupId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<MeetingMinute>(e =>
        {
            e.ToTable("meeting_minutes");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.MeetingType).HasMaxLength(64).IsRequired();
            e.Property(x => x.Location).HasMaxLength(200);
            e.Property(x => x.Host).HasMaxLength(100).IsRequired();
            e.Property(x => x.Attendees).HasMaxLength(1000);
            e.Property(x => x.Content).HasColumnType("longtext");
            e.Property(x => x.Decisions).HasColumnType("longtext");
            e.HasIndex(x => new { x.MeetingDate, x.MeetingType }).HasDatabaseName("ix_meeting_minutes_meeting_date_type");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_meeting_minutes_department_id");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_meeting_minutes_section_id");
            e.HasIndex(x => x.ProjectId).HasDatabaseName("ix_meeting_minutes_project_id");
            e.HasIndex(x => x.CreatedById).HasDatabaseName("ix_meeting_minutes_created_by_id");
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.CreatedBy).WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MeetingTodo>(e =>
        {
            e.ToTable("meeting_todos");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasColumnType("longtext");
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.ProgressNote).HasMaxLength(1000);
            e.HasIndex(x => x.MeetingId).HasDatabaseName("ix_meeting_todos_meeting_id");
            e.HasIndex(x => new { x.AssigneeId, x.Status }).HasDatabaseName("ix_meeting_todos_assignee_id_status");
            e.HasIndex(x => x.DueDate).HasDatabaseName("ix_meeting_todos_due_date");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_meeting_todos_department_id");
            e.HasOne(x => x.Meeting).WithMany(m => m.Todos).HasForeignKey(x => x.MeetingId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Assignee).WithMany().HasForeignKey(x => x.AssigneeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<MeetingTodoLog>(e =>
        {
            e.ToTable("meeting_todo_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.FromStatus).HasMaxLength(20);
            e.Property(x => x.ToStatus).HasMaxLength(20).IsRequired();
            e.Property(x => x.Note).HasMaxLength(1000);
            e.HasIndex(x => new { x.MeetingTodoId, x.CreatedAt }).HasDatabaseName("ix_meeting_todo_logs_todo_id_created_at");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_meeting_todo_logs_department_id");
            e.HasOne(x => x.Todo).WithMany(t => t.Logs).HasForeignKey(x => x.MeetingTodoId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.CreatedBy).WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MeetingTypeConfig>(e =>
        {
            e.ToTable("meeting_types");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(64).IsRequired();
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("ux_meeting_types_code");
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_meeting_types_name");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_meeting_types_active_sort_order");
        });

        modelBuilder.Entity<Attachment>(e =>
        {
            e.ToTable("attachments");
            e.HasKey(x => x.Id);
            e.Property(x => x.EntityType).HasMaxLength(32).IsRequired();
            e.Property(x => x.FileName).HasMaxLength(255).IsRequired();
            e.Property(x => x.StoredName).HasMaxLength(128).IsRequired();
            e.Property(x => x.ContentType).HasMaxLength(128).IsRequired();
            e.HasIndex(x => new { x.EntityType, x.EntityId }).HasDatabaseName("ix_attachments_entity_type_entity_id");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_attachments_department_id");
            e.HasIndex(x => x.UploadedById).HasDatabaseName("ix_attachments_uploaded_by_id");
            e.HasOne(x => x.UploadedBy).WithMany().HasForeignKey(x => x.UploadedById).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Department>().WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RoleConfig>(e =>
        {
            e.ToTable("roles");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(32).IsRequired();
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.Property(x => x.Level).HasMaxLength(16).IsRequired();
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("ux_roles_code");
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_roles_name");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_roles_active_sort_order");
            var seedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            e.HasData(
                new RoleConfig { Id = 1, Code = Roles.Admin, Name = "管理员", Level = Roles.Admin, Active = true, SortOrder = 10, IsSystem = true, CreatedAt = seedAt, UpdatedAt = seedAt },
                new RoleConfig { Id = 2, Code = Roles.Manager, Name = "部门经理", Level = Roles.Manager, Active = true, SortOrder = 20, IsSystem = true, CreatedAt = seedAt, UpdatedAt = seedAt },
                new RoleConfig { Id = 3, Code = Roles.Member, Name = "成员", Level = Roles.Member, Active = true, SortOrder = 30, IsSystem = true, CreatedAt = seedAt, UpdatedAt = seedAt });
        });

        modelBuilder.Entity<Feedback>(e =>
        {
            e.ToTable("feedbacks");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Content).HasColumnType("longtext").IsRequired();
            e.Property(x => x.Category).HasMaxLength(32).IsRequired();
            e.Property(x => x.Status).HasMaxLength(20).IsRequired();
            e.Property(x => x.HandlerNote).HasMaxLength(1000);
            e.HasIndex(x => new { x.Status, x.CreatedAt }).HasDatabaseName("ix_feedbacks_status_created_at");
            e.HasIndex(x => x.Category).HasDatabaseName("ix_feedbacks_category");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_feedbacks_department_id");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_feedbacks_section_id");
            e.HasIndex(x => x.SubmitterId).HasDatabaseName("ix_feedbacks_submitter_id");
            e.HasIndex(x => x.CreatedAt).HasDatabaseName("ix_feedbacks_created_at");
            e.HasOne(x => x.Submitter).WithMany().HasForeignKey(x => x.SubmitterId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne(x => x.ResolvedBy).WithMany().HasForeignKey(x => x.ResolvedById).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<LessonTypeConfig>(e =>
        {
            e.ToTable("lesson_types");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(32).IsRequired();
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.Code).IsUnique().HasDatabaseName("ux_lesson_types_code");
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_lesson_types_name");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_lesson_types_active_sort_order");
            var seedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            e.HasData(
                new LessonTypeConfig { Id = 1, Code = LessonTypeCodes.Knowledge, Name = "知识分享", Active = true, SortOrder = 10, IsSystem = true, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTypeConfig { Id = 2, Code = LessonTypeCodes.Experience, Name = "经验教训", Active = true, SortOrder = 20, IsSystem = true, CreatedAt = seedAt, UpdatedAt = seedAt });
        });

        modelBuilder.Entity<LessonDomain>(e =>
        {
            e.ToTable("lesson_domains");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_lesson_domains_name");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_lesson_domains_active_sort_order");
            var seedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            e.HasData(
                new LessonDomain { Id = 1, Name = "MCU复杂驱动", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonDomain { Id = 2, Name = "AUTOSAR开发", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonDomain { Id = 3, Name = "项目管理", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonDomain { Id = 4, Name = "质量管理", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt });
        });

        modelBuilder.Entity<LessonSubcategory>(e =>
        {
            e.ToTable("lesson_subcategories");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(64).IsRequired();
            e.HasIndex(x => new { x.DomainId, x.Name }).IsUnique().HasDatabaseName("ux_lesson_subcategories_domain_id_name");
            e.HasIndex(x => new { x.DomainId, x.Active, x.SortOrder }).HasDatabaseName("ix_lesson_subcategories_domain_id_active_sort_order");
            e.HasOne(x => x.Domain).WithMany(d => d.Subcategories).HasForeignKey(x => x.DomainId).OnDelete(DeleteBehavior.Restrict);
            var seedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            e.HasData(
                new LessonSubcategory { Id = 1, DomainId = 1, Name = "传感器", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 2, DomainId = 1, Name = "执行器", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 3, DomainId = 1, Name = "电源", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 4, DomainId = 1, Name = "Bootloader", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 5, DomainId = 1, Name = "通信接口", Active = true, SortOrder = 50, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 6, DomainId = 1, Name = "时钟与复位", Active = true, SortOrder = 60, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 7, DomainId = 2, Name = "BSW 配置", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 8, DomainId = 2, Name = "RTE 与 OS", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 9, DomainId = 2, Name = "UDS 诊断", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 10, DomainId = 2, Name = "CAN 通信", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 11, DomainId = 2, Name = "功能安全", Active = true, SortOrder = 50, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 12, DomainId = 3, Name = "需求管理", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 13, DomainId = 3, Name = "进度管理", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 14, DomainId = 3, Name = "风险管理", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 15, DomainId = 3, Name = "客户沟通", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 16, DomainId = 3, Name = "跨部门协作", Active = true, SortOrder = 50, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 17, DomainId = 4, Name = "缺陷管理", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 18, DomainId = 4, Name = "设计评审", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 19, DomainId = 4, Name = "测试验证", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonSubcategory { Id = 20, DomainId = 4, Name = "过程改进", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt });
        });

        modelBuilder.Entity<LessonTagOption>(e =>
        {
            e.ToTable("lesson_tag_options");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(40).IsRequired();
            e.HasIndex(x => x.Name).IsUnique().HasDatabaseName("ux_lesson_tag_options_name");
            e.HasIndex(x => new { x.Active, x.SortOrder }).HasDatabaseName("ix_lesson_tag_options_active_sort_order");
            var seedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            e.HasData(
                new LessonTagOption { Id = 1, Name = "电机控制", Active = true, SortOrder = 10, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 2, Name = "电源设计", Active = true, SortOrder = 20, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 3, Name = "EMC", Active = true, SortOrder = 30, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 4, Name = "CAN总线", Active = true, SortOrder = 40, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 5, Name = "UDS诊断", Active = true, SortOrder = 50, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 6, Name = "功能安全", Active = true, SortOrder = 60, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 7, Name = "ISO 26262", Active = true, SortOrder = 70, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 8, Name = "AUTOSAR", Active = true, SortOrder = 80, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 9, Name = "Bootloader", Active = true, SortOrder = 90, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 10, Name = "传感器标定", Active = true, SortOrder = 100, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 11, Name = "需求变更", Active = true, SortOrder = 110, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 12, Name = "客户评审", Active = true, SortOrder = 120, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 13, Name = "测试用例", Active = true, SortOrder = 130, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 14, Name = "缺陷复盘", Active = true, SortOrder = 140, CreatedAt = seedAt, UpdatedAt = seedAt },
                new LessonTagOption { Id = 15, Name = "经验沉淀", Active = true, SortOrder = 150, CreatedAt = seedAt, UpdatedAt = seedAt });
        });

        modelBuilder.Entity<LessonMaterial>(e =>
        {
            e.ToTable("lessons");
            e.HasKey(x => x.Id);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.TypeCode).HasMaxLength(32).IsRequired();
            e.Property(x => x.Description).HasColumnType("longtext").IsRequired();
            e.HasIndex(x => x.TypeCode).HasDatabaseName("ix_lessons_type_code");
            e.HasIndex(x => x.DomainId).HasDatabaseName("ix_lessons_domain_id");
            e.HasIndex(x => x.SubcategoryId).HasDatabaseName("ix_lessons_subcategory_id");
            e.HasIndex(x => x.UploaderId).HasDatabaseName("ix_lessons_uploader_id");
            e.HasIndex(x => x.ReviewerId).HasDatabaseName("ix_lessons_reviewer_id");
            e.HasIndex(x => x.CreatedById).HasDatabaseName("ix_lessons_created_by_id");
            e.HasIndex(x => x.DepartmentId).HasDatabaseName("ix_lessons_department_id");
            e.HasIndex(x => x.SectionId).HasDatabaseName("ix_lessons_section_id");
            e.HasIndex(x => x.CreatedAt).HasDatabaseName("ix_lessons_created_at");
            e.HasOne(x => x.Domain).WithMany().HasForeignKey(x => x.DomainId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Subcategory).WithMany().HasForeignKey(x => x.SubcategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Uploader).WithMany().HasForeignKey(x => x.UploaderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Reviewer).WithMany().HasForeignKey(x => x.ReviewerId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.CreatedBy).WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Section).WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<LessonMaterialTag>(e =>
        {
            e.ToTable("lesson_material_tags");
            e.HasKey(x => x.Id);
            e.Property(x => x.Tag).HasMaxLength(40).IsRequired();
            e.HasIndex(x => new { x.LessonId, x.Tag }).IsUnique().HasDatabaseName("ux_lesson_material_tags_lesson_id_tag");
            e.HasIndex(x => x.Tag).HasDatabaseName("ix_lesson_material_tags_tag");
            e.HasOne(x => x.Lesson).WithMany(l => l.TagLinks).HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<LessonComment>(e =>
        {
            e.ToTable("lesson_comments");
            e.HasKey(x => x.Id);
            e.Property(x => x.Content).HasColumnType("longtext").IsRequired();
            e.HasIndex(x => new { x.LessonId, x.CreatedAt }).HasDatabaseName("ix_lesson_comments_lesson_id_created_at");
            e.HasIndex(x => x.UserId).HasDatabaseName("ix_lesson_comments_user_id");
            e.HasOne(x => x.Lesson).WithMany(l => l.Comments).HasForeignKey(x => x.LessonId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Department).WithMany().HasForeignKey(x => x.DepartmentId).OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<SystemSetting>(e =>
        {
            e.ToTable("system_settings");
            e.HasKey(x => x.SettingKey);
            e.Property(x => x.SettingKey).HasMaxLength(100).IsRequired();
            e.Property(x => x.Value).HasMaxLength(1000).IsRequired();
        });

        // 统一 snake_case 列名，确保与数据库约定（如 department_id）一致。
        foreach (var entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                property.SetColumnName(ToSnakeCase(property.Name));
            }
        }
    }

    private static string ToSnakeCase(string name)
    {
        var withBoundaries = Regex.Replace(name, "([a-z0-9])([A-Z])", "$1_$2");
        withBoundaries = Regex.Replace(withBoundaries, "([A-Z]+)([A-Z][a-z])", "$1_$2");
        return withBoundaries.ToLowerInvariant();
    }
}
