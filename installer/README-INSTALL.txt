研发中心北辰管理系统（v1.5.0）- Windows 安装说明
================================================
版本说明：安装包版本由项目根目录 VERSION 文件统一同步；安装完成后可在系统「联系我们 → 关于本系统」查看当前版本号。

一、前置条件
1. Windows 10 / 11 或 Windows Server 2019 / 2022（64 位）。
2. 已安装并启动 MySQL 8.0+（安装向导需要填写 MySQL 主机、端口、root 管理员账号与密码）。
   安装包已内置自包含的 .NET 8 运行时，无需单独安装 .NET。
3. 使用管理员身份运行安装包（用于创建 Windows 服务与防火墙规则）。

二、安装步骤
1. 双击运行 RdCenterTaskManagement-Setup-1.5.0.exe。
2. 选择安装目录（默认 C:\Program Files\RdCenterTaskManagement）。
3. 填写 MySQL 连接信息：
   - MySQL 主机 / 端口（默认 127.0.0.1:3306）
   - 数据库名（默认 rd_center_tasks）
   - 应用数据库账号 / 密码（安装程序会自动创建/更新账号并授权）
   - MySQL 管理员账号 / 密码（用于创建数据库、账号与触发器权限）
4. 填写服务端口（默认 5080）与首次登录管理员账号、姓名、密码（8-72 位）。
   服务默认监听 0.0.0.0:<端口>（所有网卡，局域网内其他电脑可通过 http://<服务器IP>:<端口> 访问）；
   静默安装可用 /LISTENHOST=<监听地址> 覆盖（默认 0.0.0.0）。
5. 点击安装。安装程序会复制程序文件、初始化数据库、注册并启动 Windows 服务
   "RdCenterTaskManagement"（自动启动，异常自动重启）、开放对应端口防火墙入站规则。
6. 安装完成后浏览器会自动打开 http://localhost:<端口>，使用刚才设置的管理员账号登录；
   局域网内其他电脑请在浏览器打开 http://<服务器局域网IP>:<端口>。

三、静默安装（可选，用于批量部署）
安装包支持通过命令行参数覆盖向导默认值：
  RdCenterTaskManagement-Setup-1.5.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART ^
    /DIR="D:\RdCenterTaskManagement" ^
    /PORT=5080 /LISTENHOST=0.0.0.0 /DBHOST=127.0.0.1 /DBPORT=3306 /DBNAME=rd_center_tasks ^
    /DBUSER=rd_app /DBPASSWORD=YourDbPassword /DBROOTUSER=root /DBROOTPASSWORD=YourRootPassword ^
    /ADMINUSER=admin /ADMINNAME=系统管理员 /ADMINPASSWORD=YourAdminPassword
注意：/DBPASSWORD 不能包含分号、单引号、双引号或换行；安装日志见 <安装目录>\install.log。

四、数据保留与升级（重要）
本系统升级只做增量迁移，绝不会清空或覆盖上一版本的成员、任务、工时、项目、负荷分组、会议纪要等数据：
- 覆盖安装 / 运行新版安装包时：安装脚本会先检查目标数据库是否已有表结构；如已有数据，会先使用
  mysqldump 自动完整备份到 C:\ProgramData\RdCenterTaskManagement\backups\
  （文件名 <数据库名>-before-upgrade-<时间>.sql），备份失败将中止安装而不是冒险继续。
- 现有 appsettings.Production.json 会先备份为 appsettings.Production-before-upgrade-<时间>.json，
  并尽量沿用原 JWT 密钥，避免升级后全员被强制退出登录。
- 应用启动时如检测到待执行的数据库迁移，会再次自动备份数据库到
  C:\ProgramData\RdCenterTaskManagement\backups\，然后执行 EF 增量迁移；备份失败默认中止启动。
- 安装脚本执行 CREATE DATABASE IF NOT EXISTS / 授权等操作，不会 DROP 数据库或表；升级时请保持
  数据库名、主机与端口与原版本一致（默认 rd_center_tasks，可直接沿用向导默认值）。
- 演示数据仅在新装且数据库完全为空时写入；已有任何成员/任务/工时/项目/会议数据时不会写入演示数据。
- 局域网访问与监听地址：服务默认监听 0.0.0.0（安装时填写的端口），防火墙规则自动放行该 TCP 端口；
  如需修改监听地址或端口，可运行同目录的 deploy.bat（配置 deploy-config.ini 的 LISTEN_HOST / LISTEN_PORT）或重新运行安装包。
  另提供自包含便携部署包 rd-center-task-management-lan-win-x64.zip（内置 .NET 8 运行时，无需安装向导）：
  解压后右键以管理员身份运行 deploy.bat 即可完成建库、防火墙放行与 Windows 服务注册（普通运行则为后台进程模式），
  日常使用 start-server.bat / stop-server.bat / status-server.bat 管理，详见随包 README-LAN-DEPLOY.txt。
- 报表视图：升级安装后「敏捷看板 / 任务管理 / 会议纪要 → 报表视图」均支持按页面筛选与高级查询条件动态汇总图表：
  敏捷看板可按人员 / 部门 / 科室 / 负荷分组匹配；任务管理可按关键词、部门、负责人、状态、项目、科室、逾期、截止日期等汇总任务状态与逾期分布；
  会议纪要可按时间范围、会议类型、部门、科室、项目、待办负责人、待办状态汇总会议类型与待办分布（无新增数据库迁移，既有数据保持不变）。
  登录页每日主标题与副标题短句均由 30 条文案按日期轮换（无需额外配置或数据迁移）。
- 会议类型与主持人：升级安装会保留系统配置中维护的会议类型；历史会议纪要如未填写主持人，
  升级迁移会自动使用原创建人姓名回填，确保每条会议都有明确主持人。
- 附件存储：任务、会议纪要、待办附件上传。附件文件保存在
  C:\ProgramData\RdCenterTaskManagement\uploads\（由生产配置 Attachments:UploadDirectory 指定，
  升级安装时会沿用旧配置中的附件目录，不会删除已有附件）；mysqldump 仅备份数据库，不会包含附件
  文件，请定期单独备份该 uploads\ 目录。单个附件不超过 20 MB，每个任务 / 会议 / 待办最多 20 个。
- 卸载：控制面板 / 设置 → 应用 → 研发中心北辰管理系统（或开始菜单卸载快捷方式）。
  卸载会停止并删除 Windows 服务、删除防火墙规则与程序文件，但不会删除 MySQL 数据库中的数据，
  也不会删除 C:\ProgramData\RdCenterTaskManagement\backups\ 备份与 uploads\ 附件文件。
- 从备份恢复：在 MySQL 服务器执行
    mysql -h <主机> -P <端口> -u root -p < "C:\ProgramData\RdCenterTaskManagement\backups\<备份文件>.sql"
  恢复后重启 Windows 服务：sc stop RdCenterTaskManagement & sc start RdCenterTaskManagement

五、日常运维
- 服务管理：services.msc 查看 "RdCenter Task Management System"；或使用
  sc stop RdCenterTaskManagement / sc start RdCenterTaskManagement
- 访问地址：http://<服务器IP>:<端口>
- 配置文件：<安装目录>\appsettings.Production.json（包含数据库连接、JWT 密钥等敏感信息，
  安装程序已限制为 SYSTEM 只读、Administrators 完全控制；修改后需重启服务）
- 数据库备份目录：C:\ProgramData\RdCenterTaskManagement\backups\（仅 SYSTEM 与 Administrators 可访问）
- 附件上传目录：C:\ProgramData\RdCenterTaskManagement\uploads\（仅 SYSTEM 与 Administrators 可访问；请单独纳入备份）

六、常见问题
- 未找到 mysql.exe：请安装 MySQL 8 并确保 mysql.exe 位于 PATH 或默认安装目录
  （C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe），或设置环境变量 MYSQL_EXE。
- 数据库初始化失败：确认 MySQL 管理员账号密码正确、账号具备授权权限，且 MySQL 配置允许创建触发器
  （安装程序会尝试执行 SET GLOBAL log_bin_trust_function_creators = 1）。
- 服务启动失败：查看 <安装目录>\install.log 与 Windows 事件查看器；确认端口未被占用、MySQL 可连接。
- 升级后看不到旧数据：请确认升级时填写的数据库名/主机/端口与原版本一致（默认 rd_center_tasks）；
  安装脚本不会删除旧库数据，可在 C:\ProgramData\RdCenterTaskManagement\backups\ 查找升级前备份。
- 备份失败中止：确认 mysqldump.exe 存在（通常与 mysql.exe 同目录）且 MySQL 管理员账号可读取该库。
- 首次登录提示：安装向导显式设置了管理员密码，登录页不会显示默认密码提示；如忘记管理员密码，可由
  数据库管理员使用另一管理员账号在成员管理中复位，或重新运行安装程序并填写新管理员密码（仅当库中无用户时生效）。
