研发中心北辰管理系统 - Windows 安装说明
========================================

一、前置条件
1. Windows 10 / 11 或 Windows Server 2019 / 2022（64 位）。
2. 已安装并启动 MySQL 8.0+（安装向导需要填写 MySQL 主机、端口、root 管理员账号与密码）。
   安装包已内置自包含的 .NET 8 运行时，无需单独安装 .NET。
3. 使用管理员身份运行安装包（用于创建 Windows 服务与防火墙规则）。

二、安装步骤
1. 双击运行 RdCenterTaskManagement-Setup-1.0.0.exe。
2. 选择安装目录（默认 C:\Program Files\RdCenterTaskManagement）。
3. 填写 MySQL 连接信息：
   - MySQL 主机 / 端口（默认 127.0.0.1:3306）
   - 数据库名（默认 rd_center_tasks）
   - 应用数据库账号 / 密码（安装程序会自动创建/更新账号并授权）
   - MySQL 管理员账号 / 密码（用于创建数据库、账号与触发器权限）
4. 填写服务端口（默认 5080）与首次登录管理员账号、姓名、密码（8-72 位）。
5. 点击安装。安装程序会复制程序文件、初始化数据库、注册并启动 Windows 服务
   "RdCenterTaskManagement"（自动启动，异常自动重启）、开放对应端口防火墙入站规则。
6. 安装完成后浏览器会自动打开 http://localhost:<端口>，使用刚才设置的管理员账号登录。

三、静默安装（可选，用于批量部署）
安装包支持通过命令行参数覆盖向导默认值：
  RdCenterTaskManagement-Setup-1.0.0.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART ^
    /DIR="D:\RdCenterTaskManagement" ^
    /PORT=5080 /DBHOST=127.0.0.1 /DBPORT=3306 /DBNAME=rd_center_tasks ^
    /DBUSER=rd_app /DBPASSWORD=YourDbPassword /DBROOTUSER=root /DBROOTPASSWORD=YourRootPassword ^
    /ADMINUSER=admin /ADMINNAME=系统管理员 /ADMINPASSWORD=YourAdminPassword
注意：/DBPASSWORD 不能包含分号、单引号、双引号或换行；安装日志见 <安装目录>\install.log。

四、日常运维
- 服务管理：services.msc 查看 "RdCenter Task Management System"；或使用
  sc stop RdCenterTaskManagement / sc start RdCenterTaskManagement
- 访问地址：http://<服务器IP>:<端口>
- 配置文件：<安装目录>\appsettings.Production.json（包含数据库连接、JWT 密钥等敏感信息，
  安装程序已限制为 SYSTEM 只读、Administrators 完全控制；修改后需重启服务）
- 卸载：控制面板 / 设置 → 应用 → 研发中心北辰管理系统（或开始菜单卸载快捷方式）。
  卸载会停止并删除 Windows 服务、删除防火墙规则，但不会删除 MySQL 数据库中的数据。
- 升级：运行新版安装包，选择相同安装目录即可；升级前会先停止旧服务，数据库结构由应用启动时自动迁移。

五、常见问题
- 未找到 mysql.exe：请安装 MySQL 8 并确保 mysql.exe 位于 PATH 或默认安装目录
  （C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe），或设置环境变量 MYSQL_EXE。
- 数据库初始化失败：确认 MySQL 管理员账号密码正确、账号具备授权权限，且 MySQL 配置允许创建触发器
  （安装程序会尝试执行 SET GLOBAL log_bin_trust_function_creators = 1）。
- 服务启动失败：查看 <安装目录>\install.log 与 Windows 事件查看器；确认端口未被占用、MySQL 可连接。
- 首次登录提示：安装向导显式设置了管理员密码，登录页不会显示默认密码提示；如忘记管理员密码，可由
  数据库管理员使用另一管理员账号在成员管理中复位，或重新运行安装程序并填写新管理员密码（仅当库中无用户时生效）。
