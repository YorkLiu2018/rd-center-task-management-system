# Windows Server + IIS 部署手册

本文档面向研发中心运维 / 管理员，说明如何把「研发中心北辰管理系统」（当前版本 **v1.8.0**，版本号见仓库根目录 `VERSION`）部署到 Windows Server + 已有 MySQL 8.0 环境。应用层无状态（附件文件本体存放于可配置的持久化上传目录），可横向扩展。提供三种部署方式：

- **方式一（本文第 1–9 节）**：IIS 站点托管发布包（`dist/publish`），适合已有 IIS 运维体系的服务器；
- **方式二（第 10 节）**：**Windows 安装向导安装包**（`dist/RdCenterTaskManagement-Setup-1.8.0.exe`），双击向导一键完成数据库初始化、生产配置、Windows 自启动服务注册、防火墙规则与健康检查；安装包内置前端、自包含 .NET 8 运行时与 MySQL 8.0 运行时，默认使用「内置 MySQL 8.0」模式，**无需预先安装 .NET、MySQL 或配置 IIS**（也可选择连接已有 MySQL）。
- **方式三（第 10.5 节）**：**局域网自包含便携部署包**（`dist/rd-center-task-management-lan-win-x64.zip`），内置前端、自包含 .NET 8 运行时与 MySQL 8.0 运行时，解压后运行 `deploy.bat` 一键完成内置 MySQL 初始化、数据库授权、生成生产配置（默认监听 `0.0.0.0:<端口>`，局域网内其他电脑可访问）并启动服务（管理员身份注册应用与内置 MySQL 两个 Windows 服务并自动放行防火墙，普通权限为后台进程模式），配套 `start-server.bat` / `stop-server.bat` / `status-server.bat` 与 `deploy-config.ini` 配置化脚本。

## 1. 服务器前置

| 组件 | 要求 |
| --- | --- |
| 操作系统 | Windows Server 2019 / 2022（Windows 10/11 亦可） |
| Web 服务器 | 启用 IIS 角色（含「静态内容」「请求筛选」「WebSocket 可选」） |
| .NET 运行时 | 安装 **ASP.NET Core 8.0 Hosting Bundle**（提供 .NET 8 运行时 + ASP.NET Core Module v2 / ANCM） |
| 数据库 | MySQL 8.0+（已有实例即可，建议内网低延迟） |
| 可选 | Redis（120 人阶段可不启用；启用后仅作看板读缓存） |
| 出站 | 无外部依赖；字体等静态资源已随前端打包 |
| 中文字体 | 系统报表导出 PDF 需要 Windows 中文字体：优先等线 `C:\Windows\Fonts\Deng.ttf` / `Dengb.ttf`，后备黑体 `simhei.ttf`、微软雅黑 `msyh.ttc` / `msyhbd.ttc`、宋体 `simsun.ttc`。Windows Server 中文版默认自带，应用池身份只需读取权限；若服务器为英文精简版，请安装任一中文字体。Excel 导出与前端不依赖服务器字体。 |

> 发布产物为框架依赖（framework-dependent）：目标服务器必须安装 ASP.NET Core 8.0 Hosting Bundle。若服务器不允许安装运行时，可改用 `dotnet publish -r win-x64 --self-contained true` 自包含发布，但仍需要 Hosting Bundle 安装的 ASP.NET Core Module。

## 2. 数据库准备（由 DBA 用管理员账号执行）

模板见 `scripts/setup-production-db.sql.template`，核心事项：

1. 建库：`CREATE DATABASE rd_center_tasks CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`
2. 建应用账号并只授予所需权限：
   `SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES, TRIGGER, CREATE VIEW, SHOW VIEW`
3. **触发器前置条件**：迁移会在 `work_logs` 上创建 3 个触发器（用于维护 `tasks.actual_hours` 聚合）。MySQL 8 默认开启 binlog，创建触发器要求 `log_bin_trust_function_creators=1`（或 SUPER 权限）。二选一：
   - 持久化（推荐）：在 MySQL 配置文件 `[mysqld]` 加入 `log_bin_trust_function_creators=1` 并重启 MySQL；
   - 临时：`SET GLOBAL log_bin_trust_function_creators = 1;`（重启后失效）。
   - 本地测试实例的 `D:\TOOLS\MySQL\MySQL Server 8.0\my.ini` 已包含该配置。
4. 连接池纪律：连接串显式设置 `MaximumPoolSize=20`：
   ```
   Server=mysql-host;Port=3306;Database=rd_center_tasks;User=rd_app;Password=<强密码>;MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;
   ```
   公式：`应用实例数 × 每实例最大连接数 < MySQL max_connections × 0.8`。
   例：`max_connections=151` 时预留 20% 余量 = 120；单实例 20 连接（占 13%），4 实例 80 连接（占 53%）仍安全。不要把 `MaximumPoolSize` 调到上百来“优化”。
5. 备份策略建议：每日 `mysqldump --single-transaction --routines --triggers` 全量 + binlog 增量；定期演练恢复。看板快照可随时重算，核心数据是 `users / sections / projects / tasks / work_logs / task_status_history / load_groups / load_group_members / meeting_minutes / meeting_todos / meeting_todo_logs`，`system_settings` 保存「联系我们」等配置。
6. 从第一轮版本升级时，迁移 `AddSectionsConfigAndReports` 会自动执行：为已有部门补建启用状态的「{部门名}综合科」、回填 `users / tasks / work_logs / task_status_history / board_snapshots` 的 `section_id`、补齐 `token_version` 默认值、写入默认联系信息（刘昌元 / `liuchangyuan@btl-auto.com`）与 `departments.active` 默认启用。升级前请先完整备份。
7. 从第二轮版本升级到第三轮时，迁移 `AddProjectsAndLoadGroups` 会自动执行：新建 `projects`（客户名称 / 项目代号 / 项目编号，代号与编号全局唯一）、`load_groups`、`load_group_members` 三张表；为 `tasks` 增加可空列 `project_id` 与外键（`ON DELETE SET NULL`）及索引。存量任务 `project_id` 保持为空，不强制回填；管理员在「系统配置 → 项目管理」配置客户项目后，成员即可在任务管理中为任务选择项目。升级前请先完整备份。
8. 从第三轮版本升级到第四轮时，迁移 `AddMeetingsLeadersAndTodos` 会自动执行：`users` 增加可空列 `direct_leader_id`、`indirect_leader_id`（指向 `users` 的自引用外键 `ON DELETE SET NULL` 及普通索引，非唯一）；新建 `meeting_minutes`、`meeting_todos`、`meeting_todo_logs`（均带 `department_id`）。存量成员领导字段为空、会议为空，升级后由管理员在「成员管理」为成员配置 N+1 直接领导 / N+2 间接领导后，领导即可在敏捷看板查看下属会议待办进展。升级前请先完整备份。

## 3. 构建发布包（构建机执行）

### 方式 A：脚本（推荐）

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

脚本执行：`npm ci` → `npm run build`（含 `tsc --noEmit`）→ 复制 `frontend/dist` 到 `backend/src/RdCenter.Api/wwwroot` → `dotnet publish -c Release -o dist/publish` → 打包 `dist/rd-center-task-management.zip`。

> 若本机 PowerShell 执行策略禁止运行脚本：可使用 `-ExecutionPolicy Bypass`（仅对本次进程生效），或按下面方式 B 手动执行等价命令。

### 方式 B：手动等价命令（Git Bash / 终端）

```bash
cd frontend
npm ci --no-audit --no-fund
npm run build
cd ..
rm -rf backend/src/RdCenter.Api/wwwroot
mkdir -p backend/src/RdCenter.Api/wwwroot
cp -r frontend/dist/. backend/src/RdCenter.Api/wwwroot/
dotnet publish backend/src/RdCenter.Api/RdCenter.Api.csproj -c Release -o dist/publish
```

发布目录应包含：`RdCenter.Api.dll`、依赖 DLL、`appsettings.json`、`appsettings.Development.json`、`web.config`、`wwwroot/index.html`、`wwwroot/assets/*`。

## 4. 部署到 IIS

1. 把 `dist/publish/*` 复制到站点目录，例如 `D:\Sites\rd-center-tasks`（不要放到 `C:\inetpub\wwwroot` 共享默认站点）。
2. IIS 管理器新建应用程序池：
   - 名称：`RdCenterTasksPool`
   - .NET CLR 版本：**无托管代码（No Managed Code）**
   - 托管管道模式：集成（Integrated）
   - 标识：`ApplicationPoolIdentity`（默认，最小权限）
3. 目录权限：授予 `IIS AppPool\RdCenterTasksPool` 对站点目录「读取和执行 / 列出文件夹 / 读取」；只有开启 stdout 日志时才需要给 `logs` 子目录「修改」权限。
4. 新建网站或绑定到已有站点：
   - 物理路径：`D:\Sites\rd-center-tasks`
   - 应用程序池：`RdCenterTasksPool`
   - 绑定：`http://<host>:80` 与 `https://<host>:443`（证书由 IIS 导入；建议只开放 HTTPS 或配置 HTTP→HTTPS 重定向）
   - 站点是 IIS 根应用（path `/`）；`web.config` 已由发布生成，使用 `AspNetCoreModuleV2` + `hostingModel="inprocess"`。
   - 报表导出（Excel / PDF）在请求内于内存生成并直接下载，**不需要**给站点目录授予写权限；仅在开启 stdout 日志时需要 `logs` 目录写权限。
5. 默认文档与静态文件由应用自身处理：`UseDefaultFiles` + `UseStaticFiles` + `MapFallbackToFile("index.html")`；`/api/*` 未匹配返回 JSON 404；`index.html` 与前端路由回退均为 `Cache-Control: no-cache`，带 hash 的 `/assets/*` 为 `public,max-age=31536000,immutable`。

## 5. 配置应用（环境变量）

配置键与默认值见 `appsettings.json`。生产环境**不要**把密钥提交到代码库；优先通过 IIS 的 `web.config <environmentVariables>` 或服务器环境变量注入。`web.config` 位于站点根目录，需限制目录 ACL 为管理员 + 应用池身份可读。

`web.config` 中 `aspNetCore` 节点示例：

```xml
<aspNetCore processPath="dotnet" arguments=".\RdCenter.Api.dll" stdoutLogEnabled="false" stdoutLogFile=".\logs\stdout" hostingModel="inprocess">
  <environmentVariables>
    <environmentVariable name="ASPNETCORE_ENVIRONMENT" value="Production" />
    <environmentVariable name="ConnectionStrings__Default" value="Server=mysql-host;Port=3306;Database=rd_center_tasks;User=rd_app;Password=请替换;MaximumPoolSize=20;ConnectionTimeout=5;DefaultCommandTimeout=30;" />
    <environmentVariable name="Jwt__Secret" value="至少32字节的随机长密钥" />
    <environmentVariable name="Jwt__Issuer" value="RdCenter.TaskManagement" />
    <environmentVariable name="Jwt__Audience" value="RdCenter.TaskManagement.Client" />
    <environmentVariable name="Jwt__ExpiresMinutes" value="480" />
    <environmentVariable name="App__TimeZone" value="Asia/Shanghai" />
    <environmentVariable name="Database__AutoMigrate" value="true" />
    <environmentVariable name="Database__SeedDemoData" value="false" />
    <environmentVariable name="Database__BackupBeforeMigrate" value="true" />
    <environmentVariable name="Attachments__UploadDirectory" value="C:\ProgramData\RdCenterTaskManagement\uploads" />
    <environmentVariable name="Board__BackgroundRefreshEnabled" value="true" />
    <environmentVariable name="Board__RefreshIntervalSeconds" value="60" />
    <environmentVariable name="Board__CompletedLookbackDays" value="14" />
    <!-- 可选：启用 Redis 读缓存
    <environmentVariable name="Cache__Provider" value="Redis" />
    <environmentVariable name="Cache__ConnectionString" value="redis-host:6379,password=请替换,abortConnect=false" />
    <environmentVariable name="Cache__TtlSeconds" value="300" />
    -->
  </environmentVariables>
</aspNetCore>
```

生成 `Jwt__Secret` 示例（PowerShell）：

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

### 关键配置说明

| 配置键 | 生产建议 | 说明 |
| --- | --- | --- |
| `Jwt__Secret` | 必填，≥ 32 字节随机值 | 未配置或过短启动直接失败；修改后所有旧令牌失效 |
| `ConnectionStrings__Default` | 必填 | 内含 `MaximumPoolSize=20`；多实例按第 2 节公式计算 |
| `Database__AutoMigrate` | 首次 `true`；多实例/灰度发布改为 `false` | 启动时执行 EF 迁移（单实例安全）；多实例并发迁移有竞争风险，建议由发布流水线用 `dotnet ef database update` 或迁移包先行执行 |
| `Database__SeedDemoData` | **必须 `false`** | 仅本地 Development 为 `true`；会把默认密码写入库 |
| `Board__BackgroundRefreshEnabled` | 单实例 `true` | 每个实例都会跑后台刷新；多实例时仅保留 1 个实例为 `true`，或改为独立定时任务 |
| `Board__RefreshIntervalSeconds` | 60 | 快照全量刷新周期；写操作仍会即时刷新相关成员 |
| `App__TimeZone` | `Asia/Shanghai` | 决定“今天 / 本周 / 截止日”口径；也接受 `China Standard Time` |
| `Cache__Provider` | `None` 或 `Redis` | Redis 不可用时自动降级读 `board_snapshots`，不阻断请求 |
| `Cors__AllowedOrigins` | 同源部署留空 | 仅前后端分离开发时配置 |
| `Database__BackupBeforeMigrate` | `true`（默认） | 启动时检测到待执行迁移且数据库已有表结构时，先自动 `mysqldump` 备份再迁移 |
| `Database__AllowMigrateWithoutBackup` | `false`（默认） | 备份失败是否仍允许迁移；默认 `false` 直接中止启动以避免数据风险 |
| `Database__BackupDirectory` | `C:\ProgramData\RdCenterTaskManagement\backups` | 自动备份目录；本地开发默认在仓库 `backups\`；IIS 应用池需具备写权限 |
| `Database__MysqldumpPath` | 空（自动查找） | 可显式指定 `mysqldump.exe` 路径（或环境变量 `MYSQLDUMP_EXE`） |
| `Database__BackupRetention` | `20` | 自动备份保留份数（1–200），超出自动清理最旧备份 |
| `Attachments__UploadDirectory` | `C:\ProgramData\RdCenterTaskManagement\uploads` | 任务 / 会议 / 待办附件文件存储目录；留空时 Windows 默认使用该 ProgramData 目录。IIS 应用池身份需具备读写权限；升级 / 服务器迁移时请与数据库备份一并保留 |
| `Attachments__MaxFileSizeBytes` | `20971520`（20 MB） | 单个附件大小上限（字节） |
| `Attachments__MaxPerEntity` | `20` | 每个任务 / 会议 / 待办最多附件数量 |

### 首次启动：创建引导管理员

生产环境 `SeedDemoData=false`，库中没有用户，因此提供一次性引导管理员：

1. 在 `web.config` 环境变量加入：
   ```xml
   <environmentVariable name="BootstrapAdmin__Enabled" value="true" />
   <environmentVariable name="BootstrapAdmin__Username" value="admin" />
   <environmentVariable name="BootstrapAdmin__Name" value="系统管理员" />
   <!-- 可选：不配置时默认初始密码为 Admin@123，登录页会提示首次默认管理员；登录后请立即修改密码 -->
    <environmentVariable name="BootstrapAdmin__Password" value="至少8位强密码（建议显式配置）" />
   <environmentVariable name="BootstrapAdmin__DepartmentName" value="研发中心" />
   ```
2. 启动 / 回收应用程序池。仅当库中没有任何用户时，会创建一个部门、一个默认启用科室「综合科」、一个管理员账号（归属该部门 / 科室），并写入默认联系信息（刘昌元 / `liuchangyuan@btl-auto.com`）；日志中会提示（不打印密码）。
   - 若未配置 `BootstrapAdmin__Password`，默认初始密码为 **`Admin@123`**（默认账号 `admin`，或 `BootstrapAdmin__Username` 指定的账号）；此时登录页会显示「首次登录默认管理员」提示卡片并提供一键填入。
   - 若显式配置了 `BootstrapAdmin__Password`（推荐），使用你配置的密码，登录页不会显示默认密码提示。
3. 用该账号登录，立即通过侧栏「成员管理」修改管理员密码（点击该成员行的钥匙图标 → 指定新密码；修改后登录页默认密码提示自动消失）→ 在「系统配置」维护部门与科室，并在「项目管理」配置客户名称 / 项目代号 / 项目编号 → 创建各部门经理与成员 → 将 `BootstrapAdmin__Enabled` 改回 `false` → 回收应用程序池。
4. 首次登录后可在「成员管理」调整管理员所属部门 / 科室，在「系统配置 → 联系信息」维护开发者展示信息。

### 启动自检与排障

- 健康检查：`GET /api/health` → 200 `{"status":"ok","database":"ok",...}`；数据库不可达返回 503 `degraded`。
- 500.30 / 500.31（ANCM 启动失败）：确认已安装 Hosting Bundle，应用池为「无托管代码」，`Jwt__Secret` 与连接串已配置。临时开启日志：`stdoutLogEnabled="true"` 并创建有写权限的 `logs` 文件夹，排除故障后关闭。
- 触发器创建失败（log_bin_trust_function_creators）：见第 2 节；这是首次迁移最常见的失败点。
- 登录 401：确认账号启用、密码正确（PBKDF2 校验）、`Jwt__Secret` 未被更改、服务器时间正常。若忘记管理员密码，可查看数据库 `users.password_hash` 是否仍匹配默认 `Admin@123` / `Demo@123`（匹配则登录页会提示默认密码）；否则需由另一名管理员在「成员管理」复位密码，或由 DBA 重置密码哈希。
- 看板为空：确认后台刷新已运行或点击「刷新快照」；首次 GET 遇缺失快照也会即时补算。
- PDF 导出报中文字体缺失：确认服务器 `C:\Windows\Fonts` 下存在 `Deng.ttf` / `simhei.ttf` / `msyh.ttc` / `simsun.ttc` 之一，且应用程序池身份可读；Excel 导出不受影响。
- 成员无法登录 / 登录后立即 401：确认账号启用；管理员在「成员管理」修改或复位密码后，该成员旧令牌会因 `token_version` 变化立即失效，需要重新登录。
- 任务无法选择项目 / 提示项目停用：管理员在「系统配置 → 项目管理」确认项目已启用；已停用项目不再出现在新建任务选项中，但历史任务仍保留原项目显示。
- 负荷管理查询返回 400（范围 / 粒度 / 分组错误）：按日 / 按月 / 按季 / 任意时段范围上限 366 天，按年上限 1825 天，且起始日期不得晚于结束日期；分组、部门、科室或项目必须存在。
- 负荷明细为空：确认筛选范围内存在启用成员且成员有在办任务（计划工时仅计算在办任务）或已填报工时；项目筛选要求成员有属于该项目的任务。
- 成员无法编辑负荷分组：只有分组创建者或管理员可以修改 / 删除分组与增删成员，其余登录用户可以查看分组及负荷数据。

## 6. 多实例与 2000 人规模演进

当前单实例足够覆盖 120 人；架构已为横向扩展预留：

- **无状态**：JWT 自包含；不依赖 Session；仅附件文件本体存放于共享上传目录（多实例部署时需将 `Attachments__UploadDirectory` 指向所有实例均可读写的共享存储，或固定单实例处理附件）；IIS 前面加 ARR / NLB 时不需要粘性会话。
- **看板**：读取物化表 `board_snapshots`（主键 `(user_id, snapshot_date)`，索引 `(department_id, snapshot_date)`）；后台刷新按 200 人分块查询与写入；已完成任务只保留最近 14 天，避免快照 JSON 无限增长。
- **扩展步骤**：
  1. 使用共享 Redis：`Cache__Provider=Redis`，各实例共享缓存并在写路径失效；Redis 故障自动降级 DB；
  2. 只在 1 个实例开启 `Board__BackgroundRefreshEnabled=true`（或拆为独立 Worker / Hangfire），其余实例关闭；
  3. 数据库迁移由发布流程单独执行（关闭全实例 AutoMigrate）；
  4. 连接池按 `实例数 × 20 < max_connections × 0.8` 控制；实例数增长后优先加只读副本承载汇总报表（`SummaryService` 只读 work_logs）；
  5. 观测慢查询：`work_logs(user_id, log_date)`、`tasks(assignee_id, status)`、`tasks(due_date)`、`tasks(project_id)` 已建索引；`/api/summaries/work-hours` 与负荷按日/月/季/任意时段单次限制 366 天，按年 1825 天。负荷管理为实时计算（逐成员、逐工作日摊算计划工时），2000 人规模下全员长周期查询开销较大，后续可在只读副本或预聚合表上实现。
- 进一步规模化的候选优化（当前未做，按需实施）：把汇总报表迁移到只读副本；看板快照改增量刷新；后台 Worker 独立部署；接入 OpenTelemetry / 结构化日志。

## 7. 升级与回滚

1. 备份数据库（`mysqldump --single-transaction --routines --triggers rd_center_tasks > backup.sql`）。
2. 构建新发布包；保留上一版站点目录副本（如 `D:\Sites\rd-center-tasks.prev`）。
3. 停止或回收应用池 → 同步新文件（不要删除站点目录外的配置备份）→ 启动。若启用 `AutoMigrate`，新迁移在启动时执行；否则先执行迁移。
   - **自动备份保护**：应用启动发现待执行迁移且数据库已有表结构时，会先调用 `mysqldump` 把完整数据库备份到 `Database:BackupDirectory`（默认 `C:\ProgramData\RdCenterTaskManagement\backups\`；IIS 多实例环境请确保应用池身份对该目录有写权限，或配置其他可写目录）；备份失败默认中止启动，可通过 `Database:AllowMigrateWithoutBackup=true` 显式放开（不推荐）。
   - **绝不执行 `scripts/reset-demo-data.sql`**（仅本地演示/自动化测试空库使用，且带非演示数据安全拦截）；`Database:SeedDemoData` 生产必须为 `false`，即便误设为 `true`，只要库中存在任意业务数据也不会写入演示数据。
   - 升级前可手工再备份一次：`mysqldump --single-transaction --routines --triggers rd_center_tasks > backup-before-upgrade.sql`。
4. 冒烟：`GET /api/health`、登录、确认升级前已有的成员 / 任务 / 工时 / 项目 / 会议纪要与统计数据仍在；确认联系人页「关于本系统」展示的版本号已更新，历史纯文本任务描述 / 会议内容可正常显示，任务 / 会议 / 待办可上传并下载附件；确认「系统配置 → 角色管理」已初始化管理员 / 部门经理 / 成员 3 个内置角色、可新增自定义角色并出现在成员管理角色下拉中、「系统配置 → 角色与口径说明」仍可打开；确认「支持 → 意见反馈」可见、可新建反馈（富文本字体 / 字号 / 颜色 / 背景色与全屏编辑）、管理员可标记已解决 / 删除 / 批量操作、报表视图与 Excel / PDF 导出正常；确认工作台「系统报表」下方出现「经验教训」板块：可上传材料（内容分类 / 一级领域 → 二级分类联动 / 标签 / 富文本描述 / 上传人审核人 / 附件）、查看详情并下载附件、发表 / 编辑评论、高级查询与报表视图正常；「系统配置 → 经验教训配置」已初始化 2 个内容分类、4 个一级领域及对应二级分类与 15 个常用标签，可新增 / 停用 / 删除选项并在上传下拉中生效；确认「敏捷看板 → 报表视图」可展示任务 / 待办饼图与按部门 / 按人员柱状图，并可用「高级查询」按任意人员 / 部门 / 科室 / 负荷分组动态筛选；确认「系统配置 → 会议类型」保留 / 可维护会议类型，历史会议主持人已回填且新建会议必须填写主持人，登录页主标题跑马灯与副标题短句正常轮换（30 条/30 天）；打开「敏捷看板」并刷新快照、查看一条工时日志；在「系统配置 → 项目管理」确认项目列表可读取、任务可选择项目；打开「负荷管理」「使用说明」「会议纪要」页面正常；在「会议纪要」可新建会议并添加待办，在敏捷看板选中成员可见独立「会议纪要与待办」看板，Excel / Word 导出可下载。
5. 回滚（应用）：应用目录切回上一版。数据库回滚（仅当迁移异常）：在维护窗口使用升级前备份恢复：
   `mysql -h <host> -P <port> -u root -p < backup-before-upgrade.sql`（应用自动备份文件同样可用 `mysql ... < <备份>.sql` 恢复；备份包含 CREATE DATABASE / USE 语句）。EF 迁移的 Down 仅在明确需要时手工执行。

## 8. 安全检查清单

- [ ] `Database__SeedDemoData=false`，生产库不存在 `Demo@123` 演示账号
- [ ] 修改了引导管理员初始密码（若使用默认 `Admin@123` / 演示 `Demo@123`，确认登录页提示已消失），并设置 `BootstrapAdmin__Enabled=false`
- [ ] `Jwt__Secret` 为 ≥ 32 字节随机值，仅保存在受控配置中
- [ ] 站点仅开放 HTTPS（或 HTTP 强制跳转 HTTPS），证书有效
- [ ] MySQL 应用账号仅授权 `rd_center_tasks`，来源主机限制为应用服务器网段，不使用 root
- [ ] MySQL `log_bin_trust_function_creators=1` 已持久化在数据库配置中
- [ ] 站点目录 ACL 最小化；`web.config` 不对外泄露
- [ ] 已配置数据库备份与恢复演练、`/api/health` 监控
- [ ] 若启用 Redis：设置密码、仅内网访问、限制最大内存策略
- [ ] 验证报表导出：Excel 与 PDF 均可下载且 PDF 中文显示正常（服务器中文字体可用）
- [ ] 验证「联系我们」与登录页底部展示的开发者信息为最新配置
- [ ] 验证新增功能：成员 N+1 / N+2 领导配置与批量修改、会议纪要及待办（Excel / Word 导出）、所有模块高级查询
- [ ] 附件上传目录 `Attachments__UploadDirectory` 已创建且应用池 / 服务账号具备读写权限，并纳入备份与恢复演练（`mysqldump` 只备份数据库，附件文件需单独备份该目录）
- [ ] 「系统配置 → 会议类型」至少保留一个启用类型；新建 / 编辑会议强制填写会议主持人
- [ ] 「系统配置 → 角色管理」至少保留一个启用角色与一名启用中的管理员（admin 权限级别）；自定义角色权限级别变更后相关成员需重新登录
- [ ] 意见反馈导出 Excel / PDF 中文正常，管理员可处理 / 批量处理与删除反馈
- [ ] 经验教训：上传材料（内容分类 / 一级领域 → 二级分类 / 标签 / 富文本 / 上传人审核人 / 附件）、全员下载附件、评论、高级查询与报表视图正常；「系统配置 → 经验教训配置」四类选项可维护，停用 / 删除受引用保护且历史材料保留原名称 / 标签
- [ ] 「敏捷看板 → 报表视图 → 高级查询」按人员 / 部门 / 科室 / 负荷分组筛选均返回匹配统计（升级后建议管理员冒烟一次）
- [ ] 应用池回收 / 服务器重启后，验证后台快照刷新日志与看板显示

## 9. 生产模式冒烟命令（PowerShell / curl）

```powershell
curl.exe http://<host>/api/health
foreach ($p in @('/','/board','/meetings','/tasks','/worklogs','/summary','/load','/reports','/guide','/contact')) {
  curl.exe -o NUL -w "$p %{http_code} %{content_type}`n" "http://<host>$p"   # 均应为 200 text/html（SPA 回退）
}
curl.exe -s -X POST http://<host>/api/auth/login -H "Content-Type: application/json" -d '{"username":"<账号>","password":"<密码>"}'
# 以下接口需携带上一步返回的 token：-H "Authorization: Bearer <token>"
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/projects"
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/load/groups"
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/load/overview?granularity=day"
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/reports/overview?granularity=month"
# 可选：带 projectId=<项目ID> 验证按项目筛选与导出（projectId 从 /api/projects 返回中获取）
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/reports/overview?granularity=month&projectId=1"
# 会议纪要与待办（按日/月/季/年/任意时段）、看板待办看板、导出（需先 GET /api/users/search 获取成员 ID）
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/meetings?granularity=month&pageSize=10"
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/meetings/todo-board/<成员ID>"
curl.exe -H "Authorization: Bearer <token>" -o meetings.xlsx "http://<host>/api/meetings/export?format=xlsx&granularity=month"
curl.exe -H "Authorization: Bearer <token>" -o meetings.docx "http://<host>/api/meetings/export?format=docx&granularity=month"
# 高级查询示例：成员管理按直接领导筛选、配置批量接口（POST JSON 略）
curl.exe -s -H "Authorization: Bearer <token>" "http://<host>/api/users/search?status=all&directLeaderId=<成员ID>"
```

本轮实际验证（第四轮发布包与自包含安装载荷）：Production 模式下本地单站点启动成功；`/`、`/board`、`/meetings`、`/tasks`、`/worklogs`、`/summary`、`/load`、`/reports`、`/guide`、`/contact` 返回 SPA 回退；`/api/health`、登录、`/api/system/initial-admin-hint`、`/api/projects`、`/api/meetings`（列表 / 新建 / 待办 / 看板）、`/api/meetings/export`（xlsx 四工作表 / docx 真实下载与文件头）、`/api/load/groups`、`/api/load/overview`（5 种粒度）、`/api/reports/overview`（含 `projectId` 与按项目统计 / 高级模糊筛选）、`/api/users/search`、`/api/users/search-ids`、`/api/users/batch-update`、配置批量接口、`/api/system/contact`、`/api/reports/export`（xlsx 8 表 / pdf）、`/api/*` 404 JSON、`/assets/*` immutable 缓存头均验证通过。IIS 与真实 Redis 服务未在本机安装，故未做真实 IIS 托管与 Redis 联机验证。

## 10. Windows 安装向导一键部署（可选，替代 IIS）

适用于希望在一台 Windows 机器上快速完成部署的场景（Windows 10/11 或 Windows Server 2019/2022 64 位，已安装并启动 MySQL 8.0+）。

### 10.1 构建安装包（构建机）

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-installer.ps1
```

或手动：

```bash
# 1) 准备内置 MySQL 8.0 最小运行时（默认取 D:\TOOLS\MySQL\MySQL Server 8.0，可用 MYSQL_SOURCE 指定）
powershell -ExecutionPolicy Bypass -File scripts\prepare-mysql-runtime.ps1
# 2) 构建前端并复制到 wwwroot
cd frontend && npm run build
cd .. && rm -rf backend/src/RdCenter.Api/wwwroot && mkdir -p backend/src/RdCenter.Api/wwwroot
cp -r frontend/dist/. backend/src/RdCenter.Api/wwwroot/
# 3) 自包含发布（win-x64，目标机无需安装 .NET）
dotnet publish backend/src/RdCenter.Api/RdCenter.Api.csproj -c Release -r win-x64 --self-contained true -o dist/installer-app
# 4) 复制内置 MySQL 运行时与局域网部署脚本到发布目录，并生成自包含局域网部署包
mkdir -p dist/installer-app/deploy/scripts dist/installer-app/mysql
cp deploy/*.bat deploy/deploy-config.example.ini deploy/README-LAN-DEPLOY.txt dist/installer-app/
cp deploy/scripts/*.ps1 dist/installer-app/deploy/scripts/
cp -r dist/mysql-runtime/. dist/installer-app/mysql/
# 打包 dist/installer-app 全部文件为 dist/rd-center-task-management-lan-win-x64.zip（可用 Compress-Archive 或 zip）
# 5) Inno Setup 编译（ISCC 位于 D:\TOOLS\InnoSetup6）
"D:\TOOLS\InnoSetup6\ISCC.exe" installer\RdCenterTaskManagement.iss
```

产物：`dist/RdCenterTaskManagement-Setup-1.8.0.exe`（70194698 字节，约 66.94 MB，产品版本 1.8.0，版本由根目录 `VERSION` 同步到 Inno Setup 脚本）与 `dist/rd-center-task-management-lan-win-x64.zip`（83353285 字节，约 79.49 MB，466 个文件，自包含局域网一键部署包）；另有 `dist/rd-center-task-management.zip`（37347323 字节，约 35.62 MB，154 个文件，框架依赖便携发布包）。v1.8.0 增量迁移 `AddLessonsLearned` 新增 7 张经验教训表与默认选项，升级自动先备份后执行并保留既有数据。安装包结构：
- 自包含程序、前端页面与内置 MySQL 8.0 运行时（`dist/installer-app` 全部文件，含 `RdCenter.Api.exe`、`wwwroot` 与 `mysql` 目录：`mysqld` / `mysql` / `mysqldump` / `mysqladmin`、必要 DLL / VC 运行库、字符集与插件）；
- `installer/install-service.ps1`（内置 MySQL 初始化、root 密码文件、建库建账号、升级前备份、写生产配置、注册并启动应用与内置 MySQL Windows 服务、防火墙规则、健康检查、关闭引导管理员后重启；并支持外部 MySQL 模式）；
- `installer/uninstall-service.ps1`（卸载时停止并删除应用服务 RdCenterTaskManagement、内置 MySQL 服务 RdCenterMySQL 与防火墙规则，保留数据目录）；
- `installer/README-INSTALL.txt`（安装 / 静默安装 / 运维说明）与简体中文向导语言文件；
- 局域网部署脚本（`deploy.bat` / `start-server.bat` / `stop-server.bat` / `status-server.bat` / `deploy-config.example.ini` / `deploy/scripts/*.ps1` / `README-LAN-DEPLOY.txt`，随自包含载荷一并复制，可用于后续在已安装目录内重新配置监听地址/端口）。

### 10.2 安装向导（管理员交互）

1. 以管理员身份双击 `RdCenterTaskManagement-Setup-1.8.0.exe`；向导：欢迎 → 安装目录（默认 `C:\Program Files\RdCenterTaskManagement`）→ **数据库部署方式** →（可选）已有 MySQL 配置页 → 服务与管理员配置页 → 准备安装 → 安装完成。
2. **数据库部署方式页**：
   - **内置 MySQL 8.0（默认推荐）**：安装包自带 MySQL 运行时，自动初始化并注册本机 MySQL 服务 `RdCenterMySQL`（仅监听 `127.0.0.1`），无需预先安装 MySQL，将跳过下一页的 MySQL 连接配置；
   - **使用已有 MySQL 8.0+**：填写主机（默认 127.0.0.1）、端口（3306）、数据库名（rd_center_tasks）、应用账号（rd_app）与应用密码（默认随机生成，可修改；不能含分号 / 引号 / 换行）、MySQL 管理员账号（root）与密码。安装脚本会执行 `CREATE DATABASE IF NOT EXISTS`、创建 / 更新应用账号并授予该库全部权限、尝试 `SET GLOBAL log_bin_trust_function_creators = 1`。
   - 升级旧部署时自动读取 `<安装目录>\deployment-mode.txt` 或旧配置默认选中原模式（旧版无标记默认外部 MySQL），并要求保持相同模式以保留数据。
3. **服务与管理员配置页**：服务端口（默认 5080）、管理员账号（默认 admin）、管理员姓名、管理员密码（默认随机 8–72 位，请牢记）、**内置 MySQL 端口（默认 3307，仅监听 127.0.0.1）**。服务默认监听 `0.0.0.0:<端口>`（所有网卡，局域网可通过 `http://<服务器局域网IP>:<端口>` 访问）；静默安装可用 `/LISTENHOST=`、`/DBMODE=embedded|external`、`/MYSQLPORT=` 等覆盖。安装后自动写入 `appsettings.Production.json`（随机 48 字节 JWT 密钥、`AutoMigrate=true`、`SeedDemoData=false`、`BootstrapAdmin` 首次创建管理员、`Attachments.UploadDirectory` 指向 `C:\ProgramData\RdCenterTaskManagement\uploads`、`Database.MysqldumpPath` 指向内置 mysqldump、`Urls=http://<LISTENHOST>:<端口>`），并限制文件权限为 SYSTEM 只读、Administrators 完全控制。
4. 点击安装后自动执行：停止并移除旧应用服务、停止内置 MySQL 服务（升级场景）→ 复制文件（含 `mysql` 运行时）→ 运行 `install-service.ps1`：内置模式首次初始化数据目录（`C:\ProgramData\RdCenterTaskManagement\mysql-data\`，约 10–30 秒）并生成随机 root 密码保存到 `mysql-root-password.txt` → 启动内置 MySQL 服务 → **已有数据库时先强制 mysqldump 备份到 `C:\ProgramData\RdCenterTaskManagement\backups\`（失败中止），备份旧配置并尽量沿用原 JWT 密钥与附件目录** → `CREATE DATABASE IF NOT EXISTS` 与账号授权（不 DROP / TRUNCATE 数据）→ 写含备份保护的 `appsettings.Production.json` 与 `deployment-mode.txt` → 注册自动启动服务 `RdCenterTaskManagement` 与失败自动重启策略 → 防火墙入站规则 `RdCenter Task Management` → 启动服务等待 `/api/health`（应用启动时如遇新迁移会再次自动备份后增量迁移）→ 首次启动仅空库创建管理员 → 关闭 `BootstrapAdmin.Enabled` 并重启 → 再次健康检查）→ 安装完成页显示本机与局域网访问地址，可勾选“打开研发中心北辰管理系统”（本机浏览器访问 `http://localhost:<端口>`；局域网其他电脑访问 `http://<服务器局域网IP>:<端口>`）。
5. 安装阶段健康检查改用无系统代理的轻量 `HttpWebRequest`（2.5 秒超时）并带进度提示，避免在部分电脑上因代理/IE 初始化导致长时间无响应；若初始化或服务注册失败，向导会报错并提示查看 `<安装目录>\install.log` 与内置 MySQL 日志；修正端口或权限后重新运行安装程序即可（升级不会删除现有数据）。

### 10.3 静默安装（批量部署）

```bat
RdCenterTaskManagement-Setup-1.8.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART ^
  /DIR="D:\RdCenterTaskManagement" ^
  /PORT=5080 /LISTENHOST=0.0.0.0 /DBMODE=embedded /MYSQLPORT=3307 ^
  /ADMINUSER=admin /ADMINNAME=Administrator /ADMINPASSWORD=<管理员密码>
```

使用已有 MySQL 时改传 `/DBMODE=external` 并追加：
`/DBHOST=127.0.0.1 /DBPORT=3306 /DBNAME=rd_center_tasks /DBUSER=rd_app /DBPASSWORD=<应用库密码> /DBROOTUSER=root /DBROOTPASSWORD=<root密码>`。
参数会覆盖向导默认值；静默安装仍会执行数据库初始化、Windows 服务注册、防火墙与健康检查，需管理员权限。

### 10.4 运维、升级与卸载

- 服务：`sc query RdCenterTaskManagement` / `sc stop RdCenterTaskManagement` / `sc start RdCenterTaskManagement`；服务显示名 `RdCenter Task Management System`，启动类型自动，失败按 5s / 10s / 30s 重启。
- 配置：`<安装目录>\appsettings.Production.json`；修改后重启服务；`install.log` 记录安装步骤（不含明文密码）。
- 升级（保留数据）：运行新版安装程序并选择相同目录与**相同的数据库名/主机/端口**（默认 `rd_center_tasks`），`PrepareToInstall` 先停止并移除旧服务；`install-service.ps1` 检测到已有数据库会先备份到 `C:\ProgramData\RdCenterTaskManagement\backups\`，再仅执行 `CREATE DATABASE IF NOT EXISTS`、账号授权与增量迁移，**不会删除任何已有成员、任务、工时、项目、会议数据与附件**；原 `appsettings.Production.json` 备份后沿用 JWT 密钥与 `Attachments.UploadDirectory`（附件目录）。演示数据仅在完全空库写入。
- 版本说明：v1.8.0（第十三轮）在工作台「系统报表」下方新增「经验教训」板块与「系统配置 → 经验教训配置」，支持全员上传 / 下载问题复盘报告与知识分享材料（标题、内容分类、一级模块领域 → 二级分类联动、常用标签与个性标签、富文本材料描述与评论、上传人 / 审核人、附件复用附件体系）、高级查询与报表视图；迁移 `AddLessonsLearned` 为增量变更（新增 `lesson_types` / `lesson_domains` / `lesson_subcategories` / `lesson_tag_options` / `lessons` / `lesson_material_tags` / `lesson_comments` 7 张表，内置 2 个内容分类、4 个一级领域、20 个二级分类、15 个常用标签的默认配置；`attachments.entity_type` 增加 `lesson`），既有表结构与数据保持不变。v1.7.0（第十二轮）新增可配置角色（`roles` 表 + 成员管理角色下拉读取启用角色；自定义角色绑定管理员 / 部门经理 / 成员权限级别，权限按级别判定，权限级别变更时该角色成员需重新登录）、全屏编辑（多行文本框与富文本右下角全屏放大 / 缩小回原位，Esc 仅退出全屏）、富文本字体 / 字号 / 字体颜色 / 文本背景色（前后端受控样式白名单防 XSS）与「支持 → 意见反馈」（`feedbacks` 表，所有成员可提交与编辑未解决反馈，管理员可改状态 / 标记已解决 / 删除 / 批量操作，支持高级查询、列表 / 报表视图与导出 Excel / PDF）；迁移 `AddRolesAndFeedbacks` 为增量变更（新增 `roles`、`feedbacks` 表，内置三角色 seed，`users.role` 扩宽为 varchar(32)），升级安装自动先备份再迁移，既有成员、任务、工时、项目、会议数据与历史角色编码（admin / manager / member）保持原样。同时保留 v1.6.0 内置 MySQL 8.0 运行时默认一键部署、外部 MySQL 模式与局域网监听 / 部署脚本能力。内置 MySQL 数据目录 `C:\ProgramData\RdCenterTaskManagement\mysql-data\` 在升级与卸载时均保留，服务名为 `RdCenterMySQL`。
- 卸载：设置 → 应用 → 研发中心北辰管理系统（或开始菜单卸载）；`[UninstallRun]` 先停止并删除应用服务 `RdCenterTaskManagement`、内置 MySQL 服务 `RdCenterMySQL` 与防火墙规则，再删除程序文件与生成的配置；**数据库数据保留（外部 MySQL 数据或内置 MySQL 的 `C:\ProgramData\RdCenterTaskManagement\mysql-data\`），`C:\ProgramData\RdCenterTaskManagement\backups\` 备份与 `C:\ProgramData\RdCenterTaskManagement\uploads\` 附件文件保留**，如需彻底清理请手动删除对应数据目录或 `DROP DATABASE`。附件文件目录不在 `mysqldump` 备份范围内，请定期单独备份 `uploads\`。
- 未在本机实际执行安装向导的说明：本机自动化验证环境禁止执行包含提权、Windows 服务注册、防火墙规则与 PowerShell ExecutionPolicy 绕过的安装程序，因此自动验证覆盖到“安装包编译成功（1.8.0，含内置 MySQL 运行时）、安装 / 卸载脚本与局域网部署脚本通过 PowerShell 语法解析、自包含局域网部署包（含内置 MySQL）以普通权限后台进程模式完成首次初始化部署 / `0.0.0.0` 监听 / 局域网 IP 访问 / 启停 / 端口修改 / 升级前数据库备份与数据保留验证 / 外部 MySQL 兼容与模式切换守卫验证”；完整安装向导、Windows 服务注册与防火墙自动放行流程请在测试机或本机以管理员身份双击安装包或右键以管理员身份运行 `deploy.bat` 验证（详见 README、`installer/README-INSTALL.txt` 与 `deploy/README-LAN-DEPLOY.txt`）。

### 10.5 局域网自包含便携部署包（无需安装向导 / 无需预先安装 .NET 或 MySQL）

`dist/rd-center-task-management-lan-win-x64.zip` 是包含前端页面、自包含 .NET 8 运行时、MySQL 8.0 运行时与局域网部署脚本的完整便携包，适合部署到局域网内任意 Windows 电脑或服务器：
1. 解压到目标机器目录（例如 `D:\RdCenterTaskManagement`）。
2. 右键 `deploy.bat` 选择「以管理员身份运行」（推荐：自动注册开机自启 Windows 服务 `RdCenterTaskManagement` 与内置 MySQL 服务 `RdCenterMySQL` 并添加防火墙入站规则；普通双击则无需管理员权限，以隐藏后台进程方式运行）。
3. 首次运行自动创建 `deploy-config.ini` 并进入交互式配置（直接回车使用默认值）：`DB_MODE=embedded`（内置 MySQL）、`LISTEN_HOST=0.0.0.0`、`LISTEN_PORT=5080`、`MYSQL_PORT=3307`；`ADMIN_PASSWORD` 留空会自动生成初始管理员密码并在部署结束时显示。使用已有 MySQL 时设置 `DB_MODE=external` 并填写 `DB_HOST/DB_PORT/DB_PASSWORD/DB_ROOT_USER/DB_ROOT_PASSWORD`。
4. 部署脚本自动执行（内置 MySQL 模式）：首次在 `mysql-data\` 初始化内置 MySQL 数据目录并启动（Windows 服务或后台进程），生成随机 root 密码保存到 `mysql-root-password.txt`；检测已有数据库时先用内置 mysqldump 备份到 `backups\`（失败中止）→ `CREATE DATABASE IF NOT EXISTS` 与随机密码应用账号授权 → 写入 `appsettings.Production.json`（`Urls=http://LISTEN_HOST:LISTEN_PORT`、`Database:MysqldumpPath` 指向内置 mysqldump，生成随机 JWT 密钥；重复部署保留原 JWT 密钥、附件目录与既有管理员）→ 启动应用并等待 `/api/health` → 首次创建管理员后关闭引导配置并重启 → 输出本机与局域网访问地址（如 `http://192.168.1.100:5080`）。
5. 配置化与运维：
   - `deploy-config.ini` 可配置 `DB_MODE`（`embedded` 默认 / `external`）、`MYSQL_PORT`（内置 MySQL 端口，默认 3307，仅监听 127.0.0.1）、`LISTEN_HOST`（默认 `0.0.0.0`）、`LISTEN_PORT`（默认 `5080`）、`DB_*`（外部模式）、`ADMIN_*`、`DEPLOY_MODE`（`auto` / `service` / `process`）、`MYSQL_EXE`；
   - `start-server.bat`：启动服务（内置 MySQL 模式下先启动内置 MySQL 再启动应用；后台进程模式通过 `--urls` 使用当前配置的监听地址/端口，修改端口后停止再启动即生效；Windows 服务模式通过重新运行 `deploy.bat` 更新配置）；
   - `stop-server.bat`：停止本系统服务（先停应用再安全关闭内置 MySQL；不会停止外部 MySQL）；
   - `status-server.bat`：显示运行模式、监听地址、内置 MySQL 状态、局域网访问地址、健康检查与版本号；
   - 静默部署：`deploy.bat --silent --no-pause`；详细说明与常见问题见随包 `README-LAN-DEPLOY.txt`。
6. 局域网访问与防火墙：默认监听 `0.0.0.0:<端口>`；管理员身份运行脚本时会自动放行 Windows 防火墙对应 TCP 端口；普通权限运行时若其他电脑无法访问，需以管理员身份执行 `netsh advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=5080`（端口按实际修改）。
7. 升级：停止服务 → 将新版本压缩包解压覆盖到原目录（保留 `deploy-config.ini`、`appsettings.Production.json`、`uploads\`、`backups\`）→ 再次运行 `deploy.bat`（自动数据库备份 + 增量迁移，既有数据保留）。
