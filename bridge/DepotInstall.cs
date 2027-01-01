using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;

partial class Host {
    // SteamRE 3.4.0, Windows x64. ZIP digest from microsoft/winget-pkgs.
    const string DepotToolUrl="https://github.com/SteamRE/DepotDownloader/releases/download/DepotDownloader_3.4.0/DepotDownloader-windows-x64.zip";
    const string DepotZipHash="41c9e9f0df54b3ad02e67a11726756e5c73283bd7c2e1b04acfa5ae4c2ed3767";
    const string DepotExeHash="6281279efce8f1e20db9532a58e42382f81afb9e3827a8b965ffcb43fbe4531f";

    static string DepotTool(){
        var dir=Path.Combine(Studio,"Tools","DepotDownloader-3.4.0");
        CheckOfflineLocation(dir);
        Directory.CreateDirectory(dir);
        string exe=Path.Combine(dir,"DepotDownloader.exe");
        if(File.Exists(exe)){
            if(InstallLink(new FileInfo(exe))||HashFile(exe)!=DepotExeHash)
                throw new InvalidDataException("DepotDownloader 校验失败，请检查 "+exe);
            return exe;
        }
        Progress("准备 DepotDownloader 3.4.0 · 校验下载包和程序");
        string tmp=Path.Combine(dir,Guid.NewGuid().ToString("N"));
        try {
            ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
            using(var client=new WebClient())client.DownloadFile(DepotToolUrl,tmp+".zip");
            if(HashFile(tmp+".zip")!=DepotZipHash)throw new InvalidDataException("DepotDownloader ZIP 校验失败");
            using(var zip=ZipFile.OpenRead(tmp+".zip")){
                var entry=zip.GetEntry("DepotDownloader.exe");
                if(entry==null||entry.Length>128L*1024*1024)throw new InvalidDataException("DepotDownloader 安装包异常");
                entry.ExtractToFile(tmp+".exe");
            }
            if(HashFile(tmp+".exe")!=DepotExeHash)throw new InvalidDataException("DepotDownloader 程序校验失败");
            File.Move(tmp+".exe",exe);
        }finally{ File.Delete(tmp+".zip");File.Delete(tmp+".exe"); }
        return exe;
    }
    internal static string DepotArgs(int target,string dir){
        string[] ids;
        if(!DepotManifests.TryGetValue(target,out ids))throw new InvalidDataException("未收录此版本的 Depot 清单");
        // One Steam mobile authorization for both manifests. No credentials in
        // the extension, arguments, local preferences or installer log.
        return "-app 730 -depot 2347770 2347771 -manifest "+ids[0]+" "+ids[1]+
            " -dir "+DirectCapture.Arg(dir)+" -validate -qr";
    }
    internal static bool SteamCacheComplete(string content,string log,string[] ids){
        if(!Directory.Exists(content)||!File.Exists(log))return false;
        var matches=new bool[2];
        try{
            using(var file=new FileStream(log,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
            using(var reader=new StreamReader(file)){
                string line;
                while((line=reader.ReadLine())!=null){
                    if(line.IndexOf("depot",StringComparison.OrdinalIgnoreCase)<0)continue;
                    for(int i=0;i<2;i++){
                        var depot="234777"+i;
                        if(line.Contains("Downloading depot "+depot+" "))matches[i]=false;
                        var marker="Depot download complete : \""+Path.Combine(content,"depot_"+depot)+"\" (manifest ";
                        int n=line.IndexOf(marker,StringComparison.OrdinalIgnoreCase);
                        if(n>=0)matches[i]=line.Substring(n+marker.Length).Trim()==ids[i]+")";
                    }
                }
            }
            return matches[0]&&matches[1]&&!File.Exists(Path.Combine(content,"state_730_2347770.patch"))&&
                !File.Exists(Path.Combine(content,"state_730_2347771.patch"));
        }catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
    static void InstallKnownDepots(int protocol,bool automatic,Profile profile,string[] ids){
        int target=profile.gameProtocol;
        string folder=profile.folder;
        var marker=Path.Combine(folder,".installing");
        string id="depot-downloader "+profile.game+" "+ids[0]+" "+ids[1];
        string content=FindSteamDepotPair(Libraries(),target);
        if(content!=null&&(!File.Exists(marker)||File.ReadAllText(marker)!=id)){
            foreach(string library in Libraries()){
                if(!SteamCacheComplete(content,Path.Combine(library,@"logs\console_log.txt"),ids))continue;
                Progress("Steam 已完成两个对应清单，正在复用本地文件");
                ImportSteamDepots(protocol,automatic,target,folder,ids[0],ids[1]);
                return;
            }
        }
        CheckInstallFolder(folder,id);
        if(new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace<40L*1024*1024*1024&&!File.Exists(marker))
            throw new IOException("离线版安装盘请预留至少 40 GB 空间");
        string tool=DepotTool();
        CheckInstallFolder(folder,id);
        Directory.CreateDirectory(folder);
        File.WriteAllText(marker,id);
        Progress("请用 Steam 手机应用扫描下载窗口的二维码，下载完成后将自动校验并注册 CS2 "+profile.game);
        // A separate visible console renders the QR code and transfer progress.
        // Do not attach the downloader to Chrome's native-messaging pipe.
        var start=new ProcessStartInfo(tool,DepotArgs(target,folder)){
            WorkingDirectory=Path.GetDirectoryName(tool),UseShellExecute=true,WindowStyle=ProcessWindowStyle.Normal
        };
        using(var p=Process.Start(start)){
            if(p==null)throw new IOException("未能启动 DepotDownloader");
            while(!p.WaitForExit(30000))Progress("正在等待 Steam 授权或下载 · 进度见下载窗口 · "+profile.game);
            if(p.ExitCode!=0)throw new IOException("Steam 未完成历史版下载，退出码 "+p.ExitCode+"。请重试以续传，或使用手动导入。");
        }
        CheckInstallFolder(folder,id);
        string exe=GameExe(folder);
        if(GameVersion(exe)!=target)throw new IOException("下载文件不完整或 CS2 版本不匹配，请重新校验");
        CheckValve(exe);
        RegisterGame(target,exe);
        File.Delete(marker);
    }
}
