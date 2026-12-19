using Microsoft.EntityFrameworkCore;
using RdCenter.Core.Data;
using RdCenter.Core.Domain;
using RdCenter.Core.Services;
using RdCenter.Core.Time;

namespace RdCenter.Api.Startup;

/// <summary>
/// 本地演示数据（仅 Database:SeedDemoData=true 且库中无任何用户时执行）。
/// 所有演示账号密码均为 Demo@123；生产环境必须保持 SeedDemoData=false 并立即修改初始管理员密码。
/// </summary>
public static class DemoDataSeeder
{
    public const string DemoPassword = "Demo@123";

    public static async Task SeedAsync(IServiceProvider services, ILogger logger, CancellationToken ct = default)
    {
        var db = services.GetRequiredService<AppDbContext>();
        // 数据保护：只要数据库中存在任何业务数据（成员/组织/任务/工时/项目/负荷分组/会议纪要/系统设置），
        // 就绝不写入演示数据，更不会清空或覆盖已有数据。演示数据仅在全新空库首次启动时初始化。
        var existingUsers = await db.Users.CountAsync(ct);
        var existingDepartments = await db.Departments.CountAsync(ct);
        var existingTasks = await db.Tasks.CountAsync(ct);
        var existingLogs = await db.WorkLogs.CountAsync(ct);
        var existingProjects = await db.Projects.CountAsync(ct);
        var existingMeetingMinutes = await db.MeetingMinutes.CountAsync(ct);
        var existingLoadGroups = await db.LoadGroups.CountAsync(ct);
        // 迁移脚本会为“联系我们”写入两条默认联系信息，它们不属于用户业务数据；
        // 新建空库时不能因为存在这两条默认设置而跳过演示数据初始化。
        var existingSettings = await db.SystemSettings.CountAsync(s =>
            s.SettingKey != SystemSettingService.ContactDeveloperKey &&
            s.SettingKey != SystemSettingService.ContactEmailKey, ct);
        if (existingUsers > 0 || existingDepartments > 0 || existingTasks > 0 || existingLogs > 0 || existingProjects > 0
            || existingMeetingMinutes > 0 || existingLoadGroups > 0 || existingSettings > 0)
        {
            logger.LogInformation(
                "检测到数据库已有业务数据（成员 {Users}、部门 {Departments}、任务 {Tasks}、工时 {Logs}、项目 {Projects}、负荷分组 {LoadGroups}、会议纪要 {Meetings}、系统设置 {Settings}），保留现有数据，跳过演示数据初始化。",
                existingUsers, existingDepartments, existingTasks, existingLogs, existingProjects, existingLoadGroups, existingMeetingMinutes, existingSettings);
            return;
        }

        var clock = services.GetRequiredService<IClock>();
        var hasher = services.GetRequiredService<PasswordHasher>();
        var now = clock.UtcNow;
        var today = clock.Today;

        var departments = new List<Department>
        {
            new() { Name = "软件开发部", SortOrder = 10, Active = true, CreatedAt = now },
            new() { Name = "测试验证部", SortOrder = 20, Active = true, CreatedAt = now },
            new() { Name = "产品设计部", SortOrder = 30, Active = true, CreatedAt = now },
            new() { Name = "电子硬件部", SortOrder = 40, Active = true, CreatedAt = now },
        };
        db.Departments.AddRange(departments);
        await db.SaveChangesAsync(ct);

        var dev = departments[0];
        var qa = departments[1];
        var design = departments[2];
        var hardwareDept = departments[3];

        Section S(string name, Department dept, int sort) => new()
        {
            DepartmentId = dept.Id, Name = name, SortOrder = sort, Active = true, CreatedAt = now,
        };
        var soft1 = S("软件一科", dev, 10);
        var soft2 = S("软件二科", dev, 20);
        var soft3 = S("软件三科", dev, 30);
        var soft4 = S("软件四科", dev, 40);
        var qa1 = S("测试一科", qa, 10);
        var qa2 = S("测试二科", qa, 20);
        var design1 = S("产品设计科", design, 10);
        var design2 = S("交互设计科", design, 20);
        var hw1 = S("电子硬件开发一科", hardwareDept, 10);
        var hw2 = S("电子硬件开发二科", hardwareDept, 20);
        var sections = new[] { soft1, soft2, soft3, soft4, qa1, qa2, design1, design2, hw1, hw2 };
        db.Sections.AddRange(sections);
        await db.SaveChangesAsync(ct);

        var passwordHash = hasher.Hash(DemoPassword);
        User U(string username, string name, Department dept, Section section, string role) => new()
        {
            Username = username,
            Name = name,
            DepartmentId = dept.Id,
            SectionId = section.Id,
            Role = role,
            Active = true,
            PasswordHash = passwordHash,
            TokenVersion = 0,
            CreatedAt = now,
        };

        var admin = U("admin", "林知远", dev, soft1, Roles.Admin);
        var manager = U("manager", "周明哲", dev, soft1, Roles.Manager);
        var alice = U("alice", "陈思远", dev, soft1, Roles.Member);
        var bob = U("bob", "赵一鸣", dev, soft1, Roles.Member);
        var carol = U("carol", "孙若溪", dev, soft2, Roles.Member);
        var david = U("david", "吴嘉树", dev, soft2, Roles.Member);
        var erin = U("erin", "郑可欣", dev, soft3, Roles.Member);
        var frank = U("frank", "何博文", dev, soft4, Roles.Member);
        var testManager = U("testmanager", "唐立新", qa, qa1, Roles.Manager);
        var grace = U("grace", "许安然", qa, qa1, Roles.Member);
        var heidi = U("heidi", "沈雨桐", qa, qa2, Roles.Member);
        var designManager = U("designmanager", "苏晚晴", design, design1, Roles.Manager);
        var ivan = U("ivan", "顾星野", design, design2, Roles.Member);
        var hwManager = U("hwmanager", "梁志远", hardwareDept, hw1, Roles.Manager);
        var hwDev = U("hardware", "邓凯文", hardwareDept, hw1, Roles.Member);

        db.Users.AddRange(admin, manager, alice, bob, carol, david, erin, frank, testManager, grace, heidi, designManager, ivan, hwManager, hwDev);
        await db.SaveChangesAsync(ct);

        // N+1 直接领导 / N+2 间接领导：部门经理直属管理员，部门成员直属部门经理、间接领导为管理员
        manager.DirectLeaderId = admin.Id;
        foreach (var member in new[] { alice, bob, carol, david, erin, frank })
        {
            member.DirectLeaderId = manager.Id;
            member.IndirectLeaderId = admin.Id;
        }
        testManager.DirectLeaderId = admin.Id;
        foreach (var member in new[] { grace, heidi })
        {
            member.DirectLeaderId = testManager.Id;
            member.IndirectLeaderId = admin.Id;
        }
        designManager.DirectLeaderId = admin.Id;
        ivan.DirectLeaderId = designManager.Id;
        ivan.IndirectLeaderId = admin.Id;
        hwManager.DirectLeaderId = admin.Id;
        hwDev.DirectLeaderId = hwManager.Id;
        hwDev.IndirectLeaderId = admin.Id;
        await db.SaveChangesAsync(ct);

        var projects = new[]
        {
            new Project { CustomerName = "北辰汽车", ProjectCode = "BC-EPS", ProjectNumber = "PRJ-2026-001", SortOrder = 10, Active = true, CreatedAt = now },
            new Project { CustomerName = "远航新能源", ProjectCode = "YH-BMS", ProjectNumber = "PRJ-2026-002", SortOrder = 20, Active = true, CreatedAt = now },
            new Project { CustomerName = "星河智驾", ProjectCode = "XH-ADAS", ProjectNumber = "PRJ-2026-003", SortOrder = 30, Active = true, CreatedAt = now },
            new Project { CustomerName = "恒基电子", ProjectCode = "HJ-HW", ProjectNumber = "PRJ-2026-004", SortOrder = 40, Active = true, CreatedAt = now },
        };
        db.Projects.AddRange(projects);
        await db.SaveChangesAsync(ct);

        // 演示用负荷分组：按科室 / 项目组任意命名
        var loadGroupSoft1 = new LoadGroup
        {
            Name = "软件一科", Description = "软件一科全员日常负荷观察", CreatedById = admin.Id, CreatedAt = now, UpdatedAt = now,
        };
        var loadGroupHardware = new LoadGroup
        {
            Name = "电子硬件项目组", Description = "硬件样机与迭代项目小组", CreatedById = admin.Id, CreatedAt = now, UpdatedAt = now,
        };
        db.LoadGroups.AddRange(loadGroupSoft1, loadGroupHardware);
        await db.SaveChangesAsync(ct);
        db.LoadGroupMembers.AddRange(
            new LoadGroupMember { LoadGroupId = loadGroupSoft1.Id, UserId = admin.Id, AddedAt = now },
            new LoadGroupMember { LoadGroupId = loadGroupSoft1.Id, UserId = manager.Id, AddedAt = now },
            new LoadGroupMember { LoadGroupId = loadGroupSoft1.Id, UserId = alice.Id, AddedAt = now },
            new LoadGroupMember { LoadGroupId = loadGroupSoft1.Id, UserId = bob.Id, AddedAt = now },
            new LoadGroupMember { LoadGroupId = loadGroupHardware.Id, UserId = hwManager.Id, AddedAt = now },
            new LoadGroupMember { LoadGroupId = loadGroupHardware.Id, UserId = hwDev.Id, AddedAt = now });
        await db.SaveChangesAsync(ct);

        TaskItem T(string title, User assignee, string status, decimal estimated, int dueInDays,
            string? description = null, string? blockedReason = null, DateTime? blockedAt = null, DateTime? updatedAt = null)
        {
            var updated = updatedAt ?? (status == TaskStatuses.Done
                ? now.AddDays(-1)
                : status == TaskStatuses.Blocked && blockedAt.HasValue
                    ? blockedAt.Value
                    : now.AddHours(-2));
            return new TaskItem
            {
                Title = title,
                Description = description,
                AssigneeId = assignee.Id,
                DepartmentId = assignee.DepartmentId,
                SectionId = assignee.SectionId,
                Status = status,
                EstimatedHours = estimated,
                ActualHours = 0m,
                DueDate = today.AddDays(dueInDays),
                BlockedReason = blockedReason,
                BlockedAt = blockedAt,
                CreatedById = assignee.Id,
                CreatedAt = now.AddDays(-6),
                UpdatedAt = updated,
            };
        }

        var a1 = T("敏捷看板个人视图联调", alice, TaskStatuses.InProgress, 12m, 2,
            "完成看板聚合接口与前端拖拽联调，重点验证阻塞高亮、今日与本周计划/实际工时口径。", updatedAt: now.AddHours(-1));
        var a2 = T("工时日志聚合查询优化", alice, TaskStatuses.Blocked, 8m, 1,
            "复核 work_logs 聚合查询执行计划，收敛慢查询。",
            "等待 DBA 确认索引变更窗口，临时卡在 EXPLAIN 验证", now.AddHours(-26));
        var a3 = T("任务状态流转历史补全", alice, TaskStatuses.Todo, 6m, 4,
            "补齐任务创建与状态流转的时间线展示。");
        var a4 = T("登录态改造与令牌验证", alice, TaskStatuses.Done, 10m, -1,
            "替换临时登录态为无状态 JWT，补齐 401 处理。", updatedAt: now.AddDays(-1));
        var a5 = T("任务列表筛选与分页", alice, TaskStatuses.InProgress, 10m, 5,
            "为任务列表增加部门、科室、负责人、状态与关键字筛选。", updatedAt: now.AddHours(-3));

        var b1 = T("敏捷看板人员概览接口", bob, TaskStatuses.InProgress, 8m, 2, "提供按部门、科室筛选的人员概览读取接口。");
        var b2 = T("移动端适配评估", bob, TaskStatuses.Blocked, 4m, 1, "评估移动端适配工作量与优先级。",
            "等待产品确认移动端适配范围", now.AddHours(-10));
        var b3 = T("补充 API 集成测试", bob, TaskStatuses.Todo, 6m, 3, "覆盖任务 CRUD、状态流转与工时填报主链路。");

        var c1 = T("工时汇总报表页面", carol, TaskStatuses.InProgress, 16m, 4, "实现日/周/月实际工时汇总与人员分布。");
        var c2 = T("周报导出模板梳理", carol, TaskStatuses.Todo, 4m, 3, "明确周报字段与导出格式。");
        var c3 = T("修复分页边界问题", carol, TaskStatuses.Done, 4m, -1, "修复 pageSize 上限与页码边界问题。", updatedAt: now.AddDays(-1));

        var d1 = T("Redis 看板缓存适配层", david, TaskStatuses.InProgress, 10m, 3, "实现可选 Redis 读缓存并在写路径失效。");
        var d2 = T("生产环境 IIS 部署脚本验证", david, TaskStatuses.Blocked, 6m, 1, "验证 Windows Server + IIS 发布与反向代理配置。",
            "等待运维开放测试服务器 443 端口", now.AddHours(-52));

        var e1 = T("编写接口冒烟测试脚本", erin, TaskStatuses.Todo, 6m, 2, "为登录、任务、工时、汇总接口准备冒烟脚本。");
        var e2 = T("数据库索引巡检", erin, TaskStatuses.InProgress, 5m, 1, "核对 work_logs 与 tasks 的关键索引是否生效。");

        var f1 = T("任务状态机单元测试补全", frank, TaskStatuses.InProgress, 8m, 2, "覆盖所有合法与非法状态流转。");

        var g1 = T("敏捷看板回归测试", grace, TaskStatuses.InProgress, 14m, 3, "执行看板读取、拖拽流转与阻塞高亮回归。");
        var g2 = T("性能基线数据采集", grace, TaskStatuses.Blocked, 8m, 2, "采集 120 人与 2000 人规模的看板读取基线。",
            "测试环境数据库版本与生产不一致", now.AddHours(-30));
        var g3 = T("编写 120 人并发演练脚本", grace, TaskStatuses.Todo, 6m, 5, "准备站会高峰并发的轻量演练脚本。");

        var h1 = T("工时日志边界用例验证", heidi, TaskStatuses.InProgress, 8m, 1, "验证 0.25 步长、单日 24 小时上限与未来日期限制。");
        var h2 = T("输出第一轮验收报告", heidi, TaskStatuses.Todo, 5m, 4, "整理第一轮验收结果与遗留问题。");

        var t1 = T("测试计划评审", testManager, TaskStatuses.InProgress, 6m, 1, "评审第一轮验收测试范围与排期。");
        var t2 = T("下周测试资源排期", testManager, TaskStatuses.Todo, 4m, 4, "协调测试验证部下周资源。");

        var i1 = T("看板视觉规范走查", ivan, TaskStatuses.InProgress, 8m, 2, "走查看板颜色、字阶与阻塞提示的可用性。");
        var i2 = T("站会大屏信息层级优化", ivan, TaskStatuses.Todo, 6m, 5, "优化早会投屏时的信息可读性。");

        var dm1 = T("站会流程与角色访谈", designManager, TaskStatuses.Todo, 4m, 2, "访谈部门经理与工程师，抽象早会流程。");
        var dm2 = T("设计评审意见汇总", designManager, TaskStatuses.InProgress, 5m, 1, "整理第一轮设计评审意见。");

        var m1 = T("迭代一验收范围确认", manager, TaskStatuses.InProgress, 8m, 2, "确认第一轮核心链路的验收标准与演示脚本。");
        var m2 = T("下周迭代排期", manager, TaskStatuses.Todo, 4m, 3, "规划任务看板与工时汇总的下一轮范围。");

        var ad1 = T("研发中心账号体系规划", admin, TaskStatuses.InProgress, 8m, 4, "梳理各部门管理员与初始账号导入流程。");
        var ad2 = T("部门与科室数据隔离方案评审", admin, TaskStatuses.Todo, 6m, 5, "评审 department_id / section_id 隔离与跨部门查看边界。");

        var hwT1 = T("电子硬件样机电源模块调试", hwDev, TaskStatuses.InProgress, 12m, 3,
            "完成样机电源模块上电测试、纹波测量与热稳定性记录。", updatedAt: now.AddHours(-1));
        var hwT2 = T("原理图评审意见闭环", hwDev, TaskStatuses.Blocked, 6m, 1,
            "逐条关闭原理图评审意见并更新版本。", "等待供应商确认 MOS 管替代料交期", now.AddHours(-18));
        var hwT3 = T("BOM 成本核算复核", hwDev, TaskStatuses.Todo, 4m, 4, "复核第二轮样机 BOM 成本与替代料报价。");
        var hwT4 = T("硬件迭代评审排期", hwManager, TaskStatuses.InProgress, 6m, 2, "对齐硬件迭代评审时间与评审人。");
        var hwT5 = T("示波器采购需求确认", hwManager, TaskStatuses.Todo, 3m, 5, "确认高带宽示波器采购规格与数量。");

        var allTasks = new List<TaskItem>
        {
            a1, a2, a3, a4, a5, b1, b2, b3, c1, c2, c3, d1, d2, e1, e2, f1,
            g1, g2, g3, h1, h2, t1, t2, i1, i2, dm1, dm2, m1, m2, ad1, ad2,
            hwT1, hwT2, hwT3, hwT4, hwT5,
        };
        for (var i = 0; i < allTasks.Count; i++)
        {
            var task = allTasks[i];
            task.ProjectId = task.DepartmentId == hardwareDept.Id ? projects[3].Id : projects[i % 3].Id;
        }
        db.Tasks.AddRange(allTasks);
        await db.SaveChangesAsync(ct);

        a5.ParentTaskId = a1.Id;
        await db.SaveChangesAsync(ct);

        var histories = new List<TaskStatusHistory>();
        foreach (var task in allTasks)
        {
            histories.Add(new TaskStatusHistory
            {
                TaskId = task.Id,
                DepartmentId = task.DepartmentId,
                SectionId = task.SectionId,
                FromStatus = null,
                ToStatus = TaskStatuses.Todo,
                ChangedAt = task.CreatedAt,
                ChangedById = task.AssigneeId,
                Note = "创建任务",
            });

            if (task.Status is TaskStatuses.InProgress or TaskStatuses.Blocked or TaskStatuses.Done)
            {
                var startedAt = task.Status == TaskStatuses.Done
                    ? task.UpdatedAt.AddHours(-3)
                    : task.Status == TaskStatuses.Blocked && task.BlockedAt.HasValue
                        ? task.BlockedAt.Value.AddHours(-2)
                        : task.UpdatedAt;
                histories.Add(new TaskStatusHistory
                {
                    TaskId = task.Id,
                    DepartmentId = task.DepartmentId,
                    SectionId = task.SectionId,
                    FromStatus = TaskStatuses.Todo,
                    ToStatus = TaskStatuses.InProgress,
                    ChangedAt = startedAt,
                    ChangedById = task.AssigneeId,
                    Note = "开始处理",
                });
            }

            if (task.Status == TaskStatuses.Blocked && task.BlockedAt.HasValue)
            {
                histories.Add(new TaskStatusHistory
                {
                    TaskId = task.Id,
                    DepartmentId = task.DepartmentId,
                    SectionId = task.SectionId,
                    FromStatus = TaskStatuses.InProgress,
                    ToStatus = TaskStatuses.Blocked,
                    ChangedAt = task.BlockedAt.Value,
                    ChangedById = task.AssigneeId,
                    Note = task.BlockedReason,
                });
            }

            if (task.Status == TaskStatuses.Done)
            {
                histories.Add(new TaskStatusHistory
                {
                    TaskId = task.Id,
                    DepartmentId = task.DepartmentId,
                    SectionId = task.SectionId,
                    FromStatus = TaskStatuses.InProgress,
                    ToStatus = TaskStatuses.Done,
                    ChangedAt = task.UpdatedAt,
                    ChangedById = task.AssigneeId,
                    Note = "完成并通过自测",
                });
            }
        }
        db.TaskStatusHistories.AddRange(histories);

        var workLogs = new List<WorkLog>();
        void Log(TaskItem task, int daysAgo, decimal hours, string note)
        {
            var logDate = today.AddDays(-daysAgo);
            var created = daysAgo == 0 ? now.AddMinutes(-25) : clock.ToUtc(logDate, new TimeOnly(18, 0));
            workLogs.Add(new WorkLog
            {
                UserId = task.AssigneeId,
                TaskId = task.Id,
                DepartmentId = task.DepartmentId,
                SectionId = task.SectionId,
                LogDate = logDate,
                Hours = hours,
                Note = note,
                CreatedAt = created,
                UpdatedAt = created,
            });
        }

        Log(a1, 0, 2.5m, "联调看板接口与卡片拖拽");
        Log(a1, 1, 3m, "完成看板数据结构定义");
        Log(a2, 1, 3m, "排查慢查询执行计划");
        Log(a4, 2, 4m, "实现 JWT 登录接口");
        Log(a4, 1, 6m, "完成令牌校验与登录页联调");
        Log(a5, 0, 1.5m, "实现筛选参数与分页查询");

        Log(b1, 0, 2m, "实现概览聚合读取");
        Log(b2, 1, 1m, "初步调研与范围确认");

        Log(c1, 0, 3m, "搭建汇总页面与图表结构");
        Log(c1, 1, 4m, "接入汇总接口与人员分布表");
        Log(c3, 1, 4m, "修复分页边界并补充单测");

        Log(d1, 0, 4m, "实现 Redis 读缓存适配层");
        Log(d2, 2, 2m, "编写 IIS 发布脚本初稿");

        Log(e2, 0, 1.5m, "核对 work_logs 组合索引");

        Log(f1, 0, 2m, "补充状态流转单元测试");

        Log(g1, 0, 3m, "执行看板与流转回归");
        Log(g1, 1, 4m, "完成概览与人员切换用例");
        Log(g2, 2, 2m, "采集看板读取基线数据");

        Log(h1, 0, 2m, "验证工时日志边界用例");

        Log(t1, 0, 1.5m, "组织测试计划评审");

        Log(i1, 0, 2m, "走查看板信息层级与配色");

        Log(dm2, 0, 1m, "整理设计评审意见");

        Log(m1, 0, 2m, "梳理迭代一验收范围");

        Log(ad1, 0, 1m, "梳理账号导入流程");

        Log(hwT1, 0, 3m, "调试电源模块纹波");
        Log(hwT1, 1, 2m, "完成电源模块初版焊接与上电");
        Log(hwT2, 2, 2m, "整理原理图评审意见");
        Log(hwT4, 0, 1.5m, "对齐硬件迭代评审时间");

        db.WorkLogs.AddRange(workLogs);
        await db.SaveChangesAsync(ct); // work_logs 触发器自动回写 tasks.actual_hours

        // 演示会议纪要及待办（覆盖部门 / 科室 / 项目组会议，待办进度挂在成员及其直接 / 间接领导看板）
        var meeting1 = new MeetingMinute
        {
            Title = "软件开发部周例会",
            MeetingType = MeetingTypes.Department,
            DepartmentId = dev.Id,
            SectionId = soft1.Id,
            MeetingDate = today.AddDays(-1),
            Location = "3F 大会议室",
            Host = "林知远",
            Attendees = "林知远、周明哲、陈思远、赵一鸣、孙若溪",
            Content = "同步本周研发进展：敏捷看板个人视图与任务管理联调完成；会议纪要与待办看板进入试运行。",
            Decisions = "本周重点保障系统报表导出与会议待办闭环；待办统一在敏捷看板独立看板跟踪至关闭。",
            CreatedById = admin.Id,
            CreatedAt = now.AddDays(-1),
            UpdatedAt = now.AddDays(-1),
        };
        MeetingTodo Todo(MeetingMinute meeting, string title, string? description, User assignee, int? dueInDays, string status, string? progress, DateTime createdAt)
        {
            var todo = new MeetingTodo
            {
                Meeting = meeting,
                DepartmentId = meeting.DepartmentId,
                SectionId = meeting.SectionId,
                Title = title,
                Description = description,
                AssigneeId = assignee.Id,
                DueDate = dueInDays.HasValue ? today.AddDays(dueInDays.Value) : null,
                Status = status,
                ProgressNote = progress,
                CreatedAt = createdAt,
                UpdatedAt = createdAt,
            };
            todo.Logs.Add(new MeetingTodoLog
            {
                DepartmentId = meeting.DepartmentId,
                FromStatus = null,
                ToStatus = MeetingTodoStatuses.Open,
                Note = "会议纪要创建待办",
                CreatedById = meeting.CreatedById,
                CreatedAt = createdAt,
            });
            if (status != MeetingTodoStatuses.Open)
            {
                todo.Logs.Add(new MeetingTodoLog
                {
                    DepartmentId = meeting.DepartmentId,
                    FromStatus = MeetingTodoStatuses.Open,
                    ToStatus = status,
                    Note = progress,
                    CreatedById = assignee.Id,
                    CreatedAt = createdAt.AddHours(2),
                });
            }
            if (status == MeetingTodoStatuses.Closed)
            {
                todo.ClosedAt = createdAt.AddHours(3);
                todo.UpdatedAt = createdAt.AddHours(3);
            }
            meeting.Todos.Add(todo);
            return todo;
        }
        Todo(meeting1, "整理迭代验收演示脚本", "覆盖登录、敏捷看板、任务管理、会议纪要与系统报表", alice, 2, MeetingTodoStatuses.InProgress,
            "已梳理主流程用例，补充系统报表导出验证", now.AddHours(-20));
        Todo(meeting1, "补充 API 集成测试用例", "补齐会议待办与批量修改接口的集成测试", bob, 1, MeetingTodoStatuses.Open, null, now.AddDays(-1));
        Todo(meeting1, "确认下周迭代排期", null, manager, 3, MeetingTodoStatuses.Open, null, now.AddDays(-1));

        var meeting2 = new MeetingMinute
        {
            Title = "BC-EPS 项目组短会",
            MeetingType = MeetingTypes.Project,
            DepartmentId = dev.Id,
            SectionId = soft2.Id,
            ProjectId = projects[0].Id,
            MeetingDate = today.AddDays(-2),
            Location = "项目作战室",
            Host = "周明哲",
            Attendees = "周明哲、陈思远、孙若溪、吴嘉树",
            Content = "过 BC-EPS 项目接口联调与验收准备进展，识别阻塞事项。",
            Decisions = "接口联调清单按模块拆分到人；验收问题需在周五前闭环。",
            CreatedById = manager.Id,
            CreatedAt = now.AddDays(-2),
            UpdatedAt = now.AddDays(-2),
        };
        Todo(meeting2, "更新 BC-EPS 接口联调清单", "按模块补齐联调状态与责任人", carol, 2, MeetingTodoStatuses.InProgress,
            "已更新软件模块清单，等待硬件侧确认", now.AddHours(-18));
        Todo(meeting2, "更新 BC-EPS 接口联调清单", null, david, 2, MeetingTodoStatuses.Open, null, now.AddDays(-2));
        Todo(meeting2, "完成看板拖动回归记录", "补充个人看板拖拽回归结果", alice, -1, MeetingTodoStatuses.Open, null, now.AddDays(-2));

        var meeting3 = new MeetingMinute
        {
            Title = "电子硬件项目组评审会",
            MeetingType = MeetingTypes.Project,
            DepartmentId = hardwareDept.Id,
            SectionId = hw1.Id,
            ProjectId = projects[3].Id,
            MeetingDate = today.AddDays(-3),
            Location = "硬件实验室",
            Host = "梁志远",
            Attendees = "梁志远、邓凯文",
            Content = "评审样机电源模块与原理图修改意见，确认替代料与测试设备需求。",
            Decisions = "替代料交期由采购确认；本周内输出电源模块测试报告。",
            CreatedById = hwManager.Id,
            CreatedAt = now.AddDays(-3),
            UpdatedAt = now.AddDays(-3),
        };
        Todo(meeting3, "确认 MOS 管替代料交期", null, hwDev, 1, MeetingTodoStatuses.InProgress,
            "已向供应商询价，等待交期回复", now.AddHours(-15));
        Todo(meeting3, "整理电源模块测试报告", null, hwDev, 5, MeetingTodoStatuses.Open, null, now.AddDays(-3));
        Todo(meeting3, "确认示波器采购规格", "高带宽示波器规格与数量", hwManager, 2, MeetingTodoStatuses.Closed,
            "规格已确认并提交采购单，待办关闭", now.AddDays(-3));

        var meeting4 = new MeetingMinute
        {
            Title = "设计评审复盘",
            MeetingType = MeetingTypes.Section,
            DepartmentId = design.Id,
            SectionId = design1.Id,
            MeetingDate = today.AddDays(-4),
            Location = "设计工作室",
            Host = "苏晚晴",
            Attendees = "苏晚晴、顾星野",
            Content = "复盘首轮设计评审意见，梳理交互细节待办。",
            Decisions = "设计评审意见统一归档，交互细节在下次评审前关闭。",
            CreatedById = designManager.Id,
            CreatedAt = now.AddDays(-4),
            UpdatedAt = now.AddDays(-4),
        };
        Todo(meeting4, "整理设计评审意见归档", null, ivan, 3, MeetingTodoStatuses.Open, null, now.AddDays(-4));

        db.MeetingMinutes.AddRange(meeting1, meeting2, meeting3, meeting4);
        await db.SaveChangesAsync(ct);

        if (!await db.SystemSettings.AnyAsync(ct))
        {
            db.SystemSettings.AddRange(
                new SystemSetting { SettingKey = SystemSettingService.ContactDeveloperKey, Value = SystemSettingService.DefaultDeveloperName, UpdatedAt = now },
                new SystemSetting { SettingKey = SystemSettingService.ContactEmailKey, Value = SystemSettingService.DefaultEmail, UpdatedAt = now });
            await db.SaveChangesAsync(ct);
        }

        db.ChangeTracker.Clear();
        var board = services.GetRequiredService<BoardService>();
        await board.RefreshAllActiveAsync(ct);

        logger.LogInformation("演示数据初始化完成：{Departments} 个部门，{Sections} 个科室，{Projects} 个项目，{Users} 名成员，{Tasks} 个任务，{Logs} 条工时，{Meetings} 条会议纪要。",
            departments.Count, sections.Length, projects.Length, 15, allTasks.Count, workLogs.Count, 4);
    }
}
