# 任务管理系统 — 项目指令

## 1. 项目是什么
研发中心内部任务与工时管理系统。核心场景：每天早会按人过任务进展、
计划工时、实际工时、阻塞情况。当前 120 人，架构必须为 2000 人预留扩展能力。
部署目标：Windows Server + 已有 MySQL 8.0+。

## 2. 技术栈（已锁定，不要替换）
- 后端：ASP.NET Core (.NET 8) + Entity Framework Core + MySQL
- 前端：React 19 + TypeScript + Vite + TanStack Query
- 看板拖拽：@dnd-kit
- 缓存/会话：Redis（120 人阶段可选，但接口必须按“可接入缓存”设计）
- 后台任务：Hangfire 或 ASP.NET Core BackgroundService，独立于 Web 请求
- 部署：Windows Server + IIS（应用层无状态）

不要用 Express/NestJS、Sequelize/TypeORM、MongoDB 或 PostgreSQL。
MySQL 是唯一持久化数据库。

## 3. 架构底线（120 人阶段就必须遵守）
- 应用层无状态：不把 Session 存本机内存；文件上传不落应用服务器本地磁盘。
- 数据表从第一天就带 department_id，为研发中心多部门隔离做准备。
- 工时唯一真相源是 work_logs 表。tasks.actual_hours 是冗余汇总字段，
  只能由 work_logs 聚合得出，禁止前端或接口直接改写它。
- 早会看板的高频聚合查询不直接跑在 tasks/work_logs 全表上。
  使用物化聚合表（board_snapshots）或 Redis 缓存，后台任务定期刷新。
- 数据库连接池纪律：应用实例数 × 每实例最大连接数 < MySQL max_connections，
  留出 20% 余量。不要默认放大连接池。

## 4. 核心数据模型（最小集，字段名保持一致）
- users: id, name, department_id, role, active
- tasks: id, title, assignee_id, department_id, status,
  estimated_hours, actual_hours(冗余), due_date, parent_task_id, created_at
- work_logs: id, user_id, task_id, log_date, hours, note
- task_status_history: id, task_id, from_status, to_status, changed_at
- board_snapshots: user_id, snapshot_date, planned_hours, actual_hours,
  task_summary_json（供早会看板读取）

索引必须有：
- work_logs (user_id, log_date)
- tasks (assignee_id, status)
- tasks (due_date)

## 5. 当前迭代优先级
第一轮只做核心链路，不要扩张：
1. 任务 CRUD + 状态流转（写入 task_status_history）
2. 工时日志填报（work_logs）
3. 人员视图早会看板：选中一个人，看到进行中任务卡、
   当日/本周计划工时 vs 实际工时、阻塞高亮及已阻塞时长
4. 日/周/月工时汇总

暂时不做：甘特图、复杂 RBAC、微服务、多租户计费、
消息通知中心、移动端适配。

## 6. 编码与验证要求
- 每完成一个模块，给出可执行的验证命令或明确的验证步骤。
- 不要生成“看起来对但没验证”的代码。优先写失败测试复现，再修。
- 每轮改动后列出：改了哪些文件、为什么、怎么验证。
- 如果某个设计选择有两种合理做法，主动说明你选了哪种以及理由。
- 不要过度设计。120 人阶段够用的实现就是对的实现，
  但第 3 节的架构底线必须遵守。

## 7. 不要做什么
- 不要把看板聚合逻辑写进前端组件里，也不要在 API 层每次实时全表聚合。
- 不要在 application 层引入内存级全局状态来“优化”看板。
- 不要为了“看起来完整”提前实现第 5 节列为暂不做的功能。