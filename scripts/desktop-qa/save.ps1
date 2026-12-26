param([int]$AppId,[string]$OutFile)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath 'artifacts\desktop-qa').Path
$target=[IO.Path]::GetFullPath($OutFile)
if(([IO.Path]::GetDirectoryName($target) -ne $root) -or ([IO.Path]::GetFileName($target) -notmatch '^test-[a-z0-9\-]+\.(json|png)$') -or [IO.File]::Exists($target)){throw 'Test file must be new in the private output folder'}
$exe=(Get-Process -Id $AppId).Path
if($exe -ne $env:RETICLE_TEST_BINARY -or [IO.Path]::GetFileName($exe) -notmatch '^Reticle.*\.exe$'){throw 'Wrong app'}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public class SaveDialogCheck {
  public delegate bool WindowFn(IntPtr h,IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowFn cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,WindowFn cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder b,int n);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr h,uint msg,IntPtr n, StringBuilder b);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessageW(IntPtr h,uint msg,IntPtr n, string value);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
  static string Kind(IntPtr h){StringBuilder s=new StringBuilder(128); GetClassName(h,s,128);return s.ToString();}
  static string Read(IntPtr h){StringBuilder s=new StringBuilder(512); SendMessageW(h,13,(IntPtr)512,s);return s.ToString();}
  public static bool Run(uint pid,string path){
    IntPtr window=IntPtr.Zero,entry=IntPtr.Zero;
    for(int i=0;i<180;i++){
      EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);
        if(p==pid && Kind(h)=="#32770" && Read(h)==(path.EndsWith(".json")?"\u5bfc\u51fa\u5b9e\u9a8c\u5feb\u7167":"\u4fdd\u5b58\u5f53\u524d\u753b\u9762")){window=h;return false;}
        return true;},IntPtr.Zero);
      if(window!=IntPtr.Zero){
        EnumChildWindows(window,(h,l)=>{uint p;GetWindowThreadProcessId(h,out p);
          if(p==pid && Kind(h)=="Edit" && Read(h).StartsWith("Reticle-",StringComparison.OrdinalIgnoreCase)){entry=h;return false;}
          return true;},IntPtr.Zero);
        if(entry!=IntPtr.Zero){
          SendMessageW(entry,12,IntPtr.Zero,path);
          if(Read(entry)==path){
            PostMessage(window,0x111,(IntPtr)1,IntPtr.Zero);
            return true;
          }
        }
      }
      Thread.Sleep(70);
    }
    if(window!=IntPtr.Zero)PostMessage(window,0x111,(IntPtr)2,IntPtr.Zero);
    return false;
  }
}
'@
Write-Host 'Ready for capture'
if(![SaveDialogCheck]::Run($AppId,$target)){throw 'Save dialog or test control missing'}
for($n=0;$n -lt 80;$n++){
  # The system dialog can create and remove a zero-byte test file before
  # the app obtains its exclusive handle. Wait for a readable, complete file.
  if([IO.File]::Exists($target)){
    try {
      $stream=[IO.File]::OpenRead($target)
      try {if($stream.Length -gt 160){return}} finally {$stream.Dispose()}
    } catch [System.IO.IOException] {
      # It may have disappeared or still be locked by the test instance.
    }
  }
  Start-Sleep -Milliseconds 70
}
throw 'No saved output from the test instance'
