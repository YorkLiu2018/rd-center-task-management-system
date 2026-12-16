-- 本地开发/测试数据库初始化（本机开发专用，请勿用于生产）
-- 执行前请将下方 __LOCAL_DB_PASSWORD__ 替换为你自己的本地开发密码，并同步写入未提交的本地配置（见 README）。
-- 用法（本地 root 当前为空密码）：
--   "D:\TOOLS\MySQL\MySQL Server 8.0\bin\mysql.exe" -h 127.0.0.1 -P 3306 -u root < scripts\setup-local-db.sql
CREATE DATABASE IF NOT EXISTS rd_center_tasks CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS rd_center_tasks_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE USER IF NOT EXISTS 'rd_app'@'%' IDENTIFIED BY '__LOCAL_DB_PASSWORD__';
CREATE USER IF NOT EXISTS 'rd_app'@'localhost' IDENTIFIED BY '__LOCAL_DB_PASSWORD__';

GRANT ALL PRIVILEGES ON rd_center_tasks.* TO 'rd_app'@'%';
GRANT ALL PRIVILEGES ON rd_center_tasks_test.* TO 'rd_app'@'%';
GRANT ALL PRIVILEGES ON rd_center_tasks.* TO 'rd_app'@'localhost';
GRANT ALL PRIVILEGES ON rd_center_tasks_test.* TO 'rd_app'@'localhost';

-- 迁移会在 work_logs 上创建触发器；MySQL 8 默认开启 binlog，需要该参数（或在 my.ini 持久化配置）
SET GLOBAL log_bin_trust_function_creators = 1;

FLUSH PRIVILEGES;
