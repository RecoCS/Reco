using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Linq;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading;

partial class Host {
    const string S2Repo="jhohen217/S2DVR-DemoTools";
    const string S2Asset="S2DVR-DemoTools-windows-x64.zip";
    const string S2Exe="s2dvr-upgrade.exe";
    const string S2Base="1.11.0";
    const int S2MinSourceProtocol=13948, S2MaxSourceProtocol=14141;
    const string S2BaseHash="bb33f2a0a7dc8271514dff64c5ebe9be48ddcc903fa6b8a4bba0ba43959d56de";
    const string S2ZipHash="b90cadb3bbbbb47738f4ac4a8eafec72b209353515e1a1086131fec3ab95d61f";
    static string DefaultS2Root { get { return Path.Combine(Studio,"Tools","S2DVR-versions"); } }
    static string S2Root { get { return ToolFolder("S2DVR")??DefaultS2Root; } }
    static string ConvertedRoot { get { return Path.Combine(Studio,"Demos","Converted"); } }

    static Version StableRelease(string repo){
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
        string prefix="https://github.com/"+repo+"/releases/";
        using(var response=HlaeRelease.Request(prefix+"latest",false)){
            var match=Regex.Match(response.ResponseUri.AbsoluteUri,"^"+Regex.Escape(prefix)+@"tag/v(\d{1,5}\.\d{1,5}\.\d{1,5})$");
            if(!match.Success)throw new InvalidDataException("未识别正式版发行标签");
            return new Version(match.Groups[1].Value);
        }
    }
    internal static string S2Digest(string html,Version version){
        string href="href=\"/"+S2Repo+"/releases/download/v"+version+"/"+S2Asset+"\"";
        int start=html.IndexOf(href,StringComparison.Ordinal);
        int end=start<0?-1:html.IndexOf("</li>",start,StringComparison.Ordinal);
        if(end<0)throw new InvalidDataException("未找到 S2DVR Windows x64 发行包");
        var digest=Regex.Match(html.Substring(start,end-start),@"sha256:([a-fA-F0-9]{64})\b");
        if(!digest.Success)throw new InvalidDataException("S2DVR 发行包缺少 SHA-256");
        return digest.Groups[1].Value.ToLowerInvariant();
    }

    // Version directories are immutable. A conversion already in flight keeps
    // its original executable, even when a newer version becomes available.
    static string InstalledS2(out Version version){
        var baseline=new Version(S2Base);
        foreach(var root in new[]{S2Root,DefaultS2Root}.Distinct(StringComparer.OrdinalIgnoreCase)){
            foreach(string dir in Subfolders(root,"*").Select(Path.GetFileName)
                .Where(x=>Regex.IsMatch(x,@"^\d{1,5}\.\d{1,5}\.\d{1,5}$"))
                .OrderByDescending(x=>new Version(x))){
                var candidate=new Version(dir);
                if(candidate<baseline)continue;
                var exe=Path.Combine(root,dir,S2Exe);
                string expected=candidate==baseline?S2BaseHash:ReadGameFile(exe+".sha256");
                if(File.Exists(exe)&&expected!=null&&HashFile(exe)==expected){
                    version=candidate;
                    return exe;
                }
            }
            var portable=Path.Combine(root,S2Exe);
            if(File.Exists(portable)&&HashFile(portable)==S2BaseHash){version=baseline;return portable;}
        }
        var legacy=Path.Combine(Studio,"Tools","S2DVR",S2Exe);
        if(File.Exists(legacy)&&HashFile(legacy)==S2BaseHash){version=baseline;return legacy;}
        version=null;
        return null;
    }
    static string EnsureS2(Version requested,out Version version){
        string existing=InstalledS2(out version);
        if(existing!=null&&(requested==null||version>=requested))return existing;
        using(var gate=new Mutex(false,@"Local\RecoS2DVRInstall")){
            try{if(!gate.WaitOne(90000))throw new IOException("S2DVR 更新仍在进行");}
            catch(AbandonedMutexException){}
            try{
                existing=InstalledS2(out version);
                if(existing!=null&&(requested==null||version>=requested))return existing;
                var next=requested??new Version(S2Base);
                if(next<new Version(S2Base))throw new IOException("拒绝降级 S2DVR");
                string prefix="https://github.com/"+S2Repo+"/releases/";
                ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
                string digest=next.ToString()==S2Base?S2ZipHash:
                    S2Digest(HlaeRelease.ReadText(prefix+"expanded_assets/v"+next),next);
                CheckOfflineLocation(S2Root);
                Directory.CreateDirectory(S2Root);
                var temp=Path.Combine(S2Root,"tmp-"+Guid.NewGuid().ToString("N"));
                var dest=Path.Combine(S2Root,next.ToString());
                try{
                    using(var file=new FileStream(temp+".zip",FileMode.CreateNew,FileAccess.Write))
                        HlaeRelease.Fetch(prefix+"download/v"+next+"/"+S2Asset,file,true);
                    if(HashFile(temp+".zip")!=digest)throw new InvalidDataException("S2DVR 压缩包校验失败");
                    using(var zip=ZipFile.OpenRead(temp+".zip")){
                        long remaining=512L*1024*1024;
                        foreach(var item in zip.Entries){
                            if(item.FullName.Contains(":")||Path.IsPathRooted(item.FullName)||
                               !Path.GetFullPath(Path.Combine(temp,item.FullName)).StartsWith(temp+"\\",StringComparison.OrdinalIgnoreCase)||
                               (remaining-=item.Length)<0)throw new InvalidDataException("S2DVR 压缩包内容异常");
                        }
                        zip.ExtractToDirectory(temp);
                    }
                    var exe=Path.Combine(temp,S2Exe);
                    string hash=HashFile(exe);
                    if(next.ToString()==S2Base&&hash!=S2BaseHash)throw new InvalidDataException("S2DVR 程序校验失败");
                    RoundCapture.RunTool(exe,temp,"--version");
                    File.WriteAllText(exe+".sha256",hash);
                    if(Directory.Exists(dest))Directory.Move(dest,dest+".invalid-"+Guid.NewGuid().ToString("N"));
                    Directory.Move(temp,dest);
                    version=next;
                    return Path.Combine(dest,S2Exe);
                }finally{
                    File.Delete(temp+".zip");
                    if(Directory.Exists(temp))Directory.Delete(temp,true);
                }
            }finally{gate.ReleaseMutex();}
        }
    }
    static object CheckDemoTools(){
        string s2,manager;
        bool failed=false;
        Version local=null;
        try{
            var latest=StableRelease(S2Repo);
            EnsureS2(latest,out local);
            s2="S2DVR "+local;
        }catch(Exception e){
            failed=true;
            try{InstalledS2(out local);}catch(IOException){}
            s2="S2DVR "+(local==null?"未就绪":local.ToString())+" · 更新失败 "+e.Message;
        }
        try{
            if(!Tools.UseCsdm)
                return new {state=failed?"warning":"ok",s2=s2,manager="CS:DM 已停用"};
            var file=FindManager();
            var latest=StableRelease("akiver/cs-demo-manager");
            if(file==null)manager="CS:DM 未安装";
            else{
                var info=FileVersionInfo.GetVersionInfo(file);
                var installed=new Version(info.FileMajorPart,info.FileMinorPart,info.FileBuildPart);
                manager="CS:DM "+installed+(latest>installed?" · 可更新到 "+latest:"");
            }
        }catch(Exception e){failed=true;manager="CS:DM 检查失败 "+e.Message;}
        return new {state=failed?"warning":"ok",s2=s2,manager=manager};
    }

    internal static bool AutoUpgrade(int protocol){return protocol>=S2MinSourceProtocol&&protocol<=S2MaxSourceProtocol;}
    static bool VerifiedConversion(string path){
        if(String.IsNullOrEmpty(path)||!Path.IsPathRooted(path))return false;
        var full=Path.GetFullPath(path);
        if(!full.StartsWith(ConvertedRoot+"\\",StringComparison.OrdinalIgnoreCase)&&
           (!String.Equals(Path.GetFileName(Path.GetDirectoryName(full)),"Transferred",StringComparison.OrdinalIgnoreCase)||
            !full.EndsWith("-S2DVR-current.dem",StringComparison.OrdinalIgnoreCase)))return false;
        if(!File.Exists(full))return false;
        var check=ReadGameFile(full+".sha256");
        return check!=null&&check.Split('\n')[0].TrimEnd('\r')==HashFile(full)&&Protocol(full)==14155;
    }
    internal static string CopyName(string name){
        if(String.IsNullOrWhiteSpace(name)||name.IndexOfAny(Path.GetInvalidFileNameChars())>=0||
           !name.EndsWith(".dem",StringComparison.OrdinalIgnoreCase))return "match";
        string stem=Path.GetFileNameWithoutExtension(name).Trim().TrimEnd('.');
        if(stem.Length>100)stem=stem.Substring(0,Char.IsHighSurrogate(stem[99])?99:100);
        if(stem.Length==0||Regex.IsMatch(stem,@"(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)"))return "match";
        return stem;
    }
    static string UpgradeDemo(string source,string name,Action<object> report,out string notice){
        int protocol=Protocol(source);
        notice=null;
        if(!AutoUpgrade(protocol)){
            if(protocol<S2MinSourceProtocol)
                notice="S2DVR 不支持低于 1.39.4.8 的录像，已保留原版匹配";
            return source;
        }
        report(new {state="converting",message="正在检查 S2DVR · 原始版本 "+Patch(protocol)});
        Version version;
        string exe=EnsureS2(null,out version);
        string digest=HashFile(source);
        string folder=Path.Combine(Path.GetDirectoryName(source),"Transferred");
        string stem=CopyName(name);
        string path=null;
        string label="S2DVR "+version+" · "+Patch(protocol)+" → 1.41.5.5 · 当前地图";
        Directory.CreateDirectory(folder);
        string folderKey;
        using(var sha=System.Security.Cryptography.SHA256.Create())
            folderKey=BitConverter.ToString(sha.ComputeHash(System.Text.Encoding.UTF8.GetBytes(folder.ToUpperInvariant()))).Replace("-","");
        using(var gate=new Mutex(false,@"Local\RecoDemoUpgrade-"+folderKey)){
            try{if(!gate.WaitOne(120000))throw new IOException("另一窗口正在转换同一份录像");}
            catch(AbandonedMutexException){}
            try{
                for(int i=1;i<=100;i++){
                    path=Path.Combine(folder,stem+(i==1?"":"-"+i)+"-S2DVR-current.dem");
                    if(!File.Exists(path)&&!File.Exists(path+".sha256"))break;
                    var signature=ReadGameFile(path+".sha256");
                    if(signature!=null&&signature.EndsWith("\n"+digest+" "+version,StringComparison.Ordinal)&&VerifiedConversion(path)){
                        notice=label+" · 复用副本";
                        return path;
                    }
                    if(i==100)throw new IOException("转换目录下同名文件过多");
                }
                report(new {state="converting",message="正在转换并校验 · "+label});
                var temp=Path.Combine(folder,Guid.NewGuid().ToString("N")+".dem");
                try{
                    RoundCapture.RunTool(exe,Path.GetDirectoryName(exe),
                        DirectCapture.Arg(source)+" -o "+DirectCapture.Arg(temp)+" --verify --no-map-compat");
                    if(Protocol(ValidDemo(temp))!=14155)throw new InvalidDataException("转换后的协议不是 1.41.5.5");
                    if(HashFile(source)!=digest)throw new IOException("原始 Demo 在转换期间已变化");
                    string hash=HashFile(temp);
                    File.Move(temp,path);
                    try{File.WriteAllText(path+".sha256",hash+"\n"+digest+" "+version);}
                    catch{File.Delete(path);throw;}
                    notice=label;
                    return path;
                }finally{File.Delete(temp);}
            }finally{gate.ReleaseMutex();}
        }
    }

    // Scope the cross-version exception to our verified current-map conversions
    // and the client/HLAE combination tested with that output.
    static Profile ConvertedClient(){
        var live=Resolve(14202,true,14202,true);
        if(!live.ready||!live.povFixed)return null;
        live.protocol=14155;
        live.demoGame=Patch(14155);
        live.alternative=true;
        live.message="S2DVR 转换副本 · 使用 Steam 版 CS2 "+live.game+" · 已验证 Overpass 样本";
        return live;
    }
    internal static Profile PreferredImportClient(Profile offline,Profile live,bool? steam){
        offline.canUseSteam=live.ready;
        live.canUseOffline=offline.ready;
        if(steam==true&&live.ready)return live;
        if(steam==null&&!offline.ready&&(live.ready||offline.exe==null&&live.exe!=null))return live;
        return offline;
    }
    internal static Profile ResolveImport(int protocol,bool automatic,bool? steam,string convertedPath){
        var offline=Resolve(protocol,automatic);
        var live=automatic&&protocol==14155&&VerifiedConversion(convertedPath)?ConvertedClient():null;
        return PreferredImportClient(offline,live??Resolve(protocol,automatic,steam:true),steam);
    }
}
