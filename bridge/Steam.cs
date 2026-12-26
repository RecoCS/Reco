using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Windows.Forms;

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
    static bool InstallLink(FileSystemInfo path){
        return (path.Attributes&FileAttributes.ReparsePoint)!=0;
    }
    static void CheckOfflineLocation(string dir){
        string drive=Path.GetPathRoot(dir);
        if(drive==null||drive.Length!=3||drive[1]!=':')throw new IOException("请选择本机磁盘上的下载目录");
        if(SteamManaged(GameExe(dir)))throw new IOException("请选择 Steam 游戏库之外的目录");
        if(dir.IndexOf('\"')>=0)throw new IOException("无效安装路径");
        for(var p=new DirectoryInfo(dir);p!=null;p=p.Parent)
            if(p.Exists&&InstallLink(p))throw new IOException("离线安装目录不能是链接");
    }
    static bool SelectOfflineFolder(string[] args){
        using(var picker=new FolderBrowserDialog()){
            picker.Description="选择离线版下载目录。助手会记住该目录并检测其中已有的 CS2 版本。";
            string saved=DownloadRoot();
            picker.SelectedPath=Directory.Exists(saved)?saved:Directory.Exists(Games)?Games:Path.GetPathRoot(Games);
            picker.ShowNewFolderButton=true;
            var owner=GetOwner(args);
            if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))!=DialogResult.OK)return false;
            string dir=Path.GetFullPath(picker.SelectedPath);
            CheckOfflineLocation(dir);
            Directory.CreateDirectory(Studio);
            var path=Path.Combine(Studio,"offline-download-folder.txt");
            var temp=Path.Combine(Studio,Guid.NewGuid().ToString("N")+".tmp");
            try{
                File.WriteAllText(temp,dir);
                if(File.Exists(path))File.Replace(temp,path,null);
                else File.Move(temp,path);
            }finally{File.Delete(temp);}
            return true;
        }
    }
    static void CheckInstallFolder(string dir,string game){
        CheckOfflineLocation(dir);
        if(Regex.IsMatch(Path.GetFullPath(dir),@"(?i)[\\/]steamapps[\\/]content([\\/]|$)"))
            throw new IOException("请将下载目录设在 Steam 临时下载区之外");
        if(!Directory.Exists(dir))return;
        var marker=Path.Combine(dir,".installing");
        var pending=new Stack<DirectoryInfo>();
        pending.Push(new DirectoryInfo(dir));
        while(pending.Count>0)
            foreach(var item in pending.Pop().EnumerateFileSystemInfos()){
                if(InstallLink(item))throw new IOException("安装目录中存在链接，请选择其他目录");
                var subfolder=item as DirectoryInfo;
                if(subfolder!=null)pending.Push(subfolder);
            }
        if(File.Exists(marker)&&File.ReadAllText(marker)==game)return;
        using(var items=Directory.EnumerateFileSystemEntries(dir).GetEnumerator())
            if(items.MoveNext())throw new IOException("目标目录已有文件，请选择其他下载目录。"+dir);
    }
    static void AddDepotFiles(string root,string relative,Dictionary<string,string> files){
        var directory=new DirectoryInfo(Path.Combine(root,relative));
        if(InstallLink(directory))throw new IOException("Steam Depot 中存在链接，请检查下载目录");
        foreach(var item in directory.EnumerateFileSystemInfos()){
            if(InstallLink(item))throw new IOException("Steam Depot 中存在链接，请检查下载目录");
            var path=Path.Combine(relative,item.Name);
            if(item is DirectoryInfo)AddDepotFiles(root,path,files);
            else files[path]=item.FullName;
        }
    }
    internal static string FindSteamDepotPair(IEnumerable<string> libraries,int target){
        foreach(var library in libraries){
            var content=Path.Combine(library,@"steamapps\content\app_730");
            var common=Path.Combine(content,"depot_2347770");
            var windows=Path.Combine(content,"depot_2347771");
            if(ReadPatchVersion(Path.Combine(common,@"game\csgo\steam.inf"))==target&&
               File.Exists(GameExe(windows))&&File.Exists(Path.Combine(windows,@"game\csgo\bin\win64\client.dll")))
                return content;
        }
        return null;
    }
    static void ImportSteamDepots(int protocol,bool automatic,int target,string expectedFolder,string commonManifest,string windowsManifest){
        ulong commonId,windowsId;
        if(!UInt64.TryParse(commonManifest,out commonId)||commonId==0||
           !UInt64.TryParse(windowsManifest,out windowsId)||windowsId==0)
            throw new InvalidDataException("请填写 SteamDB 上两个 Depot 的 Manifest ID");
        var profile=Resolve(protocol,false,automatic,target);
        if(profile.exe!=null)return;
        if(!profile.downloadRootAvailable)throw new IOException("请先指定可用的离线版下载目录");
        string dir=profile.folder;
        if(!String.Equals(dir,expectedFolder,StringComparison.OrdinalIgnoreCase))
            throw new IOException("下载目录已变化，请重新检测后确认导入");
        string content=FindSteamDepotPair(Libraries(),target);
        if(content==null)
            throw new IOException("未找到 CS2 "+profile.game+" 的 Steam Depot 文件，请确认控制台已完成两个下载命令");
        string common=Path.Combine(content,"depot_2347770"),windows=Path.Combine(content,"depot_2347771");
        CheckOfflineLocation(common);
        CheckOfflineLocation(windows);
        string fullContent=Path.GetFullPath(content).TrimEnd('\\')+"\\";
        string fullTarget=Path.GetFullPath(dir).TrimEnd('\\')+"\\";
        if(fullTarget.StartsWith(fullContent,StringComparison.OrdinalIgnoreCase)||
           fullContent.StartsWith(fullTarget,StringComparison.OrdinalIgnoreCase))
            throw new IOException("请将离线版安装在 Steam Depot 下载目录之外");
        string installId="steam-depots "+profile.game+" "+commonId+" "+windowsId;
        CheckInstallFolder(dir,installId);
        CheckValve(GameExe(windows));
        var files=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        AddDepotFiles(common,"game",files);
        AddDepotFiles(windows,"game",files);
        var remaining=files.Sum(file=>{
            var existing=new FileInfo(Path.Combine(dir,file.Key));
            var length=new FileInfo(file.Value).Length;
            return length-(existing.Exists?Math.Min(length,existing.Length):0);
        });
        if(new DriveInfo(Path.GetPathRoot(dir)).AvailableFreeSpace<remaining)
            throw new IOException("离线版安装盘空间不足，请更改下载目录后重试");
        Directory.CreateDirectory(dir);
        var marker=Path.Combine(dir,".installing");
        File.WriteAllText(marker,installId);
        int copied=0;
        foreach(var file in files){
            if(copied%100==0)Progress("正在导入 Steam Depot "+copied+" / "+files.Count);
            var destination=Path.Combine(dir,file.Key);
            Directory.CreateDirectory(Path.GetDirectoryName(destination));
            File.Copy(file.Value,destination,true);
            copied++;
        }
        var exe=GameExe(dir);
        if(GameVersion(exe)!=target)
            throw new IOException("导入的客户端版本不匹配，请核对 SteamDB 上的两个清单");
        CheckValve(exe);
        RegisterGame(target,exe);
        File.Delete(marker);
    }
    static void InstallOffline(int protocol,bool automatic,int target,string expectedFolder){
        var profile=Resolve(protocol,false,automatic,target);
        if(profile.exe!=null)return;
        if(!profile.canInstall)throw new IOException(profile.message);
        if(!profile.downloadRootAvailable)throw new IOException("请先指定可用的离线版下载目录");
        string dir=profile.folder;
        if(!String.Equals(dir,expectedFolder,StringComparison.OrdinalIgnoreCase))
            throw new IOException("下载目录已变化，请重新检测后确认下载");
        string[] depots;
        if(DepotManifests.TryGetValue(target,out depots)){
            InstallKnownDepots(protocol,automatic,profile,depots);
            return;
        }
        CheckInstallFolder(dir,profile.game);
        if(new DriveInfo(Path.GetPathRoot(dir)).AvailableFreeSpace<90L*1024*1024*1024)
            throw new IOException("离线版安装盘请预留至少 90 GB 空间");
        string tool=OfflineTool();
        string marker=Path.Combine(dir,".installing");
        CheckInstallFolder(dir,profile.game);
        Directory.CreateDirectory(dir);
        File.WriteAllText(marker,profile.game);
        RegisterGame(target,GameExe(dir));
        Progress("正在下载离线 CS2 "+profile.game+" · "+dir);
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
