研发中心北辰管理系统（v1.8.0）- Windows 安装说明
================================================
版本说明：安装包版本由项目根目录 VERSION 文件统一同步；安装完成后可在系统「联系我们 → 关于本系统」查看当前版本号。

一、前置条件
1. Windows 10 / 11 或 Windows Server 2019 / 2022（64 位）。
2. 安装包已内置：前端页面、自包含 .NET 8 后端运行时、MySQL 8.0 运行时，目标电脑无需预先安装 .NET 或 MySQL，
   也无需配置 IIS，可一键完成部署（推荐使用默认的「内置 MySQL 8.0」模式）。
3. 如选择「使用已有 MySQL 8.0+」模式，则需要目标机可连接已安装的 MySQL 8.0+ 并知道管理员账号密码。
4. 使用管理员身份运行安装包（用于创建 Windows 服务与防火墙规则）。

二、安装步骤
1. 双击运行 RdCenterTaskManagement-Setup-1.8.0.exe。
2. 选择安装目录（默认 C:\Program Files\RdCenterTaskManagement）。
3. 选择数据库部署方式：
   - 内置 MySQL 8.0（推荐，默认）：安装包自带 MySQL 8.0 运行时，自动在当前电脑初始化并注册本机 MySQL 服务
     "RdCenterMySQL"（仅监听本机 127.0.0.1），无需预先安装 MySQL，也无需填写 MySQL 账号密码。
   - 使用已有 MySQL 8.0+：适合已有 MySQL 服务器或升级旧版外部 MySQL 部署，需要在下一页填写连接信息。
     （升级旧版部署时，安装程序会自动识别旧版本使用的数据库模式并默认选中；请保持相同模式以保留数据。）
4. 如选择已有 MySQL：填写 MySQL 主机 / 端口 / 数据库名 / 应用账号密码 / MySQL 管理员账号密码；
   管理员账号需具备创建数据库、账号、授权与创建触发器权限。选择内置 MySQL 时会跳过本页。
5. 填写服务端口（默认 5080）、首次登录管理员账号 / 姓名 / 密码（8-72 位）与内置 MySQL 端口（默认 3307）。
   服务默认监听 0.0.0.0:<服务端口>（所有网卡，局域网内其他电脑可通过 http://<服务器IP>:<服务端口> 访问）；
   静默安装可用 /LISTENHOST=<监听地址> 覆盖（默认 0.0.0.0）。
6. 点击安装。安装程序会复制程序文件（含内置 MySQL 运行时），并自动执行：
   - 初始化内置 MySQL 数据目录（首次安装约需 10-30 秒）、注册并启动 Windows 服务 "RdCenterMySQL"（自动启动）；
   - 生成随机的 MySQL root 密码并保存到 C:\ProgramData\RdCenterTaskManagement\mysql-root-password.txt（仅管理员可读）；
   - 创建数据库与随机密码的应用账号（不删除任何已有数据；已有数据库会先备份）；
   - 写入 appsettings.Production.json（随机 JWT 密钥、Urls=http://<LISTENHOST>:<服务端口>、Database.MysqldumpPath 指向内置 mysqldump）；
   - 注册并启动 Windows 服务 "RdCenterTaskManagement"（自动启动，异常自动重启）；
   - 添加防火墙入站规则放行服务端口；
   - 启动应用并等待健康检查通过，首次初始化管理员账号后自动关闭引导配置并重启。
7. 安装完成后显示「安装完成」页面，浏览器会自动打开 http://localhost:<服务端口>，使用刚才设置的管理员账号登录；
   局域网内其他电脑请在浏览器打开 http://<服务器局域网IP>:<服务端口>。

三、静默安装（可选，用于批量部署）
安装包支持通过命令行参数覆盖向导默认值：
  RdCenterTaskManagement-Setup-1.8.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART ^
    /DIR="D:\RdCenterTaskManagement" ^
    /PORT=5080 /LISTENHOST=0.0.0.0 /DBMODE=embedded /MYSQLPORT=3307 ^
    /ADMINUSER=admin /ADMINNAME=系统管理员 /ADMINPASSWORD=YourAdminPassword
如需使用已有 MySQL，请追加 /DBMODE=external 与：
    /DBHOST=127.0.0.1 /DBPORT=3306 /DBNAME=rd_center_tasks ^
    /DBUSER=rd_app /DBPASSWORD=YourDbPassword /DBROOTUSER=root /DBROOTPASSWORD=YourRootPassword
注意：/DBPASSWORD 不能包含分号、单引号、双引号或换行；安装日志见 <安装目录>\install.log。

四、数据保留与升级（重要）
本系统升级只做增量迁移，绝不会清空或覆盖上一版本的成员、任务、工时、项目、负荷分组、会议纪要等数据：
- 内置 MySQL 数据目录：C:\ProgramData\RdCenterTaskManagement\mysql-data\（仅本机 127.0.0.1 可访问；
  升级安装时保留该目录，不会重新初始化）。root 密码文件位于 C:\ProgramData\RdCenterTaskManagement\mysql-root-password.txt。
- 覆盖安装 / 运行新版安装包时：安装脚本会先停止旧应用服务与内置 MySQL 服务；对已有数据库先使用 mysqldump 自动完整备份到
  C:\ProgramData\RdCenterTaskManagement\backups\（文件名 <数据库名>-before-upgrade-<时间>.sql），备份失败将中止安装而不是冒险继续。
- 现有 appsettings.Production.json 会先备份为 appsettings.Production-before-upgrade-<时间>.json，
  并尽量沿用原 JWT 密钥与附件目录，避免升级后全员被强制退出登录或找不到附件。
- 应用启动时如检测到待执行的数据库迁移，会再次自动备份数据库到
  C:\ProgramData\RdCenterTaskManagement\backups\，然后执行 EF 增量迁移；备份失败默认中止启动。
- 安装脚本执行 CREATE DATABASE IF NOT EXISTS / 授权等操作，不会 DROP 数据库或表；升级时请保持
  数据库部署方式与原先一致（内置 MySQL 升级仍选内置 MySQL；旧版外部 MySQL 升级会自动默认外部 MySQL）。
  如误切换数据库模式，脚本会中止并提示，不会把空库当作旧数据展示。
- 演示数据仅在新装且数据库完全为空时写入；已有任何成员/任务/工时/项目/会议数据时不会写入演示数据。
- 报表视图：升级安装后「敏捷看板 / 任务管理 / 会议纪要 / 意见反馈 / 经验教训 → 报表视图」均支持按页面筛选与高级查询条件动态汇总图表。
- v1.8.0 增量迁移（自动执行、保留既有数据）：新增 lesson_types / lesson_domains / lesson_subcategories / lesson_tag_options /
  lessons / lesson_material_tags / lesson_comments 共 7 张表与默认选项（内容分类：知识分享 / 经验教训；一级模块领域：MCU复杂驱动 /
  AUTOSAR开发 / 项目管理 / 质量管理及对应二级分类；15 个常用标签），用于工作台「系统报表」下方的「经验教训」板块（全员上传 / 下载
  问题复盘报告与知识分享材料、富文本描述与评论、高级查询与报表视图）；分类、领域、二级分类与标签可在「系统配置 → 经验教训配置」维护；
  附件复用 attachments 表（entity_type=lesson），不修改既有业务表结构与历史数据。
- v1.7.0 增量迁移（自动执行、保留既有数据）：新增 roles 表（内置管理员 / 部门经理 / 成员 3 个角色自动初始化，可在
  「系统配置 → 角色管理」新增自定义角色并绑定权限级别）与 feedbacks 表（支持板块「意见反馈」，所有成员可提交、管理员可处理 /
  标记已解决 / 删除），users.role 列扩宽为 varchar(32) 以保存自定义角色编码；原有成员的角色编码（admin / manager / member）
  与全部业务数据保持不变。
- 附件存储：任务、会议纪要、待办、经验教训材料附件上传。附件文件保存在
  C:\ProgramData\RdCenterTaskManagement\uploads\（由生产配置 Attachments:UploadDirectory 指定，
  升级安装时会沿用旧配置中的附件目录，不会删除已有附件）；mysqldump 仅备份数据库，不会包含附件
  文件，请定期单独备份该 uploads\ 目录。单个附件不超过 20 MB，每个任务 / 会议 / 待办 / 经验教训材料最多 20 个。
- 卸载：控制面板 / 设置 → 应用 → 研发中心北辰管理系统（或开始菜单卸载快捷方式）。
  卸载会停止并删除 Windows 服务（RdCenterTaskManagement 与 RdCenterMySQL）、删除防火墙规则与程序文件，
  但不会删除数据库中的数据（沿用外部 MySQL 时保留外部数据库；内置 MySQL 时保留
  C:\ProgramData\RdCenterTaskManagement\mysql-data\），也不会删除 backups\ 备份与 uploads\ 附件文件。
- 从备份恢复：
    mysql -h <主机> -P <端口> -u root -p < "C:\ProgramData\RdCenterTaskManagement\backups\<备份文件>.sql"
  内置 MySQL 的 mysql.exe 位于 <安装目录>\mysql\bin\mysql.exe（端口默认 3307，root 密码见 mysql-root-password.txt）；
  恢复后重启 Windows 服务：sc stop RdCenterTaskManagement & sc start RdCenterTaskManagement

五、日常运维
- 服务管理：services.msc 查看 "RdCenter Task Management System" 与 "RdCenter MySQL 8.0 (Task Management)"；或使用
  sc stop/start RdCenterTaskManagement ；内置 MySQL 服务名为 RdCenterMySQL
- 访问地址：http://<服务器IP>:<端口>（本机 http://localhost:<端口>；服务默认监听 0.0.0.0）
- 配置文件：<安装目录>\appsettings.Production.json（包含数据库连接、JWT 密钥等敏感信息，
  安装程序已限制为 SYSTEM 只读、Administrators 完全控制；修改后需重启服务）
- 数据库备份目录：C:\ProgramData\RdCenterTaskManagement\backups\（仅 SYSTEM 与 Administrators 可访问）
- 内置 MySQL 目录：二进制位于 <安装目录>\mysql\，数据位于 C:\ProgramData\RdCenterTaskManagement\mysql-data\，
  配置位于 C:\ProgramData\RdCenterTaskManagement\mysql-my.ini，错误日志位于 mysql-data\mysql-error.log。
- 附件上传目录：C:\ProgramData\RdCenterTaskManagement\uploads\（仅 SYSTEM 与 Administrators 可访问；请单独纳入备份）
- 便携部署：另提供自包含局域网部署包 rd-center-task-management-lan-win-x64.zip（同样内置 MySQL 8.0 运行时与 .NET 8 运行时），
  解压后右键以管理员身份运行 deploy.bat 即可一键部署，日常使用 start-server.bat / stop-server.bat / status-server.bat 管理；
  可通过 deploy-config.ini 配置 LISTEN_HOST / LISTEN_PORT / MYSQL_PORT 等，详见随包 README-LAN-DEPLOY.txt。

六、常见问题
1. 安装过程中内置 MySQL 初始化失败：
   - 查看 <安装目录>\install.log、C:\ProgramData\RdCenterTaskManagement\mysql-init.err.log 与
     C:\ProgramData\RdCenterTaskManagement\mysql-data\mysql-error.log；
   - 常见原因：内置 MySQL 端口（默认 3307）被占用（重新运行安装包并将「内置 MySQL 端口」改为 3308 等空闲端口即可，已初始化的数据会自动保留），
     或目标目录无写入权限（请以管理员身份运行）。
2. 局域网其他电脑打不开页面：确认以管理员安装了防火墙规则（或手动执行
   netsh advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=<端口>）；
   确认服务监听 0.0.0.0（可用浏览器在本机访问 http://127.0.0.1:<端口> 验证），并检查云服务器安全组 / 局域网互通。
3. 使用已有 MySQL 模式时找不到 mysql.exe：请安装 MySQL 8 客户端或设置环境变量 MYSQL_EXE 后重试。
4. 数据库初始化失败（外部 MySQL）：确认 MySQL 管理员账号密码正确、账号具备授权权限，且 MySQL 配置允许创建触发器
   （安装程序会尝试执行 SET GLOBAL log_bin_trust_function_creators = 1）。
5. 服务启动失败：查看 <安装目录>\install.log 与 Windows 事件查看器；确认服务端口与内置 MySQL 端口未被占用、MySQL 服务正常运行。
6. 升级后看不到旧数据：请确认升级时数据库模式与数据库名/主机/端口与原版本一致；安装脚本不会删除旧库数据，
   可在 C:\ProgramData\RdCenterTaskManagement\backups\ 查找升级前备份。
7. 首次登录提示：安装向导显式设置了管理员密码，登录页不会显示默认密码提示；如忘记管理员密码，可由
   数据库管理员使用另一管理员账号在成员管理中复位，或重新运行安装程序并填写新管理员密码（仅当库中无用户时生效）。
