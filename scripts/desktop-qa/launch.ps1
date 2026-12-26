# Run from the repository root in a separate PowerShell process.
# Only the test instance uses a fresh WebView2 data directory and loopback CDP.
param([ValidateSet('inspect','profile','matter')][string]$Mode='inspect')
$ErrorActionPreference='Stop'
$Exe=Join-Path $PWD 'release\Reticle.exe'
$target=Join-Path $PWD 'artifacts\desktop-qa'
New-Item -Path $target -ItemType Directory -Force | Out-Null
$profileRoot=Join-Path $target ('session-'+[guid]::NewGuid().ToString('N'))
New-Item -Path $profileRoot -ItemType Directory | Out-Null
$env:WEBVIEW2_USER_DATA_FOLDER=$profileRoot
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=0 --remote-debugging-address=127.0.0.1 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling'
$process = Start-Process -FilePath (Resolve-Path -LiteralPath $Exe).Path -WindowStyle Hidden -PassThru
try {
  $until=(Get-Date).AddSeconds(40)
  do {
    $portFile=Get-ChildItem -LiteralPath $profileRoot -File -Filter 'DevToolsActivePort' -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    if($process.HasExited){throw "Application startup exited $($process.ExitCode)"}
    if((Get-Date) -gt $until){throw 'No WebView2 test port'}
    Start-Sleep -Milliseconds 200
  } until($portFile)
  $port=(Get-Content -LiteralPath $portFile.FullName -TotalCount 1)
  if([int]$port -le 0 -or [int]$port -gt 65535){throw 'Invalid debugger port'}
  $env:RETICLE_TEST_BINARY=(Resolve-Path -LiteralPath $Exe).Path
  $env:RETICLE_TEST_SHELL=(Get-Process -Id $PID).Path
  node scripts/desktop-qa/run.mjs $port $Mode $process.Id
  if($LASTEXITCODE -ne 0){throw "Test failed with $LASTEXITCODE"}
}
finally {
  if(!$process.HasExited){
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class OwnStudioTest {
  [DllImport("user32.dll")] public static extern bool EnumWindows(Wnd cb, IntPtr l);
  public delegate bool Wnd(IntPtr h,IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder b,int n);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
  public static void Close(uint id){
    EnumWindows((h,p)=>{uint pid;GetWindowThreadProcessId(h,out pid);if(pid==id){
      StringBuilder s=new StringBuilder(255);GetClassName(h,s,255);
      if(s.ToString()=="Reticle.OpticalStudio.Window")PostMessage(h,0x10,IntPtr.Zero,IntPtr.Zero);
    }return true;},IntPtr.Zero);
  }
}
'@
    [OwnStudioTest]::Close($process.Id)
    if(!$process.WaitForExit(5500)){throw 'Test application did not close in time'}
  }
  Write-Output "App exit $($process.ExitCode)"
}
