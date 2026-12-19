研发中心北辰管理系统 - 局域网一键部署说明
============================================================

本部署包（rd-center-task-management-lan-win-x64.zip）为自包含版本，目标电脑/服务器无需安装 .NET 运行时；
解压后运行 deploy.bat 即可完成数据库初始化、监听地址配置（默认 0.0.0.0，局域网可访问）与服务启动。

一、部署前准备
1. Windows 10 / 11 或 Windows Server 2019 / 2022（64 位）。
2. 目标电脑/服务器已安装并启动 MySQL 8.0+，并知道 MySQL 管理员账号（默认 root）密码。
3. 将本压缩包解压到任意目录（例如 D:\RdCenterTaskManagement），建议路径不含空格和中文。
4. 如需让局域网内其他电脑访问：
   - 推荐：右键 deploy.bat 选择「以管理员身份运行」—— 脚本会自动注册开机自启 Windows 服务，
     并自动添加 Windows 防火墙入站规则放行所选端口。
   - 或者：普通双击运行（后台进程模式）—— 无需管理员权限，但服务器重启后需重新运行 start-server.bat；
     若其他电脑无法访问，请以管理员身份执行一次：
       netsh advfirewall firewall add rule name="RdCenter Task Management" dir=in action=allow protocol=TCP localport=5080
   - 若目标机在云服务器/虚拟机上，还需在安全组/网络策略中放行对应 TCP 端口。

二、一键部署（推荐，全程按提示回车即可）
1. 双击运行 deploy.bat（建议右键「以管理员身份运行」）。
2. 首次运行会自动生成 deploy-config.ini 并进入交互式配置，直接回车使用默认值：
   - 监听地址 LISTEN_HOST：默认 0.0.0.0（监听所有网卡，局域网可访问；也可改为指定网卡 IP 或 127.0.0.1）
   - 服务端口 LISTEN_PORT：默认 5080
   - MySQL 应用账号密码（例如 RdCenter@2026!）
   - MySQL 管理员（root）密码（未设置密码直接回车）
   - 管理员账号与密码默认自动处理（初始密码在部署完成时显示）
3. 脚本会自动完成：
   - 检查并连接 MySQL；如目标数据库已有表，先使用 mysqldump 自动备份到 backups\（失败会中止，绝不覆盖数据）
   - 创建数据库与应用账号并授权（仅增量授权，不删除任何已有数据）
   - 写入 appsettings.Production.json（监听地址 Urls=http://LISTEN_HOST:LISTEN_PORT，自动生成 JWT 密钥；
     重复部署时保留原 JWT 密钥、附件目录与管理员数据）
   - 以管理员身份运行时：注册/更新开机自启 Windows 服务 RdCenterTaskManagement 并放行防火墙端口
   - 启动服务并等待健康检查通过（首次部署会自动创建初始管理员并关闭引导配置后重启一次）
4. 部署完成后屏幕会显示访问地址，例如：
   局域网访问：http://192.168.1.100:5080
   本机访问：  http://127.0.0.1:5080
   局域网内其他电脑直接使用浏览器打开「局域网访问」地址即可登录使用。

三、静默部署（可选，适合批量部署）
1. 复制 deploy-config.example.ini 为 deploy-config.ini，填写 DB_PASSWORD、DB_ROOT_PASSWORD、ADMIN_PASSWORD 等配置。
2. 在包目录执行：
   deploy.bat --silent --no-pause
   （等价于直接调用 deploy\scripts\deploy-portable.ps1 -NonInteractive）

四、配置文件与常用操作
- deploy-config.ini：监听地址、端口、MySQL 连接、部署模式等均在脚本目录中配置化。
  * 修改 LISTEN_HOST / LISTEN_PORT 后：
    - 后台进程模式：运行 stop-server.bat 再运行 start-server.bat 即可按新地址/端口启动；
    - Windows 服务模式：重新运行 deploy.bat（会保留数据并自动备份后更新服务配置）。
- deploy.bat        一键部署/更新（也会启动服务）
- start-server.bat  启动服务（Windows 服务模式启动服务；后台进程模式以后台方式启动）
- stop-server.bat   停止服务（仅停止本系统服务，不会停止 MySQL）
- status-server.bat 查看运行状态、监听地址、局域网访问地址与版本号
- 日志目录：logs\（deploy.log、api.log、api.err.log）
- 附件目录：uploads\（请与数据库一并定期备份）
- 数据库备份：backups\（升级前自动生成）
- 网页入口的端口即 LISTEN_PORT；若修改端口，请同步放行防火墙对应 TCP 端口。

五、升级新版本（保留数据）
1. 停止旧服务（stop-server.bat，或停止 Windows 服务）。
2. 将新版本压缩包解压并覆盖到原部署目录（保留 deploy-config.ini、appsettings.Production.json、uploads\、backups\）。
3. 重新运行 deploy.bat：脚本会先自动备份数据库，再做增量迁移并保留全部成员、任务、工时、项目、会议纪要与待办数据。
   切勿删除数据库或执行任何清库/重置脚本。

六、常见问题
1. 局域网其他电脑打不开页面：
   - 确认本机 deploy-config.ini 中 LISTEN_HOST=0.0.0.0，并在本机浏览器用 http://127.0.0.1:<端口> 可正常打开；
   - 在服务器上用 ipconfig 查看本机局域网 IPv4 地址，其他电脑访问 http://<该IP>:<端口>；
   - 检查 Windows 防火墙是否放行该端口（见「一、部署前准备」中的 netsh 命令）；
   - 检查两台电脑是否在同一局域网/VLAN，云服务器需检查安全组。
2. 无法连接 MySQL：确认 MySQL 服务已启动、DB_HOST/DB_PORT 正确、管理员账号密码正确；MySQL 不在本机时请确保允许远程连接并配置对应账号。
3. 端口被占用：修改 deploy-config.ini 中 LISTEN_PORT 为其他端口后重新部署/启动，并放行新端口。
4. 服务启动失败：查看 logs\deploy.log、logs\api.log、logs\api.err.log；常见原因是数据库连接失败或端口占用。
5. 忘记管理员密码：由另一位管理员在「成员管理」中重置；或使用 MySQL 管理员恢复数据库备份 / 重新初始化空库。
6. 卸载：停止并删除 Windows 服务（sc delete RdCenterTaskManagement）、删除 Windows 防火墙规则与程序目录；
   数据库中的数据、uploads\ 与 backups\ 不会被自动删除，请按需手动处理。
