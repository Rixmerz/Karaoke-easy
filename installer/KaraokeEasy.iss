#define AppName "Karaoke Easy"
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

#ifdef LEGACY
  ; Versión Windows 7 (experimental): motor Python 3.8, la interfaz se abre en Chrome/Firefox
  #define AppName "Karaoke Easy (Windows 7)"
#endif

[Setup]
#ifdef LEGACY
AppId={{6F1B7E2A-4C1D-4E7B-9A55-3B1C2D7E8F97}
MinVersion=6.1sp1
#else
AppId={{6F1B7E2A-4C1D-4E7B-9A55-3B1C2D7E8F90}
#endif
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Karaoke Easy
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
OutputDir=..\Output
#ifdef LEGACY
OutputBaseFilename=KaraokeEasy-Win7-Setup-{#AppVersion}
#elif defined(LIGHT)
OutputBaseFilename=KaraokeEasy-Setup-Ligero-{#AppVersion}
#else
OutputBaseFilename=KaraokeEasy-Setup-{#AppVersion}
#endif
; Los modelos de IA casi no se comprimen: compresión rápida (mismo tamaño, varios minutos menos)
Compression=lzma2/fast
SolidCompression=no
DiskSpanning=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
LicenseFile=EULA.txt
#ifdef LEGACY
UninstallDisplayIcon={app}\engine\KaraokeEngine.exe
#else
UninstallDisplayIcon={app}\KaraokeEasy.exe
#endif
SetupIconFile=..\src-tauri\icons\icon.ico
PrivilegesRequiredOverridesAllowed=dialog

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
#ifndef LEGACY
Name: "gpu"; Description: "Aceleración NVIDIA: procesar canciones mucho más rápido (la app descarga ≈3,7 GB en segundo plano al abrirla)"; GroupDescription: "Tarjeta gráfica detectada:"; Check: HasNvidia
#endif
Name: "showdetails"; Description: "Mostrar detalles técnicos durante la instalación (archivos que se copian)"; GroupDescription: "Opciones avanzadas:"; Flags: unchecked

[Files]
#ifdef LEGACY
Source: "..\dist\KaraokeEngine\*"; DestDir: "{app}\engine"; Flags: ignoreversion recursesubdirs createallsubdirs
#else
Source: "..\src-tauri\target\release\KaraokeEasy.exe"; DestDir: "{app}"; Flags: ignoreversion
#endif
#ifdef LEGACY
#elif defined(LIGHT)
Source: "..\dist\KaraokeEngine\*"; DestDir: "{app}\engine"; Excludes: "\_internal\models"; Flags: ignoreversion recursesubdirs createallsubdirs
#else
Source: "..\dist\KaraokeEngine\*"; DestDir: "{app}\engine"; Flags: ignoreversion recursesubdirs createallsubdirs
#endif

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Karaoke Easy (micrófono del teléfono)"""; Flags: runhidden; RunOnceId: "fwrule"; Check: IsAdminInstallMode

[UninstallDelete]
Type: files; Name: "{app}\engine\auto_gpu.flag"

[InstallDelete]
; versiones 1.x: el motor estaba en la raíz de la app
Type: filesandordirs; Name: "{app}\_internal"

#ifdef LEGACY
  #define MainExe "{app}\engine\KaraokeEngine.exe"
#else
  #define MainExe "{app}\KaraokeEasy.exe"
#endif
[Icons]
Name: "{group}\{#AppName}"; Filename: "{#MainExe}"
Name: "{group}\{cm:UninstallProgram,{#AppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{#MainExe}"; Tasks: desktopicon

[Run]
; Firewall de Windows: permitir que el teléfono (mismo wifi) llegue al motor. Solo si se instala como administrador;
; si no, la app ofrece un botón "Permitir conexión" que pide el permiso al usarlo.
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""Karaoke Easy (micrófono del teléfono)"""; Flags: runhidden; Check: IsAdminInstallMode
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""Karaoke Easy (micrófono del teléfono)"" dir=in action=allow program=""{app}\engine\KaraokeEngine.exe"" enable=yes profile=any protocol=TCP"; Flags: runhidden; Check: IsAdminInstallMode
; runasoriginaluser: la app NO debe quedar abierta como administrador (el instalador sí lo es). Una ventana
; elevada no aparece para compartir en Meet/Zoom/Chrome, ni acepta arrastrar archivos desde el Explorador.
Filename: "{#MainExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent runasoriginaluser
; actualización automática desde la app (/RELAUNCH): volver a abrirla al terminar
Filename: "{#MainExe}"; Flags: nowait runasoriginaluser; Check: ShouldRelaunch

[Code]
function ShouldRelaunch: Boolean;
begin
  Result := WizardSilent and (Pos('/RELAUNCH', UpperCase(GetCmdTail)) > 0);
end;

// Sin "detalles técnicos" (por defecto): solo la barra y un mensaje sencillo, sin la lista de archivos.
procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpInstalling) and not WizardIsTaskSelected('showdetails') then
  begin
    WizardForm.FilenameLabel.Visible := False;
    WizardForm.StatusLabel.Caption := 'Instalando Karaoke Easy… esto puede tardar unos minutos.';
  end;
end;

var
  NvidiaChecked, NvidiaFound: Boolean;

// ¿Hay una tarjeta NVIDIA? (consulta WMI con PowerShell, una sola vez)
function HasNvidia: Boolean;
var
  Code: Integer;
begin
  if not NvidiaChecked then
  begin
    NvidiaChecked := True;
    NvidiaFound := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -NonInteractive -Command "if ((Get-CimInstance Win32_VideoController).Name -match ''NVIDIA'') { exit 0 } else { exit 1 }"',
      '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
  end;
  Result := NvidiaFound;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Flag: String;
begin
  if (CurStep = ssInstall) and not WizardIsTaskSelected('showdetails') then
    WizardForm.FilenameLabel.Visible := False;
  if CurStep = ssPostInstall then
  begin
    // La app lee este archivo al abrirse y descarga el Motor GPU en segundo plano
    Flag := ExpandConstant('{app}\engine\auto_gpu.flag');
#ifdef LEGACY
    DeleteFile(Flag);
#else
    if HasNvidia and WizardIsTaskSelected('gpu') then
      SaveStringToFile(Flag, '1', False)
    else
      DeleteFile(Flag);
#endif
  end;
end;
