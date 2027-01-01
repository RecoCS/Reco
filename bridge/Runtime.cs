using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Security;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    static readonly string Csdm=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".csdm");
    const string ProductName="RecoCS";
    const string LegacyDataName="CS Demo Studio";
    static readonly string Studio=ProductDataRoot(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
    static readonly string Games=Directory.Exists(@"D:\")?ProductDataRoot(@"D:\","Versions"):Path.Combine(Studio,"Versions");
    static string ProductDataRoot(string parent,string child=null){
        var current=Path.Combine(parent,ProductName,child??"");
        var legacy=Path.Combine(parent,LegacyDataName,child??"");
        return !Directory.Exists(current)&&Directory.Exists(legacy)?legacy:current;
    }
    static readonly int[] Branches={14088,14129,14141,14167,14181,14200,14201};
    static readonly Dictionary<int,string> Versions=new Dictionary<int,string>{
        {13992,"2.155.1"},{14030,"2.171.1"},
        {14088,"2.185.4"},{14129,"2.188.0"},{14141,"2.189.7"},{14167,"2.190.2"},{14168,"2.191.0"},
        {14181,"2.192.2"},{14200,"2.193.1"},{14201,"2.193.2"},{14202,"2.194.0"}
    };
    static readonly Dictionary<int,string[]> DepotManifests=new Dictionary<int,string[]>{
        {13992,new[]{"6535426252465670104","1582393735542174870"}},
        {14030,new[]{"570353454210110284","734640093393352243"}}
    };
    internal static string Patch(int protocol){
        if(protocol<13000||protocol>19999)throw new InvalidDataException("无法识别 Demo 网络协议");
        string s=protocol.ToString();
        return s[0]+"."+s.Substring(1,2)+"."+s[3]+"."+s[4];
    }
    internal static string Plugin(int protocol){
        foreach(int bound in new[]{14030,14088,14094,14103,14112,14152,14168,14196})
            if(protocol<=bound)return bound.ToString();
        return "latest";
    }
    static uint Varint(BinaryReader r){
        uint v=0;
        for(int n=0;n<=28;n+=7){
            byte b=r.ReadByte();
            v|=(uint)(b&127)<<n;
            if(b<128)return v;
        }
        throw new InvalidDataException("Demo 文件头无效");
    }
    // Read network_protocol from DEM_FileHeader itself, independent of file name and extension state.
    internal static int Protocol(string file){
        using(var reader=new BinaryReader(File.OpenRead(file))){
            reader.BaseStream.Position=16;
            if(Varint(reader)!=1)throw new InvalidDataException("缺少 DEM_FileHeader");
            Varint(reader);
            uint length=Varint(reader);
            if(length>65536||length>reader.BaseStream.Length-reader.BaseStream.Position)throw new InvalidDataException("Demo 文件头不完整");
            long end=reader.BaseStream.Position+length;
            while(reader.BaseStream.Position<end){
                uint tag=Varint(reader);
                if(tag==16){
                    int value=checked((int)Varint(reader));
                    if(reader.BaseStream.Position>end)break;
                    Patch(value);
                    return value;
                }
                switch(tag&7){
                    case 0:Varint(reader);break;
                    case 1:reader.BaseStream.Seek(8,SeekOrigin.Current);break;
                    case 2:reader.BaseStream.Seek(Varint(reader),SeekOrigin.Current);break;
                    case 5:reader.BaseStream.Seek(4,SeekOrigin.Current);break;
                    default:throw new InvalidDataException("不支持的 Demo 文件头");
                }
            }
        }
        throw new InvalidDataException("Demo 缺少网络协议号，已取消启动");
    }
    static string GameExe(string dir){return Path.Combine(dir,@"game\bin\win64\cs2.exe");}
    static int GameVersion(string exe){
        if(String.IsNullOrEmpty(exe)||!File.Exists(exe)||!exe.EndsWith(@"\game\bin\win64\cs2.exe",StringComparison.OrdinalIgnoreCase))return 0;
        var dir=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(exe),@"..\..\csgo"));
        if(!File.Exists(Path.Combine(dir,"gameinfo.gi"))||
           !File.Exists(Path.Combine(dir,@"bin\win64\client.dll")))return 0;
        return ReadPatchVersion(Path.Combine(dir,"steam.inf"));
    }
    static int ReadPatchVersion(string info){
        var version=Regex.Match(ReadGameFile(info)??"", @"(?im)^\s*PatchVersion\s*=\s*(1\.\d\d\.\d\.\d)\s*$");
        return version.Success?Int32.Parse(version.Groups[1].Value.Replace(".","")):0;
    }
    static IEnumerable<string> Libraries(){
        string steam=null;
        try{steam=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;}
        catch(SecurityException){}
        catch(UnauthorizedAccessException){}
        if(String.IsNullOrWhiteSpace(steam))
            steam=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam");
        steam=steam.Replace('/','\\');
        yield return steam;
        string vdf=Path.Combine(steam,@"steamapps\libraryfolders.vdf");
        foreach(Match m in Regex.Matches(ReadGameFile(vdf)??"",@"""path""\s+""([^""]+)"""))
            yield return m.Groups[1].Value.Replace(@"\\",@"\");
    }
    static string ReadGameFile(string path){
        try{return File.Exists(path)?File.ReadAllText(path):null;}
        catch(IOException){return null;}
        catch(UnauthorizedAccessException){return null;}
    }
    internal static string PublicSteamGame(string library,int protocol){
        var manifest=ReadGameFile(Path.Combine(library,@"steamapps\appmanifest_730.acf"));
        if(manifest==null||!Regex.IsMatch(manifest,@"(?i)""appid""\s+""730""")||
            !Regex.IsMatch(manifest,@"(?i)""StateFlags""\s+""4"""))return null;
        foreach(Match branch in Regex.Matches(manifest,@"(?i)""BetaKey""\s+""([^""]*)"""))
            if(branch.Groups[1].Length!=0&&!branch.Groups[1].Value.Equals("public",StringComparison.OrdinalIgnoreCase))return null;
        var folder=Regex.Match(manifest,@"(?i)""installdir""\s+""([^""]+)""").Groups[1].Value;
        if(String.IsNullOrWhiteSpace(folder)||folder=="."||folder==".."||folder.IndexOfAny(Path.GetInvalidFileNameChars())>=0)
            return null;
        var exe=GameExe(Path.Combine(library,@"steamapps\common",folder));
        return GameVersion(exe)==protocol?Path.GetFullPath(exe):null;
    }
    static string Registered(int p){return Path.Combine(Studio,"Versions",Patch(p)+".txt");}
    static void RegisterGame(int protocol,string exe){
        var saved=Registered(protocol);
        Directory.CreateDirectory(Path.GetDirectoryName(saved));
        File.WriteAllText(saved,exe);
    }
    static string SavedOfflineRoot(){
        var saved=ReadGameFile(Path.Combine(Studio,"offline-download-folder.txt"));
        return String.IsNullOrWhiteSpace(saved)?null:saved.Trim();
    }
    static IEnumerable<string> Subfolders(string path,string pattern){
        try{return Directory.Exists(path)?Directory.GetDirectories(path,pattern):new string[0];}
        catch(IOException){return new string[0];}
        catch(UnauthorizedAccessException){return new string[0];}
    }
    internal static IEnumerable<string> OfflineCandidates(string folder,int depth){
        if(String.IsNullOrEmpty(folder)||!Directory.Exists(folder))yield break;
        yield return GameExe(folder);
        if(depth==0||Directory.Exists(Path.Combine(folder,@"game\csgo")))yield break;
        foreach(string child in Subfolders(folder,"*")){
            var subfolder=new DirectoryInfo(child);
            if(!subfolder.Exists||InstallLink(subfolder))continue;
            foreach(string exe in OfflineCandidates(child,depth-1))yield return exe;
        }
    }
    static IEnumerable<string> GameCandidates(int protocol,string savedRoot){
        var toolCs2=ToolFolder("CS2");
        foreach(var exe in OfflineCandidates(toolCs2,3))yield return exe;
        if(Tools.UseCsdm){
            var playback=Value(ReadCsdmSettings(),"playback") as Row;
            var custom=Value(playback,"cs2ExecutablePath") as string;
            if(true.Equals(Value(playback,"customCs2LocationEnabled"))&&File.Exists(custom))yield return custom;
        }
        var saved=Registered(protocol);
        var registered=ReadGameFile(saved);
        if(registered!=null)yield return registered.Trim();
        if(!String.Equals(savedRoot,toolCs2,StringComparison.OrdinalIgnoreCase))
            foreach(var exe in OfflineCandidates(savedRoot,2))yield return exe;
        yield return GameExe(Path.Combine(Games,Patch(protocol)));
        foreach(var exe in OfflineCandidates(Games,1))yield return exe;
        foreach(var exe in OnPath("cs2.exe"))yield return exe;
    }
    // Keep automatic matching and downloads separate from the opt-in public Steam client.
    static bool SteamManaged(string exe,IEnumerable<string> libraries=null){
        string path=Path.GetFullPath(exe);
        foreach(var library in libraries??Libraries()){
            var common=Path.GetFullPath(Path.Combine(library,@"steamapps\common"))+"\\";
            if(path.StartsWith(common,StringComparison.OrdinalIgnoreCase))return true;
        }
        return false;
    }
    internal class Profile {
        public bool povFixed,povMod;
        public int protocol,gameProtocol;
        public string demoGame,game,exe,plugin,hlae,hlaeExe,installed,folder,message,downloadRoot;
        public string commonManifest,windowsManifest,hlaeManualFolder;
        public bool ready,estimated,alternative,canInstall,canDownloadDepots,canUseSteam,canUseOffline,steam,downloadRootAvailable;
    }
    static readonly string PovRoot=Path.Combine(Studio,"POV","hlae-9d808505d42a");
    static void DetectPov(Profile profile){
        if(!profile.ready||profile.protocol!=14202||profile.gameProtocol!=14202||profile.hlae!="2.194.0")return;
        try{
            string client=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(profile.exe),@"..\..\csgo\bin\win64\client.dll"));
            if(HashFile(client)!="edbc26e5cc465fd161cd5cd6f83c2ad2e6b549adc82b198431d2df671108c1df")return;
            if(profile.hlaeExe!=null)
                profile.povFixed=HashFile(Path.Combine(Path.GetDirectoryName(profile.hlaeExe),@"x64\AfxHookSource2.dll"))==
                    "768d7b55ca3257ac7e08e9093a867a04ad30882238d0ca705bae98e5c65d2918";
            profile.povMod=File.Exists(Path.Combine(PovRoot,@"resources\AfxHookSource2\snippets\mirv_script_voice.js"))&&
                HashFile(Path.Combine(PovRoot,"HLAE.exe"))=="da33331ed2470cb0466e72da440d1d27f677381122540218f03a84f9b1457bd0"&&
                HashFile(Path.Combine(PovRoot,@"x64\AfxHookSource2.dll"))=="b84654f847189720acbc436c6ee4d9817024875672835a4ef9fb369e05f56301";
            profile.povFixed|=profile.povMod;
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    static string FindGame(int p,HashSet<string> found,string savedRoot,string[] libraries){
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(string exe in GameCandidates(p,savedRoot)){
            if(String.IsNullOrWhiteSpace(exe)||!seen.Add(exe)||!File.Exists(exe)||SteamManaged(exe,libraries))continue;
            var root=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(exe),@"..\..\.."));
            if(File.Exists(Path.Combine(root,".installing")))continue;
            int id=GameVersion(exe);
            if(id==p)return Path.GetFullPath(exe);
            if(id!=0)found.Add(Patch(id));
        }
        return null;
    }
    // Demo compatibility candidates follow replay changes. The plugin depends on
    // the selected client binary, including when that binary is in another plugin range.
    internal static int Candidate(int protocol){
        if(protocol>=13948&&protocol<14030)return 14030;
        if(protocol>=14031&&protocol<14088)return 14088;
        if(protocol>=14089&&protocol<14129)return 14129;
        if(protocol>=14130&&protocol<14141)return 14141;
        if(protocol>=14153&&protocol<14167)return 14167;
        if(protocol>=14169&&protocol<14181)return 14181;
        return protocol;
    }
    internal static int ChooseGame(int protocol,bool automatic,Func<int,string> find,out string exe){
        Patch(protocol);
        exe=find(protocol);
        if(exe!=null||!automatic)return protocol;
        int candidate=Candidate(protocol);
        if(candidate==protocol)return protocol;
        exe=find(candidate);
        if(exe!=null)return candidate;
        return Array.IndexOf(Branches,protocol)>=0||DepotManifests.ContainsKey(protocol)?protocol:candidate;
    }
    static string HlaePin(int target){
        string pin;
        Versions.TryGetValue(target,out pin);
        // The next HLAE release adjusted the hook to CS2 1.41.6.8.
        // Label older builds in that window as estimates, never change CS2.
        return target>=14153&&target<14167?"2.190.2":pin;
    }
    static bool ManualHlae(int protocol){
        return protocol==14030;
    }
    static string HlaeDirectory(string pin){
        var external=ExternalHlae().FirstOrDefault(dir=>pin==null||
            String.Equals(Convert.ToString(HlaeUpdater.Installed(dir)),pin,StringComparison.Ordinal));
        if(external!=null)return external;
        string hlaeDir=Path.Combine(Csdm,"hlae");
        var managed=Path.Combine(Csdm,"studio-hlae","latest");
        if(pin!=null){
            Version version=new Version(pin);
            var historical=Path.Combine(Csdm,"studio-hlae","versions",pin);
            return new[]{hlaeDir,managed,historical}.FirstOrDefault(dir=>
                HlaeUpdater.Installed(dir)==version&&HlaeUpdater.Complete(dir))??historical;
        }else{
            var managedVersion=HlaeUpdater.Installed(managed);
            var defaultVersion=HlaeUpdater.Installed(hlaeDir);
            if(managedVersion!=null&&HlaeUpdater.Complete(managed)&&
                (defaultVersion==null||!HlaeUpdater.Complete(hlaeDir)||managedVersion>defaultVersion))
                hlaeDir=managed;
        }
        return hlaeDir;
    }
    internal static Profile Resolve(int protocol,bool automatic=true,int expected=0,bool steam=false){
        Patch(protocol);
        var libraries=Libraries().Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        var savedRoot=SavedOfflineRoot();
        bool toolRootAvailable=Directory.Exists(Tools.Root)||Directory.Exists(ToolFolder("CS2"));
        var downloadRoot=toolRootAvailable?ToolFolder("CS2"):savedRoot;
        bool rootAvailable=toolRootAvailable||Directory.Exists(savedRoot);
        var found=new HashSet<string>();
        string exe=steam?libraries.Select(library=>PublicSteamGame(library,protocol)).FirstOrDefault(path=>path!=null):null;
        int target=steam?protocol:ChooseGame(protocol,automatic,p=>FindGame(p,found,savedRoot,libraries),out exe);
        var result=BuildProfile(protocol,target,exe,steam,downloadRoot,rootAvailable);
        int candidate=Candidate(protocol);
        if(!steam&&automatic&&!result.ready&&exe!=null&&target==protocol&&candidate!=protocol){
            string alternative=FindGame(candidate,found,savedRoot,libraries);
            if(alternative!=null){
                var fallback=BuildProfile(protocol,candidate,alternative,false,downloadRoot,rootAvailable);
                if(fallback.ready)result=fallback;
            }
        }
        if(expected!=0&&result.gameProtocol!=expected)
            throw new IOException("可用的 CS2 版本已变化，请重新检测并确认");
        result.installed=String.Join("、",found);
        DetectPov(result);
        return result;
    }
    static Profile BuildProfile(int protocol,int target,string exe,bool steam,string downloadRoot,bool rootAvailable){
        string demoGame=Patch(protocol);
        string game=Patch(target),plugin=Plugin(target),pin=HlaePin(target);
        // GitHub does not publish an asset digest for these 2024 releases.
        bool manualHlae=ManualHlae(target);
        bool pluginAvailable=PlaybackPlugin(plugin)!=null;
        var hlaeDir=HlaeDirectory(pin);
        var local=HlaeUpdater.Installed(hlaeDir);
        bool available=local!=null&&HlaeUpdater.Complete(hlaeDir)&&(pin==null||local.ToString()==pin);
        string[] depots;
        DepotManifests.TryGetValue(target,out depots);
        var result=new Profile{protocol=protocol,gameProtocol=target,demoGame=demoGame,alternative=target!=protocol,
            game=game,exe=exe,plugin=plugin,steam=steam,downloadRoot=downloadRoot,downloadRootAvailable=rootAvailable,
            canInstall=!steam&&exe==null&&(Array.IndexOf(Branches,target)>=0||depots!=null),
            canDownloadDepots=!steam&&exe==null&&depots!=null,
            folder=Path.Combine(downloadRoot??Games,game),
            hlae=pin??Convert.ToString(local),estimated=manualHlae||(target>=14153&&target<=14167)||target==14181||pin==null,
            hlaeManualFolder=pin!=null&&!available?(ToolFolder("HLAE")==null?hlaeDir:Path.Combine(ToolFolder("HLAE"),pin)):null,
            commonManifest=depots==null?null:depots[0],windowsManifest=depots==null?null:depots[1],
            hlaeExe=available?Path.Combine(hlaeDir,"HLAE.exe"):null};
        string pluginMessage="缺少回放插件。请将对应 DLL 放入工具总目录的 CS2\\Plugins，或使用 CS:DM 提供的插件。";
        if(exe==null){
            result.message=steam?"Steam 正式版与当前 Demo 不同版或仍在更新，请重新检测":
                "未找到离线 CS2 "+game+(result.canDownloadDepots?"，可自动下载并安装历史版":result.canInstall?"，可下载离线版":
                    "。可查 SteamDB 历史清单，或选择已有离线版");
            if(!pluginAvailable)result.message+="。"+pluginMessage;
        }
        else if(!pluginAvailable)result.message=pluginMessage;
        else if(DemoAnalyzer()==null)result.message="录制需要 csda.exe 读取观战位置。请将它放入工具总目录的 CSDA，或启用 CS:DM。";
        else if(RecordingFfmpeg()==null)result.message="未找到 FFmpeg，请在录制设置中指定工具总目录。";
        else if(!available)result.message="未找到适配的 HLAE"+(pin==null?"":" "+pin)+"，请在录制设置中指定工具总目录。";
        else {
            result.ready=true;
            result.message=(steam?"使用 Steam 正式版 CS2 ":result.alternative?"候选 CS2 ":"已匹配离线 CS2 ")+game+
                (result.alternative?" · 需试播":" · 同版");
        }
        return result;
    }
    static bool SelectGame(int protocol,bool automatic,string[] args){
        using(var picker=new OpenFileDialog()){
            int candidate=automatic?Candidate(protocol):protocol;
            picker.Title="选择 CS2 "+Patch(protocol)+(candidate==protocol?"":" 或 "+Patch(candidate))+" 的游戏程序";
            picker.Filter="CS2 (cs2.exe)|cs2.exe";
            picker.RestoreDirectory=true;
            var owner=GetOwner(args);
            if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))!=DialogResult.OK)return false;
            if(SteamManaged(picker.FileName))throw new IOException("请选择 Steam 游戏库之外的独立客户端");
            var actual=GameVersion(picker.FileName);
            if(actual==0)throw new IOException("缺少 cs2.exe、steam.inf 或客户端组件，请选择完整的 CS2 安装");
            if(actual!=protocol&&actual!=candidate)throw new IOException("选中的是 "+Patch(actual)+"，当前 Demo 需要 "+Patch(protocol));
            CheckValve(picker.FileName);
            RegisterGame(actual,picker.FileName);
            return true;
        }
    }
}
