#define MyAppName "研发中心北辰管理系统"
#define MyAppVersion "1.6.0"
#define MyAppPublisher "研发中心"
#define MyAppExeName "RdCenter.Api.exe"
#define ServiceName "RdCenterTaskManagement"

[Setup]
AppId={{B6C0D5C1-8B8A-4E32-9F2E-4A7B4F2F3C11}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\RdCenterTaskManagement
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=RdCenterTaskManagement-Setup-{#MyAppVersion}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
SetupLogging=yes
UninstallDisplayName={#MyAppName}
AllowNoIcons=yes
CloseApplications=yes

[Languages]
Name: "chinesesimplified"; MessagesFile: "ChineseSimplified.isl"

[Files]
Source: "..\dist\installer-app\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "install-service.ps1"; DestDir: "{app}\installer"; Flags: ignoreversion
Source: "uninstall-service.ps1"; DestDir: "{app}\installer"; Flags: ignoreversion
Source: "README-INSTALL.txt"; DestDir: "{app}\installer"; Flags: ignoreversion isreadme

[Icons]
Name: "{group}\打开研发中心北辰管理系统"; Filename: "http://localhost:{code:GetPort}"
Name: "{group}\卸载 {#MyAppName}"; Filename: "{uninstallexe}"

[Run]
Filename: "http://localhost:{code:GetPort}"; Description: "打开研发中心北辰管理系统"; Flags: shellexec nowait postinstall skipifsilent

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\installer\uninstall-service.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveRdCenterService"

[UninstallDelete]
Type: files; Name: "{app}\appsettings.Production.json"
Type: files; Name: "{app}\install.log"
Type: files; Name: "{app}\deployment-mode.txt"

[Code]
var
  DbModePage: TInputOptionWizardPage;
  DbPage: TInputQueryWizardPage;
  AppPage: TInputQueryWizardPage;
  ConfigPath: String;

function ParamValue(const Key: String; const DefaultValue: String): String;
var
  I: Integer;
  P: String;
  Prefix: String;
begin
  Result := DefaultValue;
  Prefix := LowerCase(Key);
  for I := 1 to ParamCount do
  begin
    P := ParamStr(I);
    if LowerCase(Copy(P, 1, Length(Prefix))) = Prefix then
      Result := Copy(P, Length(Prefix) + 1, MaxInt);
  end;
end;

function GeneratePassword(const Prefix: String): String;
begin
  Result := Prefix + Copy(GetDateTimeString('yymmddhhnnss', #0, #0), 1, 12);
end;

function IsIdentifier(const S: String): Boolean;
var
  I: Integer;
  C: Char;
begin
  Result := Length(S) > 0;
  if not Result then Exit;
  for I := 1 to Length(S) do
  begin
    C := S[I];
    if not (((C >= 'a') and (C <= 'z')) or ((C >= 'A') and (C <= 'Z')) or ((C >= '0') and (C <= '9')) or (C = '_')) then
    begin
      Result := False;
      Exit;
    end;
  end;
end;

function IsAdminUsername(const S: String): Boolean;
var
  I: Integer;
  C: Char;
begin
  Result := (Length(S) >= 3) and (Length(S) <= 32);
  if not Result then Exit;
  for I := 1 to Length(S) do
  begin
    C := S[I];
    if not (((C >= 'a') and (C <= 'z')) or ((C >= 'A') and (C <= 'Z')) or ((C >= '0') and (C <= '9')) or (C = '_') or (C = '.') or (C = '-')) then
    begin
      Result := False;
      Exit;
    end;
  end;
end;

function HasForbiddenDbPasswordChars(const S: String): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to Length(S) do
  begin
    if (S[I] = ';') or (S[I] = '''') or (S[I] = '"') or (S[I] = #13) or (S[I] = #10) then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

function ParsePort(const S: String; out Port: Integer): Boolean;
begin
  Port := StrToIntDef(Trim(S), -1);
  Result := (Port >= 1) and (Port <= 65535);
end;

function ReadModeMarker(const FileName: String): String;
var
  S: AnsiString;
begin
  Result := '';
  if FileExists(FileName) then
  begin
    if LoadStringFromFile(FileName, S) then
      Result := LowerCase(Trim(String(S)));
  end;
end;

function IsEmbeddedMode: Boolean;
begin
  Result := (DbModePage <> nil) and DbModePage.Values[0];
end;

procedure InitializeWizard;
var
  ModeDefault: String;
  ExistingMarker: String;
  ExistingProd: String;
begin
  DbModePage := CreateInputOptionPage(wpSelectDir,
    '数据库部署方式',
    '选择本系统使用的 MySQL 数据库部署方式。',
    '推荐选择「内置 MySQL 8.0（一键部署）」：安装包已内置 MySQL 8.0 运行时、自包含 .NET 8 运行时与前端页面，无需目标电脑预先安装 MySQL、.NET 或配置 IIS。升级已有安装时请保持与旧版本相同的数据库模式以保留既有数据。',
    True, False);
  DbModePage.Add('内置 MySQL 8.0（推荐：安装包自带，自动初始化并注册本机 MySQL 服务，无需预先安装 MySQL）');
  DbModePage.Add('使用已有 MySQL 8.0+（需填写现有 MySQL 服务器连接信息与管理员账号）');
  ModeDefault := LowerCase(Trim(ParamValue('/DBMODE=', '')));
  ExistingMarker := ExpandConstant('{app}\deployment-mode.txt');
  ExistingProd := ExpandConstant('{app}\appsettings.Production.json');
  if (ModeDefault <> 'embedded') and (ModeDefault <> 'external') then
  begin
    if FileExists(ExistingMarker) then
      ModeDefault := ReadModeMarker(ExistingMarker)
    else if FileExists(ExistingProd) then
      ModeDefault := 'external'
    else
      ModeDefault := 'embedded';
  end;
  if ModeDefault = 'external' then
  begin
    DbModePage.Values[0] := False;
    DbModePage.Values[1] := True;
  end
  else
  begin
    DbModePage.Values[0] := True;
    DbModePage.Values[1] := False;
  end;

  DbPage := CreateInputQueryPage(DbModePage.ID,
    '已有 MySQL 连接配置（仅外部 MySQL 模式需要）',
    '配置系统使用的已有 MySQL 8 数据库；安装程序会自动创建数据库、应用账号并初始化表结构。',
    '仅当上一步选择「使用已有 MySQL」时需要填写。MySQL 管理员账号需具备创建数据库、账号、授权和创建触发器（log_bin_trust_function_creators）的权限。升级安装会保留已有数据；使用内置 MySQL 时可跳过本页。');
  DbPage.Add('MySQL 主机：', False);
  DbPage.Add('MySQL 端口：', False);
  DbPage.Add('数据库名：', False);
  DbPage.Add('应用数据库账号：', False);
  DbPage.Add('应用数据库密码：', False);
  DbPage.Add('MySQL 管理员账号：', False);
  DbPage.Add('MySQL 管理员密码：', False);
  DbPage.Values[0] := ParamValue('/DBHOST=', '127.0.0.1');
  DbPage.Values[1] := ParamValue('/DBPORT=', '3306');
  DbPage.Values[2] := ParamValue('/DBNAME=', 'rd_center_tasks');
  DbPage.Values[3] := ParamValue('/DBUSER=', 'rd_app');
  DbPage.Values[4] := ParamValue('/DBPASSWORD=', GeneratePassword('RdApp@'));
  DbPage.Values[5] := ParamValue('/DBROOTUSER=', 'root');
  DbPage.Values[6] := ParamValue('/DBROOTPASSWORD=', '');

  AppPage := CreateInputQueryPage(DbPage.ID,
    '服务与管理员配置',
    '配置 Windows 服务监听端口、内置 MySQL 端口与首次登录管理员账号。',
    '安装完成后将自动注册并启动 Windows 服务（自动启动，失败自动重启），并开放系统端口的防火墙入站规则。内置 MySQL 仅监听本机 127.0.0.1（默认端口 3307，可在下方修改）。请牢记管理员账号与密码。');
  AppPage.Add('服务端口：', False);
  AppPage.Add('管理员账号：', False);
  AppPage.Add('管理员姓名：', False);
  AppPage.Add('管理员密码（8-72 位）：', False);
  AppPage.Add('内置 MySQL 端口（仅内置模式）：', False);
  AppPage.Values[0] := ParamValue('/PORT=', '5080');
  AppPage.Values[1] := ParamValue('/ADMINUSER=', 'admin');
  AppPage.Values[2] := ParamValue('/ADMINNAME=', '系统管理员');
  AppPage.Values[3] := ParamValue('/ADMINPASSWORD=', GeneratePassword('Admin@'));
  AppPage.Values[4] := ParamValue('/MYSQLPORT=', '3307');
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (DbPage <> nil) and (PageID = DbPage.ID) and IsEmbeddedMode;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: Integer;
begin
  Result := True;
  if (not IsEmbeddedMode) and (DbPage <> nil) and (CurPageID = DbPage.ID) then
  begin
    if Trim(DbPage.Values[0]) = '' then
    begin
      MsgBox('请填写 MySQL 主机。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not ParsePort(DbPage.Values[1], P) then
    begin
      MsgBox('MySQL 端口需为 1-65535 的整数。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not IsIdentifier(Trim(DbPage.Values[2])) then
    begin
      MsgBox('数据库名只能包含字母、数字和下划线。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not IsIdentifier(Trim(DbPage.Values[3])) then
    begin
      MsgBox('应用数据库账号只能包含字母、数字和下划线。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if (Trim(DbPage.Values[4]) = '') or HasForbiddenDbPasswordChars(DbPage.Values[4]) then
    begin
      MsgBox('应用数据库密码不能为空，且不能包含分号、单引号、双引号或换行。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if Trim(DbPage.Values[5]) = '' then
    begin
      MsgBox('请填写 MySQL 管理员账号。', mbError, MB_OK);
      Result := False; Exit;
    end;
  end;
  if (AppPage <> nil) and (CurPageID = AppPage.ID) then
  begin
    if not ParsePort(AppPage.Values[0], P) then
    begin
      MsgBox('服务端口需为 1-65535 的整数。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not IsAdminUsername(Trim(AppPage.Values[1])) then
    begin
      MsgBox('管理员账号需为 3-32 位字母、数字、下划线、点或短横线。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if (Trim(AppPage.Values[2]) = '') or (Length(Trim(AppPage.Values[2])) > 64) then
    begin
      MsgBox('请填写管理员姓名（不超过 64 个字符）。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if (Length(AppPage.Values[3]) < 8) or (Length(AppPage.Values[3]) > 72) then
    begin
      MsgBox('管理员密码长度需为 8-72 位。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if not ParsePort(AppPage.Values[4], P) then
    begin
      MsgBox('内置 MySQL 端口需为 1-65535 的整数。', mbError, MB_OK);
      Result := False; Exit;
    end;
    if IsEmbeddedMode then
    begin
      if not IsIdentifier(Trim(DbPage.Values[2])) then
      begin
        MsgBox('数据库名只能包含字母、数字和下划线。', mbError, MB_OK);
        Result := False; Exit;
      end;
      if not IsIdentifier(Trim(DbPage.Values[3])) then
      begin
        MsgBox('应用数据库账号只能包含字母、数字和下划线。', mbError, MB_OK);
        Result := False; Exit;
      end;
    end;
  end;
end;

function GetPort(Param: String): String;
begin
  if AppPage <> nil then
    Result := Trim(AppPage.Values[0])
  else
    Result := '5080';
end;

function JsonEscape(const S: String): String;
var
  I: Integer;
  C: Char;
begin
  Result := '';
  for I := 1 to Length(S) do
  begin
    C := S[I];
    if C = '\' then Result := Result + '\\'
    else if C = '"' then Result := Result + '\"'
    else if C = #13 then Result := Result + '\r'
    else if C = #10 then Result := Result + '\n'
    else if C = #9 then Result := Result + '\t'
    else Result := Result + C;
  end;
end;

function BuildConfigJson: String;
var
  ModeValue: String;
  DbHostVal: String;
  DbPortVal: String;
  RootUserVal: String;
  RootPasswordVal: String;
begin
  if IsEmbeddedMode then
  begin
    ModeValue := 'embedded';
    DbHostVal := '127.0.0.1';
    DbPortVal := Trim(AppPage.Values[4]);
    RootUserVal := 'root';
    RootPasswordVal := '';
  end
  else
  begin
    ModeValue := 'external';
    DbHostVal := Trim(DbPage.Values[0]);
    DbPortVal := Trim(DbPage.Values[1]);
    RootUserVal := Trim(DbPage.Values[5]);
    RootPasswordVal := DbPage.Values[6];
  end;
  Result := '{' + #13#10
    + '  "InstallDir": "' + JsonEscape(ExpandConstant('{app}')) + '",' + #13#10
    + '  "Port": ' + Trim(AppPage.Values[0]) + ',' + #13#10
    + '  "ListenHost": "' + JsonEscape(ParamValue('/LISTENHOST=', '0.0.0.0')) + '",' + #13#10
    + '  "DbMode": "' + ModeValue + '",' + #13#10
    + '  "MysqlPort": ' + Trim(AppPage.Values[4]) + ',' + #13#10
    + '  "DbHost": "' + JsonEscape(DbHostVal) + '",' + #13#10
    + '  "DbPort": ' + DbPortVal + ',' + #13#10
    + '  "DbName": "' + JsonEscape(Trim(DbPage.Values[2])) + '",' + #13#10
    + '  "DbUser": "' + JsonEscape(Trim(DbPage.Values[3])) + '",' + #13#10
    + '  "DbPassword": "' + JsonEscape(DbPage.Values[4]) + '",' + #13#10
    + '  "DbRootUser": "' + JsonEscape(RootUserVal) + '",' + #13#10
    + '  "DbRootPassword": "' + JsonEscape(RootPasswordVal) + '",' + #13#10
    + '  "AdminUsername": "' + JsonEscape(Trim(AppPage.Values[1])) + '",' + #13#10
    + '  "AdminName": "' + JsonEscape(Trim(AppPage.Values[2])) + '",' + #13#10
    + '  "AdminPassword": "' + JsonEscape(AppPage.Values[3]) + '"' + #13#10
    + '}' + #13#10;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  Result := '';
  NeedsRestart := False;
  // 升级安装前先停止旧应用服务与内置 MySQL 服务，并移除旧应用服务，避免可执行文件被占用
  Exec('net.exe', 'stop {#ServiceName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('sc.exe', 'delete {#ServiceName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('net.exe', 'stop RdCenterMySQL', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(1500);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  ParamStr_: String;
begin
  if CurStep = ssPostInstall then
  begin
    WizardForm.StatusLabel.Caption := '正在初始化数据库与 Windows 服务，请稍候（首次安装内置 MySQL 可能需要 30-60 秒）...';
    WizardForm.Refresh;
    ConfigPath := ExpandConstant('{tmp}\rdcenter-install.json');
    SaveStringToFile(ConfigPath, BuildConfigJson, False);
    ParamStr_ := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\installer\install-service.ps1') + '" -ConfigPath "' + ConfigPath + '"';
    if (not Exec('powershell.exe', ParamStr_, ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode)) or (ResultCode <> 0) then
    begin
      MsgBox('环境初始化或 Windows 服务注册失败（退出码 ' + IntToStr(ResultCode) + '）。' + #13#10
        + '请检查安装日志中的具体原因后重新运行安装程序；详细日志见：' + #13#10
        + ExpandConstant('{app}\install.log') + #13#10
        + ExpandConstant('{commonappdata}\RdCenterTaskManagement\mysql-data\mysql-error.log'), mbError, MB_OK);
      RaiseException('环境初始化或 Windows 服务注册失败，安装未完成。请查看 install.log 后重试。');
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
  begin
    WizardForm.FinishedLabel.Caption :=
      '安装程序已在您的计算机上成功安装了研发中心北辰管理系统。' + #13#10#13#10
      + '本机访问：http://localhost:' + GetPort('') + #13#10
      + '局域网访问：http://<本机IP>:' + GetPort('') + '（服务默认监听 0.0.0.0）' + #13#10
      + '管理员账号：' + Trim(AppPage.Values[1]) + #13#10
      + '内置 MySQL 端口：' + Trim(AppPage.Values[4]) + '（仅本机 127.0.0.1 可访问）' + #13#10
      + '点击「完成」后可在浏览器中访问系统，或通过开始菜单快捷方式打开。';
  end;
end;
