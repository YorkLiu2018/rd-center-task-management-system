# 研发中心北辰管理系统 · 开发环节与细节地图（DEVELOPMENT MAP）

> 本文件是系统“维护入口”：记录每一层在哪里、数据如何流动、哪些口径不能改错、验证命令与常见变更步骤。按模块定位代码后，修改前先读对应“不变量”与“Playbook”。
>
> 当前版本 **v1.8.0**（仓库根目录 `VERSION` 单一来源，前端构建注入并展示在「联系我们 → 关于本系统」，后端 `/api/system/contact` 与 Windows 安装包 / GitHub Release 同步）。第十三轮增量见文末 §23：工作台「系统报表」下方新增「经验教训」板块（全员上传 / 下载问题复盘报告与知识分享材料、内容分类 / 一级模块领域 → 二级分类联动 / 常用标签与个性标签、富文本材料描述与评论、上传人 / 审核人、附件复用附件体系、高级查询、材料列表 / 报表视图）与「系统配置 → 经验教训配置」（四类选项维护与引用保护）。第十二轮增量见 §22（可配置角色、全屏编辑与富文本格式增强、意见反馈）。第十一轮增量见 §21（内置 MySQL 8.0 运行时一键部署与安装卡死修复），第十轮见 §20。

> 第二轮增量已合并进本图：系统更名「研发中心北辰管理系统」、科室与系统配置、管理员修改/复位密码、敏捷看板个人趋势与粘性标题、任务高级/模糊查询、工时模糊查询、系统报表与 Excel/PDF 导出、联系我们、三套皮肤与中英文切换。

> 第四轮增量：①任务管理之外的高级查询补全（工时日志 / 工时汇总 / 负荷管理 / 系统报表 / 成员管理 / 会议纪要 / 敏捷看板人员列表）；②敏捷看板新增独立「会议纪要与待办」看板（本人待办可维护至关闭，N+1 / N+2 领导可见下属待办进展与相关会议纪要）；③成员管理 / 系统配置批量操作（勾选、全选筛选结果、反选、清空后批量修改），成员新增 N+1 直接领导 / N+2 间接领导；④工作台新增「会议纪要」模块（部门 / 科室 / 项目组 / 其它类型、待办可挂给成员或团队成员、按日 / 月 / 季 / 年 / 任意时段查询、导出 Excel / Word）；⑤Windows 安装向导安装包（Inno Setup，自包含 .NET 运行时，自动建库建账号、写生产配置、注册 Windows 服务、防火墙规则）。

## 0. 先读哪里

| 你要做什么 | 先看 | 再验证 |
| --- | --- | --- |
| 调整计划工时 / 看板口径 | §7.1、§7.2、`WorkloadCalculator.cs`、`BoardSnapshotBuilder.cs` | `WorkloadCalculatorTests`、`BoardTests` |
| 改状态机 / 任务规则 | §6.1、§6.2、`TaskService.cs`、`TaskStatuses`（服务端状态机） | `TaskStatusesTests`、`TaskFlowTests`、`taskFlow.test.ts` |
| 加工时日志规则 | §6.3、`WorkLogService.cs`、触发器迁移 | `WorkLogAndSchemaTests`、`SummaryTests` |
| 加接口 / 改权限 | §6.4、§8.3、`ServiceSupport.cs` | `AuthAndUsersTests`、对应集成测试 |
| 改趋势 / 报表口径或导出 | §7.5、§7.6、`PersonTrendService.cs`、`ReportService.cs`、`ReportExportService.cs` | `TrendAndReportTests` |
| 加页面 / 改样式 / 翻译 | §9、`pages/`、`styles/round4.css` / `round6.css` / `round9.css`、`i18n/en.ts` | `npm test`、`npm run typecheck`、`node e2e/round6.mjs`（独立演示库） |
| 改富文本 / 附件 / 版本 | §6.13、§16、`RichTextSanitizer.cs`、`AttachmentService.cs`、`lib/richText.ts`、`VERSION` | `RichTextAttachmentTests`、`richText.test.ts`、`node e2e/round6.mjs` |
| 改部门 / 科室 / 联系信息配置 | §5.2、`ConfigService.cs`、`SystemSettingService.cs`、`SystemConfigPage.tsx` | `ConfigAndContactTests` |
| 部署到 Windows Server / IIS / 局域网电脑 | `docs/DEPLOYMENT.md`、`deploy/README-LAN-DEPLOY.txt`、`deploy/scripts/deploy-portable.ps1`、`deploy/scripts/server-control.ps1` | Production 单站点冒烟 §10.4、§20 局域网部署验证 |

## 1. 系统全景

- 面向研发中心（软件开发部 120 人先行，目标 2000 人）的 B/S 任务与工时系统。
- 后端：ASP.NET Core 8 Web API + EF Core 8 + MySQL 8（唯一持久化数据库）+ JWT Bearer + BackgroundService。
- 前端：React 19 + TypeScript + Vite 7 + TanStack Query 5 + React Router 7 + @dnd-kit；纯 CSS 设计系统；3 套皮肤、中英文界面。
- 组织：部门（`departments`）→ 科室（`sections`）→ 成员（`users`）；所有业务表带 `department_id` 并冗余 `section_id`。

### 核心数据流

1. **任务流转**：`PATCH /api/tasks/{id}/status` → `TaskStatuses` 状态机校验 → 更新 `tasks`（阻塞写入 `blocked_reason / blocked_at`）→ 追加 `task_status_history`（含 department_id / section_id）→ 刷新负责人当日看板快照并失效缓存。
2. **工时填报**：`POST/PUT/DELETE /api/work-logs` → 写 `work_logs`（`section_id` 取成员当前科室）→ **MySQL 触发器**重算 `tasks.actual_hours = SUM(work_logs.hours)` → 刷新该成员当日快照。
3. **敏捷看板读取**：`GET /api/board/users/{id}` → 校验成员 → `IBoardReadCache` → 未命中读物化表 `board_snapshots` → 缓存返回；请求期不聚合 `tasks/work_logs`。
### 技术债 / 风险清单（按优先级）个人趋势 / 系统报表**：读 `tasks`（按 `due_date` 归集）与 `work_logs`（按 `log_date` 归集），使用 `PeriodBuckets` 生成周期桶；系统报表导出走 `ReportService.GetExportDataAsync` 取明细后由 `ReportExportService` 生成 Excel / PDF。
5. **改密 / 停用**：管理员 `POST /api/users/{id}/reset-password` 或 `PUT /api/users/{id}` 修改 `password_hash` 并 `token_version += 1`；JWT 校验中间件每次请求回查 `active` 与 `token_version`，旧令牌立即 401。

## 2. 架构底线与落点

| 底线 | 落点 |
| --- | --- |
| 仅 MySQL 持久化；应用层无状态（附件文件本体除外） | `AppDbContext`、`Program.cs`；无 Session；附件文件仅由 `AttachmentService` 以随机文件名写入可配置上传目录 `Attachments:UploadDirectory`，元数据存 `attachments` 表；报表在内存生成 |
| 全数据表 `department_id` | 实体与迁移；调部门/科室时 `UserService.UpdateAsync` 事务内同步历史表 |
| `work_logs` 工时唯一真相源 | DB 触发器维护 `tasks.actual_hours`；接口不接受 `actualHours` |
| 看板不实时全表聚合 | `board_snapshots` + `BoardSnapshotRefreshBackgroundService` + `IBoardReadCache` |
| 连接池纪律 | 连接串显式 `MaximumPoolSize=20`；实例数 × 20 < `max_connections` × 0.8 |
| 审计留痕 | `task_status_history` 记录每次流转（含初始“创建为待开始”）；改密/复位通过令牌版本失效 |
| 看板聚合逻辑不写进前端 | 前端只展示快照与周期桶；趋势图只做可视化 |

## 3. 仓库目录地图

```text
backend/
  RdCenter.sln
  src/RdCenter.Core/
    Domain/Entities.cs                 实体：Department, Section, User, TaskItem, WorkLog,
                                       TaskStatusHistory, BoardSnapshot, SystemSetting
    Data/AppDbContext.cs               表名/索引/外键/snake_case；DbSet
    Data/Migrations/                   含 20261215164326_AddSectionsConfigAndReports（科室/配置/回填）、
                                       20261216061718_AddProjectsAndLoadGroups（项目、分组、tasks.project_id）、
                                       AddMeetingsLeadersAndTodos（users 领导字段、会议纪要/待办/进展表）
    Contracts/                         DTO：AuthAndUsersDtos, TaskDtos, WorkLogDtos, BoardDtos,
                                       ConfigDtos, TrendAndReportDtos, SummaryDtos
    Services/
      AuthService.cs                   登录校验 + 部门/科室名
      DepartmentService.cs             公开部门、科室（仅启用）
      ConfigService.cs                 管理员维护部门/科室（增改/排序/启停/保护）
      ProjectService.cs                客户项目：管理员 CRUD（代号/编号唯一）+ 公开选项 + 任务关联校验
      LoadService.cs                   负荷管理：任意分组 CRUD / 批量成员 + 全员负荷对比与负荷看板数据
      LoadLevels.cs                    负荷阈值（<9h under、>10h warning、>13h danger）与排序权重
      MeetingService.cs                会议纪要 / 待办 CRUD、权限、进展记录、看板聚合、查询 / 报表聚合与导出数据
      MeetingExportService.cs          会议纪要与待办导出 Excel（3 表 + 说明）/ Word（.docx，OpenXML）
      SystemSettingService.cs          联系信息（默认刘昌元 / liuchangyuan@btl-auto.com）
      InitialHintService.cs            首次登录默认管理员提示（仅当管理员仍使用默认初始密码时返回）
      UserService.cs                   成员列表/搜索/创建/更新/密码修改与复位/科室校验/同步历史数据
      TaskService.cs                   任务 CRUD/状态流转/高级与模糊查询/报表聚合
      WorkLogService.cs                工时 CRUD/模糊查询
      BoardService.cs / BoardSnapshotBuilder.cs  看板读取与快照构建
      PersonTrendService.cs            个人趋势（day/week/month/year，≤3660 天）
      SummaryService.cs                工时汇总（日/周/月，≤366 天）
      ReportService.cs                 系统报表筛选/聚合/明细导出数据
      ReportExportService.cs           Excel（ClosedXML 7 表）与 PDF（MigraDoc A4 横向）
      ChineseFontResolver.cs           PDFsharp 中文字体解析（Deng/simhei/msyh/simsun）
      PeriodBuckets.cs                 周期桶（day/week/month/year）
      WorkloadCalculator.cs            看板计划工时均摊口径
      PasswordHasher.cs / ServiceSupport.cs 等；Domain/TaskStatuses.cs 为状态机
    Caching/                           IBoardReadCache（NoOp / Redis）
    Options/ Time/                     Jwt/Board/Cache/AppTime 选项；IClock（Asia/Shanghai）
  src/RdCenter.Api/
    Program.cs                         JWT + token_version 回查、全局授权、静态托管、JSON 错误
    Controllers/                       Auth, Users, Departments, Config, System, Tasks, WorkLogs,
                                       Board, Summaries, Reports, Health
    Auth/JwtTokenService.cs            claims: uid/uname/display_name/role/dept/tv
    Middleware/ExceptionHandlingMiddleware.cs
    BackgroundServices/BoardSnapshotRefreshBackgroundService.cs
    Startup/                           DatabaseInitializer, BootstrapAdminSeeder, DemoDataSeeder
    wwwroot/                           前端构建产物（发布前由 frontend/dist 复制）
  tests/RdCenter.Tests/
    Unit/                              PasswordHasherTests, TaskStatusesTests, WorkloadCalculatorTests
    Integration/                       TestInfrastructure + 集成测试类（见 §10.1）
frontend/
  src/api/                             client.ts（api / downloadFile / 错误本地化）、types.ts、endpoints.ts
  src/auth/AuthContext.tsx             token + /auth/me
  src/components/                      AppShell, BoardRoster, BoardKanban, WorkloadLedger,
                                       TaskDetailModal, TaskFormModal, WorkLogFormModal,
                                       BlockedReasonModal, StatusActions, UserPicker,
                                       TrendChart, PersonTrendPanel, PasswordResetModal,
                                       PreferencesControls, UserFormModal, HoursBarChart,
                                       LoadGroupMembersModal, MeetingFormModal, MeetingTodoBoard,
                                       MeetingTodoCreateModal, MeetingTodoEditModal,
                                       TaskAnalyticsPanel, MeetingAnalyticsPanel, ui.tsx 等
  src/pages/                           Login, Board, Meetings, Tasks, WorkLogs, Summary, Load, Reports, Team,
                                       SystemConfig, Guide, Contact, NotFound
  src/lib/                             date.ts（周期标签/默认范围含负荷范围）、project.ts（项目展示格式化）、
                                       meeting.ts（会议类型 / 待办状态标签）、taskFlow.ts、invalidation.ts、
                                       boardOptimistic.ts、hooks.ts、queryClient
  src/i18n/                            index.ts（translate/localizeError）、en.ts（1397 条英文映射）
  src/preferences/                     PreferencesContext（theme: pine/ocean/sunset；locale: zh/en）
  src/styles/                          tokens.css（三套皮肤变量）、base/layout/components/pages/new-features/round4/round6/round7/round8/round9
  e2e/smoke.mjs                        前三轮端到端冒烟
  e2e/round4.mjs                       第四轮端到端冒烟（会议纪要 / 待办看板 / 批量操作 / 高级查询 / Word 导出）
  e2e/round9.mjs                       第九轮端到端验收（任务管理 / 会议纪要报表视图与高级查询联动）
  mysql/                               构建后随包分发的内置 MySQL 8.0 运行时（installer-app/mysql 与 publish/mysql，构建产物不入库）
installer/
  RdCenterTaskManagement.iss           Inno Setup 安装向导脚本（中文界面、数据库部署方式：内置 MySQL / 已有 MySQL、服务/管理员配置页、服务前停旧进程）
  install-service.ps1                  安装后自动初始化内置 MySQL / 外部 MySQL、建库建账号、写 appsettings.Production.json、注册并启动 Windows 服务
  uninstall-service.ps1                卸载：停止并删除应用与内置 MySQL Windows 服务与防火墙规则（保留数据）
  ChineseSimplified.isl                安装向导简体中文语言文件
  README-INSTALL.txt                   安装 / 静默安装 / 运维说明（随包复制）
deploy/
  deploy.bat / start-server.bat / stop-server.bat / status-server.bat  局域网一键部署与启停脚本
  deploy-config.example.ini            部署配置模板（DB_MODE=embedded / external、MYSQL_PORT、LISTEN_HOST=0.0.0.0 / LISTEN_PORT / MySQL / ADMIN / DEPLOY_MODE）
  scripts/deploy-portable.ps1          一键部署核心（内置 MySQL 初始化/启动、建库授权、升级前备份、生产配置、服务/进程启动）
  scripts/server-control.ps1           启动 / 停止 / 状态（含内置 MySQL）与局域网访问地址输出
  README-LAN-DEPLOY.txt                局域网部署与运维说明（随自包含部署包复制到包根目录）
docs/                                  DEVELOPMENT_MAP.md、DEPLOYMENT.md、screenshots/
scripts/                               reset-demo-data.sql、verify.ps1、build-release.ps1、build-installer.ps1、prepare-mysql-runtime.ps1 等
```

## 4. 配置项清单

`appsettings.json` 默认值 + 生产环境变量（`__` 表示层级）：

| 配置键 | 默认 | 说明 |
| --- | --- | --- |
| `ConnectionStrings:Default` | 空（Development 有） | 含 `MaximumPoolSize=20`；生产用环境变量注入 |
| `Jwt:Secret` / `Issuer` / `Audience` / `ExpiresMinutes` | 空 / RdCenter.* / 480 | Secret ≥ 32 字节，启动强制校验 |
| `App:TimeZone` | `Asia/Shanghai` | 业务日期口径 |
| `Board:BackgroundRefreshEnabled/RefreshIntervalSeconds/CompletedLookbackDays` | true / 60 / 14 | 快照刷新与已完成列回看 |
| `Cache:Provider/ConnectionString/TtlSeconds/KeyPrefix` | None / 空 / 300 / `rdcenter:board:` | `Redis` 启用读缓存，故障降级 |
| `Database:AutoMigrate` | true | 启动执行 EF 迁移 |
| `Database:SeedDemoData` | false（Dev true） | 空库时写演示数据（4 部门 / 10 科室 / 15 人 / 36 任务 / 28 工时）；已有任何业务数据时跳过（默认联系信息两行不计入业务数据） |
| `Attachments:UploadDirectory` | 空（Windows 默认 `C:\ProgramData\RdCenterTaskManagement\uploads`；本地 `uploads\`） | 任务 / 会议 / 待办附件文件目录；升级与安装包沿用旧配置目录 |
| `Attachments:MaxFileSizeBytes` / `MaxPerEntity` | 20971520（20 MB）/ 20 | 单个附件大小上限与每个对象附件数量上限 |
| `BootstrapAdmin:*` | false | 生产空库一次性引导管理员（自动建启用科室「综合科」；`Password` 可选，未配置时默认 `Admin@123`，登录页会提示首次默认密码，改密后自动消失） |
| `Cors:AllowedOrigins` | [] | 同源部署留空 |

业务配置（可在界面修改，存 `system_settings`）：`contact.developer_name`（默认 `刘昌元`）、`contact.email`（默认 `liuchangyuan@btl-auto.com`）。部门和科室存表 `departments` / `sections`，在「系统配置」维护。

## 5. 数据模型与数据库细节

### 5.1 关系

```text
departments 1 ── n sections 1 ── n users
departments 1 ── n users
users 1 ── n tasks (assignee_id)
tasks 1 ── n work_logs（RESTRICT 删除）
tasks 1 ── n task_status_history（CASCADE 删除）
tasks.parent_task_id ── tasks.id（SET NULL，防环）
users 1 ── n board_snapshots (user_id + snapshot_date)
projects 1 ── n tasks (tasks.project_id, SET NULL)
load_groups 1 ── n load_group_members n ── 1 users
users 1 ── n users (direct_leader_id / indirect_leader_id, SET NULL；N+1 / N+2 领导)
meeting_minutes 1 ── n meeting_todos 1 ── n meeting_todo_logs；meeting_todos n ── 1 users(assignee)
attachments（多态归属 entity_type=task|meeting|meeting_todo + entity_id；department_id；uploaded_by_id → users）
system_settings（key-value）
```

### 5.2 表与关键索引

| 表 | 关键字段 | 索引 |
| --- | --- | --- |
| `departments` | `name, active, sort_order` | `ux_departments_name` |
| `sections` | `department_id, name, active, sort_order` | `ux_sections_department_id_name`、`ix_sections_department_id_active` |
| `projects` | `customer_name, project_code, project_number, active, sort_order, created_at` | `ux_projects_project_code`、`ux_projects_project_number`、`ix_projects_active_sort_order` |
| `load_groups` | `name, description, created_by_id, created_at, updated_at` | `ux_load_groups_name`、`ix_load_groups_created_by_id` |
| `load_group_members` | PK(`load_group_id, user_id`), `added_at` | `ix_load_group_members_user_id` |
| `meeting_minutes` | `title, meeting_type, department_id, section_id, project_id, meeting_date, location, attendees, content, decisions, created_by_id, created_at, updated_at` | `ix_meeting_minutes_meeting_date_type(meeting_date, meeting_type)`、`ix_meeting_minutes_department_id`、`ix_meeting_minutes_section_id`、`ix_meeting_minutes_project_id`、`ix_meeting_minutes_created_by_id` |
| `meeting_todos` | `meeting_id, department_id, section_id, title, description, assignee_id, due_date, status, progress_note, closed_at, created_at, updated_at` | `ix_meeting_todos_meeting_id`、`ix_meeting_todos_assignee_id_status(assignee_id, status)`、`ix_meeting_todos_due_date`、`ix_meeting_todos_department_id` |
| `meeting_todo_logs` | `meeting_todo_id, department_id, from_status, to_status, note, created_by_id, created_at` | `ix_meeting_todo_logs_todo_id_created_at(meeting_todo_id, created_at)`、`ix_meeting_todo_logs_department_id` |
| `users` | `username, name, department_id, section_id, role, active, password_hash, token_version` | `ux_users_username`、`ix_users_department_id_active`、`ix_users_section_id` |
| `tasks` | `title, description, assignee_id, department_id, section_id, project_id, status, estimated_hours, actual_hours, due_date, parent_task_id, blocked_reason, blocked_at, created_by_id, created_at, updated_at` | `ix_tasks_assignee_id_status`、`ix_tasks_assignee_id_due_date`、`ix_tasks_due_date`、`ix_tasks_department_id_status`、`ix_tasks_section_id`、`ix_tasks_project_id`、`ix_tasks_parent_task_id`、`ix_tasks_status_updated_at` |
| `work_logs` | `user_id, task_id, department_id, section_id, log_date, hours, note` | `ix_work_logs_user_id_log_date`、`ix_work_logs_department_id_log_date`、`ix_work_logs_section_id`、`ix_work_logs_task_id`、`ix_work_logs_log_date` |
| `task_status_history` | `task_id, department_id, section_id, from_status, to_status, changed_by_id, changed_at, note` | `ix_task_status_history_task_id_changed_at`、`department_id`、`section_id` |
| `board_snapshots` | PK(`user_id, snapshot_date`), `department_id, section_id, planned_hours, actual_hours, task_summary_json(json), generated_at` | `ix_board_snapshots_department_id_snapshot_date`、`section_id`、`snapshot_date` |
| `system_settings` | PK `setting_key`, `value, updated_at` | — |

约束要点：`sections.department_id`、`users.department_id`、`tasks.department_id/assignee_id`、`work_logs.department_id/user_id/task_id`、`task_status_history.changed_by_id`、`load_groups.created_by_id`、`meeting_minutes.department_id/created_by_id`、`meeting_todos.assignee_id/department_id`、`meeting_todo_logs.created_by_id` 为 RESTRICT；`users.direct_leader_id/indirect_leader_id`、`section_id`、`project_id`、`parent_task_id`、`meeting_minutes.section_id/project_id`、`meeting_todos.section_id` 为 SET NULL；`meeting_todos` 随会议纪要级联删除、`meeting_todo_logs` 随待办级联删除、`load_group_members` 随分组 / 用户级联删除；不提供历史表硬删除入口。注：`projects` 与 `load_groups` 是跨部门的全局业务配置/协作分组表，按需求不强制按单一部门归属，其余数据表均保留 `department_id`。

### 5.3 触发器（工时汇总不变量）

`work_logs` 上 3 个 MySQL 触发器（`AFTER INSERT / UPDATE / DELETE`）以 `SUM(work_logs.hours)` 重算对应任务 `tasks.actual_hours`（保留 2 位小数；无记录时为 0）。因此：不得在应用层直接写入 `tasks.actual_hours`，任务接口也不接受该字段。集成测试 `WorkLogAndSchemaTests` 校验触发器、索引与关键列存在。

### 5.4 迁移与种子

- 第二轮迁移：`20261215164326_AddSectionsConfigAndReports`：建 `sections`、`system_settings`；给 `departments` 加 `active/sort_order`；给 `users` 加 `section_id/token_version`；给 `tasks/work_logs/task_status_history/board_snapshots` 加 `section_id`；新增 `ix_tasks_assignee_id_due_date` 等索引；**回填 SQL**：为已有部门补建启用状态的「{部门名}综合科」、回填各表 `section_id`、写入默认联系信息（`ON DUPLICATE KEY UPDATE` 不覆盖已有配置）。
- 新库/升级：`backend` 下 `dotnet ef migrations add <Name> --project src/RdCenter.Core --startup-project src/RdCenter.Api`、`dotnet ef database update`（本机工具 `D:\TOOLS\dotnet-tools\dotnet-ef.exe`）。
- 第三轮迁移：`20261216061718_AddProjectsAndLoadGroups`：建 `projects`、`load_groups`、`load_group_members`；`tasks` 增可空 `project_id` 与外键（SET NULL）和索引；历史任务 `project_id` 为空，由管理员配置项目后在任务编辑中选择关联；无破坏性回填。
- 第四轮迁移：`AddMeetingsLeadersAndTodos`：`users` 增可空 `direct_leader_id` / `indirect_leader_id`（自引用 SET NULL 外键与非唯一索引）；新建 `meeting_minutes`、`meeting_todos`、`meeting_todo_logs`（均带 `department_id`）。历史成员领导为空、历史会议为空，由管理员后续配置。
- 重置本地演示数据：执行 `scripts/reset-demo-data.sql`（清空 `meeting_todo_logs, meeting_todos, meeting_minutes, task_status_history, work_logs, board_snapshots, tasks, load_group_members, load_groups, projects, users, sections, departments, system_settings`），重启 API（Development + `SeedDemoData=true` 且无用户）。
- 演示种子：4 部门、10 科室、4 客户项目（北辰汽车 BC-EPS PRJ-2026-001、远航新能源 YH-BMS PRJ-2026-002、星河智驾 XH-ADAS PRJ-2026-003、恒基电子 HJ-HW PRJ-2026-004）、2 个负荷分组、15 成员（部门经理直属管理员，成员直属部门经理、间接领导为管理员；Grace/Heidi 直属唐立新，Ivan 直属苏晚晴，邓凯文直属梁志远）、36 任务、28 条工时、4 条会议纪要与 10 条会议待办（含待处理 / 处理中 / 已关闭与进展记录）、看板快照、联系信息；密码统一 `Demo@123`。

## 6. 状态机与业务规则

### 6.1 任务状态机

```text
todo ──▶ in_progress ──▶ done ──▶ in_progress
             │  ▲
             ▼  │
           blocked ──▶ todo
in_progress ──▶ todo
```

允许流转：`todo→in_progress`；`in_progress→blocked|done|todo`；`blocked→in_progress|todo`；`done→in_progress`。其余返回 400 `INVALID_STATUS_TRANSITION`，同状态 `SAME_STATUS`。进入 `blocked` 必须填原因（`BLOCKED_REASON_REQUIRED`，≤500 字），记录 `blocked_at`；离开 `blocked` 清除 `blocked_reason/blocked_at`，历史保留。

### 6.2 任务规则

- 创建：成员只能为自己创建；经理只能分配给本部门启用成员；管理员任意部门。截止日期不能早于今天（`DUE_DATE_IN_PAST`），标题 1–200，描述 ≤2000，计划工时 0.25–1000 且为 0.25 倍数。初始状态 `todo` 并写入“创建为「待开始」”历史。
- 部门 / 科室：由负责人决定并随任务保存；编辑时换负责人同步更新 `department_id/section_id`；历史记录使用当时的任务归属。
- 父任务：与负责人同部门；不能是自身/后代形成环；候选下拉优先最近 100 条未完成。
- 删除：按角色/归属可管理；已有工时记录不可删（`TASK_HAS_WORK_LOGS`）。
- 列表查询（`GET /api/tasks`）：`status` 与 `statuses` 合并校验（非法 `INVALID_STATUS`）；`keyword` 模糊匹配标题/描述/负责人姓名或账号/部门名/科室名；`assigneeKeyword` 仅负责人姓名/账号；`departmentKeyword` 仅部门名；`departmentId/sectionId/assigneeId` 精确；`dueFrom/dueTo` 校验 from≤to（`INVALID_DATE_RANGE`）；`overdue=true|false`。分页 `page/pageSize`，返回 `PagedResult<TaskDto>`（含 sectionName、parentTaskTitle、blockedDurationHours 等）。
- 报表视图（`GET /api/tasks/analytics`）：与列表共用 `ApplyFilters` 与同一套校验（不含 `page/pageSize`），返回筛选范围名称（部门 / 科室 / 负责人 / 项目 / 关键词 / 状态或多选状态 / 逾期 / 截止日期）、任务状态计数（`Total/Todo/InProgress/Blocked/Done/Overdue/Active`）、逾期拆分（`Overdue/OnTrack/Done`），以及按部门 / 负责人（含部门 / 科室）/ 项目（`key = p-{id}` 或 `none`，`none` 汇总未关联项目）状态计数。
- `canManageTask`：管理员全部；经理本部门；成员自己负责的。

### 6.3 工时日志规则

- 创建：**只能为自己负责的任务填报**（含管理员也需是任务负责人，否则 403「只能为自己负责的任务填报工时。」）；`section_id` 取当前用户科室。
- 日期不能晚于今天（`FUTURE_LOG_DATE`）；单条 0.25–24 且为 0.25 倍数；同一用户同一天合计 ≤24（`DAILY_HOURS_EXCEEDED`）；备注 ≤500。
- 编辑/删除：本人或管理员（经理不可改他人）；修改可改日期 / 工时 / 备注，不可改任务。
- 列表查询（`GET /api/work-logs`）：`userId, taskId, from, to, departmentId, sectionId, keyword`；keyword 模糊匹配任务标题 / 备注 / 成员姓名或账号 / 部门名 / 科室名；`from>to` → `INVALID_DATE_RANGE`；返回含 `departmentName/sectionId/sectionName`。
- 每条写入后触发器自动重算 `tasks.actual_hours`；服务层刷新快照与缓存。

### 6.4 角色与权限矩阵（最小角色模型）

| 能力 | 管理员 | 部门经理 | 成员 |
| --- | --- | --- | --- |
| 查看敏捷看板、个人趋势、汇总、报表与导出 | ✓ | ✓ | ✓ |
| 查看「联系我们」 | ✓ | ✓ | ✓ |
| 查看成员列表 / 成员搜索 `status=active` | ✓ | ✓ | ✓ |
| 查看停用成员 / `users/search` 的 `status=inactive` 或 `all` | ✓ | ✗ 403 | ✗ 403 |
| 新增 / 编辑成员、调部门 / 科室、改角色、启停 | ✓ | ✗ 403 | ✗ 403 |
| 修改 / 复位任意成员密码（`POST /api/users/{id}/reset-password`） | ✓ | ✗ 403 | ✗ 403 |
| 任务创建 / 编辑 / 删除 / 改派 | 全部 | 本部门 | 仅自己负责（只能为自己创建） |
| 任务状态流转 | 全部 | 本部门 | 仅自己负责 |
| 工时创建 | 仅自己负责的任务 | 仅自己负责的任务 | 仅自己负责的任务 |
| 工时编辑 / 删除 | 任意 | 本人 | 本人 |
| 手动刷新看板快照 `POST /api/board/refresh` | 全量 | 本部门 | 仅自己 |
| 系统配置（部门/科室/联系信息） `/api/config/*` | ✓ | ✗ 403 | ✗ 403 |

- 权限判定由服务层回查数据库最新用户（`RequireActiveUserAsync`）完成，角色 / 部门 / 停用变更立即生效；JWT 仅用于身份与 `tv`。
- 账号保护：不能停用自己（`CANNOT_DEACTIVATE_SELF`）、至少保留一名启用管理员（`LAST_ADMIN`）、用户名创建后不可改、密码 8–72 位、不硬删除成员。
- 管理员改密 / 复位：`mode=set` 需 8–72 位 `newPassword`；`mode=reset` 生成 12 位含大小写字母数字随机临时密码（去易混字符），仅响应返回一次；均更新 `password_hash` 且 `token_version += 1`，旧 JWT 立即失效（测试 `AuthAndUsersTests.Admin_CanSetOrResetAnyPassword_AndPreviousTokensBecomeInvalid`）。`PUT /api/users/{id}` 携带非空 `password` 时同样递增令牌版本。
- 成员调部门 / 科室：`UserService.UpdateAsync` 校验科室必填、存在、属于部门且启用（`SECTION_REQUIRED/SECTION_NOT_FOUND/SECTION_DEPARTMENT_MISMATCH/SECTION_INACTIVE`），部门须启用（`DEPARTMENT_INACTIVE`），事务内同步 `tasks / task_status_history / work_logs / board_snapshots` 的 `department_id + section_id`，提交后刷新快照。

### 6.5 部门 / 科室配置规则（`ConfigService`）

- 部门 / 科室查询为管理员全量（含停用 + 统计 `sectionCount/activeUserCount`）；公开接口 `/api/departments`、`/api/sections?departmentId=` 仅返回启用项（科室还要求其部门启用），按 `sortOrder, id` 排序。
- 新增 / 更新：名称 1–64 去空格；同部门下科室名唯一、部门名唯一，冲突 409（`DEPARTMENT_EXISTS` / `SECTION_EXISTS`）；`sortOrder` 0–9999。
- 停用部门：若仍存在启用成员 → 409 `DEPARTMENT_HAS_ACTIVE_USERS`（停用或移动科室导致启用成员归属异常时 409 `SECTION_HAS_ACTIVE_USERS`）。
- 联系信息：`GET /api/system/contact` 允许匿名（登录页底部展示）；管理员 `GET/PUT /api/config/settings`；姓名 1–64、邮箱格式校验。

## 7. 工时与看板口径（最容易改错的地方）

### 7.1 计划工时公式（`WorkloadCalculator`）

- 对每个未完成任务：剩余 `remaining = max(estimated_hours - actual_hours, 0)`；逾期（`due_date < today`）全部计入今天；否则从今天到 `due_date` 的工作日（周一至周五）均摊（今日已含）；周末不计；已完成任务不计计划。
- 今日计划 = 各任务今天分摊之和；本周计划 = 本周（周一至周日）内每个工作日分别分摊求和；`today.actualHours` / `week.actualHours` 为该成员日志日期在今天 / 本周内的小时和。

### 7.2 实际工时与看板字段

- 实际工时只来自 `work_logs`；`tasks.actual_hours` 触发器维护。
- 看板快照 `task_summary_json` 包含：`user`（含部门 / 科室）、`date`、`generatedAt`、`today`、`week`、`counts`、`tasks`（在办 + 近 14 天已完成；阻塞任务带原因 / 开始时间 / 已阻塞时长）。
- 概览 `GET /api/board/overview` 读快照并左连接 `sections` 输出 `sectionId/sectionName`；阻塞任务列表 `blockedTasks` 取未解决阻塞。

### 7.3 快照刷新时机与读缓存

| 触发 | 代码 | 范围 |
| --- | --- | --- |
| 任务创建 / 编辑 / 流转 / 删除 | `TaskService` 调用刷新 | 相关负责人 / 本部门 |
| 工时新增 / 修改 / 删除 | `WorkLogService` 调用刷新 | 该成员 |
| 成员调部门 / 科室 | `UserService.UpdateAsync` 提交后 | 该成员 |
| 手动刷新 | `BoardController.Refresh` → `RefreshForScopeAsync` | 成员自己 / 经理本部门 / 管理员全部 |
| 后台任务 | `BoardSnapshotRefreshBackgroundService` 每 60s | 全量启用成员 |
| 读取缺失快照 | `BoardService.ReadOrCreateSnapshotAsync` / 概览补齐 | 仅缺失成员 |

缓存键包含日期与 userId；刷新 / 写入后删除键。Redis 故障自动降级读表（`RedisBoardReadCache`）。

### 7.4 工时汇总（`SummaryService`）

- `GET /api/summaries/work-hours?granularity=day|week|month&from&to&departmentId&userId`：只读 `work_logs` 按 `log_date` 分组；周从周一开始；范围 ≤366 天、from≤to、不能未来；返回 `totalHours/totalLogs/buckets/users`（按成员聚合实际工时）。

### 7.5 个人趋势（`PersonTrendService`）

- `GET /api/board/users/{userId}/trend?granularity=day|week|month|year&from&to`；用户必须存在且启用。
- 默认范围：day 近 30 天；week 近 12 周（周一至周日对齐）；month 近 12 个月；year 近 5 年。`from>to` → `INVALID_DATE_RANGE`；跨度 > 3660 天（10 年）→ `DATE_RANGE_TOO_LARGE`。
- 归集：任务按 `due_date`（仅该负责人任务；`completedTaskCount` 为 `status=done`）；工时按 `log_date`。桶由 `PeriodBuckets.Build` 生成（day 每日、week 周一~周日、month 自然月、year 自然年），空周期补 0。
- 返回 `userId,userName,granularity,from,to,buckets[],taskCount,completedTaskCount,plannedHours,actualHours`；`plannedHours` 为桶内任务 `estimated_hours` 之和（不是看板均摊计划）。

### 7.6 系统报表与导出（`ReportService` / `ReportExportService`）

- `GET /api/reports/overview?granularity=day|month|year|custom&from&to&departmentId&sectionId&userId&role`。`custom` 语义为自由日期按日分桶，响应 `granularity` 返回 `custom`。
- 默认范围：day/custom 30 天；month 12 个月；year 5 年。上限：day/custom ≤366 天；month/year ≤1825 天；`from>to`、非法粒度（`INVALID_GRANULARITY`）、非法角色（`INVALID_ROLE`）、不存在用户/部门/科室（`USER_NOT_FOUND/DEPARTMENT_NOT_FOUND/SECTION_NOT_FOUND`）。
- 筛选：先筛 users（不过滤 `active`，以涵盖历史数据）；role 为空或 `all` 不过滤；再分别聚合任务（按 `due_date`、assignee 的当前归属 / 角色）与工时（按 `log_date`、user 的当前归属 / 角色）。
- 响应：`granularity,from,to,generatedAt,summary{taskCount,completedTaskCount,plannedHours,actualHours,logCount,userCount},buckets[],departments[],sections[](仅含 sectionId 非空成员),users[](仅有任务或工时记录者，按实际工时降序、计划工时降序、姓名)`。
- 导出 `GET /api/reports/export?format=xlsx|pdf&lang=zh|en&...`：附件下载，文件名 `beichen-report-yyyyMMdd-HHmm.xlsx|.pdf`。
  - Excel（ClosedXML 0.105.1）：工作表：汇总 / 周期趋势 / 按部门 / 按科室 / 按成员 / 任务明细 / 工时明细（英文：Summary / Period Trend / By Department / By Section / By Member / Task Details / Work Log Details）。
  - PDF（PDFsharp-MigraDoc **6.2.4**，注意 6.5.x 会抛 license 异常）：A4 横向，标题 / 生成时间 / 筛选条件 / 汇总指标 / 周期 / 部门 / 科室 / 成员 / 任务明细 / 工时明细；字体由 `ChineseFontResolver` 从 `Fonts` 目录解析 `Deng.ttf/Dengb.ttf → simhei → msyh/msyhbd → simsun`，注册全局 `GlobalFontSettings.FontResolver`。
  - **任务明细** 按 due_date 在范围内、工时明细按 log_date 在范围内，均与筛选用户集合一致。

### 6.6 客户项目规则（`ProjectService`）

- 字段：`customer_name`（客户名称，1–100）、`project_code`（项目代号，1–64）、`project_number`（项目编号，1–64）以项目为单位整体配置；`project_code` 与 `project_number` 全局唯一（重复分别返回 409 `PROJECT_CODE_EXISTS` / `PROJECT_NUMBER_EXISTS`），`sort_order` 0–9999，可启停。
- 仅管理员可调用 `/api/config/projects*`（服务层同时校验 admin）；公开 `/api/projects?includeInactive=` 返回启用项目（`includeInactive=true` 用于历史筛选/编辑回显）。
- 任务 `tasks.project_id` 可空；创建 / 更新任务时若传入项目：不存在 → 400 `PROJECT_NOT_FOUND`；已停用且不是任务当前项目 → 400 `PROJECT_INACTIVE`（保留原停用项目可继续编辑）。任务部门 / 科室仍由负责人决定，与项目无耦合。
- 项目信息关联展示：任务列表 / 任务详情 / 任务表单 / 敏捷看板卡片 / 工时日志行与筛选 / 负荷管理项目筛选与人员筛选 / 系统报表筛选、按项目统计、任务明细、工时明细与 Excel/PDF 导出。

### 6.7 负荷管理规则（`LoadService` / `LoadLevels`）

- 分组：所有登录用户可查看分组与负荷数据；任何登录用户可创建分组；修改 / 删除分组与增删成员仅分组创建者或管理员（`AppException.Forbidden`）。分组名称 1–64 且全局唯一（409 `LOAD_GROUP_EXISTS`），说明 ≤255。
- 批量成员：`POST /api/load/groups/{id}/members {userIds}` 仅接受存在且启用的用户（否则 400 `USER_NOT_FOUND`），自动去重并忽略已在分组成员；`DELETE .../members/{userId}` 移除成员（不存在 404 `LOAD_GROUP_MEMBER_NOT_FOUND`）。
- 负荷范围：按日 / 按月 / 按季 / 任意时段最大 366 天；按年最大 1825 天；from > to → 400 `INVALID_DATE_RANGE`；非法粒度 `INVALID_GRANULARITY`；分组 / 部门 / 科室 / 项目不存在分别 400 `LOAD_GROUP_NOT_FOUND` / `DEPARTMENT_NOT_FOUND` / `SECTION_NOT_FOUND` / `PROJECT_NOT_FOUND`。默认范围：按日 14 天、按月 6 个月、按季 4 个季度、按年 3 年、任意时段 30 天。
- 统计口径：计划工时按 `WorkloadCalculator.DailyPlannedHours` 对区间内每个工作日逐日计算并归入周期桶（与敏捷看板一致，仅在办任务计入，周末为 0）；实际工时来自 `work_logs.log_date`；区间任务数按任务 `due_date` 归集，已完成数同理，在办任务数为当前未完成且项目范围内任务数。
- 颜色阈值（`LoadLevels.For`，适用于每日值；月 / 季 / 年 / 任意时段使用区间内日均工时 = 周期合计 / 周期工作日数，日均同样按工作日分母，无工作日按 1 处理）：`> 13` → `danger` 红、`> 10` → `warning` 橙、`< 9` → `under` 绿、其余 `normal`。每个单元格分别给出计划 / 实际的等级；行等级取 `max(计划日均, 实际日均)`。
- 排序（`sort`）：`load`（默认，按等级 danger > warning > normal > under，再按日均峰值、日均计划、日均实际、任务数降序）、`planned`、`actual`、`tasks`、`name`。
- 项目筛选：范围限定为有该项目任务的启用成员，且其任务 / 工时仅统计该项目（用于按项目组查看负荷）。

### 6.8 N+1 / N+2 领导与成员批量修改（`UserService`）

- 字段：`users.direct_leader_id`（N+1 直接领导）、`users.indirect_leader_id`（N+2 间接领导），可空；只能指向启用中的现有成员，且不能是本人（`LEADER_NOT_FOUND` / `LEADER_INACTIVE` / `LEADER_SELF`）；创建 / 编辑成员可同时设置。
- 成员列表 / 搜索返回 `DirectLeaderId/Name`、`IndirectLeaderId/Name`；`/api/users/search` 支持 `directLeaderId`、`indirectLeaderId` 过滤；`/api/users/search-ids`（管理员）返回当前筛选全部匹配 ID，供前端全选当前筛选结果与反选。
- 批量修改 `POST /api/users/batch-update`（管理员）：`SelectAll=true` 时按同搜索筛选条件选中（可跟踪实体），否则按 `Ids`；`changes` 只应用 `Set*` 为 true 的属性：部门 + 科室（同时设置，校验启用）、角色、启用状态、直接领导 / 间接领导（支持 `Clear*` 清空）；至少一项。停用当前登录管理员报 `CANNOT_DEACTIVATE_SELF`；批量改角色 / 停用导致无启用管理员报 409 `LAST_ADMIN`；领导不能是任一被修改成员本人（`LEADER_SELF`）。部门 / 科室变更同步历史任务、流转历史、工时、看板快照归属并刷新活跃成员看板；停用成员时递增 `token_version`。
- 领导关系用途：敏捷看板人员列表「仅看我的下属」；负荷管理与成员管理高级筛选；会议待办看板向直接 / 间接领导展示下属待办进展。

### 6.9 会议纪要与待办规则（`MeetingService` / `MeetingExportService`）

- 会议类型 `department | section | project | other`；`meeting_date` 必填；部门必填；科室（若填）必须属于该部门；项目（若填）必须存在；标题 1–200，内容 ≤ 8000，决议 ≤ 4000，参会人员 ≤ 1000。
- 权限：所有登录用户可查询与查看；只有会议创建者或管理员可编辑 / 删除会议、追加待办、删除待办（`403`）。待办负责人、会议创建者或管理员可维护待办内容、截止日期与状态（`open / in_progress / done / closed`）并记录进展；关闭后不允许编辑内容（400 `TODO_CLOSED`），仅创建者或管理员可重新打开（负责人自行重开 403）。改派负责人仅创建者或管理员。
- 待办状态流转：非关闭状态下可在 `open / in_progress / done / closed` 之间更新；关闭时写 `closed_at` 并清空 `progress_note` 不变；重新打开清空 `closed_at`；每次状态或进展变化追加 `meeting_todo_logs`（含 from/to/note/操作者）。`overdue` = 有截止日期且早于今天且未完成 / 未关闭。
- 批量指派：`POST /api/meetings/{id}/todos` 的 `assigneeIds` 可为多名启用成员，按人去重后为每人创建一条待办与初始日志；创建会议时可在 `todos[]` 中携带多条待办与多负责人。单次最多 100 条待办。
- 查询：`GET /api/meetings` 与 `/api/meetings/export` 支持 `granularity=day|month|quarter|year|custom` + `from/to`（范围 ≤ 3660 天）、`meetingType`、`departmentId`、`sectionId`、`projectId`、`assigneeId`（有该负责人待办的会议，且返回 / 导出时仅保留匹配待办）、`todoStatus`、`keyword`（标题 / 内容 / 决议 / 地点 / 参会人 / 项目名称代号编号 / 待办标题说明 / 负责人姓名账号）。分页 `page/pageSize`（1–100）。
- 报表视图：`GET /api/meetings/analytics` 复用上述时间范围与全部筛选（不含分页），返回期间与筛选名称、会议总数 / 类型数 / 覆盖部门 / 覆盖项目 / 关联待办数、待办各状态（`Total/Open/InProgress/Done/Closed/Overdue`）计数，以及按会议类型（配置名称 + 会议数 + 各状态待办数）/ 部门 / 待办负责人（指定负责人无数据时补零值行）的分布。
- 看板 `GET /api/meetings/todo-board/{userId}`：`ownTodos`（指派给该成员全部待办，优先未关闭 / 按截止日）、`directReportTodos`（`DirectLeaderId=userId` 的启用成员待办）、`indirectReportTodos`（`IndirectLeaderId=userId` 且不重复直属的启用成员待办）、`minutes`（该成员创建 / 作为负责人或其下属有待办的会议，或参会人员文本包含该成员姓名的会议，最近 50 条）；`canEdit/canClose/canReassign` 按当前查看者计算。
- 导出：Excel 四个工作表（会议纪要 / 待办事项 / 待办进展 / 导出说明），Word 为 .docx（标题、筛选期间、每场会议元数据、内容、决议、待办列表、最新进展、进展记录），支持 `lang=zh|en`；文件名 `beichen-meetings-yyyyMMdd-HHmm.xlsx|.docx`。

### 6.10 配置批量操作规则（`ConfigService` / `ProjectService`）

- 部门 / 科室 / 项目均提供 `POST /api/config/{departments|sections|projects}/batch-update`（管理员）：`ids` 去重非空，`changes` 至少一项；支持 `setActive + active` 与 `setSortOrder + sortOrder`（0–9999，越界 400）。
- 停用部门时若其下仍有启用成员返回 409 `DEPARTMENT_HAS_ACTIVE_USERS`；停用科室时若仍有启用成员返回 409 `SECTION_HAS_ACTIVE_USERS`；任一 ID 不存在返回 404。

### 6.11 高级查询补全

- 工时日志：`userKeyword`（成员姓名 / 账号模糊）、`departmentKeyword`（部门名称模糊）、`hoursMin/hoursMax`（0–24，min>max 返回 400 `INVALID_HOURS_RANGE`）。
- 工时汇总：`sectionId`、`projectId`、`userKeyword`、`departmentKeyword`。
- 负荷管理：`keyword`（姓名 / 账号 / 部门 / 科室模糊）、`directLeaderId`、`indirectLeaderId`（前端高级查询面板使用）。
- 系统报表：`assigneeKeyword`（成员姓名 / 账号模糊）、`departmentKeyword`（部门名称模糊），导出同样生效。
- 成员管理：直接领导 / 间接领导筛选与所属项目筛选。
- 敏捷看板人员列表：前端按科室、角色、是否有阻塞、是否我的直属 / 间接下属筛选（概览接口返回 `directLeaderId/indirectLeaderId`）。

### 7.8 会议纪要与待办导出

Excel 工作簿 4 个工作表：`会议纪要`（日期 / 标题 / 类型 / 部门 / 科室 / 项目 / 地点 / 参会人 / 创建人 / 内容 / 决议 / 待办总数 / 未关闭待办）、`待办事项`（会议日期 / 标题 / 待办 / 说明 / 负责人 / 部门 / 科室 / 直接领导 / 间接领导 / 截止日期 / 状态 / 最新进展 / 创建时间 / 关闭时间）、`待办进展`（会议日期 / 标题 / 待办 / 负责人 / 变更前状态 / 变更后状态 / 进展说明 / 更新人 / 更新时间）、`导出说明`（期间 / 筛选条件 / 会议数 / 待办数）。Word 报告以 A4 文档输出同样信息的可读排版，英文导出将类型 / 状态翻译为英文。

### 6.12 升级与数据保留规则（防丢数据）

- **根因约定**：升级只能执行 EF 增量迁移（新增表/列/索引/数据回填），不得删除或清空既有业务数据；`reset-demo-data.sql` 仅用于本地空库演示/自动化测试，并在脚本开头执行安全检查：存在非演示成员（演示账号及 `e2epwd` 之外）或非演示项目（演示项目代号及 `E2E-PRJ` 之外）时通过无效表名报错中止，不执行任何 TRUNCATE。
- **迁移前自动备份（`DatabaseBackup`）**：`DatabaseInitializer.MigrateAsync` 先检查 `GetPendingMigrations()`；若存在待执行迁移且数据库已有表结构（`information_schema.tables` 数量 > 0），自动查找 `mysqldump`（配置 `Database:MysqldumpPath` / 环境变量 `MYSQLDUMP_EXE` / 默认 MySQL 安装路径 / PATH），执行 `--single-transaction --no-tablespaces --triggers --set-gtid-purged=OFF --databases <db>` 生成 `<db>-before-migration-<N>m-<yyyyMMdd-HHmmss>.sql`；目录取 `Database:BackupDirectory`，默认 Windows 为 `C:\ProgramData\RdCenterTaskManagement\backups`；保留最近 `Database:BackupRetention`（默认 20）份。备份失败默认抛出异常中止启动（`Database:AllowMigrateWithoutBackup=true` 可显式放行）；空库 / 无迁移 / 无法读取迁移历史（新库）直接继续迁移。
- **种子守卫（`DemoDataSeeder`）**：仅当成员、部门、任务、工时、项目、负荷分组、会议纪要等业务数据计数全部为 0 时才写入演示数据；迁移脚本写入的两条默认联系信息（`contact.developer_name` / `contact.email`）不计入业务数据，避免全新空库永远跳过演示数据；存在任意业务数据时只记录日志（含各表数量）后返回，绝不覆盖或清空。
- **本地安全升级**：`upgrade-system.bat` → `scripts/upgrade-local.ps1`（前置 `scripts/backup-database.ps1`）流程：启动本地 MySQL → mysqldump 备份到仓库 `backups/`（失败中止）→ 统计升级前核心表行数 → 仅停止本地 API（按 `logs/api.pid`，不停止 MySQL）→ `scripts/build-release.ps1 -SkipNpmInstall` 构建前端与发布后端（`-SkipBuild` 可跳过）→ `start-system.bat --no-browser` 启动新版本并等待 `/api/health` → 统计升级后行数并校验所有核心表行数不得少于升级前，异常则提示恢复命令。`start-system.bat` 设置 `Database__BackupBeforeMigrate=true` 与 `Database__BackupDirectory=%ROOT%backups`。
- **安装包升级**：`installer/install-service.ps1` 在对数据库执行任何 `CREATE/ALTER USER/GRANT` 之前，以 MySQL 管理员账号查询 `information_schema.tables`；若已有表，则调用同目录 `mysqldump.exe` 备份到 `C:\ProgramData\RdCenterTaskManagement\backups\<db>-before-upgrade-<时间>.sql`，失败则抛错中止安装；备份旧 `appsettings.Production.json` 并尽量沿用原 `Jwt.Secret`（保留已登录会话）；生成的 `appsettings.Production.json` 包含 `BackupBeforeMigrate=true`、`AllowMigrateWithoutBackup=false`、`BackupDirectory`、`BackupRetention=20`；安装 SQL 只有 `CREATE DATABASE IF NOT EXISTS` / `GRANT` / `SET GLOBAL`，无 `DROP` / `TRUNCATE`；卸载只删除服务、防火墙与程序文件，保留数据库与 ProgramData 备份。
- **恢复**：`mysql -h <host> -P <port> -u root -p < "<backup>.sql"`（备份使用 `--databases` 自带 CREATE DATABASE / USE）。
- **附件保护**：`mysqldump` 只备份数据库，不包含 `Attachments:UploadDirectory` 下的附件文件；升级 / 迁移服务器时需一并复制该目录（安装包升级沿用旧配置的 `Attachments.UploadDirectory`，卸载不删除该目录）。

### 6.13 富文本与附件规则（第六轮）

- **富文本字段**：`tasks.description`、`meeting_minutes.content/decisions`、`meeting_todos.description` 改为 MySQL `longtext`；迁移 `20261217032936_AddRichTextAndAttachments` 仅扩展列类型并新建 `attachments` 表，不清空任何既有数据。
- **双重净化**：后端 `RichTextSanitizer` 在 `ServiceSupport.OptionalRichText` 中移除 script/style/iframe/object/embed/form/svg 等危险块与独立标签、HTML 注释、`on*` 事件属性、`javascript:`/`vbscript:`/`data:` 协议属性、内联 `style`；仅含空标签视为 `null`；长度上限：任务描述 50,000 字符 HTML、会议内容 100,000、决议 50,000、待办说明 50,000。前端 `lib/richText.ts` 以标签白名单（p/br/div/b/strong/em/i/u/s/strike/del/h1-h4/ul/ol/li/blockquote/a/code/pre/hr）净化后再渲染，`a` 仅允许 `http(s)://` / `mailto:` 并加 `target="_blank" rel="noopener noreferrer"`；历史纯文本自动转义并保留换行。
- **编辑器**：`components/RichTextEditor.tsx` 为 contentEditable 轻量编辑器（加粗 / 斜体 / 下划线 / 删除线 / 标题 / 无序列表 / 有序列表 / 引用 / 链接 / 清除格式 / 撤销 / 重做；粘贴仅插入纯文本）；`RichTextView` 只读展示；会议纪要导出 Excel / Word 前将富文本转纯文本（`RichTextSanitizer.ToPlainText`）。
- **附件元数据**：`attachments` 表字段：`id, entity_type, entity_id, department_id, file_name, stored_name, content_type, size_bytes, uploaded_by_id, created_at`；索引 `(entity_type, entity_id)`、`department_id`、`uploaded_by_id`；外键 `uploaded_by_id → users`、`department_id → departments`（RESTRICT）。`AttachmentService` 负责落盘（GUID + 扩展名，原名仅作下载名，禁止路径穿越）、类型白名单、大小 ≤ 20 MB、单对象 ≤ 20 个、权限校验与级联清理。
- **附件权限**：上传 / 删除与对象维护权限一致：任务（管理员 / 本部门经理 / 负责人）、会议纪要（创建者 / 管理员）、待办（负责人 / 会议创建者 / 管理员；已关闭待办仅创建者 / 管理员）。下载：任意启用登录成员。删除任务 / 会议纪要 / 待办时同步删除数据库记录与磁盘文件。前端 `AttachmentManager`：新建对象时先收集待上传文件，创建成功后上传；编辑弹窗中立即上传 / 删除；`AttachmentLinks` 通过带 Bearer 的 `downloadFile` 下载。
- **版本信息**：`VERSION` → Vite `define.__APP_VERSION__`（`lib/version.ts`）与后端 `Directory.Build.props`（程序集信息版本读取 `VERSION`）→ `SystemSettingService.AppVersion` → `/api/system/contact.version`；「联系我们 → 关于本系统」展示 `当前版本 v{version}`。发版检查清单：更新 `VERSION`（并同步 `frontend/package.json` 版本）→ 重新构建前端 / 发布 / 安装包（`build-installer.ps1` 自动同步 `.iss` 版本）→ 提交并打 tag `vX.Y.Z` → GitHub Release。

### 7.7 报告项目维度

系统报表 `ReportQuery.ProjectId` 在筛选成员（部门 / 科室 / 人员 / 角色）基础上，进一步将任务与工时限定为该项目的任务 / 工时；响应新增 `projects[]`（`ReportProjectRow`：客户名称、项目代号、项目编号、人数、任务数、已完成、计划工时、实际工时、工时记录数），仅包含有归属项目的任务与工时；任务 / 工时明细带项目展示字符串 `客户名称 · 项目代号 · 项目编号`。Excel 新增「按项目 / By Project」工作表（共 8 个）并在任务 / 工时明细中增加「项目」列；PDF 增加「按项目统计」段与明细项目列。

## 8. 后端地图

### 8.1 请求管线（`Program.cs`）

1. 启动校验：`Jwt:Secret` ≥32 字节、连接串非空；注册 DbContext（`MaximumPoolSize=20`）、缓存（NoOp / Redis）、`AddCoreServices()`、后台快照刷新、JWT Bearer（`uid` + `tv` 校验）与全局 FallbackPolicy（默认都需登录）。
2. 启动初始化：`AutoMigrate` → `BootstrapAdminSeeder` → `SeedDemoData`。
3. 中间件：`ExceptionHandlingMiddleware`（`AppException` → 统一 `{code,message}`，未知异常 500）→ 安全响应头 → 静态文件 / SPA fallback（`/`、`/board`、`/reports` 等 `index.html` no-cache；`/assets/*` 1 年 immutable；`/api/*` 未匹配 JSON 404）→ CORS → 认证 → 授权 → 控制器。
4. JWT `OnTokenValidated` 每次回查 `Users(Id).{Active,TokenVersion}`；不一致或失效返回 401 JSON；角色不足 403 JSON。
5. Swagger 仅开发启用，标题「研发中心北辰管理系统 API」。

### 8.2 服务职责与依赖

| 服务 | 依赖 | 职责 |
| --- | --- | --- |
| `AuthService` | DbContext, PasswordHasher | 登录校验、启用状态、返回用户+部门名+科室名 |
| `DepartmentService` | DbContext | 公开启用部门、科室（含部门过滤） |
| `ConfigService` | DbContext | 管理员部门/科室 CRUD 与守卫 |
| `ProjectService` | DbContext, IClock | 客户项目 CRUD（代号/编号唯一）、公开选项、任务项目校验 |
| `LoadService` | DbContext, IClock | 负荷分组与成员维护、全员负荷对比 / 负荷看板计算（计划日摊、实际日志、任务数、阈值等级、排序） |
| `MeetingService` | DbContext, IClock | 会议纪要与待办 CRUD、权限、进展日志、看板聚合、查询 / 报表聚合与导出数据（调用 MeetingExportService） |
| `MeetingExportService` | 无（静态工具） | 会议纪要与待办导出 Excel（ClosedXML）/ Word（OpenXML），中英文 |
| `SystemSettingService` | DbContext | 联系信息读写与校验 |
| `InitialHintService` | DbContext, PasswordHasher | 校验启用中管理员是否仍使用内置默认密码（`Admin@123` / `Demo@123`），返回首次登录提示（不新增数据库字段） |
| `UserService` | DbContext, BoardService, PasswordHasher | 成员搜索/创建/更新/调部门同步/改密复位 |
| `TaskService` | DbContext, BoardService, IClock | 任务 CRUD/高级与模糊查询/报表聚合/状态流转/父子/权限 |
| `WorkLogService` | DbContext, BoardService, IClock | 工时 CRUD/模糊查询/归属校验 |
| `BoardService` / `BoardSnapshotBuilder` | DbContext, IBoardReadCache, IClock, WorkloadCalculator | 快照读取、构建、刷新、概览 |
| `PersonTrendService` | DbContext, IClock | 个人趋势 |
| `SummaryService` | DbContext, IClock | 日/周/月工时汇总 |
| `ReportService` | DbContext, IClock | 报表聚合与导出明细 |
| `ReportExportService` | 无（Singleton） | ClosedXML Excel / MigraDoc PDF 生成（含字体解析） |
| `PeriodBuckets` | 无（静态） | 周期键、起止、桶列表 |
| `PasswordHasher` | 无 | PBKDF2 哈希/校验 |

### 8.3 API 清单（前缀 `/api`，除标注外均需登录）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/auth/login` | 匿名 | `{username,password}` → `{token,expiresAt,user{...,sectionId,sectionName}}` |
| GET | `/auth/me` | 登录 | 当前用户（含部门/科室） |
| GET | `/health` | 匿名 | 健康检查（DB 不可达 503） |
| GET | `/departments` | 登录 | 启用部门列表（含 active/sortOrder） |
| GET | `/sections?departmentId=` | 登录 | 启用科室列表（含 departmentName） |
| GET | `/system/contact` | 匿名 | 联系我们 `{developerName,email}` |
| GET | `/system/initial-admin-hint` | 匿名（`no-store`） | 首次登录默认管理员提示 `{show,username,name,password,departmentName,sectionName}`；仅当存在启用中管理员仍使用默认初始密码时 `show=true`，改密后自动 `show=false` |
| GET | `/users?activeOnly=&departmentId=` | 登录 | 成员列表（非管理员仅启用） |
| GET | `/users/search?keyword=&departmentId=&sectionId=&role=&status=&projectId=&directLeaderId=&indirectLeaderId=&page=&pageSize=` | 登录 | 分页模糊搜索；`status` 取值 `active` / `inactive` / `all`（默认 active；非 active 仅管理员）；`projectId` 筛选有该项目任务的成员；支持按直接 / 间接领导筛选 |
| GET | `/users/search-ids?keyword=&departmentId=&sectionId=&role=&status=&projectId=&directLeaderId=&indirectLeaderId=` | 管理员 | 返回当前筛选全部成员 ID（全选筛选结果 / 反选） |
| POST | `/users/batch-update` | 管理员 | 批量修改成员配置（部门 / 科室、角色、状态、N+1/N+2 领导；支持 `selectAll` 按筛选或 `ids`） |
| POST | `/users` | 管理员 | 创建成员（含 `sectionId` 必填、初始密码 8–72） |
| PUT | `/users/{id}` | 管理员 | 更新成员（姓名/部门/科室/角色/启停；password 非空则改密并使旧令牌失效） |
| POST | `/users/{id}/reset-password` | 管理员 | `{mode:"set",newPassword}` 或 `{mode:"reset"}` → `{mode,temporaryPassword}`；旧令牌失效 |
| GET/POST/PUT | `/config/departments`、`/config/departments/{id}` | 管理员 | 部门配置 |
| GET/POST/PUT | `/config/sections`、`/config/sections/{id}` | 管理员 | 科室配置（`?departmentId=` 过滤） |
| GET/PUT | `/config/settings` | 管理员 | 联系信息配置 |
| GET/POST/PUT | `/config/projects`、`/config/projects/{id}` | 管理员 | 客户项目配置（客户名称 / 项目代号 / 项目编号 / 排序 / 启停） |
| POST | `/config/projects/batch-update`、`/config/departments/batch-update`、`/config/sections/batch-update` | 管理员 | 配置批量启停 / 批量排序 |
| GET | `/projects?includeInactive=` | 登录 | 项目选项（默认仅启用；任务表单、筛选与报表历史过滤使用） |
| GET | `/tasks?assigneeId=&departmentId=&sectionId=&projectId=&status=&statuses=&keyword=&assigneeKeyword=&departmentKeyword=&dueFrom=&dueTo=&overdue=&page=&pageSize=` | 登录 | 任务分页与高级/模糊查询（keyword 同时匹配项目名称 / 代号 / 编号） |
| GET | `/tasks/analytics?同列表筛选（不含 page/pageSize）` | 登录 | 任务管理报表视图：任务状态 / 逾期汇总与按部门 / 负责人 / 项目状态分布 |
| GET/POST/PUT/DELETE | `/tasks/{id}`、`/tasks` | 登录（按角色/归属） | 任务详情 / 创建 / 编辑 / 删除 |
| PATCH | `/tasks/{id}/status` | 登录（按角色/归属） | `{toStatus,blockedReason?,note?}` |
| GET/POST/PUT/DELETE | `/work-logs`、`/work-logs/{id}` | 登录（本人/管理员） | 工时查询（`userId,taskId,from,to,departmentId,sectionId,projectId,keyword,userKeyword,departmentKeyword,hoursMin,hoursMax,page,pageSize`，返回任务所属项目）与写操作 |
| GET | `/board/users/{userId}?date=` | 登录 | 个人看板快照 |
| GET | `/board/users/{userId}/trend?granularity=&from=&to=` | 登录 | 个人任务与工时趋势 |
| GET | `/board/overview?departmentId=&date=` | 登录 | 团队看板概览 |
| POST | `/board/refresh` | 登录 | 刷新快照（范围按角色） |
| GET | `/summaries/work-hours?granularity=&from=&to=&departmentId=&userId=` | 登录 | 工时汇总 |
| GET | `/reports/overview?granularity=&from=&to=&departmentId=&sectionId=&projectId=&userId=&role=&assigneeKeyword=&departmentKeyword=` | 登录 | 系统报表数据（含 `projects[]` 项目维度；高级模糊筛选） |
| GET | `/reports/export?format=xlsx 或 pdf&lang=zh 或 en&...&projectId=&assigneeKeyword=&departmentKeyword=` | 登录 | 导出报表（附件；8 个工作表 / PDF 含按项目统计） |
| GET | `/summaries/work-hours?granularity=&from=&to=&departmentId=&userId=&sectionId=&projectId=&userKeyword=&departmentKeyword=` | 登录 | 工时汇总（高级筛选） |
| GET | `/load/groups`、`/load/groups/{id}` | 登录 | 负荷分组列表 / 详情（含成员与 `canEdit`） |
| POST/PUT/DELETE | `/load/groups`、`/load/groups/{id}` | 登录（创建者或管理员修改/删除） | 负荷分组 CRUD |
| POST/DELETE | `/load/groups/{id}/members`、`/load/groups/{id}/members/{userId}` | 登录（创建者或管理员） | 批量添加 / 移除分组成员 |
| GET | `/load/overview?granularity=day 或 month 或 quarter 或 year 或 custom&from=&to=&groupId=&departmentId=&sectionId=&projectId=&keyword=&sort=&directLeaderId=&indirectLeaderId=` | 登录 | 全员负荷对比 / 负荷看板数据（周期、每人单元格、任务数、阈值等级、汇总） |
| GET | `/meetings?granularity=&from=&to=&meetingType=&departmentId=&sectionId=&projectId=&assigneeId=&todoStatus=&keyword=&page=&pageSize=` | 登录 | 会议纪要分页查询（按待办负责人 / 状态筛选时仅返回匹配待办） |
| GET | `/meetings/analytics?同列表筛选（不含 page/pageSize）` | 登录 | 会议纪要报表视图：会议 / 待办汇总与按会议类型 / 部门 / 待办负责人分布 |
| GET | `/meetings/{id}` | 登录 | 会议纪要详情（含待办与进展） |
| POST/PUT/DELETE | `/meetings`、`/meetings/{id}` | 登录（创建者或管理员修改 / 删除） | 会议纪要 CRUD（创建时可携带 `todos[]` 与多负责人） |
| GET | `/meetings/todo-board/{userId}` | 登录 | 敏捷看板独立会议纪要与待办看板（本人待办、直接 / 间接下属待办、相关会议纪要） |
| GET | `/meetings/export?format=xlsx 或 docx&lang=zh 或 en&...同列表筛选` | 登录 | 导出会议纪要与待办（Excel 4 表 / Word .docx 附件） |
| POST/PUT/PATCH/DELETE | `/meetings/{id}/todos`、`/meetings/todos/{todoId}`、`/meetings/todos/{todoId}/status` | 登录（负责人 / 创建者 / 管理员） | 批量新增待办（`assigneeIds`）、编辑待办内容 / 改派、更新状态与进展、删除待办 |
| POST | `/attachments`（multipart：`entityType`、`entityId`、`file`） | 登录（对象维护权限：任务管理员/本部门经理/负责人；会议创建者/管理员；待办负责人/创建者/管理员） | 上传附件（PDF/Office/文本/图片/压缩包等，≤ 20 MB，单对象 ≤ 20 个），返回 `AttachmentDto` |
| GET | `/attachments/{id}/download` | 登录 | 鉴权下载附件（`Content-Disposition` 保留原文件名） |
| DELETE | `/attachments/{id}` | 登录（同上传权限） | 删除附件（数据库 + 磁盘文件） |

统一错误码：`VALIDATION_ERROR`、`INVALID_*`、`*_NOT_FOUND`、`*_EXISTS`、`*_HAS_ACTIVE_USERS`、`FORBIDDEN`、`UNAUTHORIZED` 等；前端 `i18n/index.ts` 的 `EN_ERROR_MESSAGES` 将常用错误码映射为英文。

### 8.4 后台任务与启动初始化

- `BoardSnapshotRefreshBackgroundService`：启动后周期（默认 60s）分块刷新全部启用成员快照；失败记录日志不崩溃；单实例运行，多实例仅 1 个实例开启。
- `DatabaseInitializer.MigrateAsync`：执行 EF 迁移（含 SQL 回填）。
- `BootstrapAdminSeeder`：`BootstrapAdmin:Enabled=true` 且库无用户时创建部门、启用科室「综合科」、管理员（`SectionId` 指向综合科，`TokenVersion=0`）；未配置 `BootstrapAdmin:Password` 时使用默认初始密码 `Admin@123`（显式配置则用配置值，显式配置短密码仍报错）；否则不介入。
- 首次登录提示：登录页调用匿名 `GET /api/system/initial-admin-hint`，若内置默认密码（`Admin@123` 或演示数据 `Demo@123`）仍能通过某个启用管理员的密码哈希校验，则展示默认账号 / 密码与一键填入；管理员修改 / 复位自己的密码后哈希不再匹配，提示自动消失（无需额外字段或清理）。
- `DemoDataSeeder`：库无用户且 `SeedDemoData=true` 时写入演示数据与默认联系信息。

## 9. 前端地图

### 9.1 路由与守卫（`App.tsx` + `ProtectedRoute.tsx`）

| 路径 | 页面 | 权限 |
| --- | --- | --- |
| `/login` | `LoginPage` | 匿名（已登录跳 `/board`） |
| `/` | 重定向 `/board` | 登录 |
| `/board` | `BoardPage` | 登录 |
| `/meetings` | `MeetingsPage` | 登录（会议纪要） |
| `/tasks` | `TasksPage` | 登录 |
| `/work-logs` | `WorkLogsPage` | 登录 |
| `/summary` | `SummaryPage` | 登录 |
| `/load` | `LoadPage` | 登录（负荷管理：任意分组、对比、负荷看板） |
| `/reports` | `ReportsPage` | 登录 |
| `/team` | `TeamPage` | 管理员（`adminOnly`） |
| `/system-config` | `SystemConfigPage` | 管理员（`adminOnly`） |
| `/guide` | `GuidePage` | 登录（使用说明） |
| `/contact` | `ContactPage` | 登录 |
| `*` | `NotFoundPage` | — |

Provider 顺序：`QueryClientProvider > PreferencesProvider > ToastProvider > AuthProvider > BrowserRouter`；`main.tsx` 在渲染前调用 `applyInitialPreferences()` 应用首屏皮肤（`document.documentElement.dataset.theme`）与语言。

### 9.2 页面 / 组件职责

| 文件 | 职责 |
| --- | --- |
| `components/AppShell.tsx` | 侧栏品牌「研发中心北辰管理系统」；主导航（敏捷看板/任务/工时日志/工时汇总/系统报表）、管理中心（成员管理/系统配置，仅管理员）、支持（联系我们）；底部皮肤/语言切换与用户信息（角色 · 部门 · 科室） |
| `pages/LoginPage.tsx` | 品牌海报 + 登录表单 + 皮肤/语言控件 + 开发者联系（匿名读取 `/api/system/contact`，失败回退默认值）+ 首次登录默认管理员提示卡片（匿名读取 `/api/system/initial-admin-hint`，可一键填入账号密码） |
| `pages/BoardPage.tsx` | 粘性顶部标题 `.board-sticky-head`；人员概览；拖拽看板；详情/表单/快捷工时弹窗；底部 `<PersonTrendPanel userId>`；刷新快照 |
| `components/BoardRoster.tsx` | 按部门分组人员列表、搜姓名/科室、部门 chips、科室与计划/实际摘要、阻塞计数 |
| `components/WorkloadLedger.tsx` | 今日/本周计划 vs 实际、差值、进度条、阻塞提醒 |
| `components/PersonTrendPanel.tsx` | 趋势粒度切换（按日/按周/按月/按年）、日期范围（≤3660 天）、KPI、`TrendChart` |
| `components/TrendChart.tsx` | SVG 双面板：上计划/实际折线（`#b45309` / `#00897b`，已过 dataviz 调色板校验），下任务数量柱形；图例、十字线、tooltip、键盘可达命中区；周期标签本地化 |
| `components/HoursBarChart.tsx` | 工时汇总柱状图；接受 `granularity` 本地化周期标签与 tooltip |
| `components/UserPicker.tsx` | 远程模糊人员选择器（`/api/users/search?status=active`，250ms 防抖，20 条上限）；键盘 ↑↓/Enter/Esc/Tab；`createPortal` + fixed 定位避免被弹窗裁剪；输入时跳过回填同步避免首字被清空；`userDisplayLabel` 兼容无用户名对象 |
| `pages/TasksPage.tsx` | 标题「任务管理」；顶部「任务列表 / 报表视图」切换（`aria-label="任务管理视图"`），报表视图复用现有筛选栏与高级查询并挂载 `TaskAnalyticsPanel`（列表查询在报表视图不请求）；工具栏关键词（防抖，可匹配项目）+ 部门 + 负责人 UserPicker + 状态 + 高级查询展开（负责人/部门模糊、科室级联、项目下拉、状态多选 chips、截止日期起止、逾期）；重置 / 清空；筛选变化页码归 1；日期范围非法时前端拦截；表格含科室与项目列（项目显示客户名称与代号 · 编号，完整标题 tooltip）；新建/编辑/详情/删除/记工时 |
| `components/TaskAnalyticsPanel.tsx` | 任务管理报表视图：`tasksApi.analytics(filters)`（查询键 `['tasks','analytics',filters]`，`keepPreviousData` + 60 秒轮询）；范围摘要；任务概览 KPI（总数 / 在办 / 阻塞 / 完成 / 逾期）；任务状态分布与逾期情况分布 `StatusDonutChart` 饼图；按部门 / 按负责人 / 按项目 `DepartmentStatusBars` 堆叠柱状图 |
| `components/TaskFormModal.tsx` | 新建/编辑任务；任务描述使用 `RichTextEditor`；新建时可收集待上传附件、编辑时可上传 / 删除附件；负责人使用 UserPicker（成员锁定自己、经理限定本部门）；父任务下拉按负责人拉取最近 100 条未完成；日期不可早于今天（新建） |
| `pages/WorkLogsPage.tsx` | 默认筛选当前用户本月；模糊搜索（任务/备注/成员/部门/科室）、成员 UserPicker、部门/科室级联、日期范围；按日期分组展示含部门 · 科室；编辑/删除仅本人或管理员 |
| `pages/SummaryPage.tsx` | 日/周/月汇总；部门下拉 + 成员 UserPicker；图表/数据表切换；`HoursBarChart` 本地化标签；成员分布与口径说明 |
| `pages/TeamPage.tsx` | 服务端分页 `usersApi.search`（12/页）；关键词 + 部门/科室/角色/状态筛选；表格含科室；新增/编辑 `UserFormModal`；密码操作 `PasswordResetModal`；角色说明条 |
| `components/UserFormModal.tsx` | 部门/科室级联（选择部门后加载科室并在加载后自动选第一项）；新增需用户名与初始密码；编辑不再含密码字段；调部门/科室提示历史数据同步 |
| `components/PasswordResetModal.tsx` | 两种模式：指定新密码（8–72 + 确认）/ 复位临时密码（显示一次 + 复制按钮）；成功提示旧令牌失效；显示目标成员姓名（账号） |
| `pages/SystemConfigPage.tsx` | Tabs：部门管理（增改/启停/排序/统计）、科室管理（部门过滤/增改/启停/排序/统计）、联系信息（表单 + 预览 + 同步刷新）、角色与口径说明（只读矩阵与固定口径） |
| `pages/ReportsPage.tsx` | 粒度按日/按月/按年/自由日期 + 日期范围校验；部门/科室级联 + 人员 UserPicker + 角色；KPI 条；`TrendChart`；明细 tabs（按周期/按部门/按科室/按成员）；Excel/PDF 一键下载（`downloadFile` 带 Bearer 与文件名解析） |
| `pages/LoadPage.tsx` | 负荷管理：视图切换（负荷对比 / 负荷看板）、粒度（按日 / 按月 / 按季 / 按年 / 任意时段）与日期范围校验、范围筛选（分组 / 部门 / 科室 / 项目 / 排序）、颜色图例（<9 绿 / 9–10 正常 / >10 橙 / >13 红）、全员工时与任务数条形对比、按周期矩阵（每个单元格计划 / 实际两项按各自等级着色）、自动排序负荷看板卡片、KPI 汇总、分组新建 / 编辑 / 删除与成员管理入口 |
| `components/LoadGroupMembersModal.tsx` | 管理分组成员：当前成员列表与移除；按关键词 / 部门 / 科室 / 项目 / 角色筛选启用成员（`usersApi.search`，最多显示前 100 人）后勾选、全选当前筛选结果并批量添加到分组（创建者或管理员可编辑，其他成员只读） |
| `pages/MeetingsPage.tsx` | 会议纪要：顶部「会议列表 / 报表视图」切换（`aria-label="会议纪要视图"`），报表视图复用现有筛选栏与高级查询并挂载 `MeetingAnalyticsPanel`（列表查询在报表视图不请求）；按日 / 月 / 季 / 年 / 任意时段（≤3660 天）与会议类型 / 部门 / 关键词筛选 + 高级查询（科室 / 项目 / 待办负责人 / 待办状态）；会议卡片展示内容、决议与待办（状态 / 负责人 / 截止 / 进展 / 展开进展记录）；新建 / 编辑会议、删除；添加待办（批量成员）、维护待办、快捷关闭、删除待办；管理员 / 创建者可管理；一键导出 Excel / Word |
| `components/MeetingAnalyticsPanel.tsx` | 会议纪要报表视图：`meetingsApi.analytics(filters)`（查询键 `['meetings','analytics',filters]`，`keepPreviousData` + 60 秒轮询）；期间与筛选范围摘要；会议概览 / 待办概览 KPI；待办状态分布与会议类型分布 `StatusDonutChart` 饼图（超过 8 类折叠为「其他类型」）；按部门 / 按会议类型 / 按待办负责人 `DepartmentStatusBars` 堆叠柱状图 |
| `components/MeetingFormModal.tsx` | 新建 / 编辑会议纪要表单（主题、类型、日期、部门、科室、项目、地点、参会人员、内容、决议） |
| `components/MeetingTodoCreateModal.tsx` | 添加会议待办：按关键词 / 部门 / 科室 / 项目筛选启用成员，多选 / 全选当前筛选后为每人生成待办 |
| `components/MeetingTodoEditModal.tsx` | 维护待办：编辑标题 / 说明 / 截止日期 / 状态 / 进展说明；创建者或管理员可改派负责人；保存内容并记录进展 |
| `components/MeetingTodoBoard.tsx` | 敏捷看板独立「会议纪要与待办」看板：本人待办卡片（可维护、进展、逾期高亮、进展记录、富文本说明与附件下载）、直接下属（N+1）/ 间接下属（N+2）待办分组、相关会议纪要卡片（富文本内容 / 决议与附件） |
| `components/RichTextEditor.tsx` | 轻量富文本编辑器（contentEditable + 工具栏 + 链接输入条 + 纯文本粘贴）；受控同步 HTML，用于任务描述、会议内容 / 决议、待办说明 |
| `components/RichTextView.tsx` | 只读富文本渲染：`richTextToHtml` 白名单净化后输出，兼容历史纯文本 |
| `components/AttachmentManager.tsx` | `AttachmentManager`（已有对象立即上传 / 删除；新建对象待上传列表；大小 / 类型 / 数量前置校验；`ConfirmDialog` 删除确认）与 `AttachmentLinks`（鉴权下载与紧凑附件条） |
| `components/UserFormModal.tsx` | 成员新增 / 编辑：用户名、姓名、部门、科室、角色、N+1 直接领导、N+2 间接领导（远程模糊选择）、初始 / 状态；编辑时含启用开关 |
| `pages/GuidePage.tsx` | 使用说明：快速入门四步、角色与权限、核心工作流流程图（HTML/CSS 流程节点）、任务状态迁移图（SVG 状态机 + 允许流转清单）、9 个功能模块说明、常见问题 |
| `pages/ContactPage.tsx` | 开发者卡片（姓名、邮箱 mailto、复制邮箱）与系统简介；「关于本系统」标题旁展示当前版本徽标（来自 `/api/system/contact.version`，失败回退构建注入版本） |
| `components/PreferencesControls.tsx` | `ThemeSwitcher`（3 个色块按钮，`aria-label="切换皮肤：{皮肤}"`）、`LanguageSwitcher`（EN/中文）、`PreferenceControls` |
| `components/TaskDetailModal.tsx` / `StatusActions.tsx` | 详情、流转历史、可执行流转按钮（按状态机）、阻塞/解除阻塞、权限判定提示 |
| `components/WorkLogFormModal.tsx` | 填报/修改工时；任务下拉（仅自己负责的未完成/最近任务）、日期不可未来、0.25 步长、快捷工时按钮 |
| `components/ui.tsx` | Button / Avatar / StatusBadge / PageHeader / Field / EmptyState / LoadingPane / ErrorPane / Pagination（全部 i18n） |

### 9.3 TanStack Query 键与失效策略

| 查询键 | 使用处 | 失效 |
| --- | --- | --- |
| `['board','overview']` / `['board','user',id]` / `['board','trend',userId,{granularity,from,to}]` | 看板 / 趋势 | 任务/工时/成员变更后 `invalidateBoard` |
| `['tasks','list',{page,...filters}]`、`['tasks','analytics',filters]`、`['tasks','detail',id]`、`['task-parent-candidates',assigneeId]` | 任务页 / 任务报表视图 / 表单父任务 | `invalidateTaskData` |
| `['work-logs','list',{page,...filters}]` | 工时日志页 | `invalidateAfterWorkLogChange` |
| `['summaries','work-hours',{granularity,from,to,departmentId,userId}]` | 工时汇总 | 工时写操作失效相关键 |
| `['reports','overview',params]` | 系统报表 | 按 params 自动重新请求 |
| `['users','search',{page,...filters}]`、`['users','picker',{keyword,departmentId,sectionId,role}]`、`['users','active']`、`['users','all']` | 成员管理 / UserPicker | `invalidateUsers` |
| `['departments']`、`['sections',departmentId 或 'all']`、`['departments',departmentId,'sections']` | 筛选下拉 / 表单 | 系统配置保存后失效部门/科室键与相关业务查询 |
| `['config','departments']`、`['config','sections',dept 或 'all']`、`['config','settings']` | 系统配置 | 保存后局部更新 + 失效公开键 |
| `['system','contact']` | 联系我们 / 登录页 | 联系信息保存后失效 |
| `['projects','all']` / `['projects','active']` | 项目筛选 / 任务表单 / 负荷成员筛选 | 系统配置保存项目后失效 `['projects']` 与 `['config','projects']` |
| `['load','groups']`、`['load','group',id]`、`['load','overview',params]`、`['load','member-search',filters]` | 负荷管理 / 分组成员弹窗 | 分组或成员变更后失效 groups / overview / group；删除分组后清空 groupId 并移除 inactive overview 缓存 |
| `['meetings','list',{page,...filters}]`、`['meetings','analytics',filters]`、`['meetings','todo-board',userId]`、`['meetings','member-search',filters]` | 会议纪要 / 会议报表视图 / 看板待办看板 / 添加待办弹窗 | 会议、待办、状态变更后 invalidate `['meetings']`；重命名领导 / 批量成员后同样失效 |

列表筛选均使用 `placeholderData: keepPreviousData`，筛选变化自动把 `page` 重置为 1。`UserPicker` 仅在 `open` 时发请求；`useDebouncedValue` 防抖 250–300ms。

### 9.4 状态机 / 日期 / 图表前端实现

- `lib/taskFlow.ts`：`STATUS_ORDER`、`ALLOWED_TRANSITIONS`、`canTransition`、`transitionLabel`、`statusLabel`、`roleLabel`、`invalidTransitionMessage`、`canManageTask`；所有文案走 `translate()`，与服务端状态机保持镜像（服务端仍为权威）。
- `lib/date.ts`：`formatDateCN/formatShortDate/formatDateTime/formatTime/formatPeriodLabel` 跟随当前语言；`buildDefaultSummaryRange`（日 14 天 / 周 8 周 / 月 6 个月）、`buildDefaultTrendRange`（日 30 / 周 12 周 / 月 12 月 / 年 5 年）、`buildDefaultReportRange`（日&自由 30 / 月 12 / 年 5）、`buildDefaultLoadRange`（日 14 天 / 月 6 个月 / 季 4 季度 / 年 3 年 / 任意 30 天）与 `loadRangeLimitDays`（年 1825 / 其他 366）；`formatPeriodLabel` 支持 quarter 与跨日 custom；`formatBlockedDuration`、`dueLabel`、`hourDiffLabel`。`lib/project.ts` 提供 `formatProjectLabel`（客户 · 代号 · 编号）与 `formatProjectShort`（客户 · 代号）。`lib/meeting.ts` 提供会议类型 / 待办状态中英文标签（`meetingTypeLabel`、`todoStatusLabel`、`todoStatusTone`）。会议纪要沿用负荷的 `buildDefaultLoadRange` 作为默认时间范围，范围上限 3660 天（约 10 年）。
- 趋势图/柱状图使用 `useI18n()` 读取语言；周期标签由 `formatPeriodLabel(startDate,endDate,granularity,locale)` 生成（后端 `bucket.label` 仅作为兜底）。
- 看板拖拽使用 `@dnd-kit` `pointerWithin`、`autoScroll={false}`、`PointerSensor distance 6`；`applyOptimisticTransition` 做乐观更新并在失败时回滚/失效。

### 9.5 视觉与样式系统 / 皮肤 / i18n

- `styles/tokens.css`：`:root` 为默认皮肤「松墨」（侧栏墨绿 `#0e2825`、强调青瓷绿 `#1b6b63`、晨光黄 `#f2c14e`）；`:root[data-theme='ocean']` 海盐（深海蓝侧栏 + 钴蓝 `#245aa0` + 雾白底）；`:root[data-theme='sunset']` 暖砂（墨褐侧栏 + 赭橙 `#a34e1c` + 暖砂底）。组件只使用变量（`--ink-* / --accent* / --paper / --surface* / --line* / --text* / --sidebar-* / --nav-* / --poster-* / --focus-ring / --grid-line / --chart-bar` 等）。
- `styles/new-features.css`：第二轮新增组件样式（偏好控件、粘性看板标题 `.board-sticky-head`、UserPicker 下拉、任务高级查询面板、趋势图 SVG、密码弹窗、系统配置、系统报表、联系我们、响应式断点 1180/980/680）。SVG 图表颜色固定计划 `#b45309`、实际 `#00897b`（已校验色盲区分度，皮肤切换不改图表主色）。
- 布局：`layout.css`（侧栏 250px / ≤1240px 228px / ≤980px 顶部横向导航；`.brand-name` 字号收窄以容纳新品牌名）；`components.css`（按钮/表单/徽标/弹窗/Toast/表格/时间线）；`pages.css`（登录海报、看板账本/看板列/卡片、任务/工时/汇总/成员页）。
- 偏好持久化：`localStorage['rdcenter.theme']` ∈ `pine|ocean|sunset`；`localStorage['rdcenter.locale']` ∈ `zh|en`；`PreferencesProvider` 设置 `document.documentElement.dataset.theme` 与 `lang`。
- i18n：`t('中文原文（可带 {placeholder}）', vars)`；`en.ts` 以中文原文为 key 映射英文，未命中回退中文；当前 `en.ts` 共 1397 个 key 且无重复 / 缺失（含富文本工具栏、附件管理、版本信息、任务与会议报表文案），**新增任何 `t('...')` 文案必须同步补充 `en.ts`**；`styles/round4.css`、`round6.css`、`round7.css`、`round8.css`、`round9.css` 在 `main.tsx` 中晚于基础样式引入。`localizeError(locale, code, status, fallback)` 将后端错误码映射英文（新增附件相关错误码）；中文直接显示服务端消息。动态 key（如角色/状态/趋势粒度/演示角色）也需在 `en.ts` 中收录。

### 9.6 端到端脚本（`e2e/smoke.mjs`）

- 前置：MySQL 运行；API Development 在 `:5080` 且为全新演示数据；Vite 在 `:5173`。命令：`cd frontend && node e2e/smoke.mjs`；环境变量 `BASE_URL`（默认 `http://localhost:5173`）、`API_BASE`（默认 `http://localhost:5080`，用于 Node 端校验登录状态避免浏览器 console 401）、`CHROME_PATH`（默认 `D:/TOOLS/chrome-win/chrome.exe`）。
- 覆盖链路（第三轮更新）：登录页首次默认管理员提示（admin / Demo@123）/品牌/皮肤/语言/联系方式 → 敏捷看板粘性标题滚动验证 → 个人趋势四粒度 → 非法拖拽拦截 → 开始处理 → 阻塞弹窗 → 详情时间线与解除阻塞 → 快捷记工时 → 任务管理模糊/高级查询 → 新建任务并选择所属项目（校验项目列显示客户/代号/编号）→ 工时日志填报、项目显示与模糊查询 → 日/周汇总与数据表 → 管理员成员管理搜索、新增带科室成员 `e2epwd`、复位临时密码、指定新密码 → 弹窗内远程模糊人员选择器 → 系统配置（部门/科室/**项目管理：查看 4 个演示项目并新增 E2E 项目**/联系信息/角色说明）→ 系统报表（按科室/按成员/**按项目**明细、粒度、Excel 8 表与 PDF 真实下载）→ 联系我们 → **使用说明（状态机 SVG 与流转清单）** → **负荷管理（全员 16 人对比、负荷看板、按季/按年/任意时段/按日切换、新建分组→筛选并批量添加何博文→删除分组）** → 三套皮肤 → 中英文切换（Agile Board / Task Management / Load Management / User Guide）。
- 测试会向演示库写入任务/工时/成员 `e2epwd`；需要干净环境时先 `scripts/reset-demo-data.sql` 并重启 API。浏览器 `console.error` / `pageerror` 任一非空则失败。
- 截图（45 张）输出到 `docs/screenshots/`：`01-login.png` … `39-load-group.png`、`40-board-meeting-todo.png`、`41-worklogs-advanced.png`、`42-meetings.png`、`43-meeting-created.png`、`44-team-batch.png`、`45-config-batch.png`。
- 第四轮新增 `e2e/round4.mjs`：覆盖敏捷看板独立会议纪要与待办看板（本人维护进展 / 切换领导查看下属待办）、工时日志 / 工时汇总 / 负荷管理 / 系统报表高级查询面板、会议纪要新建 / 添加待办（筛选成员）/ 维护关闭 / 导出 Excel 与 Word（真实下载校验扩展名与大小）、成员管理 N+1/N+2 领导列 / 高级查询 / 全选筛选结果 / 批量修改（清空领导）/ 批量保存、系统配置搜索 / 全选查询结果 / 批量设置排序、英文导航 `Meeting Minutes`；在干净演示数据上运行通过。
- 第八轮新增 `e2e/round8.mjs`（默认 `BASE_URL=http://localhost:5082`）：针对独立临时演示库运行，覆盖登录页副标题为当日短句（从源码读取 30 条短句按同一算法计算期望值，旧长文案已移除、长度 ≤ 20、主标题跑马灯保留）→ 报表视图「高级查询」部门 + 科室级联收窄 → 清空筛选 → 远程模糊搜索选定人员「陈思远」（返回 `assigneeId`，成员分布仅 1 人，人员柱状图 1 行）→ 清空 → 选择负荷分组「软件一科（4 人）」（返回 `groupId`，成员分布与人员柱状图均为 4 人，按部门动态匹配）→ 分组 + 部门「测试验证部」交集结果为空 → 范围摘要随条件实时变化；验证后临时库已删除。截图 55 张（新增 `55-board-analytics-advanced.png`，并更新 `01-login.png`、`54-login-marquee.png`）。
- 第九轮新增 `e2e/round9.mjs`（默认 `BASE_URL=http://localhost:5082`）：针对独立临时演示库运行，覆盖任务管理「报表视图」切换（任务概览 KPI、任务状态 / 逾期情况饼图、按部门 / 负责人 / 项目柱状图，默认 36 项任务 / 4 部门 / 15 负责人 / 4 项目）→ 部门「软件开发部」（20 项）→ 负责人「陈思远」（5 项）→ 高级查询项目「北辰汽车 · BC-EPS · PRJ-2026-001」（2 项）→ 状态多选「进行中」交集（1 项）→ 清空筛选恢复全量；会议纪要「报表视图」切换（会议 / 待办概览 KPI、待办状态 / 会议类型饼图、按部门 / 会议类型 / 待办负责人柱状图，默认 4 场会议 / 10 项待办 / 8 负责人）→ 高级查询待办负责人「陈思远」（2 场会议 / 2 项待办）→ 会议类型「部门会议」交集（1 场会议 / 1 项处理中待办）→ 清空 → 待办状态「处理中」（3 项）→ 部门「软件开发部」交集（2 项）→ 清空恢复全量；验证后临时库已删除。当前截图 57 张（新增 `56-task-report.png`、`57-meeting-report.png`）。
- 第七轮新增 `e2e/round7.mjs`（默认 `BASE_URL=http://localhost:5082`）：针对独立临时演示库运行，覆盖登录页每日寄语跑马灯（双段文案、`poster-marquee-flow` 动画、旧标题移除）→ 敏捷看板「报表视图」切换（2 张 KPI 卡、任务 / 待办环形饼图分段与可访问标签、按部门堆叠柱状图、按部门筛选触发接口并更新范围）→ 系统配置「会议类型」新增「客户评审会」并改名为「客户方案评审会」→ 新建会议类型下拉仅显示 4 个内置 + 自定义已启用类型、清空主持人提交提示必填、填写主持人并创建会议、卡片显示新类型与主持人 → 停用自定义类型后新建下拉不再出现、历史会议仍显示原类型与主持人；验证后临时库已删除。截图 54 张（新增 `51-board-analytics.png`、`52-meeting-host-type.png`、`53-meeting-types-config.png`、`54-login-marquee.png`，并更新 `01-login.png`）。
- 第六轮新增 `e2e/round6.mjs`（默认 `BASE_URL=http://localhost:5082`）：针对独立临时演示库运行，覆盖登录页无「每天站会」文案、联系我们展示 `v1.1.0`、新建任务（富文本加粗/无序列表 + 待上传附件）→ 详情富文本渲染与真实下载校验 → 编辑任务上传 / 删除附件、新建会议（内容/决议富文本 + 待上传附件）→ 自动弹出待办弹窗（富文本 + 待上传附件 + 指派成员）→ 会议卡片与待办行富文本 / 附件下载校验 → 切换英文检查 `Attachments`；验证后临时库已删除。截图 50 张（新增 `46-login-clean.png`、`47-contact-version.png`、`48-task-rich-attachment.png`、`49-meeting-rich-attachment.png`、`50-todo-attachment.png`，并更新 `01-login.png`、`29-contact.png`）。

## 10. 测试与验证地图

### 10.1 后端（`backend/tests/RdCenter.Tests`，107 通过：57 单元 + 50 集成）

- Unit：`PasswordHasherTests`、`TaskStatusesTests`、`WorkloadCalculatorTests`（哈希、状态机、计划工时公式/边界/工作日/逾期/已完成）、`LoadLevelsTests`（9 个用例：阈值 8.99/9/10/10.01/13/13.01/60 与等级排序）。
- Integration（真实 MySQL `rd_center_tasks_test`，`TestInfrastructure` 每次重置表并建基线部门/科室/用户；`BaselineSeed` 含 `DeptDevId/DeptQaId/SectionDevId/SectionQaId/AdminId/ManagerId/AliceId/BobId/Manager2Id/GraceId`）：
  - `AuthAndUsersTests`（5）：登录含科室；停用后旧令牌失效；管理员创建/搜索/更新/科室校验/角色与管理员保护（含 `/users/search` 模糊、`status=all` 非管理员 403、`SECTION_REQUIRED`、`SECTION_DEPARTMENT_MISMATCH`）；管理员指定/复位任意成员密码且旧令牌 401、旧密码失效、非管理员 403、非法 mode/短密码/不存在成员；调部门+科室同步任务/工时/历史/快照与经理权限。
  - `TaskFlowTests`：任务 CRUD、状态机、阻塞原因、父子防环、权限、删除保护（更新 payload 含 `sectionId`）。
  - `WorkLogAndSchemaTests`：工时规则与触发器；Schema 断言新表/列/索引（`tasks.ix_tasks_assignee_id_due_date`、`sections.ux_sections_department_id_name`、5 表 `section_id`、`sections/system_settings`）。
  - `BoardTests`：快照读路径、概览、部门过滤、刷新范围、缓存命中与失效、未来日期等。
  - `SummaryTests`：日/周/月工时汇总。
  - `BootstrapAdminTests`（2）：空库引导管理员归属「综合科」、清空列表含 sections/system_settings；未配置密码时默认 `Admin@123` 可登录并触发初始提示，改密后提示消失。
  - `InitialHintTests`（2）：演示默认 `Demo@123` 提示展示、改密切换 / 消失；仅针对启用管理员、不泄露普通成员默认密码。
  - `ConfigAndContactTests`（2）：部门/科室配置 CRUD、守卫与公开选项；联系信息默认值、管理员更新/校验、成员 403。
  - `AdvancedSearchTests`（2）：任务高级/模糊参数组合与错误；工时模糊/部门/科室/用户过滤与错误。
  - `TrendAndReportTests`（2）：个人趋势 day/week/month/year 与校验；系统报表全部筛选、月/年/custom、Excel 中英文（ClosedXML 读回工作表与内容）、PDF 中英文（文件头与大小）、错误码。
  - `InitialHintTests`（2）：首次登录默认密码提示（Demo@123 / Admin@123）与改密后消失；非管理员不计入提示。
  - `ProjectAndLoadTests`（4）：项目管理员配置/唯一性/公开选项/停用与任务关联/工时项目过滤；负荷分组 CRUD、批量成员与创建者/管理员权限；负荷日阈值（60/14 danger、12/11 warning、10/9 normal、8/4 under）、任务数、分页粒度、默认排序、分组 / 项目 / 科室筛选与错误码；系统报表项目筛选、按项目统计与 Excel/PDF 项目列导出。
  - `RichTextAttachmentTests`（4）：富文本服务端净化 + 超长/空标签处理；任务 / 会议 / 待办附件上传、下载、权限校验（越权 403 / 未登录 401 / 关闭待办 `TODO_CLOSED`）、DTO 携带附件、删除后 404；非法类型 / 超大小（测试环境 64KB 上限）/ 无文件校验与删除任务 / 会议时级联清理附件；`/api/system/contact` 返回版本号。
  - `UpgradePreservationTests`（5）：已有业务数据（成员/组织/任务/项目）时 `DemoDataSeeder` 跳过且自定义数据保留；全新空库仅含默认联系信息时仍正确种子演示数据（回归修复）；`DatabaseBackup.ForceBackupAsync` 生成包含 `CREATE TABLE` 与 `INSERT INTO users` 的有效 SQL；模拟迁移历史缺少最后一项时 `BackupBeforePendingMigrationsAsync` 自动备份并返回 `PendingMigrations=1`；`DatabaseInitializer.MigrateAsync` 在结构已最新时保留既有任务与成员且不产生备份。
  - `Round9Tests`（2）：`TaskAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns`（7 个任务覆盖 3 状态 / 逾期 / 项目 / 两人部门；验证全量汇总、逾期拆分、部门 / 负责人 / 项目分布，按人员 / 部门 + 科室 / 科室 / 项目 / 状态 / 多状态 / 逾期 / 截止日期范围 / 关键词 / 负责人模糊 / 部门模糊筛选，以及 `INVALID_STATUS`、`INVALID_DATE_RANGE`、401）；`MeetingAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns`（2 场会议 + 7 项待办覆盖 4 状态 / 逾期 / 类型 / 部门 / 负责人；验证全量汇总、类型 / 部门 / 负责人分布与各状态待办数，会议类型 / 部门 / 待办负责人 / 待办状态 / 项目 / 关键词 / 日期范围筛选、无匹配零值行，以及 `INVALID_GRANULARITY`、`INVALID_MEETING_TYPE`、`INVALID_DATE_RANGE`、401）。
  - `Round8Tests`（1）：`BoardAnalytics_AdvancedQuery_ByUserDepartmentSectionAndLoadGroup`（按人员 / 部门 + 科室 / 任意科室 / 负荷分组 / 分组 + 部门交集 / 分组与人员无交集零值行 / 空分组 / 校验错误码，含按成员分布计数断言）。
  - `Round7Tests`（2）：`BoardAnalytics_SummarizesTasksAndTodos_OverallAndByDepartment`（4 状态任务 + 5 状态待办 + 逾期汇总、按部门分组、部门筛选、未知部门 400、未登录 401）；`MeetingTypesConfig_HostRequired_AndOnlyActiveTypesSelectable`（默认 4 类型、仅管理员配置、新增 / 重名 / 改名、主持人必填、自定义类型创建 / 筛选、停用后下拉不可选但历史可编辑、看板简报与 Excel / Word 导出含主持人及配置类型、引用中 / 内置类型不可删、未引用自定义可删、批量至少保留一个启用类型与批量排序）。
  - `Round4Tests`（4）：N+1/N+2 领导设置 / 不能是自己 / 按领导筛选 / search-ids 权限 / 批量修改（含 selectAll 按筛选）/ 批量停用后不能登录 / 管理员保护；部门 / 科室 / 项目配置批量启停与排序、启用成员保护与参数校验；会议纪要创建携带多负责人待办 / 筛选仅返回匹配待办 / 本人与直接间接下属待办看板 / 负责人更新状态与进展 / 越权 403 / 关闭锁定与创建者重开 / 追加团队待办 / 校验错误 / Excel 四工作表与 Word docx 读回 / 删除权限与级联；工时日志、工时汇总、负荷管理、系统报表高级查询与看板概览领导字段。

### 10.2 前端单测（`frontend/src/**/*.test.*`，10 文件 53 通过）

- `lib/taskFlow.test.ts`（8）：状态机、文案、权限同步。
- `lib/boardOptimistic.test.ts`（4）：乐观流转更新/回滚。
- `lib/date.test.ts`（12）：周起止、日期加减、默认范围（汇总 / 趋势 / 报表 / 负荷）、季度与跨日周期标签中英文、格式化文案。
- `lib/project.test.ts`（2）：项目整组显示 `客户 · 代号 · 编号`、缺失字段与短标签。
- `i18n/i18n.test.ts`（5）：中英翻译与占位符、回退、运行时语言、错误码本地化、英文词典非空。
- `components/HoursBarChart.test.tsx`（4）：柱状图可访问标签、tooltip、峰值标签不重叠、空态。
- `components/TrendChart.test.tsx`（4）：双序列折线 + 柱形、可访问标签、tooltip、空态、英文周期标签。
- `lib/richText.test.ts`（5）：XSS 净化（脚本 / 事件属性 / 危险协议 / iframe 移除，安全链接保留 rel/target）、历史纯文本转义与换行、空内容规范化、链接协议规范化、版本号格式。
- `lib/dailyQuote.test.ts`（5）：30 条主寄语互不重复 / 连续 30 天覆盖 / 确定性稳定 / 跨月跨年异常输入安全；30 条副标题短句互不重复 / ≤20 字 / 连续 30 天每天不重样覆盖。
- `components/BoardAnalyticsCharts.test.tsx`（4）：`StatusDonutChart` 分段 / 图例占比 / 聚焦切换中心 / 空态；`DepartmentStatusBars` 堆叠段、可访问汇总标签、悬停明细、空部门 / 无数据空态。

### 10.3 不变量 → 测试索引（改动相关代码时先跑这些）

| 不变量 | 测试 |
| --- | --- |
| 实际工时仅由 `work_logs` 聚合（触发器） | `WorkLogAndSchemaTests` |
| 任务部门/科室随负责人、成员调部门同步历史 | `AuthAndUsersTests`、`TaskFlowTests` |
| 看板 GET 不实时聚合、只读快照，刷新与缓存失效 | `BoardTests` |
| 计划工时均摊 / 工作日 / 逾期口径 | `WorkloadCalculatorTests` |
| 状态机与前端镜像 | `TaskStatusesTests`、`TaskFlowTests`、`taskFlow.test.ts` |
| 令牌版本使旧 JWT 失效 | `AuthAndUsersTests`（停用、改密、复位） |
| 科室必填与部门匹配、部门/科室停用保护 | `AuthAndUsersTests`、`ConfigAndContactTests` |
| 高级/模糊查询参数与范围校验 | `AdvancedSearchTests` |
| 趋势 / 报表归集口径、范围上限与 Excel/PDF 内容 | `TrendAndReportTests`、`date.test.ts`、`TrendChart.test.tsx` |
| 翻译 key 完整与错误码英文映射 | `i18n.test.ts` + E2E 英文界面断言（含 Meeting Minutes） |
| 会议纪要 / 待办权限、关闭锁定与 Excel/Word 导出 | `Round4Tests.Meetings_CrudTodos_BoardPermissions_AndExcelWordExport` + `round4.mjs` 下载断言 |
| N+1/N+2 领导、批量修改与管理员保护 | `Round4Tests.Leaders_AndBatchMemberUpdate_WithFiltersAndGuards` + `round4.mjs` 成员批量段 |
| 配置批量操作与启用成员保护 | `Round4Tests.ConfigBatch_UpdatesActiveAndSort_WithActiveUserGuards` + `round4.mjs` 系统配置段 |
| 高级查询跨模块一致性 | `Round4Tests.AdvancedFilters_...` + `round4.mjs` 高级查询段 |
| 项目配置唯一性与任务/报表关联显示 | `ProjectAndLoadTests`、`project.test.ts` + E2E 项目选择/项目列/按项目报表 |
| 负荷阈值、分组批量成员、粒度与自动排序 | `LoadLevelsTests`、`ProjectAndLoadTests`、`date.test.ts` + E2E 负荷管理段 |

### 10.4 验证命令速查

- 端到端（另需 API:5080 Development + Vite:5173 + 干净演示库）：`cd frontend && node e2e/smoke.mjs`、`node e2e/round4.mjs`
- 构建安装包与局域网自包含部署包：`powershell -ExecutionPolicy Bypass -File scripts\build-installer.ps1`（内部依次执行 `scripts\prepare-mysql-runtime.ps1`、前端构建、自包含发布到 `dist/installer-app`、复制 `deploy/*` 与 `dist/mysql-runtime` 到 `dist/installer-app`、压缩为 `dist/rd-center-task-management-lan-win-x64.zip`、`D:\TOOLS\InnoSetup6\ISCC.exe installer\RdCenterTaskManagement.iss`）；构建便携发布包用 `scripts\build-release.ps1`（会准备 MySQL 运行时、复制部署脚本到 `dist/publish` 并打入 zip）
- 安全说明：安装脚本需要管理员权限创建 Windows 服务、防火墙规则与数据库账号；自动化环境应避免静默执行提权安装，改为管理员交互运行或使用测试机验证。


```bash
# 后端测试（需本地 MySQL 运行 + rd_center_tasks_test 已初始化 + log_bin_trust_function_creators=1）
cd backend && dotnet test RdCenter.sln

# 前端
cd frontend && npm run typecheck && npm test && npm run build

# 端到端（先重置演示数据并重启 API，再启动 Vite）
mysql -h 127.0.0.1 -P 3306 -u root --default-character-set=utf8mb4 < scripts/reset-demo-data.sql
cd frontend && node e2e/smoke.mjs

# Production 发布包单站点冒烟
cd backend && dotnet publish src/RdCenter.Api/RdCenter.Api.csproj -c Release -o ../dist/publish
# 使用 Production + 环境变量注入连接串/JWT 启动 dist/publish/RdCenter.Api.dll，然后验证：
#   /api/health、/reports SPA、/api/auth/login、/api/reports/overview、/api/reports/export?format=xlsx|pdf、
#   /assets/* 缓存头、/api/nope 404 JSON
```

本机 PowerShell 执行策略若为 Restricted：自动模式不要绕过执行策略；可用 bash 执行等价命令（`npm ci`、`npm run build`、复制 `dist` 到 `wwwroot`、`dotnet publish`、用 python `zipfile` 打包），脚本保留给允许执行策略的环境使用。

## 11. 常见变更 Playbook

### 11.1 给任务加字段（例：`priority`）

1. `Domain/Entities.cs` 加属性 + `AppDbContext` 配置长度/默认/索引 → 生成迁移（必要时写回填 SQL）→ `Contracts/TaskDtos.cs` + `TaskService` 读写与查询 → `TaskItem` TS 类型 / 任务表单 / 列表 / 详情 / 导出（`ReportExportService` 任务明细）→ 测试（`TaskFlowTests`、`AdvancedSearchTests`、`TrendAndReportTests`）→ E2E（可选）→ 文档。

### 11.2 调整状态或流转

1. 服务端状态机（`TaskStatuses`）→ 前端 `lib/taskFlow.ts` 的 `ALLOWED_TRANSITIONS` / 文案 → 看板列（`BoardKanban`）/ `StatusBadge` / 配色 `tokens.css` 状态变量 → 测试 `TaskStatusesTests`、`taskFlow.test.ts`、`TaskFlowTests`。

### 11.3 调整计划工时口径

只改 `WorkloadCalculator`（及 `BoardSnapshotBuilder` 调用处）→ 更新 `WorkloadCalculatorTests`（今日/本周/逾期/周末/已完成/部分完成）→ 重算快照（调 `/api/board/refresh` 或等后台刷新）。**不要在前端或 SQL 里复写该公式**。

### 11.4 调整状态流转 / 阻塞规则

服务端 `TaskService.ChangeStatusAsync` 是权威；前端 `StatusActions` / `BoardPage.transitionMutation` 仅镜像。阻塞必填原因在服务端与前端双重校验。修改后跑 `TaskFlowTests` + E2E 看板拖拽段。

### 11.5 改看板字段 / 趋势 / 报表口径

- 看板字段：`BoardDtos` + `BoardSnapshotBuilder` + `BoardService`；修改 JSON 结构需考虑旧快照兼容或强制刷新；更新 `BoardTests`。
- 趋势 / 报表：`PeriodBuckets` 的桶边界、`PersonTrendService` / `ReportService` 归集字段（任务 `DueDate`、工时 `LogDate`）与范围上限；前端 `TrendChart` / `ReportsPage` 只消费 `TrendBucket` 结构。同步更新 `TrendAndReportTests`、`date.test.ts`。

### 11.6 调整导出

- Excel：`ReportExportService.ExportExcel`（ClosedXML）；工作表顺序/表头/数字格式/列宽；`TrendAndReportTests` 用 ClosedXML 读回断言表名与行内容。
- PDF：`ReportExportService.ExportPdf`（MigraDoc）+ `ChineseFontResolver`；**packages 锁定 PDFsharp-MigraDoc 6.2.4**（升级前先跑 `TrendAndReportTests` 验证无 license 异常与字体可解析）。
- 导出参数必须与页面筛选共用 `ReportParams` / `ReportQuery`；改字段时同步任务/工时明细导出与前端 `reportsApi`。

### 11.7 新增 / 修改系统配置项

- 部门 / 科室：`ConfigService` 校验与守卫 → `ConfigController` → `ConfigDtos` → `SystemConfigPage`；查询键 `['config','departments']`、`['config','sections',dept]`、`['departments']`、`['sections',dept]` 都要失效（`refreshOrg`）。
- 新的键值配置（类似联系信息）：`SystemSettingService` 读写 + `ConfigController` 端点 + `SystemConfigPage` 面板；若需匿名展示（如登录页），在对应 Controller 端点加 `[AllowAnonymous]` 并评估隐私（当前仅开发者联系信息匿名）。
- 科室相关不变量：`users.section_id` 创建/更新必填、业务表 `section_id` 冗余同步、历史数据回填 SQL 只在迁移中进行。

### 11.8 修改 / 复位密码机制

- 重置：`UserService.ResetPasswordAsync`（`mode=set|reset`）→ 更新 `PasswordHash` 且 `TokenVersion += 1`；`Program.cs` JWT `OnTokenValidated` 校验 `tv` claim；`JwtTokenService` 生成 `tv`。
- 前端：`TeamPage` 行操作 → `PasswordResetModal`；新增密码规则时同步 `UserFormModal` 与后端 8–72 校验；测试 `AuthAndUsersTests` 与 E2E 密码段（重置临时密码 + 指定新密码 + 旧密码失效）。

### 11.9 新增界面文案 / 英文翻译

1. 组件内使用 `t('中文原文', {vars})`；避免在 JSX 硬编码中文。
2. 在 `frontend/src/i18n/en.ts` 添加英文映射（key 必须逐字符一致，包括占位符 `{name}` 与中文标点）。
3. 动态 key（数组内的标签、经 `roleLabel/statusLabel` 的角色/状态）也要收录。
4. 可运行一次性脚本扫描 `src/**/*.{ts,tsx}` 中 `t('...')` 与 `translate('...')` 字面量对比 `en.ts` 键集合；`i18n.test.ts` 断言词典非空；E2E 英文段校验导航/看板/报表。

### 11.10 新增皮肤或调整配色

1. `preferences/PreferencesContext.tsx` 的 `THEMES` 增加定义（id、中文/英文名、swatch 三色）；`ThemeId` 联合类型扩展。
2. `styles/tokens.css` 增加 `:root[data-theme='<id>'] { ... }` 覆盖所有 `--ink-*/--accent*/--paper/--surface*/--line*/--text*/--sidebar-*/--nav-*/--poster-*/--focus-ring/--grid-line/--sun*` 等变量；确保侧栏/登录海报/弹窗/状态色在皮肤下对比度可用。
3. 图表颜色（计划 `#b45309` / 实际 `#00897b` / 任务柱 `#91a8b4`）如需随皮肤变化，先用 dataviz 校验器验证色盲区分度。
4. `styles/new-features.css` 中 `login-prefs`、`sidebar-pref` 自动复用 `.theme-switcher`；E2E 皮肤段断言 `document.documentElement.dataset.theme`。

### 11.11 扩到多实例 / 调连接池

连接池固定 `MaximumPoolSize=20`；`实例数 × 20 < max_connections × 0.8`；多实例仅 1 个实例执行迁移与后台刷新；共享 Redis 读缓存；报表/趋势查询走只读副本时可替换 DbContext 连接串（当前未拆）。详见 `docs/DEPLOYMENT.md` §6。

### 11.12 修改成员部门 / 科室 / 删除成员

- 成员不提供硬删除，只能停用（保留任务与工时）；如确需物理删除，需先处理 RESTRICT 外键并重写 `UserService`、测试与前端。
- 调部门 / 科室：`UserService.UpdateAsync` 事务内用 `ExecuteUpdate` 同步 `tasks / task_status_history / work_logs / board_snapshots` 的 `department_id + section_id`；提交后刷新快照并失效缓存。修改 `section_id` 时同时更新 `department_id` 为新科室所属部门。
- 部门 / 科室停用保护：存在启用成员时 409；UI 需展示内联错误（`getErrorMessage` 本地化）。

### 11.13 修改会议纪要 / 待办规则

- 入口：`MeetingService`（权限与状态）、`MeetingDtos`（前后端字段同步）、`MeetingExportService`（Excel / Word 列与排版）、`Requirements: tests/RdCenter.Tests/Integration/Round4Tests.cs`、`frontend/src/pages/MeetingsPage.tsx` + `MeetingTodoBoard.tsx`。
- 新增状态时同步：`Domain/MeetingStatuses.cs`、`lib/meeting.ts` 标签、`i18n/en.ts`、Excel/Word 导出映射与前端状态选择器、CSS `.todo-status-pill`。

### 11.14 调整领导关系 / 批量操作

- 领导字段在 `User` / `AppDbContext`（两个自引用一多关系必须显式 `WithMany(u => u.DirectReports)` / `IndirectReports`，否则 EF 可能误判一对一生成唯一索引）；`UserService` 批量修改、`UserFormModal` / `TeamPage`。
- 新增可批量修改的成员属性时：`UserBatchChanges` DTO → `UserService.BatchUpdateAsync` 校验 / 快照同步 → `TeamPage` 批量弹窗 → `Round4Tests` 增加保护用例。

### 11.15 构建 Windows 安装包

- 修改安装逻辑：`installer/install-service.ps1`（建库账号 / 配置 / 服务 / 防火墙 / 健康检查）与 `installer/RdCenterTaskManagement.iss`（向导页、参数解析、JSON 配置、停旧服务、卸载脚本）；修改后先做 PowerShell 语法解析再 `ISCC` 编译。
- 安装包内载荷为自包含 win-x64 发布（`dist/installer-app`，含 `mysql/` 内置 MySQL 运行时），修改后端、前端、`deploy/` 下部署脚本或 MySQL 运行时清单后必须重新执行 `scripts\build-installer.ps1` 再分发；`scripts\build-installer.ps1` 会把 `deploy/*` 与 `dist/mysql-runtime` 复制到载荷并同时生成局域网自包含部署包 `dist/rd-center-task-management-lan-win-x64.zip`。`prepare-mysql-runtime.ps1` 只复制运行时所需文件（`mysqld.exe` / `mysql.exe` / `mysqldump.exe` / `mysqladmin.exe`、`libcrypto/libssl/libprotobuf-lite/libmecab`、VC 运行库、`share/charsets`、`share/english/errmsg.sys`、`lib/plugin` 与 `LICENSE`）；若升级本机 MySQL 来源目录需相应调整该脚本文件清单。
- 修改监听地址逻辑时：`appsettings.json` 的 `Urls` 是默认值，进程模式 `server-control.ps1` 通过命令行 `--urls` 覆盖（优先级最高，确保修改 `deploy-config.ini` 端口重启即生效）；Windows 服务模式通过 `deploy.bat` / 安装脚本重写 `appsettings.Production.json` 的 `Urls`。健康检查统一使用 `127.0.0.1`（绑定 `0.0.0.0` 时避免 localhost 解析到 IPv6 失败）。
- 勿在自动化环境中未经确认地静默执行安装程序或管理员部署（会注册自启动服务、写防火墙、创建数据库账号）；普通权限 `DEPLOY_MODE=process` 可在自动化环境安全验证部署脚本（只管理 PID 文件中的 `RdCenter.Api*` 进程，不触碰 MySQL 服务）。

### 11.16 升级新版本 / 修改迁移时的数据保护

- 新版本只允许新增 EF 迁移，不要修改已发布迁移或写包含 `DROP/TRUNCATE/DELETE` 业务数据的迁移；新增业务表须带 `department_id` 与可空外键（SET NULL）以兼容存量数据。
- 若需改动已有列类型/重命名，先在迁移里做回填与新列双写，再在后续版本清理，并保持升级前自动备份开启。
- 本地验证升级：先备份，使用非破坏性的构建/重启流程；切勿对保存真实数据的 `rd_center_tasks` 执行 `reset-demo-data.sql`。自动化 E2E 测试如需重置，只应使用空的开发/演示数据库或单独测试库。
- 修改启动/安装逻辑后运行：`dotnet test backend/RdCenter.sln --filter UpgradePreservationTests`；并用 PowerShell 语法解析检查 `scripts/backup-database.ps1`、`scripts/upgrade-local.ps1`、`installer/install-service.ps1`。

## 12. 设计决策记录（为什么这样选）

| 决策 | 选择 | 理由 |
| --- | --- | --- |
| 看板读性能 | 物化表 `board_snapshots` + 后台 60s 刷新 + 可选 Redis | 2000 人晨会高频读取不压垮 MySQL；写路径即时刷新保证一致 |
| 工时真相源 | `work_logs` + MySQL 触发器维护 `tasks.actual_hours` | 任何写入路径都无法绕过聚合；避免应用层漏算 |
| 任务归属 | 任务显式保存 `department_id/section_id`，由负责人决定并同步 | 历史报表可按当时归属统计；成员调动不破坏历史 |
| 科室模型 | 独立 `sections` 表（隶属部门，名称部门内唯一） | 支持软件一科~四科、硬件开发一科等任意配置，不用枚举 |
| 令牌失效 | JWT 携带 `tv`，每次请求回查 `active + token_version` | 无状态同时实现停用 / 改密 / 复位即时失效 |
| 人员选择 | 远程模糊搜索 `UserPicker`（服务端分页 20 条）+ Portal 下拉 | 人员上千时下拉不可用；Portal 避免弹窗裁剪 |
| 新增页文字 | 中文原文作 i18n key + `en.ts` 回退 | 不改造所有 JSX key 命名即可渐进国际化，中文即文档 |
| 皮肤 | `data-theme` + 全部 CSS 变量覆盖（非硬编码色） | 一套组件三套观感；图表颜色保持校验过的配色 |
| 导出 | ClosedXML 0.105.1 + PDFsharp-MigraDoc 6.2.4 + 自研字体解析 | 纯 .NET 无外部进程；6.5.x license 异常故锁 6.2.4；Windows 字体解析保证中文 PDF |
| 报表查询范围 | day/custom ≤366 天；month/year ≤1825 天；趋势 ≤3660 天 | 限制单次聚合规模，保护数据库；默认范围符合日常查看习惯 |
| 权限模型 | 三档最小角色 + 服务层回查最新用户 | 简单可靠；避免 RBAC 过度设计 |
| 项目模型 | `projects` 以项目为单位存客户名称 / 项目代号 / 项目编号，代号与编号全局唯一；`tasks.project_id` 可空（兼容历史任务，防止未配置项目时阻塞任务创建） | 满足按客户项目关联统计与展示；升级不破坏存量数据 |
| 负荷分组 | 共享分组（创建者或管理员维护，成员可查看），任意登录用户可建组并批量筛选添加成员 | 支持科室、项目组、部门或临时攻坚组等任意视角，不引入复杂组织权限 |
| 负荷计划口径 | 复用 `WorkloadCalculator.DailyPlannedHours` 逐日计算，月/季/年/任意时段按区间日均工时判定颜色 | 与敏捷看板计划口径一致，避免第二套计划公式；日均阈值对长周期仍然合理 |
| 负荷与看板分离 | 负荷管理单独 API 与页面，不写入 `board_snapshots`，按范围和成员实时计算（≤366 天 / 按年 ≤1825 天） | 负荷需要任意分组与多粒度，物化快照难以覆盖；限制范围保证性能 |
| 领导关系建模 | 自引用 `users` 两列（N+1 / N+2）并显式配置 `WithMany(DirectReports/IndirectReports)` | 满足按人汇报链与领导可见下属待办；避免 EF 误判一对一唯一索引（曾在测试中暴露并修正） |
| 会议待办看板 | 独立接口 `/api/meetings/todo-board/{userId}` 按当前查看者实时计算 `own/直接下属/间接下属 + 相关会议纪要`，不写入 `board_snapshots` | 待办需要按人 + 下属聚合与权限计算，实时查询规模小；与任务快照解耦 |
| 成员批量修改作用域 | 支持 `ids` 与 `selectAll + 当前筛选`；前端另提供 `search-ids` 支持反选 | 满足“针对查询出来的条目批量选择和反选”；避免分页遗漏；批次数量以管理员操作范围可控为前提 |
| 会议纪要导出 | Excel 使用 ClosedXML（4 表），Word 使用 OpenXML 手工构建 .docx（不引入额外文档库） | ClosedXML 已依赖 OpenXML；满足 Excel 与 Word 双格式且无新增原生依赖 |
| Windows 安装包 | Inno Setup + 自包含 win-x64 + PowerShell 初始化脚本 + Windows 服务宿主 | 目标服务器无需安装 .NET；向导收集 MySQL / 管理员 / 端口后一键完成建库、服务、防火墙与健康检查，支持静默参数（含 `/LISTENHOST=`） |
| 局域网监听与部署脚本 | 默认 `Urls=http://0.0.0.0:5080`；`deploy-config.ini` + `deploy/scripts/*.ps1` 可配置化；管理员注册 Windows 服务，普通权限使用后台进程 + `--urls` | 满足局域网内其他电脑访问；默认监听所有网卡、健康检查用 127.0.0.1；端口/监听地址可配置且进程模式重启即时生效；无管理员权限也能一键部署 |
| 内置 MySQL 一键部署 | 安装包 / 局域网自包含包内置 MySQL 8.0 最小运行时（约 87 MB），默认 `DB_MODE=embedded`；内置 MySQL 仅监听 `127.0.0.1:3307`，安装包注册 Windows 服务 `RdCenterMySQL`，数据在 `ProgramData\RdCenterTaskManagement\mysql-data`（便携包 `mysql-data\`），root 密码保存到受保护文件；应用升级前用内置 mysqldump 备份；通过 `deployment-mode.txt` 阻止误切数据库模式 | 目标电脑无需预先安装 MySQL 或 .NET，真正一键部署；数据目录升级/卸载保留；健康检查与 MySQL 进程操作均有超时控制，避免安装卡死 |
| 升级数据保护 | 迁移前自动 mysqldump 备份（默认备份失败即中止）+ 种子仅空库写入 + 安装包升级强制备份并保留 JWT + 本地升级脚本前后行数校验 + reset 脚本非演示数据守卫 | 用户需持续迭代版本；必须保证上一版本成员、任务、工时、项目、会议等数据在升级后完整继承与展示 |

## 13. 已知边界、技术债与后续路线

### 当前边界（有意为之）

- 暂不做：甘特图、复杂 RBAC、微服务、多租户计费、消息通知中心、移动端专门适配；无富文本内嵌图片 / 附件在线预览（附件仅鉴权下载）；无刷新令牌 / 忘记密码邮件（管理员可改密 / 复位）；无实时推送（60s 轮询 + 写后刷新）；无成员硬删除。
- 报表与趋势在请求期直接聚合 `tasks / work_logs`（按时间范围与用户筛选，有索引支撑）；2000 人高频使用时建议迁移到只读副本或预聚合表（见 §11.11）。
- 部门/科室/成员姓名等业务数据为数据库中持久化内容，英文界面下不翻译（属数据而非界面文案）；界面标签、状态、角色、周期、提示均已双语。

### 技术债 / 风险清单（按优先级）

1. **报表聚合扩展性**：当前按筛选范围内任务/工时明细 + 分组聚合，时间范围大（按年 5 年、全员）时响应变慢；数据量到百万级后需预聚合或只读副本。负荷管理同样按用户逐日计算计划工时，全员 + 5 年范围在 2000 人规模下开销较大，后续可缓存或按分组预计算。
2. **PDF 字体依赖**：依赖服务器字体文件；Linux 容器化时需额外提供字体并调整 `ChineseFontResolver` 路径。
3. **看板后台任务单实例假设**：多实例部署需确保只有 1 个实例开启后台刷新（文档已注明，尚未做分布式锁）。
### 技术债 / 风险清单（按优先级）无审计日志**：状态流转有历史；成员管理、登录、权限变更、密码复位未单独审计（规模化合规时补充）。
5. **前端 bundle 约 578KB**：可做路由级代码分割（React.lazy）降低首屏体积，当前未做。
6. **看板/汇总/报表的全员可见口径**：登录用户均可查看全员数据（第一轮既定口径）；若需部门隔离需在服务层加范围过滤。
7. **Excel/PDF 导出为同步请求**：超大范围为长请求；后续可改为后台任务下载。

## 14. 本轮交付与验证记录（第二轮）

### 环境与工具（本机）

- Windows 11，.NET SDK 8.0.428；Node v24.14.1 / npm 11.18.0；MySQL 8.0.27（`D:\TOOLS\MySQL\MySQL Server 8.0`，账号 `rd_app`，本地密码保存在未提交的 `local-env.bat` / `appsettings.Local.json` 中）；`dotnet-ef 8.0.34`（`D:\TOOLS\dotnet-tools`）；Chrome（`D:\TOOLS\chrome-win\chrome.exe`）。
- 本机未安装 IIS 与 Redis：IIS 以 `dist/publish` + Production 单站点冒烟验证；Redis 以接口/内存替身测试。

### 已完成模块与改动（按层）

- **数据库**：新增 `sections`、`system_settings`；`departments.active/sort_order`；`users.section_id/token_version`；`tasks/work_logs/task_status_history/board_snapshots.section_id`；新索引；迁移 `AddSectionsConfigAndReports` 含默认科室/回填/默认联系信息。
- **后端**：部门/科室配置（`ConfigService`、`ConfigController`、公开 `DepartmentsController`）；联系信息（`SystemSettingService`、`SystemController` 匿名 GET、`ConfigController` 管理）；成员远程搜索与密码修改/复位（`UserService`、`UsersController`）；任务高级/模糊查询与科室派生；工时模糊/部门/科室/用户查询；个人趋势（`PersonTrendService`、`BoardController` trend）；系统报表与导出（`ReportService`、`ReportExportService`、`ChineseFontResolver`、`ReportsController`）；JWT `tv` 校验；演示数据扩展为 4 部门 / 10 科室 / 15 人 / 36 任务 / 28 工时。
- **前端**：新品牌「研发中心北辰管理系统」；三套皮肤（松墨/海盐/暖砂）与中英文切换；登录页偏好控件与联系方式；看板粘性顶部标题与 `PersonTrendPanel`/`TrendChart`；任务页模糊 + 高级查询 + `UserPicker` + 科室列；工时日志模糊/成员/部门/科室筛选；汇总页 `UserPicker` 与本地化标签；成员管理（服务端搜索分页、科室、`PasswordResetModal`、`UserFormModal` 科室联动）；系统配置四分区；系统报表页（筛选/图表/明细/Excel & PDF 导出）；联系我们；`en.ts` 600 条映射；样式 `styles/new-features.css` 与主题变量；单测 36；E2E 重写为 33 张截图。
- **脚本/文档**：`reset-demo-data.sql` 清空 `sections/system_settings`；README / DEPLOYMENT / 本地图更新；`docs/screenshots` 重新拍摄 33 张。

### 验证记录（第四轮完成时）

- 后端：`dotnet test backend/RdCenter.sln` → **97 通过 / 0 失败**（57 单元 + 40 集成，真实 MySQL；含 Round4Tests 4 个集成用例与 UpgradePreservationTests 4 个升级数据保护用例）。
- 前端：`npm run typecheck` 通过；`npm test` → **39 通过 / 0 失败**（7 文件）；`npm run build` 通过。
- 端到端：`node e2e/smoke.mjs` → **SMOKE PASSED**（无浏览器控制台错误）；`node e2e/round4.mjs` → **ROUND4 SMOKE PASSED**（无浏览器控制台错误，Excel / Word 真实下载，45 张截图输出）。
- 开发库：重置后由 `DemoDataSeeder` 灌入 4 部门 / 10 科室 / 4 客户项目 / 2 负荷分组 / 15 成员（含 N+1/N+2 领导）/ 36 任务 / 28 条工时 / 4 会议纪要 / 10 待办。
- 发布：`dist/publish` 与 zip 重建并通过 Production 单站点冒烟；自包含安装载荷 `dist/installer-app` 通过 Production 冒烟。
- 安装包：`dist/RdCenterTaskManagement-Setup-1.0.0.exe` 编译成功（约 48 MB）；`install-service.ps1` / `uninstall-service.ps1` 通过 PowerShell 语法解析；**未在本机执行实际安装向导**（自动化环境安全策略禁止执行带提权、服务、防火墙与 ExecutionPolicy 绕过动作的安装程序），需管理员手动验证安装 / 卸载。
- 数据安全修复（第五轮）：从 MySQL binlog 恢复此前被误清空的用户数据（新增成员 汤兴春/杨瀚海、4 个客户项目、5 个任务及其流转与 3 条工时、部门/科室/成员改名与 1 名成员调科室等）；新增 `DatabaseBackup`、种子守卫、`upgrade-local.ps1`、`backup-database.ps1`、`upgrade-system.bat`、安装包升级备份、`reset-demo-data.sql` 守卫；后端测试 **97 通过 / 0 失败**。

### 本轮产出的关键文档

- `README.md`：能力总览、演示账号、安装包说明、验证结果与设计口径。
- `docs/DEVELOPMENT_MAP.md`：本文件。
- `docs/DEPLOYMENT.md`：部署手册（IIS + Windows 安装包）。
- `installer/README-INSTALL.txt`：安装向导、静默安装与运维说明。
- `docs/screenshots/01-login.png` … `45-config-batch.png`（45 张）。

## 15. 维护约定

- 任何行为变化必须同时更新：服务/组件 + 对应测试（后端集成测试或前端单测）+ 本文件相关章节；影响部署/配置时更新 `DEPLOYMENT.md` 与 `README.md`。
- 不得把看板聚合逻辑写进前端组件，不得让 GET 接口实时全表聚合 `tasks/work_logs`（除趋势/报表按范围查询外）。
- 不得绕过 `work_logs` 直接修改 `tasks.actual_hours`；不得在应用层保存会话；用户上传文件只能通过 `AttachmentService` 以随机文件名写入 `Attachments:UploadDirectory`，不得信任原始文件名拼接路径。
- 一级功能模块命名保持四字对齐（当前：敏捷看板、会议纪要、任务管理、工时日志、工时汇总、负荷管理、系统报表、成员管理、系统配置、使用说明、联系我们）；新增模块也沿用四字命名。
- 新增带 `department_id` 的业务表（会议 / 待办 / 进展均遵循）；会议纪要等全局可读数据的权限在服务层按创建者 / 负责人 / 管理员判定，前端按钮按接口返回的 `canEdit/canClose/canReassign` 显示。
- 新增 `t('...')` 必须补 `en.ts`；新增颜色/皮肤必须走 CSS 变量；新增业务表必须带 `department_id` 并冗余 `section_id`（如需按科室统计）；全局配置/跨部门协作表（如 `projects`、`load_groups`）需说明其全局性例外。
- 项目信息在任务、看板、工时、负荷与报表新增字段时需同步关联展示；负荷阈值（<9 / >10 / >13）集中在 `LoadLevels` 前后端保持一致（前端显示后端返回的等级，不重复计算阈值）。
- 提交前跑：`dotnet test`、`npm run typecheck && npm test && npm run build`；涉及交互/新功能时在**独立临时演示库**（如 `rd_center_tasks_e2e_r6`）跑 E2E 并更新截图，切勿对含真实用户数据的开发库执行重置或写入型 E2E。
- 不要捏造验证结果：文档中的“通过”必须对应实际执行输出。

## 16. 第六轮（v1.1.0）交付与验证记录

### 改动清单
- **版本**：新增根目录 `VERSION`（`1.1.0`）；`frontend/vite.config.ts` 注入 `__APP_VERSION__`（`lib/version.ts`）；`backend/Directory.Build.props` 读取 `VERSION` 写入程序集信息版本；`SystemSettingService.AppVersion` → `ContactDto.Version`；`frontend/package.json` 与 `installer/RdCenterTaskManagement.iss` 同步 `1.1.0`。
- **登录页**：移除 `.poster-lead` 「每天站会，按人过进展。」及对应 CSS，标题顶距归零。
- **联系我们**：「关于本系统」标题旁增加版本徽标 `当前版本 v1.1.0`（`ContactPage`）。
- **富文本**：`lib/richText.ts`、`RichTextEditor.tsx`、`RichTextView.tsx`；`TaskFormModal`、`TaskDetailModal`、`TaskFormModal` 附件区、`MeetingFormModal`、`MeetingTodoCreateModal`、`MeetingTodoEditModal`、`MeetingsPage`、`MeetingTodoBoard`、`TasksPage` 列表摘要（纯文本）全部接入；后端 `RichTextSanitizer` + `ServiceSupport.OptionalRichText` + `TaskService` / `MeetingService` 保存净化与长度限制；`MeetingExportService` 导出前转纯文本。
- **附件**：新实体 `Attachment`（`attachments` 表，含 `department_id`）、`AttachmentOptions`、`AttachmentService`、`AttachmentsController`、迁移 `20261217032936_AddRichTextAndAttachments`（`longtext` 列 + 新表）、`appsettings.json` `Attachments` 段；`TaskDto` / `MeetingMinuteDto` / `MeetingTodoDto` / `MeetingMinuteBriefDto` 携带 `attachments`；`TaskService` / `MeetingService` 删除对象时级联清理附件；前端 `types.ts` / `endpoints.ts` / `client.ts`（支持 FormData）/ `lib/attachment.ts` / `AttachmentManager.tsx`。
- **脚本与安装包**：`start-system.bat` 设置 `Attachments__UploadDirectory=%ROOT%uploads` 并提示附件目录；`.gitignore` 增加 `uploads/`；`installer/install-service.ps1` 写入 `Attachments` 配置（默认 `C:\ProgramData\RdCenterTaskManagement\uploads`，升级沿用旧 `Attachments.UploadDirectory`）；`scripts/build-installer.ps1` 构建前从 `VERSION` 同步 `.iss` 版本；`scripts/reset-demo-data.sql` 清空列表增加 `attachments`（仍带非演示数据守卫，未对开发库执行）；`installer/README-INSTALL.txt` / `README.md` / `docs/DEPLOYMENT.md` / 本文件同步更新。
- **测试**：后端新增 `RichTextAttachmentTests`（4）与 `UpgradePreservationTests.DemoDataSeeder_SeedsFreshDatabase_WhenOnlyDefaultContactSettingsExist`（1，修复全新库因迁移默认联系信息导致跳过演示种子的问题）；前端新增 `lib/richText.test.ts`（5）；新增 `e2e/round6.mjs`。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **102 通过 / 0 失败**（57 单元 + 45 集成，真实 MySQL 测试库；迁移 `AddRichTextAndAttachments` 已应用）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **44 通过 / 0 失败**（8 文件）；`npm run build` 通过（JS 约 804 KB / CSS 约 127 KB）；缺少/重复 i18n key 检查为 0（词典 1197 条）。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r6` + API :5082（全新演示数据）运行 `BASE_URL=http://localhost:5082 node e2e/round6.mjs` → 通过且无浏览器 console/pageerror；验证后已停止临时 API 并删除临时库与临时上传目录，未触碰开发库数据。本轮未对含真实数据的开发库运行 `smoke.mjs` / `round4.mjs`。
- 开发库增量迁移验证：`start-system.bat --no-browser` 检测到 1 个待执行迁移，先自动备份到 `backups/rd_center_tasks-before-migration-1m-20261217-114811.sql`（95170 字节），再应用 `20261217032936_AddRichTextAndAttachments`；升级后核对：成员 17、部门 5、任务 41、工时 31、项目 8、会议纪要 4、会议待办 10、科室 10、附件 0，全部与升级前一致；演示种子被守卫跳过（成员 17 / 部门 5 / 任务 41 / 工时 31 / 项目 8 / 负荷分组 2 / 会议纪要 4）。当前本地 API http://localhost:5080 运行 v1.1.0。
- 发布与安装包：`dist/publish`、`dist/rd-center-task-management.zip`（9.16 MB）、`dist/installer-app` 重建；`ISCC.exe installer/RdCenterTaskManagement.iss` 编译成功生成 `dist/RdCenterTaskManagement-Setup-1.1.0.exe`（约 46 MB）；自包含载荷 `dist/installer-app/RdCenter.Api.exe` 以 Production 模式在 :5083 冒烟：`/api/health` 200、`/api/system/contact` 返回 `"version":"1.1.0"`、首页 `<title>研发中心北辰管理系统</title>` 正常；`install-service.ps1` / `build-installer.ps1` / `build-release.ps1` / `upgrade-local.ps1` / `backup-database.ps1` 通过 PowerShell 语法解析；受自动环境安全策略限制，**未在本机运行安装向导**（提权 / 服务 / 防火墙），需管理员手动验证安装与卸载。
- 已知未在本轮复测项：`e2e/smoke.mjs`、`e2e/round4.mjs`（需全新演示库；本轮为避免影响开发库真实数据未执行）；IIS / Redis 真实服务部署未在本机执行（沿用既有 Production 单站点与内存缓存验证）。

## 17. 第七轮（v1.2.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss` 同步 `1.2.0`；后端 `Directory.Build.props` 自动读取 `VERSION`，`/api/system/contact.version` 返回 `1.2.0`，「联系我们 → 关于本系统」显示 `v1.2.0`。
- **登录页每日寄语跑马灯**：`lib/dailyQuote.ts`（30 条互不重复中文寄语 + 按 YYYY-MM-DD UTC 日序号取模的 `getDailyQuote`）、`LoginPage` 将原静态双行标题替换为 `.poster-marquee` 双段无缝滚动；`styles/round7.css` 定义 `poster-marquee-flow` 动画、悬停暂停、`prefers-reduced-motion` 静止展示；`en.ts` 补齐 30 条英文释义。
- **敏捷看板报表视图**：后端 `BoardAnalyticsService` + `BoardAnalyticsDtos` + `GET /api/board/analytics?departmentId=`（任务状态计数 / 在办 / 逾期，会议待办状态计数 / 逾期，按部门分组计数，未知部门 400）；前端 `BoardPage` 新增「人员看板 / 报表视图」切换，`BoardAnalyticsPanel` 展示任务与待办 KPI 概览、`StatusDonutChart` SVG 环形饼图（状态分布）、`DepartmentStatusBars` 按部门堆叠横向柱状图（带图例、占比、悬停 / 聚焦明细、可访问标签）、统计范围部门筛选与刷新；查询键 `['board','analytics',departmentId]` 随 `['board']` 失效与 60 秒轮询刷新。
- **可配置会议类型**：新增实体 `MeetingTypeConfig`（表 `meeting_types`：`id, code, name, active, sort_order, is_system, created_at, updated_at`；`code` / `name` 唯一索引、`(active, sort_order)` 索引；全局配置表，与 `projects` / `load_groups` 同属例外）；`MeetingTypeService` 提供公开启用选项、管理员 CRUD / 批量 / 删除规则与会议校验解析；新增 `MeetingTypesController`（`GET /api/meeting-types` 登录返回启用项）与 `ConfigController` 路由（`GET/POST /api/config/meeting-types`、`PUT/DELETE /api/config/meeting-types/{id}`、`POST /api/config/meeting-types/batch-update`）；`MeetingService` 新建只允许启用类型、编辑可保留原停用类型，列表 / 导出筛选按配置表校验，DTO 增加 `MeetingTypeName`；前端 `MeetingFormModal` 与 `MeetingsPage` 下拉改为读取 `/api/meeting-types`（仅启用项），`MeetingTodoBoard` / 会议卡片显示配置名称；`SystemConfigPage` 新增「会议类型」Tab（搜索、新增 / 编辑弹窗、系统内置标记、引用会议数、删除未引用自定义类型确认、全选 / 反选 / 清空与批量启停 / 批量排序）。
- **会议主持人必填**：`MeetingMinute.Host`（`varchar(100)` NOT NULL）；`SaveMeetingMinuteRequest.Host`、`MeetingMinuteDto.Host`、`MeetingMinuteBriefDto.Host`；`MeetingService` 创建 / 更新使用 `ServiceSupport.RequireText(req.Host, "会议主持人", 100)`；前端 `MeetingFormModal` 在参会人员上方新增必填「会议主持人」（新建默认当前登录人姓名，可修改），`MeetingsPage` 卡片元信息与 `MeetingTodoBoard` 会议纪要卡片展示主持人；Excel 导出会议纪要工作表新增「主持人 / Host」列，Word 元信息新增主持人；关键词搜索包含主持人。
- **数据库迁移**：`20261219090420_AddMeetingTypesAndHost`——加宽 `meeting_minutes.meeting_type` 到 `varchar(64)`、新增 `meeting_minutes.host`（NOT NULL DEFAULT ''）、新建 `meeting_types` 表与索引；随后用原创建人姓名回填全部历史会议主持人，并以幂等 SQL 写入 4 个默认会议类型（部门会议 / 科室会议 / 项目组会议 / 其它会议）。全部为增量变更，历史数据完整保留。
- **演示数据与测试**：`DemoDataSeeder` 为 4 条演示会议补充主持人（林知远 / 周明哲 / 梁志远 / 苏晚晴）；`TestInfrastructure.ResetAsync` 截断并重建 4 个默认会议类型；`Round4Tests` / `RichTextAttachmentTests` 会议载荷补充 `host`；新增 `Round7Tests`（2）；前端新增 `dailyQuote.test.ts`（3）与 `BoardAnalyticsCharts.test.tsx`（4）；新增 `e2e/round7.mjs`。
- **文档与发布**：`README.md`、`docs/DEPLOYMENT.md`、`installer/README-INSTALL.txt` 与本文件同步 v1.2.0；重新构建 `dist/publish`、`dist/rd-center-task-management.zip`、`dist/installer-app` 与 `dist/RdCenterTaskManagement-Setup-1.2.0.exe`；提交推送 main、打 tag `v1.2.0` 并在 GitHub 创建 Release（附安装包与压缩包）。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **104 通过 / 0 失败**（57 单元 + 47 集成，真实 MySQL 测试库；迁移 `AddMeetingTypesAndHost` 已应用）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **51 通过 / 0 失败**（10 文件）；`npm run build` 通过（JS `index-DQxIT0IC.js` 836716 字节，CSS `index-CtDiEm7Z.css` 133279 字节）；i18n 词典 1294 条、无重复与缺失 key。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r7` + API :5082 运行 `BASE_URL=http://localhost:5082 node e2e/round7.mjs` → 全部 5 项通过且无浏览器 console/pageerror；验证后已停止临时 API 并删除临时库与临时上传目录，未触碰开发库数据。本轮未对含真实数据的开发库运行 `smoke.mjs` / `round4.mjs` / `round6.mjs`。
- 开发库增量迁移验证：`start-system.bat --no-browser` 检测到 `AddMeetingTypesAndHost` 待执行迁移，先自动备份到 `backups/rd_center_tasks-before-migration-1m-20261219-171259.sql`（178821 字节），再应用迁移；升级后核对：成员 18、部门 7、任务 42、工时 31、项目 9、负荷分组 4、会议纪要 6、会议待办 14 均与升级前一致；`meeting_types` 生成 4 个默认类型；原 6 条会议 `host` 已回填（`host=''` 为 0 条）；演示种子被守卫跳过（成员 18 / 部门 7 / 任务 42 / 工时 31 / 项目 9 / 负荷分组 4 / 会议纪要 6）；当前本地 API http://localhost:5080 运行 v1.2.0。
- 发布与安装包：`dist/publish` 与 `dist/rd-center-task-management.zip`（9647910 字节，约 9.2 MB）、`dist/installer-app` 重建；`ISCC.exe installer/RdCenterTaskManagement.iss` 编译成功生成 `dist/RdCenterTaskManagement-Setup-1.2.0.exe`（48508690 字节，约 46.26 MB）；自包含载荷 `dist/installer-app/RdCenter.Api.exe` 以 Production 模式在 :5083 冒烟：`/api/health` 200、`/api/system/contact` 返回 `"version":"1.2.0"`、新库迁移后 `meeting_types` 4 条、首页 `<title>研发中心北辰管理系统</title>` 正常；受自动环境安全策略限制，**未在本机运行安装向导**（提权 / 服务 / 防火墙），需管理员手动验证安装与卸载。
- 已知未在本轮复测项：`e2e/smoke.mjs`、`e2e/round4.mjs`、`e2e/round6.mjs`（需全新演示库；本轮为避免影响开发库真实数据未执行）；IIS / Redis 真实服务部署未在本机执行。

## 18. 第八轮（v1.3.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss` 同步 `1.3.0`；后端 `Directory.Build.props` 自动读取 `VERSION`，`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.3.0`。
- **报表视图高级查询**：
  - 后端 `BoardAnalyticsResponse` 扩展 `SectionId/SectionName/AssigneeId/AssigneeName/GroupId/GroupName` 与 `Members[]`（`BoardMemberAnalyticsDto`：成员 + 部门 / 科室 + 任务 / 待办各状态计数）；`BoardAnalyticsService.GetAsync(departmentId, sectionId, assigneeId, groupId)` 支持任意组合过滤（任务与待办均按 `DepartmentId` / `SectionId` / `AssigneeId` 及负荷分组成员交集 `groupMemberIds.Contains(AssigneeId)` 过滤），校验部门 / 科室从属关系、人员、负荷分组存在性，返回按部门与按人员两个维度的状态计数；分组筛选无部门 / 科室条件时包含全部分组成员零值行，人员筛选时固定展示该成员，空分组返回零数据。
  - `BoardController` `GET /api/board/analytics` 新增 `sectionId`、`assigneeId`、`groupId` 查询参数；`frontend/src/api/types.ts` / `endpoints.ts` 同步 `boardApi.analytics({departmentId, sectionId, assigneeId, groupId})`。
  - 前端 `BoardAnalyticsPanel` 新增「高级查询」按钮与面板：远程模糊人员选择器 `UserPicker`（受当前部门 / 科室条件联动）、部门下拉、科室级联下拉、负荷分组下拉（`loadApi.groups()`，含任意自建分组及人数）、条件计数徽标、清空筛选 / 重置高级条件；顶部显示「当前范围：人员 / 部门 / 科室 / 分组」摘要；新增按人员任务与待办堆叠柱状图（`DepartmentStatusBars` 复用并支持 `scrollable` 滚动）；查询键 `['board','analytics',{...}]` 变化即时重新匹配并保留上一帧数据（`keepPreviousData`），仍随 `['board']` 失效与 60 秒轮询。
- **登录页副标题每日短句**：`lib/dailyQuote.ts` 新增 `DAILY_SHORT_QUOTES`（30 条 ≤20 字短句）与 `getDailyShortQuote` / `getDailyShortQuoteIndex`（与主标题共用 UTC 日序号取模，30 天一轮回、每天不重样）；`LoginPage` 将原两行说明替换为单句 `dailyShortText`，`en.ts` 补充 30 条英文翻译；`dailyQuote.test.ts` 新增 2 项测试。
- **样式**：新增 `styles/round8.css`（范围摘要行、高级查询面板间距、人员图表滚动区、卡片范围徽标截断）并在 `main.tsx` 引入。
- **测试与文档**：新增 `Round8Tests`（1）；新增 `e2e/round8.mjs`；更新 `README.md`、`docs/DEPLOYMENT.md`、`installer/README-INSTALL.txt`、本文件；重新构建 `dist/publish`、`dist/rd-center-task-management.zip`、`dist/installer-app`、`dist/RdCenterTaskManagement-Setup-1.3.0.exe`；提交推送 main、打 tag `v1.3.0` 并创建 GitHub Release（附安装包与压缩包）。本轮无数据库结构变更，无新增迁移。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **105 通过 / 0 失败**（57 单元 + 48 集成，真实 MySQL 测试库）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **53 通过 / 0 失败**（10 文件）；`npm run build` 通过（JS `index-DM6JVFNX.js` 846530 字节，CSS `index-7ZQZTjaC.css` 133999 字节）；i18n 词典 1347 条、无重复与缺失 key。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r8` + API :5082 运行 `BASE_URL=http://localhost:5082 node e2e/round8.mjs` → 全部 5 项通过且无浏览器 console/pageerror；验证后已停止临时 API 并删除临时库与临时上传目录，未触碰开发库数据。本轮未对含真实数据的开发库运行 `smoke.mjs` / `round4.mjs` / `round6.mjs` / `round7.mjs`。
- 开发库核对：本轮无迁移；成员 18、部门 7、任务 42、工时 31、项目 9、负荷分组 4、会议纪要 6、会议待办 14、会议类型 4 保持不变；演示种子被守卫跳过；本地 API http://localhost:5080 运行 v1.3.0。
- 发布与安装包：`dist/publish` 与 `dist/rd-center-task-management.zip`（9659051 字节，约 9.21 MB）、`dist/installer-app` 重建；`ISCC.exe installer/RdCenterTaskManagement.iss` 编译成功生成 `dist/RdCenterTaskManagement-Setup-1.3.0.exe`（48516913 字节，约 46.27 MB）；自包含载荷 `dist/installer-app/RdCenter.Api.exe` 以 Production 模式在 :5083 冒烟：`/api/health` 200、`/api/system/contact` 返回 `"version":"1.3.0"`、首页 `<title>研发中心北辰管理系统</title>` 正常；受自动环境安全策略限制，**未在本机运行安装向导**（提权 / 服务 / 防火墙），需管理员手动验证安装与卸载。
- 已知未在本轮复测项：`e2e/smoke.mjs`、`e2e/round4.mjs`、`e2e/round6.mjs`、`e2e/round7.mjs`（需全新演示库；本轮为避免影响开发库真实数据未执行）；IIS / Redis 真实服务部署未在本机执行。

## 19. 第九轮（v1.4.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss` 同步 `1.4.0`；后端 `Directory.Build.props` 自动读取 `VERSION`，`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.4.0`。
- **任务管理报表视图**：
  - 后端新增 `Contracts/TaskAnalyticsDtos.cs`（`TaskStatusAnalyticsDto`、`TaskOverdueAnalyticsDto`、`TaskDepartmentAnalyticsDto`、`TaskAssigneeAnalyticsDto`、`TaskProjectAnalyticsDto`、`TaskAnalyticsResponse`）；`TaskService` 抽取 `ApplyFilters` 与列表查询共用全部筛选与校验（关键词、部门、负责人、状态 / 多选状态、科室、项目、逾期、负责人 / 部门模糊、截止日期范围），新增 `GetAnalyticsAsync` 动态汇总任务状态 / 在办 / 逾期、逾期拆分（已逾期 / 在办未逾期 / 已完成）、按部门 / 负责人 / 项目分组计数（未关联项目 `key=none`，名称返回「未关联项目」），并回填筛选对象名称；`TasksController` 新增 `GET /api/tasks/analytics`（参数与列表一致，不含分页）。
  - 前端 `endpoints.ts` 提取 `taskQueryParams`、新增 `tasksApi.analytics`；`TasksPage` 顶部新增「任务列表 / 报表视图」切换（`aria-label="任务管理视图"`），报表视图复用现有筛选栏与高级查询面板并挂载 `TaskAnalyticsPanel`（列表查询在报表视图不请求、不显示列表计数）；`TaskAnalyticsPanel` 展示任务概览 KPI（总数 / 在办 / 阻塞 / 完成 / 逾期）、任务状态分布与逾期情况分布饼图、按部门 / 按负责人 / 按项目任务状态堆叠柱状图（负责人 / 项目图表支持滚动）、当前范围摘要与刷新；查询键 `['tasks','analytics',filters]`，`keepPreviousData` + 60 秒轮询。
- **会议纪要报表视图**：
  - 后端新增 `Contracts/MeetingAnalyticsDtos.cs`（`MeetingTodoAnalyticsDto`、`MeetingTypeAnalyticsDto`、`MeetingDepartmentAnalyticsDto`、`MeetingAssigneeAnalyticsDto`、`MeetingAnalyticsResponse`）；`MeetingService.GetAnalyticsAsync` 复用 `RequireActiveUserAsync` / `NormalizeRange` / `ValidateFilters` / `ApplyFilters`，按时间范围、会议类型、部门、科室、项目、待办负责人、待办状态、关键词筛选动态汇总会议总数 / 类型数 / 覆盖部门 / 覆盖项目 / 关联待办数、待办各状态与逾期计数，以及按会议类型 / 部门 / 待办负责人分组的会议与各状态待办计数（指定负责人无数据时补零值行）；`MeetingsController` 新增 `GET /api/meetings/analytics`。
  - 前端 `meetingsApi.analytics`；`MeetingsPage` 顶部新增「会议列表 / 报表视图」切换（`aria-label="会议纪要视图"`），复用现有时间粒度 / 日期范围 / 会议类型 / 部门 / 关键词筛选与高级查询面板并挂载 `MeetingAnalyticsPanel`；`MeetingAnalyticsPanel` 展示会议概览与待办概览 KPI、待办状态分布与会议类型分布饼图（类型超过 8 类折叠为「其他类型」）、按部门 / 按会议类型 / 按待办负责人待办状态堆叠柱状图、期间与范围摘要、刷新；查询键 `['meetings','analytics',filters]`，`keepPreviousData` + 60 秒轮询。
- **样式与 i18n**：新增 `styles/round9.css`（单列报表栅格 `.analytics-kpis-single` / `.analytics-grid-single`、长标签截断 `.stacked-row-label`、导出区视图切换布局与小屏适配）并在 `main.tsx` 引入；`en.ts` 新增 50 条英文翻译（当前 1397 条，无重复 / 缺失）。
- **测试与文档**：新增 `Round9Tests`（2 个集成测试）；新增 `e2e/round9.mjs`；更新 `README.md`、`docs/DEPLOYMENT.md`、`installer/README-INSTALL.txt`、本文件；重新构建 `dist/publish`、`dist/rd-center-task-management.zip`、`dist/installer-app`、`dist/RdCenterTaskManagement-Setup-1.4.0.exe`；提交推送 main、打 tag `v1.4.0` 并创建 GitHub Release（附安装包与压缩包）。本轮无数据库结构变更，无新增迁移。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **107 通过 / 0 失败**（57 单元 + 50 集成，真实 MySQL 测试库）；新增 `Round9Tests`（2）：`TaskAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns`、`MeetingAnalytics_ReportView_MatchesAdvancedFiltersAndBreakdowns`。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **53 通过 / 0 失败**（10 文件）；`npm run build` 通过（JS `index-CLlnfKxQ.js` 867064 字节，CSS `index-Bw6swquj.css` 134468 字节）；i18n 词典 1397 条、无重复与缺失 key。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r9` + API :5082 运行 `BASE_URL=http://localhost:5082 node e2e/round9.mjs` → 全部 8 项通过且无浏览器 console/pageerror；覆盖任务报表默认全量（36 项任务 / 4 部门 / 15 负责人 / 4 项目）、部门（软件开发部 20 项）、负责人（陈思远 5 项）、高级查询项目 + 状态交集（1 项进行中）与清空恢复；会议报表默认（4 场会议 / 10 项待办 / 3 类型 / 3 部门 / 8 负责人）、待办负责人（陈思远 2 项）、会议类型交集（1 场部门会议 / 1 项处理中待办）、待办状态（3 项处理中）、部门 + 待办状态交集（2 项）与清空恢复；截图 `docs/screenshots/56-task-report.png`、`57-meeting-report.png`；验证后已停止临时 API 并删除临时库与临时上传目录，未触碰开发库数据。本轮未对含真实数据的开发库运行 `smoke.mjs` / `round4.mjs` / `round6.mjs` / `round7.mjs` / `round8.mjs`。
- 开发库核对：本轮无迁移；成员 18、部门 7、任务 42、工时 31、项目 9、负荷分组 4、会议纪要 6、会议待办 14、会议类型 4 保持不变；演示种子被守卫跳过；本地 API http://localhost:5080 运行 v1.4.0。
- 发布与安装包：`dist/publish` 与 `dist/rd-center-task-management.zip`（9689772 字节，约 9.24 MB）、`dist/installer-app` 重建；`ISCC.exe installer/RdCenterTaskManagement.iss` 编译成功生成 `dist/RdCenterTaskManagement-Setup-1.4.0.exe`（48540408 字节，约 46.29 MB）；自包含载荷 `dist/installer-app/RdCenter.Api.exe` 以 Production 模式在 :5083 临时库冒烟：`/api/health` 200、`/api/system/contact` 返回 `"version":"1.4.0"`、首页 `<title>研发中心北辰管理系统</title>` 与 `index-CLlnfKxQ.js` 200、登录后 `/api/tasks/analytics?departmentId=1`（20 项任务）与 `/api/meetings/analytics?todoStatus=in_progress`（3 场会议 / 3 项待办）正常；受自动环境安全策略限制，**未在本机运行安装向导**（提权 / 服务 / 防火墙），需管理员手动验证安装与卸载。


## 20. 第十轮（v1.5.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss` 同步 `1.5.0`；`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.5.0`。
- **默认局域网监听（0.0.0.0）与配置化**：
  - `backend/src/RdCenter.Api/appsettings.json` 新增 `"Urls": "http://0.0.0.0:5080"`，发布程序默认监听所有网卡；环境变量 / 命令行 / 部署配置可覆盖，`AllowedHosts` 保持 `*`。
  - `start-system.bat`：默认 `LISTEN_HOST=0.0.0.0`、`LISTEN_PORT=5080`，支持在 `local-env.bat`（或进程环境变量）配置 `LISTEN_HOST` / `LISTEN_PORT`，`ASPNETCORE_URLS=http://<LISTEN_HOST>:<LISTEN_PORT>`；健康检查与浏览器访问改用 `127.0.0.1`；启动后输出监听地址、本机访问地址与局域网访问地址（枚举本机局域网 IPv4）；`stop-system.bat` 读取 `LISTEN_PORT` 停止对应后端；`local-env.bat.example` 补充可选 `LISTEN_HOST` / `LISTEN_PORT` 注释。
  - `installer/install-service.ps1`：读取可选 `ListenHost`（默认 `0.0.0.0`）写入 `Urls=http://<ListenHost>:<port>`，增加主机名校验，健康检查改用 `127.0.0.1`；`installer/RdCenterTaskManagement.iss` 生成的安装配置 JSON 增加 `ListenHost`（来自静默参数 `/LISTENHOST=`，默认 `0.0.0.0`）。
  - `scripts/upgrade-local.ps1`：读取 `local-env.bat` / 环境变量中的 `LISTEN_PORT`（默认 5080），健康检查改用 `127.0.0.1`，输出本机与局域网访问提示。
- **局域网一键部署脚本与自包含部署包（`deploy/`）**：
  - `deploy/deploy-config.example.ini`：`LISTEN_HOST=0.0.0.0`、`LISTEN_PORT=5080`、`DB_*`、`ADMIN_*`、`DEPLOY_MODE=auto|service|process`、`MYSQL_EXE`。
  - `deploy/scripts/deploy-portable.ps1`：交互式部署（首次复制模板为 `deploy-config.ini`，提示监听地址 / 端口、MySQL 应用密码与 root 密码，连接失败可重试输入）/ `-NonInteractive` 静默模式；参数与密码字符校验；创建数据库并增量授权应用账号（不删除数据库或表）；已有业务表时先强制 `mysqldump` 备份到 `backups\`（失败中止）；重复部署保留既有 `Jwt.Secret`、`Attachments.UploadDirectory`、`Database.BackupDirectory` 与既有管理员；写入 `appsettings.Production.json`（`Urls=http://LISTEN_HOST:LISTEN_PORT`、随机 JWT 密钥、`BootstrapAdmin` 首次创建管理员后自动关闭并清空密码、服务模式收紧 ACL）；管理员身份自动注册开机自启 Windows 服务并添加防火墙入站规则；普通权限自动使用后台进程模式（`RdCenter.Api.exe --urls <bindUrl>`，PID 写入 `run\api.pid`，日志在 `logs\deploy.log` / `api.log` / `api.err.log`）；完成后输出监听地址、局域网访问地址、版本及首次管理员账号密码（空白密码自动生成 14 位随机密码）。
  - `deploy/scripts/server-control.ps1`：`start` / `stop` / `status` 统一控制；自动识别 Windows 服务或后台进程模式；后台进程启动时传 `--urls` 使 `deploy-config.ini` 修改端口后重启即生效（服务模式提示重新运行 `deploy.bat`）；`status` 输出运行模式、监听地址、局域网访问地址、健康检查与版本号；停止操作仅作用于 PID 文件确认的 `RdCenter.Api*` 进程或本系统服务，不停止 MySQL。
  - `deploy/deploy.bat`（支持 `--silent`、`--no-pause`）、`deploy/start-server.bat`、`deploy/stop-server.bat`、`deploy/status-server.bat`（GBK + CRLF，支持 `--no-pause`）；`deploy/README-LAN-DEPLOY.txt` 为面向管理员的完整部署 / 升级 / 排障说明。
  - `scripts/build-release.ps1` 将部署脚本复制到 `dist/publish` 并打入 `rd-center-task-management.zip`；`scripts/build-installer.ps1` 将部署脚本复制到 `dist/installer-app`（同时随 Inno Setup 安装包分发）、生成自包含局域网部署包 `dist/rd-center-task-management-lan-win-x64.zip` 后再编译安装包。
- **测试与文档**：本轮无数据库结构变更、无新增迁移、无新增后端 / 前端测试用例（107 / 53 保持通过）；更新 `README.md`、`docs/DEPLOYMENT.md`、`installer/README-INSTALL.txt`、本文件；重建 `dist/publish`、`dist/rd-center-task-management.zip`、`dist/installer-app`、`dist/rd-center-task-management-lan-win-x64.zip`、`dist/RdCenterTaskManagement-Setup-1.5.0.exe`；提交推送 main、打 tag `v1.5.0` 并创建 GitHub Release（附安装包、便携发布包与局域网自包含部署包）。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **107 通过 / 0 失败**（57 单元 + 50 集成，真实 MySQL 测试库）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **53 通过 / 0 失败**（10 文件）；`npm run build` 通过（JS `index-3yPtphyN.js` 867064 字节，CSS `index-Bw6swquj.css` 134468 字节，构建注入版本 `1.5.0`）。
- 脚本语法：`deploy/scripts/deploy-portable.ps1`、`deploy/scripts/server-control.ps1`、`scripts/build-release.ps1`、`scripts/build-installer.ps1`、`scripts/upgrade-local.ps1`、`installer/install-service.ps1` 通过 PowerShell Parser 语法解析；`deploy/*.bat` 为 GBK + CRLF。
- 局域网自包含部署包验证：从最终 `dist/rd-center-task-management-lan-win-x64.zip` 解压至临时目录，以独立临时库 `rd_center_tasks_e2e_r10`、`DEPLOY_MODE=process`、`LISTEN_HOST=0.0.0.0`、`LISTEN_PORT=5084` 执行 `deploy-portable.ps1 -NonInteractive`：自动建库授权与迁移、首次创建管理员后关闭引导配置并重启；`Get-NetTCPConnection` 确认监听 `0.0.0.0:5084`；通过本机局域网 IP `http://192.168.1.212:5084` 访问 `/api/health` 200、首页 200、`/api/system/contact` 返回 `1.5.0`、管理员登录成功；`server-control.ps1 status` 显示监听地址 / 局域网地址 / 版本，`stop` 后健康检查关闭；将 `deploy-config.ini` 中 `LISTEN_PORT` 改为 `5085` 后不改生产 JSON 直接 `start` 即监听 `0.0.0.0:5085` 且局域网访问 200（验证 `--urls` 覆盖生效）；再次运行部署脚本（升级路径）自动生成数据库备份与旧配置备份、`Jwt.Secret` 哈希前后一致（`e938ebfc31bb`）、管理员登录仍有效；验证后已停止临时进程并删除临时库、临时目录。未以管理员身份运行 Windows 服务 / 防火墙规则注册。
- 本地开发系统：重建 `dist/publish` 后用 `start-system.bat --no-browser` 启动，`Get-NetTCPConnection` 显示 `0.0.0.0:5080`，`http://127.0.0.1:5080/api/health` 与 `http://192.168.1.212:5080/api/health` 均 200，`/api/system/contact` 返回 `1.5.0`，首页 200；本轮无迁移，开发库数据保持不变：成员 18、部门 7、任务 42、工时 31、项目 9、负荷分组 4、会议纪要 6、会议待办 14、会议类型 4。
- 发布与安装包：`dist/RdCenterTaskManagement-Setup-1.5.0.exe`（48557859 字节，约 46.31 MB）、`dist/rd-center-task-management.zip`（9711856 字节，约 9.26 MB）、`dist/rd-center-task-management-lan-win-x64.zip`（55717789 字节，约 53.14 MB）；受自动环境安全策略限制，**未在本机运行安装向导 / Windows 服务注册 / 防火墙修改**，需管理员手动验证安装、卸载、Windows 服务注册与防火墙自动放行流程。


## 21. 第十一轮（v1.6.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss` 同步 `1.6.0`；`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.6.0`。
- **内置 MySQL 8.0 运行时（解决安装包未打包 MySQL 依赖）**：
  - 新增 `scripts/prepare-mysql-runtime.ps1`：从本机 MySQL 8.0 安装目录（默认 `D:\TOOLS\MySQL\MySQL Server 8.0`，可用 `MYSQL_SOURCE` 指定）提取最小可运行集合（`mysqld.exe`、`mysql.exe`、`mysqldump.exe`、`mysqladmin.exe`、`libcrypto/libssl/libprotobuf-lite/libmecab` DLL、VC 运行库 DLL、`share/charsets`、`share/english/errmsg.sys`、`lib/plugin`、`LICENSE`）到 `dist/mysql-runtime`（约 87 MB / 74 个文件）；修复候选路径数组单元素被 PowerShell 当字符串索引的问题。
  - `scripts/build-release.ps1`、`scripts/build-installer.ps1` 调用该脚本并把 `mysql` 复制到 `dist/publish` 与 `dist/installer-app`；安装包与 `rd-center-task-management-lan-win-x64.zip` 均包含内置 MySQL，目标电脑无需预先安装 MySQL 或 .NET。
- **Windows 安装向导改造（默认一键内置 MySQL 8.0）**：
  - `installer/RdCenterTaskManagement.iss`：新增「数据库部署方式」单选页（默认内置 MySQL 8.0，可切换已有 MySQL；内置模式自动跳过已有 MySQL 连接页；升级时读取 `{app}\deployment-mode.txt` 或旧配置默认保持原模式）；「服务与管理员配置页」新增「内置 MySQL 端口」字段（默认 3307，`/MYSQLPORT=` 可覆盖）；静默参数新增 `/DBMODE=embedded|external`；`PrepareToInstall` 增加停止 `RdCenterMySQL` 服务；安装阶段进度状态提示与完成页显示本机 / 局域网访问地址、管理员账号与内置 MySQL 端口；安装失败提示日志路径。
  - `installer/install-service.ps1` 重写：支持 `embedded` / `external` 双模式。内置模式自动初始化 `C:\ProgramData\RdCenterTaskManagement\mysql-data`（`mysqld --initialize-insecure`，带 180 秒超时）、写入 `mysql-my.ini`（`basedir`/`datadir`、127.0.0.1、3307、utf8mb4、`skip-log-bin`、`log_bin_trust_function_creators=1`）、注册并启动 Windows 服务 `RdCenterMySQL`、生成随机 root 密码保存到 `mysql-root-password.txt`（SYSTEM/Administrators 权限）、升级时从该文件读取 root 密码、使用内置 `mysqldump.exe` 在变更前备份、创建数据库与随机密码应用账号、写入 `Database:MysqldumpPath`；外部模式保留原逻辑并在旧版升级时兼容。写入 `deployment-mode.txt` 并在检测到已有部署模式不一致时中止以避免数据丢失。`uninstall-service.ps1` 同步停止并删除 `RdCenterMySQL` 服务（保留数据目录）。
  - **修复安装过程长时间无响应**：所有 PowerShell 健康检查由 `Invoke-WebRequest` 改为禁用系统代理的 `System.Net.HttpWebRequest`（2.5 秒超时，避免部分电脑代理/WPAD 或 PowerShell 首次 Web 请求等待导致安装卡住）；`mysql.exe` 增加 `--connect-timeout=5` 并设置 30 秒进程超时、`mysqldump` 设置 120 秒超时、`mysqld --initialize-insecure` 用 ProcessStartInfo 同步等待并正确捕获退出码；Windows 服务启动/停止改为 `sc.exe` + 轮询超时控制（不再依赖 `Start-Service` 无限等待）；MySQL/应用进程停止使用 `taskkill /T` 清理父子进程树；补充 init 中断后缺少 root 密码文件时的空密码恢复逻辑。
- **便携部署脚本支持内置 MySQL（`deploy/`）**：
  - `deploy-config.example.ini` 新增 `DB_MODE=embedded|external`（默认 `embedded`）与 `MYSQL_PORT=3307`；`deploy/scripts/deploy-portable.ps1` 支持内置 MySQL 首次初始化 / 升级保留、Windows 服务或后台进程启动、随机 root 密码文件、应用账号、升级前备份、`Database:MysqldumpPath` 指向内置 mysqldump、`deployment-mode.txt` 模式守卫，并保持外部 MySQL 兼容（旧版无 `DB_MODE` 的配置在有既有 `appsettings.Production.json` 时自动按 external 处理）；交互式配置在 embedded 模式下只需确认监听地址/端口/MySQL 端口。
  - `deploy/scripts/server-control.ps1`：`start` 先启动内置 MySQL 再启动应用；`stop` 先停应用再用 `mysqladmin shutdown` 安全关闭内置 MySQL（失败时按进程树结束）；`status` 显示内置 MySQL 服务/进程状态、端口、数据目录；健康检查改用轻量 `HttpWebRequest`；后台进程启动参数 `--urls` 使监听端口配置重启即生效。
  - `deploy/README-LAN-DEPLOY.txt` 与 `installer/README-INSTALL.txt` 更新为内置 MySQL 一键部署说明。
- **测试与文档**：本轮无数据库结构变更、无新增迁移、无新增单元测试（107 / 53 保持通过）；更新 `README.md`、`docs/DEPLOYMENT.md`、`installer/README-INSTALL.txt`、本文件；重建 `dist/publish`、`dist/rd-center-task-management.zip`、`dist/installer-app`、`dist/rd-center-task-management-lan-win-x64.zip`、`dist/RdCenterTaskManagement-Setup-1.6.0.exe`；提交推送 main、打 tag `v1.6.0` 并创建 GitHub Release（附安装包、便携发布包与局域网自包含部署包）。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **107 通过 / 0 失败**（57 单元 + 50 集成，真实 MySQL 测试库）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **53 通过 / 0 失败**（10 文件）；`npm run build` 通过（JS `index-wAIE9bBG.js` 867064 字节，CSS `index-Bw6swquj.css` 134468 字节，构建注入版本 `1.6.0`）。
- 脚本语法：`installer/install-service.ps1`、`installer/uninstall-service.ps1`、`deploy/scripts/deploy-portable.ps1`、`deploy/scripts/server-control.ps1`、`scripts/prepare-mysql-runtime.ps1`、`scripts/build-release.ps1`、`scripts/build-installer.ps1`、`scripts/upgrade-local.ps1` 通过 PowerShell Parser 语法解析；`deploy/*.bat` 为 GBK + CRLF。
- 内置 MySQL 运行时与便携闭包验证：从最终 `dist/rd-center-task-management-lan-win-x64.zip` 解压至临时目录（含 `mysql/` 运行时），`DB_MODE=embedded`、`MYSQL_PORT=33309`、`LISTEN_PORT=5084`、`DEPLOY_MODE=process` 运行 `deploy-portable.ps1 -NonInteractive`：首次部署自动初始化内置 MySQL 并启动（`Get-NetTCPConnection` 显示 `0.0.0.0:5084` 与 `127.0.0.1:33309`），通过局域网 IP `http://192.168.1.212:5084` 访问 `/api/health` 200、首页 200（`index-wAIE9bBG.js`）、`/api/system/contact` 返回 `1.6.0`、管理员登录成功；`status-server` 输出应用与内置 MySQL 状态；`stop` 后应用与内置 MySQL 进程树清理干净、健康检查关闭，`start` 可再次启动；此前在临时目录验证将 `LISTEN_PORT` 由 5084 改为 5085、`MYSQL_PORT` 由 33307 改为 33308 后重新部署，应用监听 `0.0.0.0:5085`、内置 MySQL 监听 `127.0.0.1:33308` 且管理员登录正常；再次部署（升级路径）时用内置 `mysqldump.exe` 成功生成 `rd_center_tasks_e2e_r11-before-upgrade-*.sql` 与 `appsettings.Production-before-upgrade-*.json` 备份，保留原 JWT 密钥（哈希一致 `ed6fbf32533b`），管理员登录保持有效；验证后已停止临时进程并删除临时目录。
- 外部 MySQL 模式兼容验证：在临时目录以 `DB_MODE=external` 连接本机 MySQL 3306 临时库 `rd_center_tasks_e2e_r11_ext`、监听 `:5086` 部署成功（局域网访问 200、管理员登录成功、`deployment-mode.txt=external`）；将 `DB_MODE` 改为 `embedded` 再次部署被模式守卫拒绝（退出码 1，不影响已运行服务），验证后停止进程、删除临时库与临时目录。
- 本地开发系统：重建 `dist/publish` 后用 `start-system.bat --no-browser` 启动，`Get-NetTCPConnection` 显示 `0.0.0.0:5080`，`http://127.0.0.1:5080/api/health` 与 `http://192.168.1.212:5080/api/health` 均 200，`/api/system/contact` 返回 `1.6.0`，首页引用 `index-wAIE9bBG.js`；本轮无迁移，开发库数据保持不变：成员 18、部门 7、任务 42、工时 31、项目 9、负荷分组 4、会议纪要 6、会议待办 14、会议类型 4。
- 发布与安装包：`dist/RdCenterTaskManagement-Setup-1.6.0.exe`（70033902 字节，约 66.79 MB）、`dist/rd-center-task-management.zip`（37130327 字节，约 35.41 MB）、`dist/rd-center-task-management-lan-win-x64.zip`（83136263 字节，约 79.28 MB）；Inno Setup 脚本编译通过（包含 `mysql` 运行时文件与新增向导页/参数）；受自动环境安全策略限制，**未在本机实际运行安装向导 / Windows 服务注册 / 防火墙修改**（安装脚本的嵌入 MySQL 初始化、备份、root 密码、建库授权、端口切换、升级保留逻辑已通过便携包后台进程模式等价验证），需管理员手动验证安装、卸载、Windows 服务注册与防火墙自动放行流程。

## 22. 第十二轮（v1.7.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss`、`installer/install-service.ps1` 日志版本、`installer/README-INSTALL.txt` 同步 `1.7.0`；`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.7.0`。
- **数据库迁移**：`20261226100248_AddRolesAndFeedbacks`（增量）：`users.role` 由 varchar(20) 扩宽为 varchar(32)；新增 `roles` 表（`code` 32 唯一 `ux_roles_code`、`name` 64 唯一 `ux_roles_name`、`level` 16、`active` + `sort_order` 索引、`is_system`、`created_at`/`updated_at`）并 seed 内置角色（Id 1 管理员 admin / 2 部门经理 manager / 3 成员 member，`is_system=true`，排序 10/20/30）；新增 `feedbacks` 表（`title` 200、`content` longtext、`category` 32、`status` 20、`handler_note` 1000、`submitter_id`/`department_id`/`section_id`/`created_at`/`updated_at`/`resolved_at`/`resolved_by_id`；索引 `status+created_at`、`category`、`department_id`、`section_id`、`submitter_id`、`created_at`，外键 Submitter/Department Restrict、Section/ResolvedBy SetNull）。
- **可配置角色（系统配置 → 角色管理）**：
  - 领域与契约：`Domain/Entities.cs` 新增 `RoleConfig`；`Domain/FeedbackConstants.cs` 新增 `FeedbackStatuses`（pending / in_progress / resolved）与 `FeedbackCategories`（issue / suggestion / other）；`Contracts/RoleDtos.cs`（`RoleOptionDto` / `RoleAdminDto` / `SaveRoleRequest` / `BatchRoleUpdateRequest`）。
  - 服务：`RoleSupport`（`ResolveRoleAsync` / `GetRoleLevelAsync` / `GetRoleInfoMapAsync` / `GetRoleCodesForLevelAsync` / `RequireAssignableRoleAsync` / `ValidateRoleFilterAsync` / `NormalizeLevel`，内置角色兜底）；`RoleService`（选项列表、管理员列表含成员数、新增（名称唯一、`role_` + 12 位随机十六进制编码、校验权限级别与排序 0-9999）、更新（名称唯一、内置角色权限级别锁定、停用/降级 admin 级别角色时保护至少一名启用管理员、权限级别变化时递增该角色成员 `TokenVersion`）、删除（内置角色不可删、被成员引用不可删 `ROLE_IN_USE`、至少保留一个启用角色）、批量启停与排序 `BatchUpdateAsync`）；`RolesController`（`GET /api/roles`，登录用户读取全部角色选项）；`ConfigController` 新增 `/api/config/roles`（GET / POST / PUT `{id}` / DELETE `{id}` / POST `batch-update`，管理员）。
  - 认证与权限：`AuthService.AuthenticateAsync` 返回 `RoleName / RoleLevel`，`GetCurrentUserAsync` 返回 `CurrentUserDto` 新增 `RoleName / RoleLevel`；`JwtTokenService.CreateToken(user, roleClaim)` 的 `role` 声明写入权限级别（admin / manager / member），使 `[Authorize(Roles = Roles.Admin)]` 与自定义 admin 级别角色兼容；`UserService`：创建/改角色要求角色存在且启用（编辑成员保留原停用角色允许）、角色筛选支持自定义角色编码、LAST_ADMIN 保护基于 admin 级别角色集合、角色权限级别变化时递增 `TokenVersion`、搜索/查看停用账号判断改为按权限级别；`TaskService` / `BoardService` / `LoadService` / `MeetingService` / `AttachmentService` / `WorkLogService` / `ConfigService` / `ProjectService` / `MeetingTypeService` / `InitialHintService` / `ReportService` / `ReportExportService` 全部权限判断与角色名称展示改为按权限级别 / 配置角色名解析（`ReportExportData.RoleNames`）。
  - 前端：`api/types.ts` 新增 `RoleLevel`、`RoleOption` / `RoleAdmin` / `SaveRolePayload`，`Role` 放宽为 `RoleLevel | string`，`CurrentUser` 增加 `roleName/roleLevel`；`api/endpoints.ts` 新增 `rolesApi.list` 与 `configApi.roles / createRole / updateRole / deleteRole / batchRoles`；新增 `lib/roles.ts`（`useRoles`、`BUILTIN_ROLES` 兜底、`roleNameOf`、`rolePillClass`、`activeRoles`、`ROLE_LEVEL_OPTIONS`）；`taskFlow.ts` 新增 `resolveRoleLevel / isRoleLevel`，`roleLabel(role, roleName)` 支持自定义角色名称，`canManageTask` 按 `roleLevel` 判定；`ProtectedRoute` / `AppShell` / `TaskFormModal` / `WorkLogsPage` 权限判断改为 `resolveRoleLevel`；`SystemConfigPage` 新增「角色管理」页签（表格：角色名称 + 系统内置标记 + 编码、权限级别、排序、成员数、状态、编辑 / 删除；批量工具栏；`RoleFormModal` 绑定权限级别并锁定内置角色级别；删除确认与错误提示），保留原「角色与口径说明」页签并更新说明与「角色配置」口径；`UserFormModal`、`TeamPage`（角色权限条、筛选下拉、批量改角色）、`BoardRoster`、`LoadGroupMembersModal`、`UserPicker`、`ReportsPage`、`BoardPage`、`LoadPage` 的角色下拉 / 标签改为读取配置角色（停用角色带「已停用」标识、历史成员仍显示原角色名）。
- **文本框与富文本全屏放大 / 缩小回原位**：新增 `lib/fullscreen.ts`（`useFullscreenEscape`：全屏时锁定页面滚动，在 window 捕获阶段拦截 Esc 并 `stopImmediatePropagation`，只退出全屏不关闭外层 Modal）；新增 `components/ExpandableTextarea.tsx`（右下角全屏放大 / 缩小回原位按钮，保留文本选区，全屏时通过 `createPortal` 挂到 body 避免被 Modal 的 `overflow: hidden` / `transform` 裁切）；替换 `BlockedReasonModal`、`StatusActions`（标记阻塞原因）、`MeetingTodoEditModal`（进展说明 / 关闭说明）、`WorkLogFormModal`（备注）中的 textarea，并用于意见反馈处理说明；`RichTextEditor` 右下角新增全屏放大 / 缩小回原位按钮（全屏 Portal 至 body、铺满视口，Esc 退出后回填内容与样式且不关闭弹窗，切换时重置 `lastEmittedRef` 防止内容回填丢失）；`styles/round12.css` 新增全屏布局、富文本工具栏控件、意见反馈页面与角色编码样式并在 `main.tsx` 引入。
- **富文本字体格式增强**：`RichTextEditor` 工具栏新增字体下拉（微软雅黑 / 宋体 / 黑体 / 楷体 / 仿宋 / Arial / Georgia / Times New Roman / Verdana / Courier New）、字号下拉（12–48px）、字体颜色与文本背景色原生取色器；样式命令通过 execCommand（`styleWithCSS=false`）执行后将旧式 `<font>` 标签转换为受控内联样式 `<span style="...">`；修复 `execCommand` 同步触发 `input` 事件导致字号先被映射为 48px 的问题（先记录目标字号再执行命令）；`lib/richText.ts` 白名单新增 `SPAN`，新增 `sanitizeInlineStyle`，`sanitizeRichText` 仅保留 `color`（hex / rgb）、`background-color`、`font-size`（8-72px）、`font-family`（白名单），其余样式与危险属性丢弃，旧 `<font color/face/size>` 兼容转换为 span；后端 `RichTextSanitizer` 同步：`style` 属性不再整体移除，改为 `FilterStyleDeclarations` 只保留受控声明，脚本 / 事件属性 / 危险协议 / 普通样式仍被清除。
- **意见反馈（支持板块）**：
  - 后端：`Contracts/FeedbackDtos.cs`（QueryParams / FeedbackDto / SaveFeedbackRequest / UpdateFeedbackStatusRequest / Batch DTO / 报表分析 DTO）；`Services/FeedbackService.cs`（列表分页、详情、提交、编辑（提交人或管理员可编辑未解决反馈，已解决返回 `FEEDBACK_RESOLVED` 409）、状态更新（仅管理员；标记已解决自动写入 `resolved_at/resolved_by_id`，改回待处理 / 处理中清除；`handler_note` 未传时保留原值）、删除、批量状态、批量删除、全选筛选 ID、报表分析（Summary / Categories（固定三类）/ Departments / Submitters 与筛选范围名称；日期过滤按业务时区 `IClock.ToUtc`）、导出当前筛选明细与汇总，支持关键词 / 类型 / 状态 / 提交人 / 部门 / 科室 / 提交人模糊 / 部门模糊 / 提交日期范围及校验错误码 `INVALID_FEEDBACK_CATEGORY` / `INVALID_FEEDBACK_STATUS` / `INVALID_DATE_RANGE` / `USER_NOT_FOUND` / `DEPARTMENT_NOT_FOUND` / `SECTION_NOT_FOUND` / `FEEDBACK_NOT_FOUND`）；`Services/FeedbackExportService.cs`（Excel：ClosedXML「意见反馈列表」+「统计摘要」工作表；PDF：PDFsharp/MigraDoc A4 横向，核心指标 / 按类型 / 按部门 / 按提交人统计 + 反馈明细，中文字体复用 `ChineseFontResolver`）；`Controllers/FeedbackController.cs`（`GET /api/feedback`、`GET /api/feedback/analytics`、`GET /api/feedback/export?format=xlsx|pdf&lang=zh|en`、`GET /api/feedback/ids`、`GET /api/feedback/{id}`、`POST /api/feedback`、`PUT /api/feedback/{id}`、`PATCH /api/feedback/{id}/status`、`DELETE /api/feedback/{id}`、`POST /api/feedback/batch-status`、`POST /api/feedback/batch-delete`）；`DependencyInjection` 注册 `RoleService` / `FeedbackService` / `FeedbackExportService`。
  - 前端：`api/types.ts` / `api/endpoints.ts` 增加反馈类型与 `feedbackApi`（list / analytics / ids / get / create / update / updateStatus / remove / batchStatus / batchDelete / exportPath）；新增 `lib/feedback.ts`；新增 `components/FeedbackAnalyticsPanel.tsx`（反馈概览 / 反馈来源 KPI、反馈状态与类型饼图、按类型 / 部门 / 提交人堆叠柱状图、范围摘要，复用 `StatusDonutChart` / `DepartmentStatusBars`）；新增 `pages/FeedbackPage.tsx`（页头：反馈列表 / 报表视图切换、导出 Excel / PDF、新建反馈；筛选栏：模糊搜索、类型、状态、部门、高级查询（提交人选择器、提交人模糊、部门模糊、科室、提交日期从 / 至、只看我提交）、清空；管理员批量工具栏：全选本页 / 全选筛选结果 / 反选 / 清空选择 / 批量改状态 / 批量删除；反馈列表表格：复选框（管理员）、标题 + 部门科室、类型徽标、状态下拉（管理员）/ 状态徽标（成员）、提交人、提交时间、解决时间、操作（查看 / 编辑 / 删除）；`FeedbackFormModal`（标题 / 类型 / 富文本内容 + 校验）；`FeedbackDetailModal`（详情查看、管理员处理表单：状态下拉、处理信息、处理说明 ExpandableTextarea、保存处理结果、已解决不可编辑，提交人可编辑入口）；确认弹窗与错误提示）；`AppShell` 支持导航新增 `意见反馈`（MessageSquare 图标）、`App.tsx` 新增 `/feedback` 路由；i18n 新增 164 条中文文案及英文翻译（词典共 1575 条）并在 `i18n/index.ts` 增加新错误码英文提示。
- **测试**：后端 `Round12Tests`（4 个集成测试）；`TestInfrastructure.ResetAsync` 截断新增 `feedbacks`、`roles` 并重新 seed 内置 3 角色；前端 `richText.test.ts`（受控样式白名单与 `<font>` 转换）、`taskFlow.test.ts`（自定义角色 `roleLevel` 权限判定）新增用例；新增 `frontend/e2e/round12.mjs`；`scripts/reset-demo-data.sql` 增加清空 `feedbacks` 与删除自定义角色（保留内置角色）。
- **构建与发布**：`installer/README-INSTALL.txt` 更新 v1.7.0 与增量迁移说明；重建 `dist/publish`、`dist/mysql-runtime`、`dist/rd-center-task-management.zip`、自包含 `dist/installer-app`（构建后清理）、`dist/rd-center-task-management-lan-win-x64.zip`、`dist/RdCenterTaskManagement-Setup-1.7.0.exe`。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **111 通过 / 0 失败**（含 `Round12Tests` 4 个新集成测试；真实 MySQL 测试库 + 触发器 + WebApplicationFactory）。
- 前端：`npx tsc --noEmit` 通过；`npm test` → **56 通过 / 0 失败**（10 个测试文件）；`npm run build` 通过（JS `index-BOS1M9eb.js` 930371 字节，CSS `index-CkTllmal.css` 142584 字节，构建注入版本 `1.7.0`）；i18n 字面量 key 扫描缺失 0 条，词典 1575 条无重复。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r12` + API :5082（全新演示数据，`Database__BackupBeforeMigrate=false` 仅用于临时空库）运行 `BASE_URL=http://localhost:5082 node e2e/round12.mjs` → **全部 14 项通过且无浏览器 console/pageerror**：角色管理新增「技术总监」（部门经理级别）、成员管理角色下拉可选并可创建成员、停用后不作为新分配选项、重新启用恢复、旧「角色与口径说明」页签保留；富文本字体 / 字号 / 字体颜色 / 文本背景色写入并在任务详情正确渲染；富文本全屏放大铺满视口、Esc 仅退出全屏不关闭弹窗且内容样式保留；工时备注文本框全屏 / 缩小回原位；普通成员（自定义角色）无管理入口并可提交 / 查看 / 编辑自己的未解决反馈；管理员处理中 → 已解决并记录处理说明 / 处理人 / 解决时间、已解决不可再编辑；关键词 / 类型 / 提交人模糊 / 提交日期范围高级查询与清空；报表视图 KPI（2 / 1 / 0 / 1 / 50%）、状态与类型饼图、类型 3 行 / 部门 1 行 / 提交人 2 行柱状图与筛选联动；Excel / PDF 下载文件名与内容有效（PDF 文件头 `%PDF`）；全选本页 / 反选 / 全选筛选结果 / 批量改状态 / 单条删除 / 批量删除 → 空状态。截图输出 `docs/screenshots/`（67 张，新增 `58-role-config.png`、`59-member-role-dropdown.png`、`60-rich-editor-fullscreen.png`、`61-task-rich-styles.png`、`62-textarea-fullscreen.png`、`63-feedback-submit.png`、`64-feedback-detail.png`、`65-feedback-report-filtered.png`、`66-feedback-report.png`、`67-feedback-empty.png`）；验证后已停止临时 API 并删除临时库（`rd_center_tasks_e2e_r12`）与临时上传目录，未触碰开发库数据。
- 脚本语法：`installer/install-service.ps1`、`installer/uninstall-service.ps1`、`scripts/prepare-mysql-runtime.ps1`、`scripts/build-release.ps1`、`scripts/build-installer.ps1`、`scripts/upgrade-local.ps1`、`deploy/scripts/deploy-portable.ps1`、`deploy/scripts/server-control.ps1` 通过 PowerShell Parser 语法解析。
- 局域网自包含部署包冒烟：从最终 `dist/rd-center-task-management-lan-win-x64.zip` 解压 467 个文件至临时目录（含 `mysql/bin/mysqld.exe`、`wwwroot/assets/index-BOS1M9eb.js`、`deploy/` 脚本），以 `DB_MODE=embedded`、`MYSQL_PORT=33312`、`LISTEN_PORT=5084`、`DEPLOY_MODE=process`、`ADMIN_PASSWORD=Smoke@1234` 运行 `deploy-portable.ps1 -NonInteractive`：首次部署自动初始化内置 MySQL 并启动（应用监听 `0.0.0.0:5084`、内置 MySQL 监听 `127.0.0.1:33312`），通过局域网 IP `http://192.168.1.212:5084` 访问 `/api/system/contact` 返回 `version: 1.7.0`，管理员登录返回 `roleName=管理员 / roleLevel=admin`，`/api/roles` 返回 3 个内置角色，`POST /api/feedback` 创建含受控颜色 / 字号样式的反馈 → `PATCH /api/feedback/1/status` 标记已解决（记录 `resolvedById=1` 与 `resolvedAt`）→ `GET /api/feedback/analytics` 返回 `total=1, resolved=1, resolvedRate=100`；`server-control.ps1 -Action stop` 后应用与内置 MySQL 进程停止、端口释放；验证后已删除临时目录。
- 本地开发系统：重建 `dist/publish` 后用 `start-system.bat --no-browser` 启动（API PID 8916，监听 `0.0.0.0:5080`），`http://127.0.0.1:5080/api/health` 与 `http://192.168.1.212:5080/api/health` 均 200，`/api/system/contact` 返回 `version: 1.7.0`，首页引用 `index-BOS1M9eb.js` / `index-CkTllmal.css`。开发库 `rd_center_tasks` 自动备份到 `backups/rd_center_tasks-before-migration-1m-20261226-183914.sql`（262157 字节）后执行增量迁移 `AddRolesAndFeedbacks`，既有数据保留（迁移后当前数据量：成员 19、部门 8、任务 42、工时 31、项目 9、负荷分组 5、会议纪要 7、会议待办 16、会议类型 5、角色 3、意见反馈 0）；未执行 `reset-demo-data.sql`。
- 发布与安装包：`dist/RdCenterTaskManagement-Setup-1.7.0.exe`（70106117 字节，约 66.86 MB，Inno Setup 编译成功、版本信息 1.7.0）、`dist/rd-center-task-management-lan-win-x64.zip`（80409257 字节，约 76.68 MB，466 个文件）、`dist/rd-center-task-management.zip`（36027667 字节，约 34.36 MB，154 个文件）；压缩包内容校验包含 `mysql/bin/mysqld.exe`、`wwwroot/assets/index-BOS1M9eb.js`、`deploy.bat` 与部署脚本；受自动环境安全策略限制，**未在本机实际运行安装向导 / Windows 服务注册 / 防火墙修改**，需管理员手动验证安装、卸载、Windows 服务注册与防火墙自动放行流程。

## 23. 第十三轮（v1.8.0）交付与验证记录

### 改动清单
- **版本**：`VERSION`、`frontend/package.json` / `package-lock.json`、`installer/RdCenterTaskManagement.iss`、`installer/install-service.ps1` 日志版本、`installer/README-INSTALL.txt` 同步 `1.8.0`；`/api/system/contact.version` 与「联系我们 → 关于本系统」显示 `v1.8.0`。
- **数据库迁移**：`20261227032033_AddLessonsLearned`（增量，仅新增 7 张表与默认配置，无既有表变更）：`lesson_types`（code 32 唯一 `ux_lesson_types_code` / name 64 唯一 `ux_lesson_types_name` / active+sort_order 索引 / is_system，seed knowledge 知识分享 10、experience 经验教训 20 内置）；`lesson_domains`（name 64 唯一，seed MCU复杂驱动 10 / AUTOSAR开发 20 / 项目管理 30 / 质量管理 40）；`lesson_subcategories`（unique `(domain_id,name)`，FK Domain Restrict，seed 4 领域共 20 个二级分类：MCU复杂驱动 传感器 / 执行器 / 电源 / Bootloader / 通信接口 / 时钟与复位；AUTOSAR开发 BSW 配置 / RTE 与 OS / UDS 诊断 / CAN 通信 / 功能安全；项目管理 需求管理 / 进度管理 / 风险管理 / 客户沟通 / 跨部门协作；质量管理 缺陷管理 / 设计评审 / 测试验证 / 过程改进）；`lesson_tag_options`（name 40 唯一，seed 15 个常用标签：电机控制 / 电源设计 / EMC / CAN总线 / UDS诊断 / 功能安全 / ISO 26262 / AUTOSAR / Bootloader / 传感器标定 / 需求变更 / 客户评审 / 测试用例 / 缺陷复盘 / 经验沉淀）；`lessons`（title 200 / description longtext / type_code 32 / domain_id / subcategory_id / uploader_id / reviewer_id / created_by_id / department_id / section_id / created_at / updated_at，多索引与 Restrict/SetNull 外键）；`lesson_material_tags`（lesson_id / tag 40，unique `(lesson_id,tag)`，index tag，FK Lesson Cascade）；`lesson_comments`（lesson_id / user_id / department_id / content longtext / created_at / updated_at，索引 lesson_id+created_at、user_id，FK Lesson Cascade、User/Department Restrict）。
- **领域与契约**：`Domain/LessonConstants.cs`（`LessonTypeCodes.Knowledge/Experience`）；`Entities.cs` 新增 `LessonTypeConfig` / `LessonDomain` / `LessonSubcategory` / `LessonTagOption` / `LessonMaterial` / `LessonMaterialTag` / `LessonComment`；`Contracts/LessonDtos.cs`（选项 DTO、四类配置管理 DTO、`LessonQueryParams` / `SaveLessonRequest` / `SaveLessonCommentRequest` / `LessonCommentDto` / `LessonDto`、报表分析 DTO：Summary / Types / Domains / Subcategories / Tags / Uploaders 与筛选范围名称）；`AttachmentDtos.AttachmentEntityTypes.Lesson = "lesson"`；`AttachmentService` 支持 `Lesson` 实体附件（任意登录成员可下载；创建者 / 上传人 / 管理员可上传删除；上限提示更新）。
- **配置服务（系统配置 → 经验教训配置）**：`Services/LessonConfigService.cs`：`GetOptionsAsync` 返回全部 types/domains（含 subcategories）/tags；类型 CRUD（名称≤64 唯一冲突 `LESSON_TYPE_EXISTS`、自定义编码 `lt_`+12 位十六进制、内置类型不可删 `LESSON_TYPE_SYSTEM`、被材料引用不可删 `LESSON_TYPE_IN_USE`、至少保留一个启用分类 `LESSON_TYPE_REQUIRED`）；领域 CRUD（`LESSON_DOMAIN_EXISTS`、有二级分类不可删 `LESSON_DOMAIN_HAS_SUBCATEGORIES`、被引用不可删 `LESSON_DOMAIN_IN_USE`、最少启用领域 `LESSON_DOMAIN_REQUIRED`）；二级分类 CRUD（`LESSON_SUBCATEGORY_EXISTS`、同领域唯一、被引用不可更换所属领域 `LESSON_SUBCATEGORY_IN_USE`、被引用不可删）；标签 CRUD（名称≤40 唯一 `LESSON_TAG_EXISTS`、被引用不可改名/删除 `LESSON_TAG_IN_USE`、可改排序与启停）；全部管理接口要求 admin 权限级别；路由：`/api/config/lesson-types`、`/api/config/lesson-domains`、`/api/config/lesson-subcategories`（GET 可 `domainId` 过滤）、`/api/config/lesson-tags`（`ConfigController` 新增 GET/POST/PUT `{id}`/DELETE `{id}`）。
- **材料 / 评论 / 报表服务**：`Services/LessonService.cs`：
  - 列表 / 详情：全员可读；筛选（keyword / type / domainId / subcategoryId / tag / uploaderId / reviewerId / departmentId / sectionId / uploaderKeyword / reviewerKeyword / tagKeyword / departmentKeyword / from / to / mineOnly）+ 分页 1–100；校验错误码 `INVALID_LESSON_TYPE` / `LESSON_DOMAIN_NOT_FOUND` / `LESSON_SUBCATEGORY_NOT_FOUND` / `LESSON_SUBCATEGORY_MISMATCH` / `UPLOADER_NOT_FOUND` / `REVIEWER_NOT_FOUND` / `DEPARTMENT_NOT_FOUND` / `SECTION_NOT_FOUND` / `INVALID_DATE_RANGE`；列表批量加载标签、评论数、附件与类型名称；`mineOnly = CreatedById == actor || UploaderId == actor`；详情加载评论（作者、部门、科室）。
  - 新建 / 编辑 / 删除：标题必填≤200、描述必填富文本≤50000、分类/领域/二级/上传人/审核人必填并校验启用（编辑时沿用当前停用项允许）、二级必须属于所选领域；标签去控制字符、trim、忽略大小写去重、单个≤24、最多 10 个；新建 `DepartmentId/SectionId` 取上传人部门科室、`CreatedById` 为当前用户；编辑权限为管理员 / 创建者 / 上传人，编辑改上传人时同步部门科室，标签按名称差量更新；删除权限为管理员 / 创建者，先清理材料附件行与文件再删除材料（标签、评论级联）；错误码 `LESSON_NOT_FOUND`。
  - 评论：全员可发表富文本评论（≤10000，必填）；评论作者或管理员可编辑（否则 403 "只能编辑自己的评论。"）；评论作者 / 材料创建者 / 上传人 / 管理员可删除；错误码 `LESSON_COMMENT_NOT_FOUND`。
  - 报表：`GetAnalyticsAsync` 复用筛选与校验，返回 Summary（total / knowledge / experience / attachmentCount / commentCount / domainCount / subcategoryCount / tagCount / uploaderCount）、Types（按配置排序含 0 值配置项与额外未知编码）、Domains / Subcategories / Uploaders（各自带 `TypeCounts` 供堆叠柱状图，选中筛选项即使 0 也保留）、Tags（按引用次数倒序 top 100）、以及筛选范围名称（typeName / domainName / subcategoryName / tag / uploaderName / reviewerName / departmentName / sectionName 等）；日期过滤按业务时区 `IClock.ToUtc`。
  - 控制器：`Controllers/LessonsController.cs`（`GET /api/lessons/options`、`GET /api/lessons`、`GET /api/lessons/analytics`、`GET /api/lessons/{id}`、`POST /api/lessons`、`PUT /api/lessons/{id}`、`DELETE /api/lessons/{id}`、`POST /api/lessons/{id}/comments`、`PUT /api/lessons/{id}/comments/{commentId}`、`DELETE /api/lessons/{id}/comments/{commentId}`）；`DependencyInjection` 注册 `LessonConfigService` / `LessonService`。
  - 无导出：本轮经验教训板块未实现 Excel / PDF 导出（报表视图与高级查询为内置数据视图）。
- **前端**：
  - `api/types.ts` / `api/endpoints.ts`：`AttachmentEntityType` 增加 `lesson`；新增经验教训选项 / 配置管理 / 材料 / 评论 / 报表 DTO 与 `lessonsApi`（options / list / analytics / get / create / update / remove / addComment / updateComment / deleteComment）、`configApi` 新增 `lessonTypes / lessonDomains / lessonSubcategories / lessonTags` 系列 CRUD。
  - `lib/lessons.ts`（`lessonTypeTone` / `lessonTypeColor` / `lessonDomainColor` / `normalizeLessonTag` / `appendLessonTag` / `toggleLessonTag` / `removeLessonTag`，与后端标签限制一致）及 `lib/lessons.test.ts`。
  - `components/LessonsConfigPanel.tsx`：系统配置「经验教训配置」页签——一级模块领域 / 二级分类（支持按领域筛选）/ 内容分类 / 标签选项四个子页签，搜索、新增 / 编辑弹窗（名称、排序 0-9999、启用、二级分类所属领域；被引用二级分类锁定所属领域）、删除确认与错误展示、引用计数与删除按钮禁用保护、`LESSON_*` 冲突 / 保护错误提示；变更后刷新配置与经验教训查询。
  - `components/LessonFormModal.tsx`：上传 / 编辑材料弹窗——标题、内容分类（仅启用项，编辑保留当前停用项）、一级模块领域 → 二级分类联动（未选领域禁用二级、切换领域清空二级）、审核人 / 上传人 `UserPicker`（新建默认当前登录人，可改选）、常用标签点选 + 自定义个性标签（回车 / 按钮添加，去重、≤24 字、最多 10 个、可移除）、材料描述 `RichTextEditor`（富文本字体 / 字号 / 颜色 / 背景色 / 全屏）、附件 `AttachmentManager`（新建收集待上传文件，保存成功后自动上传；编辑即时上传 / 删除）；提交校验与后端错误展示。
  - `components/LessonDetailModal.tsx`：材料详情弹窗——分类徽标 / 领域路径 / 标签、上传人 / 审核人 / 创建人 / 上传时间 / 最近更新 / 附件评论计数、材料描述富文本渲染、附件下载与编辑模式下的附件上传 / 删除、评论区（评论列表含作者部门科室与时间，评论作者可内联富文本编辑 / 删除，材料创建者 / 上传人 / 管理员可删除他人评论；底部富文本评论框发表评论）、底部编辑 / 删除材料与确认弹窗。
  - `components/LessonAnalyticsPanel.tsx`：报表视图——范围摘要（全部经验教训 / 各筛选条件名称）、材料概览与分类与来源 KPI、内容分类与一级领域饼图（复用 `StatusDonutChart`）、按一级领域 / 二级分类 / 上传人分类堆叠柱状图（复用 `DepartmentStatusBars`）与标签分布条形列表（top 100），随页面筛选与高级查询实时变化。
  - `pages/LessonsPage.tsx`：页头「经验教训」+ 材料列表 / 报表视图切换 + 上传材料；筛选栏（模糊搜索、内容分类、一级领域、二级分类联动、高级查询、清空、计数）；高级查询面板（标签、上传人 / 审核人选择器与模糊、标签关键词、部门 / 科室 / 部门模糊、上传日期范围、只看我上传 / 创建的）；材料表格（标题 + 部门科室 + 标签、分类徽标、模块领域、上传人、审核人、附件 / 评论计数、上传时间、查看 / 编辑 / 删除按权限显示）；分页、空状态、删除确认。
  - 导航与路由：`AppShell` 工作台 `MAIN_NAV` 在「系统报表」下方加入「经验教训」（Lightbulb 图标）；`App.tsx` 新增 `/lessons`；`SystemConfigPage` 新增「经验教训配置」页签并渲染 `LessonsConfigPanel`；`AttachmentManager` 附件上限提示更新为含经验教训材料；`styles/round13.css` 新增经验教训列表、类型徽标、标签 chip、详情 / 评论区 / 表单标签选择器 / 报表标签分布 / 配置面板样式并在 `main.tsx` 引入；i18n 新增 263 条中文文案及英文翻译（词典共 1838 条，无重复、无缺失 key），`i18n/index.ts` 增加经验教训错误码英文提示。
- **测试与脚本**：后端 `tests/.../Round13Tests.cs`（2 个集成测试：配置选项 / CRUD / 冲突 / 内置与引用保护 / 最少启用保护；材料创建校验 / 上传人审核人 / 标签 / 编辑 / 上传人变更 / 权限 / 附件 / 评论 / 高级查询与错误码 / 报表 / 删除与附件级联）；`TestInfrastructure.ResetAsync` 截断新增 7 张 lesson 表并 seed 默认配置（2 分类 / 4 领域 / 11 测试二级分类 / 5 测试标签）；前端 `lib/lessons.test.ts`；新增 `frontend/e2e/round13.mjs`；`scripts/reset-demo-data.sql` 增加清空 `lesson_comments` / `lesson_material_tags` / `lessons` 与删除非内置 `lesson_types`（保留迁移内置默认配置）。
- **构建与发布**：`installer/README-INSTALL.txt` 更新 v1.8.0 与增量迁移说明；重建 `dist/publish`、`dist/mysql-runtime`（74 文件，91228569 字节，约 87.0 MB）、`dist/rd-center-task-management.zip`、自包含 `dist/installer-app`（构建后清理）、`dist/rd-center-task-management-lan-win-x64.zip`、`dist/RdCenterTaskManagement-Setup-1.8.0.exe`。

### 验证记录（精确）
- 后端：`dotnet test backend/RdCenter.sln` → **113 通过 / 0 失败**（含 `Round13Tests` 2 个新集成测试；真实 MySQL 测试库 + 触发器 + WebApplicationFactory）。
- 前端：`node ./node_modules/typescript/bin/tsc --noEmit` 通过；`npm test -- --run` → **59 通过 / 0 失败**（11 个测试文件）；`npm run build` 通过（JS `index-CYZqD_2M.js` 1020082 字节，CSS `index-QVJfRa9d.css` 151243 字节，构建注入版本 `1.8.0`）；i18n 扫描缺失 0 条，词典 1838 条无重复。
- 端到端：独立临时演示库 `rd_center_tasks_e2e_r13` + API :5082（全新演示数据，`Database__BackupBeforeMigrate=false` 仅用于临时空库）运行 `BASE_URL=http://localhost:5082 node e2e/round13.mjs` → **全部 18 项通过且无浏览器 console/pageerror**：导航位置与系统配置默认 / 新增选项；普通成员 alice 上传经验教训材料（下拉读取配置项、一级领域 → 二级分类联动、常用 + 自定义标签与重复校验、富文本字体 / 字号 / 颜色 / 背景色与全屏、待上传附件自动上传）；列表与详情（富文本样式渲染、附件下载内容一致、富文本评论发表与编辑）；编辑材料回填、追加标签与即时上传附件；普通成员 bob 权限边界（不能编辑 / 删除他人材料与他人评论，可下载附件、评论并编辑自己的评论，可上传知识分享材料、评论、删除自己创建的材料）；管理员代传材料（改选上传人周明哲、审核人林知远）并删除他人评论；高级查询（关键词 / 分类 / 领域 → 二级分类 / 标签 / 上传人 / 审核人 / 模糊匹配 / 部门科室 / 日期 / 只看我上传 / 清空）；报表视图（KPI 3 / 1 / 2 / 3 / 2 / 3 / 3 / 8 / 3 / 0.7、内容分类与一级领域饼图、一级领域 / 二级分类 / 上传人堆叠柱状图、标签分布与筛选联动）；配置项删除 / 停用与引用保护、下拉同步移除且历史材料保留已停用标签。截图输出 `docs/screenshots/`（73 张，新增 `68-lessons-config.png`、`69-lesson-upload.png`、`70-lessons-list.png`、`71-lesson-detail.png`、`72-lessons-advanced.png`、`73-lessons-report.png`）；验证后已停止临时 API 并删除临时库与临时上传目录 `logs/e2e-uploads-r13`，未触碰开发库数据。
- 脚本语法：`scripts/*.ps1`（7 个）、`deploy/scripts/*.ps1`（2 个）、`installer/*.ps1`（2 个）共 11 个脚本通过 PowerShell Parser 语法解析。
- 局域网自包含部署包冒烟：从最终 `dist/rd-center-task-management-lan-win-x64.zip` 解压 466 个文件至临时目录 `logs/lan-smoke-r13`（含 `mysql/bin/mysqld.exe`、`wwwroot/assets/index-CYZqD_2M.js`、`wwwroot/assets/index-QVJfRa9d.css`、`deploy/` 脚本），以 `DB_MODE=embedded`、`MYSQL_PORT=33313`、`LISTEN_PORT=5084`、`DEPLOY_MODE=process`、`ADMIN_PASSWORD=Smoke@1234` 运行 `deploy-portable.ps1 -NonInteractive`：首次部署自动初始化内置 MySQL 并启动（应用监听 `0.0.0.0:5084`、内置 MySQL 监听 `127.0.0.1:33313`），通过局域网 IP `http://192.168.1.212:5084` 访问 `/api/system/contact` 返回 `version: 1.8.0`、首页引用 `index-CYZqD_2M.js`，管理员登录返回 `roleName=管理员 / roleLevel=admin`，`/api/lessons/options` 返回 2 个分类 / 4 个领域 / 20 个二级分类 / 15 个常用标签，`/api/config/lesson-tags` 返回 15 条，创建经验教训材料（富文本颜色 `#1b6b63` 保留、自定义标签）→ 发表评论 → 上传附件（HTTP 200）并鉴权下载内容一致 → 关键词列表 `total=1 commentCount=1 attachmentCount=1` 与 `/api/lessons/analytics` 返回 `total=1, experience=1, knowledge=0, attachmentCount=1, commentCount=1, domainCount=1, subcategoryCount=1, tagCount=2, uploaderCount=1`；`server-control.ps1 -Action stop` 后应用与内置 MySQL 进程停止、端口释放；验证后已删除临时目录。
- 本地开发系统：重建 `dist/publish` 后用 `start-system.bat --no-browser` 启动（API PID 25028，监听 `0.0.0.0:5080`），`http://127.0.0.1:5080/api/health` 与 `http://192.168.1.212:5080/api/health` 均 200，`/api/system/contact` 返回 `version: 1.8.0`，首页引用 `index-CYZqD_2M.js` / `index-QVJfRa9d.css`。开发库 `rd_center_tasks` 自动备份到 `backups/rd_center_tasks-before-migration-1m-20261227-114546.sql`（306293 字节）后执行增量迁移 `AddLessonsLearned`，既有数据保留（迁移后当前数据量：成员 19、部门 8、任务 42、工时 31、项目 9、负荷分组 5、会议纪要 7、会议待办 16、会议类型 5、角色 5、意见反馈 1、内容分类 2、一级领域 4、二级分类 20、标签选项 15、经验教训材料 0）；未执行 `reset-demo-data.sql`。
- 发布与安装包：`dist/RdCenterTaskManagement-Setup-1.8.0.exe`（70194698 字节，约 66.94 MB，Inno Setup 编译成功、产品版本 1.8.0）、`dist/rd-center-task-management-lan-win-x64.zip`（83353285 字节，约 79.49 MB，466 个文件）、`dist/rd-center-task-management.zip`（37347323 字节，约 35.62 MB，154 个文件）；压缩包内容校验包含 `mysql/bin/mysqld.exe`、`wwwroot/assets/index-CYZqD_2M.js`、`deploy.bat` 与部署脚本；受自动环境安全策略限制，**未在本机实际运行安装向导 / Windows 服务注册 / 防火墙修改**，需管理员手动验证安装、卸载、Windows 服务注册与防火墙自动放行流程。
