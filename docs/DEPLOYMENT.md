# Windows Server + IIS 部署手册

本文档面向研发中心运维 / 管理员，说明如何把「研发中心北辰管理系统」部署到 Windows Server + 已有 MySQL 8.0 环境。应用层无状态，可横向扩展；前端构建产物与 API 由同一个 IIS 站点托管（同源，无需额外 CORS 或反向代理）。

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
5. 备份策略建议：每日 `mysqldump --single-transaction --routines --triggers` 全量 + binlog 增量；定期演练恢复。看板快照可随时重算，核心数据是 `users / sections / projects / tasks / work_logs / task_status_history / load_groups / load_group_members`，`system_settings` 保存「联系我们」等配置。
6. 从第一轮版本升级时，迁移 `AddSectionsConfigAndReports` 会自动执行：为已有部门补建启用状态的「{部门名}综合科」、回填 `users / tasks / work_logs / task_status_history / board_snapshots` 的 `section_id`、补齐 `token_version` 默认值、写入默认联系信息（刘昌元 / `liuchangyuan@btl-auto.com`）与 `departments.active` 默认启用。升级前请先完整备份。
7. 从第二轮版本升级到本轮（第三轮）时，迁移 `AddProjectsAndLoadGroups` 会自动执行：新建 `projects`（客户名称 / 项目代号 / 项目编号，代号与编号全局唯一）、`load_groups`、`load_group_members` 三张表；为 `tasks` 增加可空列 `project_id` 与外键（`ON DELETE SET NULL`）及索引。存量任务 `project_id` 保持为空，不强制回填；管理员在「系统配置 → 项目管理」配置客户项目后，成员即可在任务管理中为任务选择项目。升级前请先完整备份。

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

- **无状态**：JWT 自包含；不依赖 Session / 本地文件；IIS 前面加 ARR / NLB 时不需要粘性会话。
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
4. 冒烟：`GET /api/health`、登录、打开「敏捷看板」、刷新快照、查看一条工时日志；在「系统配置 → 项目管理」确认项目列表可读取、任务可选择项目；打开「负荷管理」「使用说明」页面正常。
5. 回滚：应用目录切回上一版；数据库回滚需在维护窗口用备份恢复（EF 迁移的 Down 仅在明确需要时手工执行）。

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
- [ ] 应用池回收 / 服务器重启后，验证后台快照刷新日志与看板显示

## 9. 生产模式冒烟命令（PowerShell / curl）

```powershell
curl.exe http://<host>/api/health
foreach ($p in @('/','/board','/tasks','/worklogs','/summary','/load','/reports','/guide','/contact')) {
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
```

本轮实际验证（第三轮发布包）：`dist/publish` 在 `ASPNETCORE_ENVIRONMENT=Production` 下本地单站点启动成功；`/`、`/board`、`/reports`、`/load`、`/guide` 等路由返回 SPA 回退，`/api/health`、登录、`/api/system/initial-admin-hint`、`/api/projects`、`/api/load/groups`、`/api/load/overview`（按日 / 按月 / 按季 / 按年 / 任意时段）、`/api/reports/overview`（含 `projectId` 与按项目统计）、`/api/users/search`、`/api/system/contact`、`/api/reports/export`（xlsx 含「按项目」工作表 / pdf 真实下载与文件头）、`/api/*` 404 JSON、`/assets/*` immutable 缓存头均验证通过。IIS 与真实 Redis 服务未在本机安装，故未做真实 IIS 托管与 Redis 联机验证。
