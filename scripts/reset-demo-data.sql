-- 仅用于本地开发：清空 rd_center_tasks 的全部业务数据（保留表结构与触发器）。
-- 使用后重启 API（Development 环境且 Database:SeedDemoData=true）会重新写入演示数据
-- （4 个部门、10 个科室、4 个客户项目、15 名成员、36 个任务、28 条工时、2 个负荷分组、4 条会议纪要及待办，以及默认联系信息）。
USE rd_center_tasks;
SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE meeting_todo_logs;
TRUNCATE TABLE meeting_todos;
TRUNCATE TABLE meeting_minutes;
TRUNCATE TABLE task_status_history;
TRUNCATE TABLE work_logs;
TRUNCATE TABLE board_snapshots;
TRUNCATE TABLE tasks;
TRUNCATE TABLE load_group_members;
TRUNCATE TABLE load_groups;
TRUNCATE TABLE projects;
TRUNCATE TABLE users;
TRUNCATE TABLE sections;
TRUNCATE TABLE departments;
TRUNCATE TABLE system_settings;
SET FOREIGN_KEY_CHECKS = 1;
