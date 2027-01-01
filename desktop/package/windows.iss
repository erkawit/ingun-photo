; Inno Setup script. Build with: iscc /DVersion=0.1.0 windows.iss
#define App "IngUn Photos"
#define Exe "IngUnPhotos.exe"

[Setup]
; Other IngUn apps find this one by this name and by that of the program.
AppId={#App}
AppName={#App}
AppVersion={#Version}
AppPublisher=erkawit
AppPublisherURL=https://github.com/erkawit/ingun-photo
DefaultDirName={autopf}\{#App}
DisableProgramGroupPage=yes
DisableDirPage=auto
; For this person only, without the administrator. The first screen can choose everyone instead.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\dist
OutputBaseFilename=IngUn-Photos-Setup-x64
WizardStyle=modern
WizardImageFile=..\assets\wizard.bmp
WizardSmallImageFile=..\assets\wizard-small.bmp
SetupIconFile=..\assets\icon.ico
UninstallDisplayIcon={app}\{#Exe}
Compression=lzma2/max
SolidCompression=yes
ChangesAssociations=yes
CloseApplications=yes
RestartApplications=no
ShowLanguageDialog=no

[Languages]
; The first one is for all other languages of Windows.
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "th"; MessagesFile: "compiler:Languages\Thai.isl"
Name: "ja"; MessagesFile: "compiler:Languages\Japanese.isl"
Name: "ko"; MessagesFile: "compiler:Languages\Korean.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[CustomMessages]
About=Looks after, edits and cuts photos and videos
th.About=จัดการรูปภาพ แก้ไขรูป และตัดต่อวิดีโอ
Picture=Picture
th.Picture=รูปภาพ
Video=Video
th.Video=วิดีโอ
Film=IngUn Photos film project
th.Film=โปรเจกต์วิดีโอ IngUn Photos

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"

[Files]
Source: "..\stage\{#Exe}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\stage\ffmpeg.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\ui\licenses.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#App}"; Filename: "{app}\{#Exe}"; Comment: "{cm:About}"
Name: "{autodesktop}\{#App}"; Filename: "{app}\{#Exe}"; Comment: "{cm:About}"; Tasks: desktopicon

[Registry]
; What Windows lists under "Default apps", where the person chooses it (src/system.rs opens that page).
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "{#App}"; ValueData: "Software\IngUn\Photos\Capabilities"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\IngUn"; Flags: uninsdeletekeyifempty
Root: HKA; Subkey: "Software\IngUn\Photos"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\IngUn\Photos\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "{#App}"
Root: HKA; Subkey: "Software\IngUn\Photos\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "{cm:About}"
Root: HKA; Subkey: "Software\IngUn\Photos\Capabilities"; ValueType: string; ValueName: "ApplicationIcon"; ValueData: "{app}\{#Exe},0"

#define Kind
#define Rest
#define Ending
; The two kinds of files, and the projects of the video editor.
#sub ForKind
Root: HKA; Subkey: "Software\Classes\IngUnPhotos.{#Kind}"; ValueType: string; ValueData: "{cm:{#Kind}}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\IngUnPhotos.{#Kind}\DefaultIcon"; ValueType: string; ValueData: "{app}\{#Exe},0"
Root: HKA; Subkey: "Software\Classes\IngUnPhotos.{#Kind}\shell\open"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "{#App}"
Root: HKA; Subkey: "Software\Classes\IngUnPhotos.{#Kind}\shell\open\command"; ValueType: string; ValueData: """{app}\{#Exe}"" ""%1"""
#endsub
; Offers the app for an ending without taking it away from another one.
#sub ForEnding
#expr Ending = Copy(Rest, 1, Pos(" ", Rest) - 1)
Root: HKA; Subkey: "Software\Classes\.{#Ending}\OpenWithProgids"; ValueType: string; ValueName: "IngUnPhotos.{#Kind}"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\IngUn\Photos\Capabilities\FileAssociations"; ValueType: string; ValueName: ".{#Ending}"; ValueData: "IngUnPhotos.{#Kind}"
#endsub

#expr Kind = "Picture"
#expr ForKind
#for {Rest = "jpg jpeg jfif png gif webp bmp ico heic heif avif tif tiff dng cr2 cr3 nef arw raf orf rw2 "; Len(Rest) > 0; Rest = Copy(Rest, Pos(" ", Rest) + 1)} ForEnding
#expr Kind = "Video"
#expr ForKind
#for {Rest = "mp4 m4v mov mkv webm avi wmv 3gp "; Len(Rest) > 0; Rest = Copy(Rest, Pos(" ", Rest) + 1)} ForEnding
#expr Kind = "Film"
#expr ForKind
Root: HKA; Subkey: "Software\Classes\.ingunfilm"; ValueType: string; ValueData: "IngUnPhotos.Film"; Flags: uninsdeletekey

[Run]
; Lets devices nearby reach CloudShare. Without administrator rights Windows asks the person instead, when CloudShare starts.
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""{#App}"" dir=in action=allow program=""{app}\{#Exe}"" enable=yes"; Flags: runhidden; Check: IsAdminInstallMode
Filename: "{app}\{#Exe}"; Description: "{cm:LaunchProgram,{#App}}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\{#Exe}"; Flags: nowait; Check: IsUpdate

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""{#App}"" program=""{app}\{#Exe}"""; Flags: runhidden; RunOnceId: "Firewall"; Check: IsAdminInstallMode

[UninstallDelete]
; Settings, albums and the originals of edited pictures stay. Only what can be made again goes.
Type: filesandordirs; Name: "{localappdata}\{#App}\cache"
Type: filesandordirs; Name: "{localappdata}\{#App}\web"
Type: filesandordirs; Name: "{localappdata}\{#App}\update"

[Code]
{ The app started this to put a new version in place, and wants to be opened again. }
function IsUpdate: Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), '/UPDATE') = 0 then
      Result := True;
end;

{ An open app keeps its files. It is asked to close first, and ended when it has not after a few seconds. }
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Code: Integer;
begin
  if CurUninstallStep <> usUninstall then
    Exit;
  if Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM {#Exe}', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0) then
  begin
    Sleep(3000);
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM {#Exe}', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Sleep(700);
  end;
end;
