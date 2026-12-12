[Setup]
AppId=TtPos.PrintAgent
AppName=T&T POS Print Agent
AppVersion=1.0.1
DefaultDirName={localappdata}\TT-POS\PrintAgentApp
PrivilegesRequired=lowest
OutputDir=release-installer
OutputBaseFilename=TtPosPrintAgentSetup
ArchitecturesAllowed=x64compatible
UninstallDisplayName=T&T POS Print Agent
Compression=lzma2
SolidCompression=yes

[Files]
Source: "release\*"; DestDir: "{app}"; Excludes: "\setup-tools\*"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{userprograms}\T&T POS Print Agent"; Filename: "{app}\TtPos.PrintAgent.exe"; Parameters: "--background"
Name: "{userprograms}\T&T POS Print Agent Setup"; Filename: "{app}\TtPos.PrintAgent.exe"; Parameters: "--setup --configure-only"

[Run]
Filename: "{app}\TtPos.PrintAgent.exe"; Parameters: "--setup --configure-only"; Description: "Pair this PC with T&T POS"; Flags: postinstall skipifsilent

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "TtPosPrintAgent"; Flags: uninsdeletevalue
