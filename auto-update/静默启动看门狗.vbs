' 静默启动 watch-update.ps1（隐藏 PowerShell 窗口）
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
here = fso.GetParentFolderName(WScript.ScriptFullName)
ps = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & here & "\watch-update.ps1"""
shell.Run ps, 0, False
