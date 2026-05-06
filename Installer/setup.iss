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
; Note: We explicitly do NOT include the backup files here so they remain as a safety net.
