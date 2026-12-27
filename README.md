# 研发中心北辰管理系统

> 当前版本：**v1.8.0**。版本号统一维护在仓库根目录 [`VERSION`](VERSION)：前端构建时注入并在「联系我们 → 关于本系统」展示，后端 `/api/system/contact` 返回同一版本，Windows 安装包版本与 GitHub Release 标签（`v1.8.0`）同步更新。每次迭代发版只需更新 `VERSION` 并重新执行发布步骤（`scripts/build-installer.ps1` 会自动把版本同步到 Inno Setup 脚本）。

面向研发中心站会 / 短会、会议纪要与日常任务、工时、负荷管理的 B/S 系统：按人查看任务进展、计划工时与实际工时，阻塞任务高亮并累计已阻塞时长；任务流转留痕，工时只有一个真相源；支持日 / 周 / 月工时汇总、个人趋势图、系统报表（一键导出 Excel / PDF）与全员负荷管理；支持会议纪要与待办（可挂给成员或团队成员，在本人及直接 / 间接领导看板独立呈现，支持 Excel / Word 导出）、**可配置会议类型与必填会议主持人**、**敏捷看板报表视图与高级查询（按任意人员 / 部门 / 科室 / 负荷分组动态匹配，任务 / 待办数量与状态饼图、按部门与按人员柱状图）**、**任务管理与会议纪要报表视图（复用页面筛选与高级查询，动态汇总任务 / 会议 / 待办 KPI、状态与分布饼图、部门 / 负责人 / 项目 / 会议类型柱状图）**、**可配置角色（系统配置 → 角色管理新增 / 编辑 / 启停 / 排序 / 批量维护角色，自定义角色绑定管理员 / 部门经理 / 成员权限级别，成员管理角色下拉读取启用角色）**、**全屏编辑与富文本格式增强（多行文本框与富文本编辑框右下角支持全屏放大 / 缩小回原位且 Esc 仅退出全屏；富文本支持字体、字号、字体颜色与文本背景色，前后端受控样式白名单防 XSS）**、**支持板块新增「意见反馈」（所有成员可提交与查看、提交人可编辑未解决反馈，管理员可标记处理中 / 已解决、填写处理说明、单条 / 批量改状态与删除；支持高级查询、反馈列表 / 报表视图与导出 Excel / PDF）**、**工作台在「系统报表」下方新增「经验教训」板块（全员可上传 / 下载问题复盘报告与知识分享材料：标题、内容分类（知识分享 / 经验教训及自定义分类）、一级模块领域 → 二级分类联动（MCU复杂驱动 / AUTOSAR开发 / 项目管理 / 质量管理等可配置）、常用标签点选与个性标签、富文本材料描述与评论、上传人 / 审核人、附件；支持关键词 / 分类 / 领域 → 二级分类 / 标签 / 上传人 / 审核人 / 部门 / 日期高级查询、材料列表 / 报表视图；所有分类、领域、二级分类与标签均可在「系统配置 → 经验教训配置」维护）**、**登录页每日跑马灯主寄语与副标题短句（各 30 条文案按日轮换）**、**任务描述 / 会议内容与决议 / 待办说明 / 反馈内容富文本编辑**与**任务、会议纪要、待办附件上传 / 下载 / 删除**、**一键完整部署支持（Windows 安装包与局域网部署包均内置前端、自包含 .NET 8 运行时与 MySQL 8.0 运行时，目标电脑无需预先安装 .NET 或 MySQL；默认内置 MySQL 服务一键完成初始化与启动；服务默认监听 0.0.0.0，监听地址 / 端口 / MySQL 端口可在安装向导与部署脚本配置化）**、部门 / 科室组织、N+1 直接领导 / N+2 间接领导、客户项目管理、成员与配置批量操作、三套皮肤与中英文界面。界面模块统一采用对齐的四字命名：敏捷看板、会议纪要、任务管理、工时日志、工时汇总、负荷管理、系统报表、经验教训、成员管理、系统配置、使用说明、联系我们（支持板块另含意见反馈）。

- 当前落地范围：软件开发部先行使用，演示数据覆盖 4 个部门、10 个科室、4 个客户项目、15 名成员、2 个负荷分组、4 条会议纪要 / 10 条会议待办，演示成员已配置 N+1 / N+2 领导；数据模型、索引与连接池按 2000 人规模预留。
- 部署目标：Windows Server + IIS + MySQL 8.0（JWT 无状态认证；附件文件存储于持久化上传目录，Windows 默认 `C:\ProgramData\RdCenterTaskManagement\uploads`，可由 `Attachments:UploadDirectory` 配置）；同时提供 **Windows 安装向导安装包**（内置前端、自包含 .NET 8 运行时与 MySQL 8.0 运行时，向导默认「内置 MySQL 8.0」一键部署：自动初始化本机 MySQL 服务、建库授权、注册自应用启动 Windows 服务、开放防火墙端口，无需目标电脑预先安装 MySQL 或 .NET；也支持选择已有 MySQL）、**局域网自包含一键部署包**（`rd-center-task-management-lan-win-x64.zip`，同样内置 .NET 8 运行时与 MySQL 8.0 运行时，解压运行 `deploy.bat` 即可让局域网内任意电脑通过 `http://<本机IP>:<端口>` 访问）与便携发布包；所有部署方式默认监听 **0.0.0.0**，监听地址 / 端口 / 内置 MySQL 端口均可在部署向导与脚本配置中调整。
- 详细设计、变更手册与维护地图：[docs/DEVELOPMENT_MAP.md](docs/DEVELOPMENT_MAP.md)；生产部署步骤：[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

![敏捷看板](docs/screenshots/02-board.png)
![系统报表](docs/screenshots/27-reports.png)

## 已实现能力

| 模块 | 能力 |
| --- | --- |
| 登录与账号 | 主登录页清爽简约，标题区为**每日寄语跑马灯**（30 条激励文案按日期确定性轮换），副标题为**30 条更简短的正能量短句**（同样每天一句、30 天一轮回、每天不重样）；悬停暂停，尊重减少动效偏好；JWT 无状态登录；账号停用、修改密码或复位密码后旧令牌立即失效（`token_version`）；管理员可在「成员管理」新增 / 编辑成员、调部门 / 科室、改角色，并为任意成员**修改或复位密码** |
| 任务管理 | CRUD、分页；顶部「任务列表 / 报表视图」切换：**报表视图**复用关键词 / 部门 / 负责人 / 状态筛选与高级查询（负责人 / 部门模糊、科室、项目、逾期、截止日期范围、状态多选），动态展示任务概览（总数 / 在办 / 阻塞 / 完成 / 逾期）、任务状态分布与逾期情况分布饼图、按部门 / 按负责人 / 按项目任务状态堆叠柱状图；**任务描述富文本编辑**（标题、加粗 / 斜体 / 下划线 / 删除线、**字体 / 字号 / 字体颜色 / 文本背景色**、无序 / 有序列表、引用、链接、清除格式、撤销 / 重做；右下角支持**全屏放大 / 缩小回原位**，Esc 仅退出全屏不关闭弹窗；服务端与前端双重白名单净化，仅保留受控样式与安全排版，兼容历史纯文本）；**任务附件上传 / 下载 / 删除**（单个 ≤ 20 MB，每个任务最多 20 个）；**模糊查询 + 多条件高级查询**（关键词、负责人姓名 / 账号、部门名称、科室、所属项目、状态多选、截止日期范围、是否逾期，负责人采用远程模糊搜索选择器）；新增任务可选择所属客户项目（客户名称 / 项目代号 / 项目编号）；状态机（待开始 / 进行中 / 已阻塞 / 已完成）与流转历史；阻塞必须填写原因；父子任务防环；改派时部门 / 科室随负责人联动 |
| 会议纪要 | 工作台新增模块：顶部「会议列表 / 报表视图」切换：**报表视图**复用时间粒度 / 日期范围 / 会议类型 / 部门 / 关键词筛选与高级查询（科室、项目、待办负责人、待办状态），动态展示会议概览（会议总数 / 类型 / 覆盖部门 / 覆盖项目 / 关联待办）、待办概览（总数 / 未关闭 / 已完成 / 已关闭 / 已逾期）、待办状态分布与会议类型分布饼图、按部门 / 按会议类型 / 按待办负责人待办状态堆叠柱状图；**会议类型由管理员在「系统配置 → 会议类型」自由配置**（默认内置部门会议 / 科室会议 / 项目组会议 / 其它会议，可新增、改名、启停、排序、批量修改与删除未引用自定义类型；仅启用的类型出现在新建 / 编辑会议下拉中，停用后历史会议仍保留原类型名称）；**会议主持人必填**（新建默认当前登录人，可修改；列表 / 卡片 / 看板 / 导出均展示）；记录会议主题、日期、地点、主持人、参会人员、会议内容与决议；**待办**可由会议创建者在会议卡片中添加，支持按部门 / 科室 / 项目 / 关键词筛选团队成员后勾选或全选，一次为多名成员生成待办；待办负责人 / 创建者 / 管理员可维护内容、截止日期、进展说明与状态（待处理 / 处理中 / 已完成 / 已关闭），关闭后锁定，仅创建者或管理员可重新打开；每次进展追加到待办进展记录；支持按日 / 月 / 季 / 年 / 任意时段（≤ 3660 天）查询、关键词与高级筛选，并**一键导出 Excel（会议纪要 / 待办事项 / 待办进展三个工作表）与 Word（.docx）**；会议内容、决议与待办说明均支持**富文本编辑**，会议纪要与待办均支持**附件上传 / 下载 / 删除**（导出时自动转为纯文本） |
| 工时日志 | 为自己的任务填报工时；0.25 小时步长、单日 ≤ 24 小时、不可填报未来日期；数据库触发器保证 `tasks.actual_hours = SUM(work_logs.hours)`；支持按任务、备注、成员、部门、科室、项目模糊查询与成员 / 部门 / 科室 / 项目 / 日期筛选；「高级查询」支持成员姓名 / 账号模糊、部门名称模糊、工时区间（0–24h）；记录显示任务所属项目 |
| 敏捷看板 | 人员概览（含科室）+ 个人看板；人员列表支持「高级查询」（科室、角色、仅看有阻塞、仅看我的直接 / 间接下属）；今日 / 本周计划 vs 实际工时；任务卡片显示所属项目；阻塞高亮、原因、已阻塞时长；四列看板 `@dnd-kit` 拖拽流转；任务详情时间线；卡片快捷记工时；快照 60 秒后台刷新；**滚动时顶部标题固定**；选中成员**个人任务与工时趋势图**（按年 / 按月 / 按周 / 按日 + 自定义起止日期）；任务区下方提供独立的**会议纪要与待办看板**：展示选中成员名下全部会议待办（负责人可编辑进展直至关闭），并呈现其 N+1 直接下属 / N+2 间接下属的待办进展与相关会议纪要；新增**报表视图**：任务与会议待办的数量 / 状态环形饼图、按部门与**按人员**堆叠柱状图、任务与待办 KPI 概览；提供**高级查询**（任意人员远程模糊选择、任意部门、任意科室级联、任意负荷分组，多条件按交集动态匹配），报表 KPI、饼图、部门 / 人员分布随查询结果实时变化 |
| 工时汇总 | 日 / 周 / 月实际工时汇总；部门 / 成员筛选（成员远程模糊选择）；「高级查询」支持科室、项目、成员姓名 / 账号模糊、部门名称模糊；柱状图 + 数据表 + 成员工时分布；范围上限 366 天 |
| 系统报表 | 按部门、科室、项目、人员（模糊搜索）、角色筛选；「高级查询」支持成员姓名 / 账号模糊、部门名称模糊；按日 / 按月 / 按年 / 自由日期展示任务数、已完成数、计划工时、实际工时趋势图与按周期 / 部门 / 科室 / 项目 / 成员明细；**一键导出 Excel（8 个工作表，含项目列）与 PDF（A4 横向）**，导出内容与当前筛选条件一致 |
| 经验教训 | 工作台「系统报表」下方新增板块：所有登录成员可上传问题复盘报告、知识分享材料与可复用经验（标题、内容分类、一级模块领域 → 二级分类联动、常用标签点选与个性标签（每份材料最多 10 个、单个 ≤ 24 字）、富文本材料描述（字体 / 字号 / 颜色 / 背景色 / 全屏）、上传人（默认当前登录人，可改选）与审核人（必填）、附件（新建保存后自动上传 / 编辑时即时上传，单个 ≤ 20 MB、最多 20 个，全员可下载））；材料创建者 / 上传人 / 管理员可编辑，创建者 / 管理员可删除；详情页支持富文本评论区（全员发表，作者可编辑 / 删除，材料创建者 / 上传人 / 管理员可删除评论）；材料列表支持模糊搜索（标题 / 描述 / 上传人 / 审核人 / 领域 / 标签）、内容分类 / 一级领域 / 二级分类筛选与高级查询（标签、上传人 / 审核人选择器及模糊、标签关键词、部门 / 科室 / 部门模糊、上传日期范围、只看我上传 / 创建的）；报表视图动态汇总材料概览 / 分类与来源 KPI、内容分类与一级领域饼图、按一级领域 / 二级分类 / 上传人堆叠柱状图与标签分布，并随筛选联动 |
| 成员管理 | 管理员页；服务端分页 + 姓名 / 账号 / 部门 / 科室模糊搜索 + **按系统配置中维护的角色** / 部门 / 科室 / 状态筛选，高级查询支持按直接领导、间接领导与所属项目筛选；**角色下拉选项读取「系统配置 → 角色管理」中启用的角色（含自定义角色，例如技术总监 / 测试经理等），并可保留历史成员已停用角色用于编辑**；成员配置新增 **N+1 直接领导**与 **N+2 间接领导**（不能是本人）；支持勾选本页、**全选筛选结果、反选、清空选择**后**批量修改**部门 / 科室、角色、启用状态、直接领导、间接领导；新增 / 编辑成员（所属科室必填并与部门联动）；**修改 / 复位密码**（指定新密码或生成 12 位临时密码仅显示一次） |
| 系统配置 | 管理员可维护**部门**、**科室**、**客户项目**（以项目为单位整体配置客户名称、项目代号、项目编号，代号与编号全局唯一，可停用；任务 / 看板 / 工时 / 负荷 / 报表关联显示）、**会议类型**（新增 / 改名 / 启停 / 排序 / 批量启停与排序 / 删除未引用的自定义类型，至少保留一个启用类型）、**角色管理**（新增 / 改名 / 绑定权限级别（管理员 / 部门经理 / 成员）/ 启停 / 排序 / 批量启停与排序 / 删除未引用自定义角色；内置管理员 / 部门经理 / 成员不可删除且权限级别锁定，至少保留一个启用角色；权限按级别生效，修改权限级别后该角色成员需重新登录）、**经验教训配置**（一级模块领域 / 二级分类 / 内容分类 / 标签选项四类选项的新增、编辑、启停、排序与删除；内置「知识分享」「经验教训」及 MCU复杂驱动 / AUTOSAR开发 / 项目管理 / 质量管理四个一级领域、对应二级分类与 15 个常用标签；被材料引用或存在下级二级分类时保护删除，停用选项不再出现在上传 / 编辑下拉中而历史材料保留原名称）；列表均支持关键词搜索、全选查询结果 / 反选 / 清空后**批量启用、批量停用、批量设置排序值（0–9999）**；配置「联系我们」展示的开发者姓名与邮箱；查看角色权限与固定口径说明 |
| 负荷管理 | 工作台下的全员负荷分析：可创建任意分组（科室 / 项目组 / 部门等），按关键词、部门、科室、项目、角色筛选成员并**批量添加到分组**；按日 / 月 / 季 / 年 / 任意时段对比全员计划工时、实际工时与任务数；「高级查询」支持成员姓名 / 账号 / 部门 / 科室模糊以及直接领导 / 间接领导筛选；阈值着色：日均 < 9h 绿色、9–10h 正常、> 10h 橙色、> 13h 红色；提供全员对比视图（工时 / 任务数条形对比 + 周期矩阵）与**自动按负荷严重程度排序的负荷看板** |
| 使用说明 | 「支持」分类下提供完整使用说明：快速入门、角色权限、核心工作流流程图、任务状态机图（SVG）与允许流转清单、各模块操作要点、常见问题 |
| 意见反馈 | 「支持」板块新增：所有登录成员可直接填写遇到的问题或改进建议（标题、类型（问题反馈 / 改进建议 / 其他）、富文本内容，支持字体格式与全屏编辑），可查看全部反馈进度并编辑自己未解决的反馈；管理员可处理反馈（待处理 / 处理中 / 已解决、处理说明、自动记录解决时间与处理人）、行内改状态、删除、批量改状态、批量删除；支持关键词 / 类型 / 状态 / 部门 / 提交人 / 科室 / 提交日期高级查询、「反馈列表 / 报表视图」切换（反馈概览、来源概览 KPI，状态 / 类型饼图与按类型 / 部门 / 提交人堆叠柱状图随筛选动态变化），并支持按当前筛选导出 Excel（意见列表 + 统计摘要）与 PDF |
| 联系我们 | 展示系统开发者（默认刘昌元，`liuchangyuan@btl-auto.com`）与系统简介；「关于本系统」展示**当前版本 v1.8.0**（随根目录 `VERSION` 迭代更新，接口返回同源版本）；联系信息由「系统配置 → 联系信息」维护，并同步到登录页底部 |
| 皮肤与语言 | 3 套皮肤（松墨 / 海盐 / 暖砂，`data-theme` + CSS 变量）与中英文界面一键切换，偏好保存在浏览器 `localStorage` |
| 架构与运维 | `department_id` 全数据表隔离（并冗余 `section_id`）；附件元数据表 `attachments` + 可配置本地上传目录；看板读物化表 `board_snapshots`；可选 Redis 读缓存接口；健康检查；生产引导管理员（默认归属「综合科」）；Excel / PDF / Word 导出；IIS 单站点发布脚本；**Windows 安装向导安装包**（自包含 .NET 运行时、自动建库建账号、注册自启动 Windows 服务、防火墙规则、中文向导） |

## 技术栈

- 后端：ASP.NET Core 8（Controllers）+ EF Core 8.0.34 + Pomelo MySQL 8.0.3 + MySQL 8.0 + JWT Bearer + BackgroundService + Windows Service 宿主（`Microsoft.Extensions.Hosting.WindowsServices`）+ 可选 StackExchange.Redis + ClosedXML 0.105.1（Excel）+ DocumentFormat.OpenXml（Word .docx）+ PDFsharp-MigraDoc 6.2.4（PDF，自研中文字体解析器）
- 前端：React 19 + TypeScript + Vite 7 + TanStack Query 5 + React Router 7 + @dnd-kit + lucide-react，纯 CSS 设计系统（无 UI 框架）；轻量富文本编辑器（`contentEditable` + 工具栏 + 白名单净化，无重型富文本依赖）；自研 SVG 环形饼图与堆叠柱状图（无图表库依赖）；中英文词典（`src/i18n`）与主题偏好（`src/preferences`）
- 测试：xUnit（真实 MySQL 集成测试，含 Excel / PDF / Word 导出读回验证）+ Vitest + Testing Library + Playwright Core（真实 Chrome 端到端，含 Excel / PDF / Word 下载验证）
- 安装包：Inno Setup 6.7.4（`D:\TOOLS\InnoSetup6`）+ 自包含 win-x64 发布 + PowerShell 初始化脚本

## 目录结构

```
backend/
  RdCenter.sln
  src/RdCenter.Core/         领域实体、EF DbContext 与迁移、业务服务（含趋势 / 报表 / 导出）、DTO、缓存抽象、时钟
  src/RdCenter.Api/          Program、控制器、JWT、中间件、后台快照刷新、启动初始化/演示数据
  tests/RdCenter.Tests/      单元测试 + 真实 MySQL 集成测试（使用 rd_center_tasks_test 库）
frontend/
  src/api/                   fetch 封装、类型、端点（含报表导出参数）
  src/auth/                  AuthContext（token + 当前用户）
  src/components/            看板、弹窗、图表（TrendChart / HoursBarChart / StatusDonutChart / DepartmentStatusBars / BoardAnalyticsPanel 高级查询报表、TaskAnalyticsPanel、MeetingAnalyticsPanel）、UserPicker、PasswordResetModal、LoadGroupMembersModal、MeetingFormModal、MeetingTodoBoard、MeetingTodoCreateModal、MeetingTodoEditModal、RichTextEditor、RichTextView、AttachmentManager、PreferencesControls、通用 UI
  src/pages/                 Login / Board / Meetings / Tasks / WorkLogs / Summary / Load / Reports / Team / SystemConfig / Guide / Contact / NotFound
  src/lib/                   日期与周期标签（含负荷默认范围）、项目展示格式化、会议类型 / 待办状态、状态机、富文本净化 / 纯文本转换、附件校验与上传、每日主寄语与副标题短句轮换（dailyQuote）、版本号、查询键失效、乐观更新、防抖 hooks
  src/i18n/                  中文原文 → 英文映射、错误码英文映射、运行时语言
  src/preferences/           皮肤 / 语言上下文与首屏应用
  src/styles/                tokens（三套皮肤变量与负荷等级配色）、基础、布局、组件、页面、new-features、round4、round6（富文本 / 附件 / 版本）、round7（跑马灯 / 看板报表 / 会议类型）、round8（报表高级查询 / 人员分布 / 登录页短句）、round9（任务管理 / 会议纪要报表视图）
  e2e/smoke.mjs              端到端冒烟脚本（覆盖前三轮功能并输出截图）
  e2e/round4.mjs             第四轮端到端冒烟脚本（高级查询 / 会议纪要 / 待办看板 / 批量操作 / Excel & Word 导出）
  e2e/round6.mjs             第六轮端到端验收脚本（登录页精简 / 版本信息 / 富文本 / 附件上传下载删除，需独立演示库）
  e2e/round7.mjs             第七轮端到端验收脚本（每日跑马灯 / 看板报表视图 / 会议类型配置 / 主持人，需独立演示库）
  e2e/round8.mjs             第八轮端到端验收脚本（报表高级查询按人员/部门/科室/分组动态匹配 / 登录页副标题短句，需独立演示库）
  e2e/round9.mjs             第九轮端到端验收脚本（任务管理 / 会议纪要报表视图与高级查询联动，需独立演示库）
installer/
  RdCenterTaskManagement.iss Inno Setup 安装向导脚本（数据库部署方式选择：内置 MySQL / 已有 MySQL、服务管理员配置、服务与防火墙注册）
  install-service.ps1        安装后初始化：内置 MySQL 初始化与 root 密码管理 / 外部 MySQL 建库授权、备份、写生产配置、注册 Windows 服务与健康检查
  uninstall-service.ps1      卸载：停止并删除应用与内置 MySQL Windows 服务及防火墙规则（保留数据目录）
  ChineseSimplified.isl      安装向导简体中文语言文件
  README-INSTALL.txt         安装说明（复制到安装目录）
deploy/
  deploy.bat                 局域网一键部署脚本（交互式配置 / --silent 静默配置；建议管理员身份运行）
  start-server.bat           启动服务脚本（按 deploy-config.ini 的 LISTEN_HOST / LISTEN_PORT 启动）
  stop-server.bat            停止服务脚本（仅停止本系统服务，不会停止 MySQL）
  status-server.bat          查看运行状态、监听地址、局域网访问地址与版本
  deploy-config.example.ini  部署配置模板（DB_MODE=embedded 内置 MySQL / external 已有 MySQL、MYSQL_PORT、LISTEN_HOST=0.0.0.0、LISTEN_PORT、ADMIN、DEPLOY_MODE）
  scripts/deploy-portable.ps1  部署核心：内置 MySQL 初始化/启动、建库授权、升级前备份、生成生产配置、服务/进程启动
  scripts/server-control.ps1   启动/停止/状态控制（含内置 MySQL 启停与状态）与局域网访问地址输出
  README-LAN-DEPLOY.txt      局域网部署与运维说明（随自包含部署包分发）
docs/
  DEVELOPMENT_MAP.md         开发环节与细节地图（维护入口）
  DEPLOYMENT.md              Windows Server + IIS / 安装包部署手册
  screenshots/               真实浏览器截图（73 张，覆盖十三轮功能）
backups/ / uploads/          本地升级/迁移前自动生成的数据库备份与本地附件目录（均不提交 Git）
VERSION                      当前系统版本号（v1.8.0），前后端 / 安装包 / Release 统一来源
scripts/
  start-local-mysql.ps1      启动 D:\TOOLS 下的本地 MySQL
  setup-local-db.sql         本地开发/测试库与账号初始化
  setup-production-db.sql.template  生产库最小权限模板
  reset-demo-data.sql        仅本地演示/测试用的空库重置脚本（带非演示数据保护检查；升级禁止使用）
  backup-database.ps1        使用 mysqldump 备份数据库（升级/迁移前自动保护）
  upgrade-local.ps1 / upgrade-system.bat  本地安全升级：备份数据库 -> 构建新版本 -> 增量迁移 -> 校验数据未减少
  verify.ps1                 一键跑后端测试 + 前端单测 + 构建
  prepare-mysql-runtime.ps1  从本机 MySQL 8.0 安装目录准备随包分发的最小 MySQL 运行时（dist/mysql-runtime）
  build-release.ps1          一键构建前端并发布后端到 dist/publish + zip（含内置 MySQL 运行时与局域网部署脚本）
  build-installer.ps1        一键构建 Windows 安装包与局域网自包含部署包（自包含载荷 + MySQL 运行时 + Inno Setup 编译 + LAN zip）
```

## 本地快速开始

> 本机环境已经处理：MySQL 8.0 数据目录已初始化，`rd_center_tasks` / `rd_center_tasks_test` 库和账号 `rd_app` 已创建（本地密码见下方「本地凭据文件」）；`dotnet-ef 8.0.34` 已安装到 `D:\TOOLS\dotnet-tools`；本地 MySQL 配置见 `D:\TOOLS\MySQL\MySQL Server 8.0\my.ini`。

**本地凭据文件（均不提交 Git）**：数据库连接串与 JWT 密钥不写入版本库，模板为同目录的 `*.example`：

| 文件 | 用途 | 模板 |
| --- | --- | --- |
| `local-env.bat` | `start-system.bat` 启动后端时读取 `ConnectionStrings__Default` 与 `Jwt__Secret`（可选 `LISTEN_HOST` / `LISTEN_PORT` 配置监听地址与端口，默认 `0.0.0.0:5080`） | `local-env.bat.example` |
| `backend/src/RdCenter.Api/appsettings.Local.json` | 后端 Development 配置（连接串、JWT 密钥；由 `Program.cs` 在环境变量之后、Development 配置旁加载） | 同目录 `appsettings.Local.json.example` |
| `backend/tests/RdCenter.Tests/appsettings.Local.json` | 集成测试连接 `rd_center_tasks_test`（键 `TestConnection`） | 同目录 `appsettings.Local.json.example` |

新机器请复制对应模板填写本地密码与随机密钥（≥32 字节）；也可用环境变量 `ConnectionStrings__Default`、`Jwt__Secret`、`RD_CENTER_TEST_CONNECTION` 覆盖。本机已生成上述文件，可直接使用。

前置：.NET 8 SDK、Node.js 20+、Chrome（端到端测试使用 `D:\TOOLS\chrome-win\chrome.exe`）。

### 一键启动（推荐日常使用）

直接双击项目根目录的 **`start-system.bat`**：脚本会依次检查 / 启动本地 MySQL、启动后端服务（同时托管已构建的前端页面），默认监听 **0.0.0.0:5080**（本机自动打开 <http://127.0.0.1:5080>，并输出局域网访问地址 `http://<本机IP>:5080`）。如需修改监听地址或端口，可在 `local-env.bat` 中设置 `LISTEN_HOST`（默认 `0.0.0.0`）与 `LISTEN_PORT`（默认 `5080`）。需要停止时双击 **`stop-system.bat`**（会结束对应端口的后端进程并安全停止本地 MySQL）。

- `start-system.bat` 使用 `dist\publish` 中的最新发布产物，不依赖 Vite / Node；若修改过代码，请先重新执行 `scripts\build-release.ps1` 更新 `dist\publish`。
- 静默启动（不打开浏览器）：`start-system.bat --no-browser`。
- 日志输出：`logs\api.log`、`logs\api.err.log`、`logs\mysql.log`（MySQL 自身日志在 `D:\TOOLS\MySQL\mysql-dev.log`）。
- 启动脚本启动的是隐藏进程，关闭启动窗口不会停止服务；如端口已被占用且健康检查通过，脚本会直接复用已运行的服务。
- 本地演示账号：`admin` / `manager` / `alice` / `hwmanager` 等，密码均为 `Demo@123`。

以下为开发模式（前后端分离）手动启动步骤：

### 1. 启动本地 MySQL

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start-local-mysql.ps1
```

若执行策略限制脚本，可直接运行：

```powershell
Start-Process "D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysqld.exe" -ArgumentList '--defaults-file="D:\TOOLS\MySQL\MySQL Server 8.0\my.ini"' -WindowStyle Hidden
```

全新机器初始化数据库（只需一次）：

```powershell
# 先将 scripts\setup-local-db.sql 中的 __LOCAL_DB_PASSWORD__ 替换为本地密码（与 local-env.bat / appsettings.Local.json 保持一致）
& "D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < scripts\setup-local-db.sql
```

### 2. 启动后端（:5080，Development 自动迁移 + 写入演示数据）

```powershell
cd backend
dotnet run --project src/RdCenter.Api
```

首次启动会自动执行 EF 迁移与 `DemoDataSeeder`（4 个部门、10 个科室、4 个客户项目、15 名成员及 N+1/N+2 领导、36 个任务、28 条工时、2 个负荷分组、4 条会议纪要与 10 条会议待办、看板快照与默认联系信息）。已有旧库升级时：`AddSectionsConfigAndReports` 会为已有部门补充「{部门名}综合科」、回填各表 `section_id` 并写入默认联系信息；`AddProjectsAndLoadGroups` 新增 `projects` / `load_groups` / `load_group_members` 表与 `tasks.project_id` 字段；`AddMeetingsLeadersAndTodos` 为 `users` 增加 `direct_leader_id` / `indirect_leader_id`（SET NULL 外键）并新增 `meeting_minutes` / `meeting_todos` / `meeting_todo_logs` 表；第六轮 `AddRichTextAndAttachments` 将 `tasks.description`、`meeting_minutes.content/decisions`、`meeting_todos.description` 扩展为 `longtext` 并新增 `attachments` 表；第七轮 `AddMeetingTypesAndHost` 新增 `meeting_types` 表并写入 4 个默认会议类型、`meeting_minutes.meeting_type` 扩展为 `varchar(64)`、新增 `meeting_minutes.host` 并用原创建人姓名回填历史会议主持人（全部为增量变更，历史数据保留）。本地启动脚本将附件目录设为仓库根目录 `uploads\`（`Attachments__UploadDirectory`）。

### 3. 启动前端（:5173，代理 /api 到 :5080）

```powershell
cd frontend
npm install
npm run dev
```

打开 <http://localhost:5173>。

### 演示账号（仅 Development 演示数据，密码均为 `Demo@123`）

| 账号 | 姓名 | 角色 | 部门 / 科室 |
| --- | --- | --- | --- |
| `admin` | 林知远 | 管理员 | 软件开发部 / 软件一科 |
| `manager` | 周明哲 | 部门经理 | 软件开发部 / 软件一科 |
| `alice` | 陈思远 | 成员 | 软件开发部 / 软件一科 |
| `bob` | 赵一鸣 | 成员 | 软件开发部 / 软件一科 |
| `carol` / `david` | 孙若溪 / 吴嘉树 | 成员 | 软件开发部 / 软件二科 |
| `erin` / `frank` | 郑可欣 / 何博文 | 成员 | 软件开发部 / 软件三科、软件四科 |
| `testmanager` / `grace` / `heidi` | 唐立新 / 许安然 / 沈雨桐 | 部门经理 / 成员 | 测试验证部 / 测试一科、测试二科 |
| `designmanager` / `ivan` | 苏晚晴 / 顾星野 | 部门经理 / 成员 | 产品设计部 / 产品设计科、交互设计科 |
| `hwmanager` / `hardware` | 梁志远 / 邓凯文 | 部门经理 / 成员 | 电子硬件部 / 电子硬件开发一科 |

登录页的「本地演示账号」快捷填入只在 Development 且 `VITE_SHOW_DEMO_HINTS=true` 时显示，生产构建不会出现；登录页底部始终展示「联系我们」配置的开发者姓名与邮箱。

**首次登录默认密码提示**：只要存在启用中的管理员仍在使用内置默认初始密码（演示数据 `Demo@123`，生产 `BootstrapAdmin` 未配置密码时的默认初始密码 `Admin@123`），登录页会自动显示「首次登录默认管理员」提示卡片（账号、默认密码、一键填入按钮）。管理员登录后在「成员管理」修改自己的密码后，该提示自动消失。生产环境可在 `BootstrapAdmin:Password` 指定自定义初始密码（此时不显示默认密码提示）。

### 升级新版本（保留已有数据）

**日常升级请使用根目录 `upgrade-system.bat`（或 Windows 安装包覆盖安装），不要执行 `reset-demo-data.sql`。**

`upgrade-system.bat` 执行 `scripts\upgrade-local.ps1`，流程为：
1. 读取 `local-env.bat` / `appsettings.Local.json` 的数据库连接，确保 MySQL 运行；
2. 用 `mysqldump` 在 `backups\` 生成升级前完整备份（失败即中止升级）；
3. 统计升级前成员 / 任务 / 工时 / 项目 / 会议纪要 / 部门 / 科室数量；
4. 仅停止本地 API（不停止 MySQL、不执行任何清空/重置脚本），构建前端与发布后端（`-SkipBuild` 可跳过构建）；
5. 通过 `start-system.bat` 启动新版本，应用启动时如存在待执行迁移会**再次自动备份**后执行 EF 增量迁移；
6. 统计升级后数据数量并校验不得少于升级前，任何减少都会报错并提示用备份恢复。

数据保护机制：
- 应用启动迁移前（`DatabaseBackup`）：数据库已有表结构且存在待执行迁移时，自动调用 `mysqldump` 备份到 `Database:BackupDirectory`（本地为 `backups\`，服务/安装包为 `C:\ProgramData\RdCenterTaskManagement\backups\`），默认保留最近 20 份；备份失败默认中止启动（`Database:AllowMigrateWithoutBackup=true` 才可跳过）。
- 演示种子（`DemoDataSeeder`）：仅当成员、部门、任务、工时、项目、负荷分组、会议纪要等业务数据**全部为空**时才写入演示数据（迁移脚本写入的两条默认联系信息不计入业务数据）；只要存在任何已有业务数据就跳过并记录日志，不会覆盖或清空。
- 安装包升级：安装脚本在修改数据库前检测已有表结构并强制 `mysqldump` 备份（失败中止安装），保留原 JWT 密钥（避免全员退出登录）并备份旧 `appsettings.Production.json`；不执行任何 `DROP`/`TRUNCATE`。
- `reset-demo-data.sql` 增加了安全检查：发现非演示成员（演示账号及测试账号 `e2epwd` 之外）或非演示项目时立即报错中止，不再清空数据；仅用于开发/自动化测试空库。

从备份恢复（示例）：
```powershell
& "D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root -p < backups\rd_center_tasks-before-upgrade-YYYYMMDD-HHMMSS.sql
```

### 重置演示数据（仅开发/测试空库使用，非升级步骤）

```powershell
& "D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u rd_app -p < scripts\reset-demo-data.sql   # 按提示输入本地 rd_app 密码
```

> 警告：该脚本只适用于本地开发 / 自动化测试的演示空库；若库中存在非演示成员或项目会被安全检查拒绝执行。**切勿在真实数据或升级过程中使用。**

然后重启后端（Development 环境且数据库无任何用户时会重新灌入演示数据）。脚本同时清空 `lesson_comments`、`lesson_material_tags`、`lessons`、`attachments`、`meeting_todo_logs`、`meeting_todos`、`meeting_minutes`、`sections`、`system_settings`、`projects`、`load_groups` 与 `load_group_members`（并删除自定义角色与非内置内容分类，保留迁移内置的角色与经验教训默认配置）。

## 验证命令与当前结果

| 验证项 | 命令 | 结果 |
| --- | --- | --- |
| 后端单元 + 集成测试 | `dotnet test backend/RdCenter.sln` | **113 通过 / 0 失败**（真实 MySQL 测试库 + 触发器 + WebApplicationFactory；第十三轮新增 `Round13Tests` 2 个集成测试：经验教训配置选项 / CRUD / 同名冲突 / 内置与引用保护 / 最少启用分类与领域保护、经验教训材料全生命周期（创建校验 / 上传人审核人 / 标签规范化 / 编辑与上传人变更同步部门科室 / 权限边界 / 附件上传下载与级联清理 / 富文本评论增删改与权限 / 高级查询与错误码 / 报表统计与筛选范围名称 / 删除权限与级联）） |
| 前端单元测试 | `cd frontend && npm test` | **59 通过 / 0 失败**（11 个测试文件；新增 `lib/lessons.test.ts` 3 个用例覆盖分类配色、标签规范化 / 追加校验与点选切换；中英文词典共 1838 条且无重复、无缺失 key） |
| 前端类型检查与构建 | `cd frontend && npm run typecheck && npm run build` | 通过，产物 `frontend/dist`（JS `index-CYZqD_2M.js` 1020082 字节，CSS `index-QVJfRa9d.css` 151243 字节，构建注入版本 `1.8.0`） |
| 端到端验收（真实 Chrome） | `cd frontend && BASE_URL=http://localhost:5082 node e2e/round13.mjs`（独立演示库 `rd_center_tasks_e2e_r13` + API :5082） | **第十三轮通过且无浏览器控制台错误**：工作台「经验教训」位于「系统报表」下方 → 系统配置 → 经验教训配置校验默认 4 个一级领域及 MCU复杂驱动下传感器 / 执行器 / 电源 / Bootloader 二级分类，新增自定义内容分类「最佳实践」（编码 lt_ 开头）、一级领域「硬件设计」、二级分类「电源完整性」与标签选项「复盘模板」，内置分类不可删除 → 普通成员 alice 上传材料：上传人默认当前登录用户、内容分类 / 一级领域下拉读取配置项、一级领域 → 二级分类联动、审核人搜索选择、常用标签点选 + 自定义个性标签 + 重复标签校验、富文本字体 / 字号 / 颜色 / 背景色 + 全屏放大与 Esc 仅退出全屏、待上传附件保存后自动上传 → 列表行展示分类 / 领域 / 上传人 / 审核人 / 标签与附件 / 评论计数 → 详情页富文本样式渲染、附件鉴权下载内容一致、富文本评论发表与编辑 → 编辑材料回填并追加标签与即时上传附件 → 普通成员 bob 不能编辑 / 删除他人材料与他人评论，可下载附件、评论并编辑自己的评论，可上传知识分享材料与评论、可删除自己创建的材料 → 管理员上传材料（改选上传人为周明哲、审核人林知远）并删除他人评论 → 高级查询：关键词 / 内容分类 / 一级领域 → 二级分类级联 / 标签 / 上传人选择器 / 审核人选择器 / 上传人审核人标签部门模糊 / 部门科室 / 上传日期 / 只看我上传（管理员创建但代传的材料计入）/ 清空筛选 → 报表视图 KPI（材料 3 / 知识分享 1 / 经验教训 2 / 附件 3 / 评论 2 / 领域 3 / 二级分类 3 / 标签 8 / 上传人 3 / 篇均评论 0.7）、内容分类（33.3% / 66.7%）与一级领域（各 33.3%）饼图、按一级领域 / 二级分类 / 上传人堆叠柱状图、标签分布（功能安全 2、停用后的复盘模板仍保留 1）与筛选联动 → 配置项删除 / 停用与引用保护（仍有二级分类的领域删除禁用、被引用标签删除禁用、未使用项可删除）、删除 / 停用后下拉同步移除且历史材料保留原标签名称；截图输出 `docs/screenshots/`（73 张，新增 `68-lessons-config.png`、`69-lesson-upload.png`、`70-lessons-list.png`、`71-lesson-detail.png`、`72-lessons-advanced.png`、`73-lessons-report.png`）；临时演示库与临时上传目录验证后已删除 |
| Windows 安装包（含内置 MySQL） | `scripts/prepare-mysql-runtime.ps1` + 前端构建 + 自包含发布 + `ISCC.exe installer\RdCenterTaskManagement.iss`（按 `scripts/build-installer.ps1` 等价步骤） | 编译通过，生成 `dist/RdCenterTaskManagement-Setup-1.8.0.exe`（70194698 字节，约 66.94 MB，内置前端 v1.8.0 + 自包含 .NET 8 运行时 + MySQL 8.0 运行时，产品版本 1.8.0）；安装向导保持「数据库部署方式」页（默认内置 MySQL 8.0、可选已有 MySQL、`/DBMODE=`、`/MYSQLPORT=` 静默参数）与内置 MySQL 服务 `RdCenterMySQL` 一键初始化；`installer/README-INSTALL.txt` 更新 v1.8.0 经验教训增量迁移说明；安装 / 卸载 / 构建 / 部署脚本通过 PowerShell 语法解析；**未在本机实际运行安装向导 / Windows 服务注册**（当前自动化环境禁止执行带提权/服务/防火墙/ExecutionPolicy 绕过动作的安装程序），需由管理员双击交互完成或按 `installer\README-INSTALL.txt` 验证 |
| 局域网一键部署（自包含包 + 内置 MySQL） | 解压最终 `dist/rd-center-task-management-lan-win-x64.zip` 到临时目录，以 `DB_MODE=embedded`、`MYSQL_PORT=33313`、`LISTEN_PORT=5084`、`DEPLOY_MODE=process`、`ADMIN_PASSWORD=Smoke@1234` 运行 `deploy/scripts/deploy-portable.ps1 -NonInteractive`，验证新版本功能后用 `server-control.ps1 -Action stop` 停止 | **通过**：解压 466 个文件（含 `mysql/bin/mysqld.exe`、`wwwroot/assets/index-CYZqD_2M.js` 与 `deploy/` 脚本），首次部署自动初始化内置 MySQL 并启动（应用监听 `0.0.0.0:5084`、内置 MySQL 监听 `127.0.0.1:33313`，未预先安装 MySQL），通过局域网 IP `http://192.168.1.212:5084` 访问 `/api/system/contact` 返回 `version: 1.8.0`，首页引用 `index-CYZqD_2M.js`，管理员登录返回 `roleName=管理员 / roleLevel=admin`；`/api/lessons/options` 返回 2 个内置分类 / 4 个一级领域 / 20 个二级分类 / 15 个常用标签，`/api/config/lesson-tags` 返回 15 条；创建经验教训材料（富文本颜色 `#1b6b63` 保留、自定义标签）→ 发表评论 → 上传附件并鉴权下载内容一致 → 关键词查询与 `/api/lessons/analytics` 汇总 `total=1 experience=1 knowledge=0 attachmentCount=1 commentCount=1 domainCount=1 subcategoryCount=1 tagCount=2 uploaderCount=1`；`stop` 后应用与内置 MySQL 进程树清理干净、端口释放；验证后已删除临时目录。`deploy.bat` / `start-server.bat` / `stop-server.bat` / `status-server.bat` 封装脚本随包分发；服务注册与防火墙规则仅在管理员身份运行时执行，本机自动化环境未以管理员身份运行服务注册 |

一键脚本（需允许本地脚本执行）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
```

端到端测试前置：本地 MySQL 运行中、后端以 Development 全新演示数据运行在 :5080、Vite 运行在 :5173。`smoke.mjs` 会写入 E2E 任务 / 工时、`e2epwd` 成员与 `E2E-PRJ` 项目；`round4.mjs` 会新建会议与待办、清空 Grace 的直接领导、修改电子硬件部排序。**E2E 与「重置演示数据」仅可在空的本地演示/测试数据库上使用**：若数据库包含真实或自定义业务数据，请勿执行（`reset-demo-data.sql` 的安全检查会拒绝清空非演示数据）；需要测试时可使用独立数据库或在全新空库环境中运行。

## Windows 安装包（一键部署）

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-installer.ps1
```

或手动等价步骤：运行 `scripts\prepare-mysql-runtime.ps1` 准备内置 MySQL 运行时 → 构建前端并复制到 `backend/src/RdCenter.Api/wwwroot` → `dotnet publish -c Release -r win-x64 --self-contained true -o dist/installer-app` → 复制 `deploy/*` 与 `dist/mysql-runtime` 到 `dist/installer-app`（压缩为 LAN zip）→ `D:\TOOLS\InnoSetup6\ISCC.exe installer\RdCenterTaskManagement.iss`。

产物：`dist/RdCenterTaskManagement-Setup-1.8.0.exe`（70194698 字节，约 66.94 MB，内置前端、自包含 .NET 8 运行时与 MySQL 8.0 运行时，无需目标机安装 .NET 或 MySQL）；`dist/rd-center-task-management-lan-win-x64.zip`（83353285 字节，约 79.49 MB，466 个文件，自包含局域网一键部署包，同样内置 MySQL 运行时与 `deploy.bat` 等脚本及 `README-LAN-DEPLOY.txt`）；`dist/rd-center-task-management.zip`（37347323 字节，约 35.62 MB，154 个文件，框架依赖便携发布包，含内置 MySQL 运行时与部署脚本）；`scripts/build-installer.ps1` 会自动准备 MySQL 运行时、从仓库根目录 `VERSION` 同步安装包版本。

安装向导（简体中文）步骤：
1. 选择安装目录（默认 `C:\Program Files\RdCenterTaskManagement`）。
2. 选择**数据库部署方式**：
   - **内置 MySQL 8.0（默认推荐）**：安装包自带 MySQL 8.0 运行时，自动在当前电脑初始化数据目录并注册本机 MySQL 服务 `RdCenterMySQL`（仅监听 `127.0.0.1`，默认端口 3307），无需预先安装 MySQL，会跳过 MySQL 连接信息页；随机 root 密码保存到 `C:\ProgramData\RdCenterTaskManagement\mysql-root-password.txt`（仅管理员可读）。
   - **使用已有 MySQL 8.0+**：适合已有 MySQL 服务器或旧版外部 MySQL 部署升级，填写 MySQL 主机 / 端口 / 数据库名 / 应用账号密码 / MySQL 管理员账号密码。
3. 填写服务端口（默认 5080）、首次登录管理员账号 / 姓名 / 密码（8–72 位）与内置 MySQL 端口（默认 3307）。服务默认监听 `0.0.0.0:<端口>`（局域网可访问）；静默安装可通过 `/LISTENHOST=`、`/DBMODE=embedded|external`、`/MYSQLPORT=` 等参数覆盖。
4. 安装程序复制自包含程序、前端页面与内置 MySQL 运行时，执行 `install-service.ps1`：初始化/启动内置 MySQL 服务（或连接已有 MySQL）→ 升级前自动备份 → 建库与随机密码应用账号 → 生成 `appsettings.Production.json`（`Urls=http://LISTEN_HOST:<端口>`、随机 JWT 密钥、`Database:MysqldumpPath` 指向内置 mysqldump，限制 ACL）→ 注册自动启动 Windows 服务 `RdCenterTaskManagement`（失败自动重启）→ 添加防火墙入站规则放行服务端口 → 启动并等待 `/api/health`（轻量无代理 HTTP 检查，避免部分电脑代理/IE 初始化导致长时间卡住）→ 首次启动自动迁移并创建管理员 → 关闭引导管理员并重启；完成后显示安装完成页并自动打开浏览器。局域网内其他电脑访问 `http://<服务器局域网IP>:<端口>` 即可。

安装包细节、静默安装参数、运维与卸载说明见 `installer/README-INSTALL.txt` 与 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。升级安装时先停止旧应用与内置 MySQL 服务再覆盖文件，安装脚本会自动识别旧部署的数据库模式并要求保持一致以保留数据。

### 局域网一键部署包（无需安装向导 / 无需预先安装 .NET 或 MySQL）

`dist/rd-center-task-management-lan-win-x64.zip` 为完整自包含便携部署包（内置前端、.NET 8 运行时与 MySQL 8.0 运行时），适合直接拷贝到局域网内的其他电脑或服务器：
1. 解压到目标机器目录（如 `D:\RdCenterTaskManagement`）。
2. 右键 **`deploy.bat`** 选择「以管理员身份运行」（推荐：自动注册开机自启 Windows 服务 `RdCenterTaskManagement` 与内置 MySQL 服务 `RdCenterMySQL` 并放行防火墙端口；普通双击则为后台进程模式，无需管理员权限）。
3. 首次运行按提示直接回车即可：默认 `DB_MODE=embedded`（内置 MySQL，无需预先安装 MySQL）、监听 `LISTEN_HOST=0.0.0.0`、`LISTEN_PORT=5080`、`MYSQL_PORT=3307`；脚本自动初始化内置 MySQL 数据目录（`mysql-data\`）、生成 root 密码文件、建库授权、如已有数据先 mysqldump 备份、生成随机 JWT 密钥与生产配置、首次创建管理员并自动关闭引导配置。如需使用已有 MySQL，可在 `deploy-config.ini` 设置 `DB_MODE=external` 并填写 MySQL 连接信息。
4. 部署完成后终端会打印本机访问与局域网访问地址（如 `http://192.168.1.100:5080`），局域网内任意电脑用浏览器打开即可。
5. 日常使用 `start-server.bat` / `stop-server.bat` / `status-server.bat` 管理服务（会自动启停内置 MySQL，不会停止外部 MySQL）；监听地址、端口、内置 MySQL 端口、数据库模式等均在 **`deploy-config.ini`** 中配置化（修改端口后进程模式重启即生效；Windows 服务模式重新运行 `deploy.bat` 生效）。

详细步骤、静默部署（`deploy.bat --silent --no-pause`）、升级保留数据与常见问题见随包 `README-LAN-DEPLOY.txt`。

## 发布到 Windows Server / IIS

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1
```

产物：

- `dist/publish/`：可直接拷贝到 IIS 站点目录（含 `wwwroot` 前端、`web.config`、API 与依赖）
- `dist/rd-center-task-management.zip`：同内容压缩包（含内置 MySQL 运行时与局域网部署脚本模板）

完整步骤（Hosting Bundle、IIS 应用池、环境变量、首次引导管理员、数据库最小权限与触发器参数、连接池计算、备份与升级、安全清单、PDF 中文字体要求）见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)。

## 关键设计口径（详见开发地图）

- **计划工时**：任务没有逐日排期表，看板上的「今日 / 本周计划工时」= 未完成任务剩余计划工时（`max(estimated - actual, 0)`）按工作日（周一至周五）均摊到截止日；逾期任务剩余工时全部压在今天；周末不计计划；已完成任务不计计划。
- **实际工时**：只来自 `work_logs`。`tasks.actual_hours` 是冗余汇总字段，由数据库触发器在 `work_logs` 的 INSERT / UPDATE / DELETE 后重算；任务接口不接受 `actualHours`。
- **敏捷看板读取路径**：只读物化表 `board_snapshots`（及可选读缓存），不在 GET 请求里实时聚合 `tasks/work_logs`。写入路径（任务 / 工时变更）即时刷新相关成员快照；后台任务每 60 秒全量兜底刷新。
- **趋势 / 报表口径**：任务按**截止日期（due_date）**归集（任务数、已完成数、计划工时 = `estimated_hours` 之和）；工时按**日志日期（log_date）**归集（实际工时、记录数）。个人趋势最大范围 3660 天；系统报表按日 / 自定义最大 366 天，按月 / 按年最大 1825 天。
- **导出**：Excel 为 8 个工作表（汇总 / 周期趋势 / 按部门 / 按科室 / 按项目 / 按成员 / 任务明细 / 工时明细，任务与工时明细含项目列）；PDF 为 A4 横向报告（含按项目统计与项目列）；文件名为 `beichen-report-yyyyMMdd-HHmm.xlsx|.pdf`；PDF 使用系统字体（优先等线 `Deng.ttf`，后备黑体 / 微软雅黑 / 宋体）。
- **项目关联**：`projects` 以项目为单位整体维护客户名称、项目代号、项目编号（代号与编号全局唯一）；任务通过可空的 `tasks.project_id` 关联项目；项目信息在任务管理列表与表单、任务详情、敏捷看板卡片、工时日志、负荷管理筛选、系统报表与导出中关联显示。
- **负荷管理口径**：计划工时复用敏捷看板口径（未完成任务剩余工时按工作日均摊到截止日，周末不计）；实际工时来自 `work_logs`；区间任务数按任务截止日期归集，在办任务数为当前未完成任务数；颜色阈值按日工时（或月 / 季 / 年 / 任意时段的区间日均工时）判定：< 9h 绿色、9–10h 正常、> 10h 橙色、> 13h 红色；负荷看板默认按严重程度自动排序。
- **高级查询**：任务管理、工时日志、工时汇总、负荷管理、系统报表、成员管理、会议纪要、敏捷看板人员列表均提供可展开的「高级查询」面板，包含模糊输入（姓名 / 账号、部门名称等）、区间条件与下拉条件，查询条件计数显示在按钮上。
- **N+1 / N+2 领导**：`users.direct_leader_id` 与 `users.indirect_leader_id` 为指向 `users.id` 的可空外键（`ON DELETE SET NULL`），不能配置为本人；成员停用或改角色后其作为领导的引用保留。领导关系用于：敏捷看板「仅看我的下属」筛选、负荷管理与成员管理高级筛选、会议待办看板向直接 / 间接领导呈现下属待办进展。
- **批量操作**：成员管理支持勾选本页 / 全选当前筛选结果（服务端返回全部匹配 ID）/ 反选 / 清空后批量修改部门与科室、角色、启用状态、N+1/N+2 领导；保留不能停用自己与至少一名启用管理员保护；调部门 / 科室同步历史任务、工时与看板归属。系统配置的部门 / 科室 / 项目支持搜索、全选查询结果 / 反选后批量启停与批量设置排序；停用仍存在启用成员的部门 / 科室会被拒绝。
- **敏捷看板报表视图与高级查询**：`GET /api/board/analytics?departmentId=&sectionId=&assigneeId=&groupId=` 支持按任意人员、任意部门、任意科室、任意负荷分组（含用户自行创建的分组）过滤，多条件按交集（AND）匹配；返回范围名称、任务状态计数（待开始 / 进行中 / 已阻塞 / 已完成 / 在办 / 逾期）、待办状态计数（待处理 / 处理中 / 已完成 / 已关闭 / 逾期）、按部门计数与**按成员计数**（分组筛选时展示全部分组成员，人员筛选时固定展示该成员，无数据时保留零值行）。前端 `BoardAnalyticsPanel` 提供「高级查询」面板（远程模糊人员选择器 `UserPicker`、部门、科室级联、负荷分组下拉，条件计数 / 清空筛选），使用 `StatusDonutChart`（SVG 环形饼图）与 `DepartmentStatusBars`（堆叠横向柱状图，按部门与按人员各两张）展示，所有图表带图例计数占比、悬停 / 聚焦明细与可访问标签，当前统计范围实时显示。
- **任务管理 / 会议纪要报表视图**：`GET /api/tasks/analytics` 复用任务列表全部筛选参数（关键词、部门、负责人、状态 / 多选状态、科室、项目、逾期、负责人 / 部门模糊、截止日期范围），返回筛选范围名称、任务状态计数（待开始 / 进行中 / 已阻塞 / 已完成 / 在办 / 逾期）、逾期拆分（已逾期 / 在办未逾期 / 已完成）与按部门 / 负责人 / 项目分组计数（未关联项目 `key=none` 显示「未关联项目」）；`GET /api/meetings/analytics` 复用会议列表的时间粒度 / 范围、会议类型、部门、科室、项目、待办负责人、待办状态、关键词筛选，返回期间与筛选名称、会议总数 / 类型数 / 覆盖部门 / 覆盖项目 / 关联待办数、待办各状态与逾期计数，以及按会议类型 / 部门 / 待办负责人分组的会议与各状态待办计数（指定负责人无数据时补零值行）。前端 `TasksPage` / `MeetingsPage` 顶部新增「任务列表 / 报表视图」「会议列表 / 报表视图」切换，报表视图复用现有筛选栏与高级查询面板，`TaskAnalyticsPanel` / `MeetingAnalyticsPanel` 通过 `StatusDonutChart` 与 `DepartmentStatusBars` 展示 KPI、饼图与堆叠柱状图，查询键 `['tasks','analytics',filters]` / `['meetings','analytics',filters]` 随筛选条件实时变化（`keepPreviousData` + 60 秒轮询），会议类型超过 8 类时饼图折叠为「其他类型」。无新增数据库表或迁移。
- **会议类型与主持人**：`meeting_types` 为全局配置表（`code` 稳定唯一、`name` 唯一、`active`、`sort_order`、`is_system`；与 `projects` / `load_groups` 同属全局配置例外），管理员在「系统配置 → 会议类型」新增 / 改名 / 启停 / 排序 / 批量修改 / 删除未引用的自定义类型，系统内置 4 类不可删除但可改名 / 停用，任何操作（含批量）都保证至少保留一个启用类型；新建 / 编辑会议只能选择启用类型（编辑时可保留已停用的原类型），列表筛选与导出按配置表解析名称。`meeting_minutes.host` 必填（≤ 100 字符），新建默认当前登录人姓名，历史数据迁移以创建人姓名回填；导出 Excel / Word 均含主持人列 / 字段。
- **登录页每日寄语**：`lib/dailyQuote.ts` 内置 30 条互不重复的中文主标题激励文案与 30 条更简短的副标题正能量短句（均含英文翻译），共用 UTC 日序号取模计算（同一天刷新不变、连续 30 天每天不重样、30 天一轮回）；主标题使用双段复制 + CSS `translateX(-50%)` 无缝跑马灯动画（悬停暂停，`prefers-reduced-motion` 时静止展示单条），副标题改为单句展示。
- **会议纪要与待办**：`meeting_minutes`（可配置会议类型，带 `department_id`、可空 `section_id` / `project_id`、必填 `host`）、`meeting_todos`（负责人、截止日期、状态 open / in_progress / done / closed、最新进展、关闭时间）、`meeting_todo_logs`（追加式进展记录）。所有登录用户可查看；会议纪要仅创建者或管理员可修改 / 删除 / 加待办 / 删待办；待办仅负责人、会议创建者或管理员可维护内容与状态，关闭后锁定（仅创建者或管理员可重新打开）。导出 Excel 为 3 个业务工作表（会议纪要 / 待办事项 / 待办进展）+ 导出说明；导出 Word 为 `.docx`；文件名为 `beichen-meetings-yyyyMMdd-HHmm.xlsx|.docx`。
- **数据升级与保留**：升级只执行 EF 增量迁移（`AddMeetingTypesAndHost` 仅新增表 / 加宽列 / 新增主持人列并回填），不删除任何业务表/数据；迁移前自动 `mysqldump` 备份（应用启动 + 安装脚本双重备份），备份失败默认中止升级；`DemoDataSeeder` 仅在全新空库写入演示数据；`upgrade-system.bat` 负责本地安全升级并在升级前后对比核心表数据量；`reset-demo-data.sql` 仅用于空库演示/测试且带非演示数据拦截。
- **模块命名约定**：一级功能模块统一为四字命名（敏捷看板 / 会议纪要 / 任务管理 / 工时日志 / 工时汇总 / 负荷管理 / 系统报表 / 成员管理 / 系统配置 / 使用说明 / 联系我们）。
- **组织归属**：`users`、`tasks`、`work_logs`、`task_status_history`、`board_snapshots` 全部带 `department_id` 并冗余 `section_id`；任务部门 / 科室由负责人决定；成员调部门或科室时在事务内同步历史数据归属。
- **富文本与附件**：任务描述、会议内容 / 决议、待办说明支持富文本（前端展示按标签白名单净化，后端保存时移除非白名单危险标签 / 事件属性 / 危险协议）；`attachments` 表记录归属对象（`task` / `meeting` / `meeting_todo`）、`department_id` 与元信息，文件本体以随机 GUID 文件名存入可配置上传目录（Windows 默认 `C:\ProgramData\RdCenterTaskManagement\uploads`，安装包写入生产配置并在升级时沿用旧目录）。上传 / 删除权限与对象维护权限一致（任务：管理员 / 本部门经理 / 负责人；会议：创建者 / 管理员；待办：负责人 / 创建者 / 管理员，关闭后仅创建者 / 管理员），所有启用成员可下载；支持 `.pdf/.doc/.docx/.xls/.xlsx/.ppt/.pptx/.txt/.md/.csv/.png/.jpg/.zip` 等常见类型，单个 ≤ 20 MB，每个对象最多 20 个；删除任务 / 会议 / 待办时同步清理附件与文件。
- **局域网监听与部署脚本**：`appsettings.json` 默认 `Urls=http://0.0.0.0:5080`（默认监听所有网卡）；`start-system.bat` 默认监听 `0.0.0.0:5080`，读取 `local-env.bat` 中可选的 `LISTEN_HOST` / `LISTEN_PORT`（环境变量亦可覆盖），启动时输出本机与局域网访问地址；`stop-system.bat` 读取同一端口。生产安装与局域网部署脚本把 `Urls=http://LISTEN_HOST:LISTEN_PORT` 写入 `appsettings.Production.json` 并放行对应防火墙端口；便携部署的 `server-control.ps1` 在后台进程模式下通过命令行 `--urls` 覆盖监听地址，使 `deploy-config.ini` 修改端口后重启立即生效；Windows 服务模式通过重新运行 `deploy.bat` 更新服务配置。部署脚本具体行为见 `deploy/README-LAN-DEPLOY.txt`。
- **内置 MySQL 与一键安装**：`scripts/prepare-mysql-runtime.ps1` 从 MySQL 8.0 安装目录提取最小运行时（`mysqld` / `mysql` / `mysqldump` / `mysqladmin`、必要 DLL、VC 运行库、字符集与插件，约 87 MB）放入 `dist/installer-app/mysql` 与 `dist/publish/mysql`，随安装包与自包含部署包分发。安装包与局域网部署包默认 `DB_MODE=embedded`：安装/部署时执行 `mysqld --initialize-insecure` 初始化数据目录（`C:\ProgramData\RdCenterTaskManagement\mysql-data` 或便携目录 `mysql-data\`），启动内置 MySQL（安装包注册为开机自启 Windows 服务 `RdCenterMySQL`，仅监听 `127.0.0.1:3307`；便携包管理员身份注册服务、普通权限为后台进程），设置随机 root 密码并保存到受保护文件、创建随机密码应用账号；`Database:MysqldumpPath` 指向内置 `mysqldump.exe` 用于迁移前备份；升级保留既有数据目录、JWT 密钥、附件目录与 root 密码，并通过 `deployment-mode.txt` 阻止在已有部署上误切换数据库模式导致看不到旧数据。外部 MySQL 模式（`DB_MODE=external`）保持兼容，旧版部署默认自动按 external 处理。所有 PowerShell 脚本的健康检查改用禁用系统代理的 `HttpWebRequest`（2.5 秒超时），`mysql` / `mysqldump` / `mysqld` 初始化均带超时控制，修复安装时在部分电脑上长时间等待或不提示完成的问题。
- **无状态**：JWT 不依赖 Session；每次请求回查账号启用状态与 `token_version`，停用或改密 / 复位密码后旧令牌立即失效；除附件文件本体按上述目录持久化外，应用层无状态。**角色可配置（`roles` 表）**：内置管理员 `admin` / 部门经理 `manager` / 成员 `member` 三个权限级别模板，管理员可在「系统配置 → 角色管理」新增自定义角色（如技术总监、测试经理等，编码 `role_` 前缀）并绑定权限级别、启停、排序；成员 `users.role` 保存角色编码，权限按角色解析出的权限级别判定，JWT `role` 声明写入权限级别，自定义角色权限级别变化时自动递增该角色成员 `token_version` 强制重新登录；成员管理角色下拉仅展示启用角色，历史成员保留原角色名称。**意见反馈（`feedbacks` 表）**：记录标题、富文本内容、类型、状态、提交人 / 部门 / 科室快照、处理说明、解决时间与处理人；所有登录用户可提交与查看，提交人 / 管理员可在未解决前编辑，仅管理员（admin 权限级别）可修改状态、标记已解决、删除与批量操作。**经验教训（`lessons` / `lesson_material_tags` / `lesson_comments` + 配置表 `lesson_types` / `lesson_domains` / `lesson_subcategories` / `lesson_tag_options`）**：全员可上传 / 查阅 / 下载问题复盘与知识分享材料并评论；配置项支持在「系统配置 → 经验教训配置」维护，停用选项不再出现在上传 / 编辑下拉中而历史材料保留原名称与标签；附件复用 `attachments` 表（`entity_type=lesson`），删除材料时级联删除附件文件、标签与评论。
- **缓存**：`IBoardReadCache` 抽象；默认 `NoOp`，配置 `Cache:Provider=Redis` 即可接入（Redis 不可用时自动降级读表）。
- **时区**：业务日期按 `App:TimeZone`（默认 `Asia/Shanghai`）计算；时间戳以 UTC 存 MySQL，日志日期用 `date` 列。
- **说明文档**：应用内「使用说明」页面包含状态机 SVG 与核心工作流流程图；维护地图见 `docs/DEVELOPMENT_MAP.md`。

## 明确不做（沿用第一轮边界）

甘特图、复杂 RBAC、微服务、多租户计费、消息通知中心、移动端适配（窄屏可用但不做专门 App / H5 适配）。不含富文本内嵌图片上传 / 附件在线预览（任务、会议、待办、经验教训材料的附件以安全鉴权下载方式获取）、经验教训材料导出 Excel / PDF、刷新令牌 / 忘记密码邮件（管理员可复位密码）、实时推送（看板 60 秒轮询 + 写操作即时刷新）、账号硬删除（用停用代替）。

## 本轮验证环境

- Windows 11，.NET SDK 8.0.428，Node v24.14.1 / npm 11.18.0，MySQL 8.0.27（`D:\TOOLS\MySQL\MySQL Server 8.0`），Chrome 149（`D:\TOOLS\chrome-win\chrome.exe`）
- 新增到 `D:\TOOLS` 的工具：`dotnet-ef 8.0.34`（`D:\TOOLS\dotnet-tools`）、MySQL 本地数据目录、`my.ini` 与启动日志、Inno Setup 6.7.4（`D:\TOOLS\InnoSetup6`）
- 第十三轮数据库增量迁移 `AddLessonsLearned`（新增 `lesson_types` / `lesson_domains` / `lesson_subcategories` / `lesson_tag_options` / `lessons` / `lesson_material_tags` / `lesson_comments` 7 张表与默认配置：2 个内置内容分类、4 个一级模块领域、20 个二级分类、15 个常用标签）已在开发库 `rd_center_tasks` 自动执行，执行前自动备份到 `backups/rd_center_tasks-before-migration-1m-20261227-114546.sql`（306293 字节）；既有数据完整保留，迁移后开发库当前数据量：成员 19、部门 8、任务 42、工时 31、项目 9、负荷分组 5、会议纪要 7、会议待办 16、会议类型 5、角色 5、意见反馈 1、经验教训配置（内容分类 2 / 一级领域 4 / 二级分类 20 / 标签 15）、经验教训材料 0；未执行 `reset-demo-data.sql`，未向开发库写入测试数据。
- 本地开发系统：重建 `dist/publish` 后用 `start-system.bat --no-browser` 启动（API PID 25028，监听 `0.0.0.0:5080`），`http://127.0.0.1:5080/api/health` 与局域网地址 `http://192.168.1.212:5080/api/health` 均返回 200，`/api/system/contact` 返回 `version: 1.8.0`，首页引用 `index-CYZqD_2M.js` / `index-QVJfRa9d.css`；工作台「系统报表」下方新增「经验教训」，系统配置新增「经验教训配置」页签。
- 第十三轮端到端与局域网部署包验证使用独立临时演示库 `rd_center_tasks_e2e_r13`（验证后已删除）、临时上传目录 `logs/e2e-uploads-r13`（已删除）、临时端口（API :5082；局域网包冒烟应用 :5084、内置 MySQL 33313）与临时目录（`logs/lan-smoke-r13`，验证后已删除）；验证后已停止临时进程并清理 `dist/installer-app` 构建中间目录。
- 未在本机安装 IIS 与 Redis 服务：IIS 部署以 `dotnet publish` 产物 + `web.config` + Production 模式单站点冒烟验证；Redis 适配器已通过编译与接口级缓存测试（测试用内存缓存替身），未连接真实 Redis 实例
- Windows 安装包已编译并通过脚本语法检查与自包含载荷 LAN 包嵌入式 MySQL 部署冒烟；受当前自动化环境的安全策略限制，未在本机执行带服务注册、防火墙规则与提权动作的安装向导，请在管理员权限下手动验证安装与卸载流程
