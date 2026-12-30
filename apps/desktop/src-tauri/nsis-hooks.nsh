; Close LeagueRift before replacing its bundled local API runtime. The helper
; enumerates processes with Toolhelp and verifies each full image path before
; terminating anything, so other Node.js installations are left alone.
!include "${__FILEDIR__}\nsis-branding.nsh"
!define LEAGUERIFT_NSIS_HOOK_SOURCE_DIR "${__FILEDIR__}"

!macro NSIS_HOOK_CLEAN_LOCAL_API
  System::Call 'kernel32::SetEnvironmentVariable(t "LEAGUERIFT_NODE_PATH", t "$INSTDIR\runtime\node.exe") i .r0'
  ${If} $0 = 0
    Abort "无法准备 LeagueRift 本地 API 进程清理，请重新运行安装程序。"
  ${EndIf}

  InitPluginsDir
  Push $OUTDIR
  SetOutPath "$PLUGINSDIR"
  File /oname=leaguerift-process-cleanup.exe "${LEAGUERIFT_NSIS_HOOK_SOURCE_DIR}\target\release\leaguerift-process-cleanup.exe"
  Pop $R8
  SetOutPath $R8
  StrCpy $R0 "leaguerift-process-cleanup.exe"
  System::StrAlloc 1024
  Pop $R1
  ${If} $R1 = 0
    Abort "无法分配 LeagueRift 本地 API 清理命令缓冲区。"
  ${EndIf}
  System::Call '*$R1(&t1024 "$R0")'
  System::Alloc 68
  Pop $R2
  ${If} $R2 = 0
    System::Free $R1
    Abort "无法分配 LeagueRift 本地 API 清理状态。"
  ${EndIf}
  System::Call '*$R2(i 68, p 0, p 0, p 0, i 0, i 0, i 0, i 0, i 0, i 0, i 0, i 1, h 0, h 0, p 0, p 0, p 0, p 0)'
  System::Alloc 16
  Pop $R3
  ${If} $R3 = 0
    System::Free $R2
    System::Free $R1
    Abort "无法分配 LeagueRift 本地 API 清理状态。"
  ${EndIf}
  System::Call '*$R3(p 0, p 0, i 0, i 0)'

  System::Call 'kernel32::CreateProcess(t "$PLUGINSDIR\leaguerift-process-cleanup.exe", p R1, p 0, p 0, i 0, i 0x08000000, p 0, t "$PLUGINSDIR", p R2, p R3) i.R4'
  ${If} $R4 = 0
    System::Call 'kernel32::GetLastError() i.R9'
    System::Free $R3
    System::Free $R2
    System::Free $R1
    Abort "无法启动 LeagueRift 本地 API 进程清理（Windows 错误码 $R9）。"
  ${EndIf}

  System::Call '*$R3(p .R5, p .R6, i .R7, i .R8)'
  System::Call 'kernel32::WaitForSingleObject(p R5, i 10000) i.R7'
  ${If} $R7 = 258
    System::Call 'kernel32::TerminateProcess(p R5, i 124) i.R8'
    System::Call 'kernel32::WaitForSingleObject(p R5, i 1000) i.R8'
    System::Call 'kernel32::CloseHandle(p R6)'
    System::Call 'kernel32::CloseHandle(p R5)'
    System::Free $R3
    System::Free $R2
    System::Free $R1
    Abort "LeagueRift 本地 API 进程清理超过 10 秒，安装已停止。请退出 LeagueRift 或重启 Windows 后重试。"
  ${ElseIf} $R7 != 0
    System::Call 'kernel32::CloseHandle(p R6)'
    System::Call 'kernel32::CloseHandle(p R5)'
    System::Free $R3
    System::Free $R2
    System::Free $R1
    Abort "无法等待 LeagueRift 本地 API 进程清理，安装已停止。"
  ${EndIf}

  System::Call 'kernel32::GetExitCodeProcess(p R5, *i .R7) i.R8'
  System::Call 'kernel32::CloseHandle(p R6)'
  System::Call 'kernel32::CloseHandle(p R5)'
  System::Free $R3
  System::Free $R2
  System::Free $R1
  ${If} $R8 = 0
    Abort "无法读取 LeagueRift 本地 API 清理结果，安装已停止。"
  ${EndIf}
  ${If} $R7 != 0
    Abort "无法确认 LeagueRift 本地 API 进程已退出（错误码 $R7），安装已停止。请退出 LeagueRift 后重试。"
  ${EndIf}
!macroend

!macro NSIS_HOOK_STOP_LOCAL_API
  nsis_tauri_utils::FindProcessCurrentUser "leaguerift-desktop.exe"
  Pop $0
  ${If} $0 = 0
    nsis_tauri_utils::KillProcessCurrentUser "leaguerift-desktop.exe"
    Pop $0
    Sleep 1000
  ${EndIf}

  !insertmacro NSIS_HOOK_CLEAN_LOCAL_API
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro NSIS_HOOK_STOP_LOCAL_API
  ; Clean up legacy bundled Node runtime from <=0.8.10 installations after stopping it.
  IfFileExists "$INSTDIR\runtime\node.exe" 0 +2
    Delete "$INSTDIR\runtime\node.exe"
  RMDir "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\api"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro NSIS_HOOK_STOP_LOCAL_API
!macroend
