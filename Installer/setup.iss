; Command Center Inno Setup Script
; This script generates a professional Windows installer.

[Setup]
AppId={{D37E601C-508F-4D2A-9497-28B027B94EF1}
AppName=Command Center
AppVersion=4.0
AppPublisher=Command Center
AppPublisherURL=https://commandcenter.app
AppSupportURL=https://commandcenter.app
AppUpdatesURL=https://commandcenter.app
DefaultDirName={autopf}\Command Center
DisableProgramGroupPage=yes
; Remove the following line to run in administrative install mode (install for all users.)
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=output
OutputBaseFilename=CommandCenter_Setup
SetupIconFile=assets\icon.ico
Compression=lzma
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
CloseApplicationsFilter=CommandCenter.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "output\CommandCenter.exe"; DestDir: "{app}"; Flags: ignoreversion
; NOTE: Don't use "Flags: ignoreversion" on any shared system files

[Icons]
Name: "{autoprograms}\Command Center"; Filename: "{app}\CommandCenter.exe"; IconFilename: "{app}\CommandCenter.exe"
Name: "{autodesktop}\Command Center"; Filename: "{app}\CommandCenter.exe"; Tasks: desktopicon; IconFilename: "{app}\CommandCenter.exe"

[Run]
Filename: "{app}\CommandCenter.exe"; Description: "{cm:LaunchProgram,Command Center}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Remove the main database to ensure a clean start on next install
Type: files; Name: "{userappdata}\CommandCenter\app_data.db"
Type: files; Name: "{userappdata}\CommandCenter\app_data.db-wal"
Type: files; Name: "{userappdata}\CommandCenter\app_data.db-shm"
; Clean up the install directory completely
Type: filesandordirs; Name: "{app}"
; Note: We explicitly do NOT include the backup files here so they remain as a safety net.

[Code]
function IsAppRunning(): Boolean;
var
  ResultCode: Integer;
begin
  // Use tasklist to check if CommandCenter.exe is running
  Result := False;
  if Exec('cmd.exe', '/c tasklist /FI "IMAGENAME eq CommandCenter.exe" 2>NUL | find /I "CommandCenter.exe" >NUL', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := (ResultCode = 0);
  end;
end;

function InitializeUninstall(): Boolean;
begin
  Result := True;
  if IsAppRunning() then
  begin
    if MsgBox('Command Center is currently running.' + #13#10 + #13#10 +
              'Please close the application from the system tray before uninstalling.' + #13#10 + #13#10 +
              'Do you want to continue with the uninstall anyway?',
              mbConfirmation, MB_YESNO) = IDNO then
    begin
      Result := False;
    end
    else
    begin
      // User chose to continue — force-kill the process
      Exec('cmd.exe', '/c taskkill /F /IM CommandCenter.exe /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
      Sleep(1000); // Wait for process to fully release files
    end;
  end;
end;

var
  ResultCode: Integer;
