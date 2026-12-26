using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text.RegularExpressions;

partial class Host {
    // Use Windows' signature validation. No paths or commands supplied by the page.
    internal static void CheckValve(string file){
        var ps=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
        var info=new ProcessStartInfo(ps,"-NoProfile -NonInteractive -Command \""
            +"$s=Get-AuthenticodeSignature -LiteralPath $env:STUDIO_FILE;"
            +"if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '^CN=Valve( Corp\\.)?,'){exit 1}\"");
        info.EnvironmentVariables["STUDIO_FILE"]=file;
        info.EnvironmentVariables.Remove("PSModulePath");
        info.UseShellExecute=false;info.CreateNoWindow=true;
        info.RedirectStandardInput=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
        using(var proc=Process.Start(info)){
            proc.StandardInput.Close();
            var error=proc.StandardError.ReadToEndAsync();
            proc.BeginOutputReadLine();proc.WaitForExit();
            if(proc.ExitCode!=0)throw new IOException("无法确认 Valve 程序签名，已停止操作。"+file+" "+error.Result.Trim());
        }
    }

    // SteamCMD has its own install tree. Never request a branch change from
    // the desktop Steam client or write to any of its library manifests.
    static string OfflineTool(){
        string dir=Directory.CreateDirectory(Path.Combine(Studio,"SteamCMD")).FullName;
        string exe=Path.Combine(dir,"steamcmd.exe");
        if(!File.Exists(exe)){
            Progress("正在准备独立下载工具");
            string tmp=Path.Combine(dir,Guid.NewGuid().ToString("N"));
            try{
                ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
                using(var web=new WebClient())
                    web.DownloadFile("https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip",tmp+".zip");
                using(var zip=ZipFile.OpenRead(tmp+".zip")){
                    var entry=zip.GetEntry("steamcmd.exe");
                    if(entry==null||entry.Length>32*1024*1024)throw new InvalidDataException("SteamCMD 安装包无效");
                    entry.ExtractToFile(tmp+".exe");
                }
                CheckValve(tmp+".exe");
                File.Move(tmp+".exe",exe);
            }finally{File.Delete(tmp+".exe");File.Delete(tmp+".zip");}
        }
        CheckValve(exe);
        return exe;
    }
    static void InstallOffline(int protocol,bool automatic,int target){
        var profile=Resolve(protocol,false,automatic,target);
        if(profile.ready)return;
        if(!profile.canInstall)throw new IOException(profile.message);
        string dir=profile.folder;
        if(new DriveInfo(Path.GetPathRoot(dir)).AvailableFreeSpace<90L*1024*1024*1024)
            throw new IOException("离线版安装盘请预留至少 90 GB 空间");
        string tool=OfflineTool();
        string marker=Path.Combine(dir,".installing");
        if(Directory.Exists(dir)&&!File.Exists(marker))
            throw new IOException("目标文件夹已存在，请先检查 "+dir);
        Directory.CreateDirectory(dir);
        for(var p=new DirectoryInfo(dir);p!=null;p=p.Parent)
            if((p.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("离线安装目录不能是链接");
        File.WriteAllText(marker,profile.game);
        Progress("正在下载离线 CS2 "+profile.game+"，请保持工作台打开");
        var info=new ProcessStartInfo(tool,"+@ShutdownOnFailedCommand 1 +@NoPromptForPassword 1 +force_install_dir \""+
            dir+"\" +login anonymous +app_update 730 -beta "+profile.game+" validate +quit"){
            WorkingDirectory=Path.GetDirectoryName(tool),UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        using(var proc=Process.Start(info)){
            proc.StandardInput.Close();
            proc.BeginErrorReadLine();
            string line;
            while((line=proc.StandardOutput.ReadLine())!=null){
                var match=Regex.Match(line,@"progress:\s+(\d+(\.\d+)?)");
                if(match.Success)Progress("离线版下载或校验 "+match.Groups[1].Value+"%");
            }
            proc.WaitForExit();
            if(proc.ExitCode!=0)throw new IOException("SteamCMD 未完成安装，代码 "+proc.ExitCode+"。可重试或选择已有离线版。");
        }
        if(GameVersion(GameExe(dir))!=target)throw new IOException("未获取到所需版本的完整客户端，请选择已有离线版");
        CheckValve(GameExe(dir));
        File.Delete(marker);
    }
}
