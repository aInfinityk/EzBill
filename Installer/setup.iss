; EzBill Inno Setup Script
; This script generates a professional Windows installer.

[Setup]
AppId={{D37E601C-508F-4D2A-9497-28B027B94EF1}
AppName=EzBill
AppVersion=4.1.1.0
AppPublisher=EzBill
AppPublisherURL=https://github.com/aInfinityk/EzBill
AppSupportURL=https://github.com/aInfinityk/EzBill
AppUpdatesURL=https://github.com/aInfinityk/EzBill
DefaultDirName={autopf}\EzBill
DisableProgramGroupPage=yes
; Remove the following line to run in administrative install mode (install for all users.)
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=output
OutputBaseFilename=EzBill_Setup
SetupIconFile=assets\icon.ico
Compression=lzma
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
CloseApplicationsFilter=EzBill.exe

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "output\EzBill.exe"; DestDir: "{app}"; Flags: ignoreversion
; NOTE: Don't use "Flags: ignoreversion" on any shared system files

[Icons]
Name: "{autoprograms}\EzBill"; Filename: "{app}\EzBill.exe"; IconFilename: "{app}\EzBill.exe"
Name: "{autodesktop}\EzBill"; Filename: "{app}\EzBill.exe"; Tasks: desktopicon; IconFilename: "{app}\EzBill.exe"

[Run]
Filename: "{app}\EzBill.exe"; Description: "{cm:LaunchProgram,EzBill}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Remove the main database to ensure a clean start on next install
Type: files; Name: "{userappdata}\EzBill\app_data.db"
Type: files; Name: "{userappdata}\EzBill\app_data.db-wal"
Type: files; Name: "{userappdata}\EzBill\app_data.db-shm"
; Clean up the install directory completely
Type: filesandordirs; Name: "{app}"
; Note: We explicitly do NOT include the backup files here so they remain as a safety net.

[Code]
function IsAppRunning(): Boolean;
var
  ResultCode: Integer;
begin
  // Use tasklist to check if EzBill.exe is running
  Result := False;
  if Exec('cmd.exe', '/c tasklist /FI "IMAGENAME eq EzBill.exe" 2>NUL | find /I "EzBill.exe" >NUL', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := (ResultCode = 0);
  end;
end;

function InitializeUninstall(): Boolean;
var
  ResultCode: Integer;
begin
  Result := True;
  if IsAppRunning() then
  begin
    if MsgBox('EzBill is currently running.' + #13#10 + #13#10 +
              'Please close the application from the system tray before uninstalling.' + #13#10 + #13#10 +
              'Do you want to continue with the uninstall anyway?',
              mbConfirmation, MB_YESNO) = IDNO then
    begin
      Result := False;
    end
    else
    begin
      // User chose to continue — force-kill the process
      Exec('cmd.exe', '/c taskkill /F /IM EzBill.exe /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
      Sleep(1000); // Wait for process to fully release files
    end;
  end;
end;
