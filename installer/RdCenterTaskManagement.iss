#define MyAppName "研发中心北辰管理系统"
#define MyAppVersion "1.5.0"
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

[Code]
var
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

procedure InitializeWizard;
begin
  DbPage := CreateInputQueryPage(wpSelectDir,
    'MySQL 数据库配置',
    '配置系统使用的 MySQL 8 数据库；安装程序会自动创建数据库、应用账号并初始化表结构。',
    '请填写现有 MySQL 的连接信息。MySQL 管理员账号需具备创建数据库、账号、授权和创建触发器（log_bin_trust_function_creators）的权限。升级安装会保留已有数据。');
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
    '配置 Windows 服务监听端口与首次登录管理员账号。',
    '安装完成后将自动注册并启动 Windows 服务（自动启动，失败自动重启），并开放对应端口的防火墙入站规则。请牢记管理员账号与密码。');
  AppPage.Add('服务端口：', False);
  AppPage.Add('管理员账号：', False);
  AppPage.Add('管理员姓名：', False);
  AppPage.Add('管理员密码（8-72 位）：', False);
  AppPage.Values[0] := ParamValue('/PORT=', '5080');
  AppPage.Values[1] := ParamValue('/ADMINUSER=', 'admin');
  AppPage.Values[2] := ParamValue('/ADMINNAME=', '系统管理员');
  AppPage.Values[3] := ParamValue('/ADMINPASSWORD=', GeneratePassword('Admin@'));
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  P: Integer;
begin
  Result := True;
  if (DbPage <> nil) and (CurPageID = DbPage.ID) then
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
begin
  Result := '{' + #13#10
    + '  "InstallDir": "' + JsonEscape(ExpandConstant('{app}')) + '",' + #13#10
    + '  "Port": ' + Trim(AppPage.Values[0]) + ',' + #13#10
    + '  "ListenHost": "' + JsonEscape(ParamValue('/LISTENHOST=', '0.0.0.0')) + '",' + #13#10
    + '  "DbHost": "' + JsonEscape(Trim(DbPage.Values[0])) + '",' + #13#10
    + '  "DbPort": ' + Trim(DbPage.Values[1]) + ',' + #13#10
    + '  "DbName": "' + JsonEscape(Trim(DbPage.Values[2])) + '",' + #13#10
    + '  "DbUser": "' + JsonEscape(Trim(DbPage.Values[3])) + '",' + #13#10
    + '  "DbPassword": "' + JsonEscape(DbPage.Values[4]) + '",' + #13#10
    + '  "DbRootUser": "' + JsonEscape(Trim(DbPage.Values[5])) + '",' + #13#10
    + '  "DbRootPassword": "' + JsonEscape(DbPage.Values[6]) + '",' + #13#10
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
  // 升级安装前先停止并移除旧服务，避免可执行文件被占用
  Exec('net.exe', 'stop {#ServiceName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Exec('sc.exe', 'delete {#ServiceName}', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(1200);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
  ParamStr_: String;
begin
  if CurStep = ssPostInstall then
  begin
    ConfigPath := ExpandConstant('{tmp}\rdcenter-install.json');
    SaveStringToFile(ConfigPath, BuildConfigJson, False);
    ParamStr_ := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\installer\install-service.ps1') + '" -ConfigPath "' + ConfigPath + '"';
    if (not Exec('powershell.exe', ParamStr_, ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ResultCode)) or (ResultCode <> 0) then
    begin
      MsgBox('环境初始化或 Windows 服务注册失败（退出码 ' + IntToStr(ResultCode) + '）。' + #13#10
        + '请检查 MySQL 连接信息与管理员权限后重新运行安装程序；详细日志见：' + #13#10
        + ExpandConstant('{app}\install.log'), mbError, MB_OK);
      RaiseException('环境初始化或 Windows 服务注册失败，安装未完成。请查看 install.log 后重试。');
    end;
  end;
end;
