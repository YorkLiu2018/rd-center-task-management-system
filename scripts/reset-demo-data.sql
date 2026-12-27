-- ============================================================================
-- 【警告】仅用于本地开发 / 自动化测试的演示空库重置！
--   升级新版本时严禁执行本脚本，否则会清空全部业务数据。
--   升级请使用 upgrade-system.bat 或 Windows 安装包（会自动备份并执行增量迁移）。
-- ============================================================================
-- 本脚本会先做安全检查：若库中存在非演示成员（演示账号及 E2E 测试账号 e2epwd 之外）
-- 或非演示项目（演示项目代号及 E2E-PRJ 之外），将拒绝执行并报错退出，避免误删真实数据。
-- 通过检查后清空 rd_center_tasks 的全部业务数据（保留表结构与触发器）。
-- 使用后重启 API（Development 环境且 Database:SeedDemoData=true 且数据库为空时会写入演示数据）。
USE rd_center_tasks;

SET @unexpected_users = (
  SELECT COUNT(*) FROM users
  WHERE username NOT IN ('admin','manager','alice','bob','carol','david','erin','frank',
                         'testmanager','grace','heidi','designmanager','ivan','hwmanager','hardware','e2epwd')
);
SET @unexpected_projects = (
  SELECT COUNT(*) FROM projects
  WHERE project_code NOT IN ('BC-EPS','YH-BMS','XH-ADAS','HJ-HW','E2E-PRJ')
);
SET @guard_ok = IF(@unexpected_users = 0 AND @unexpected_projects = 0, 'SELECT ''RESET_GUARD_OK'' AS guard_status', 'SELECT * FROM reset_refused_non_demo_data_exists');
PREPARE guard_stmt FROM @guard_ok;
EXECUTE guard_stmt;
DEALLOCATE PREPARE guard_stmt;

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE feedbacks;
DELETE FROM roles WHERE is_system = 0;
TRUNCATE TABLE lesson_comments;
TRUNCATE TABLE lesson_material_tags;
TRUNCATE TABLE lessons;
DELETE FROM lesson_types WHERE is_system = 0;
TRUNCATE TABLE attachments;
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
