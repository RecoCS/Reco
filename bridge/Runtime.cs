using System;
using System.IO;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    static readonly string Csdm=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".csdm");
    static readonly string Studio=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CS Demo Studio");
    static readonly string Games=Path.Combine(Directory.Exists(@"D:\")?@"D:\CS Demo Studio":Studio,"Versions");
    static readonly int[] Branches={14088,14129,14141,14167,14181,14200,14201};
    static readonly Dictionary<int,string> Versions=new Dictionary<int,string>{
        {14088,"2.185.4"},{14129,"2.188.0"},{14141,"2.189.7"},{14167,"2.190.2"},
        {14181,"2.192.1"},{14200,"2.193.1"},{14201,"2.193.2"},{14202,"2.194.0"}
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
        var info=Path.Combine(dir,"steam.inf");
        if(!File.Exists(info)||!File.Exists(Path.Combine(dir,"gameinfo.gi"))||
           !File.Exists(Path.Combine(dir,@"bin\win64\client.dll")))return 0;
        var version=Regex.Match(File.ReadAllText(info),@"(?im)^\s*PatchVersion\s*=\s*(1\.\d\d\.\d\.\d)\s*$");
        return version.Success?Int32.Parse(version.Groups[1].Value.Replace(".","")):0;
    }
    static IEnumerable<string> Libraries(){
        var steam=(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string)
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"Steam");
        yield return steam.Replace('/','\\');
        string vdf=Path.Combine(steam,@"steamapps\libraryfolders.vdf");
        if(File.Exists(vdf))foreach(Match m in Regex.Matches(File.ReadAllText(vdf),@"""path""\s+""([^""]+)"""))
            yield return m.Groups[1].Value.Replace(@"\\",@"\");
    }
    static string Registered(int p){return Path.Combine(Studio,"Versions",Patch(p)+".txt");}
    static IEnumerable<string> Subfolders(string path,string pattern){
        try{return Directory.Exists(path)?Directory.GetDirectories(path,pattern):new string[0];}
        catch(IOException){return new string[0];}
        catch(UnauthorizedAccessException){return new string[0];}
    }
    static IEnumerable<string> GameCandidates(int protocol){
        var saved=Registered(protocol);
        if(File.Exists(saved))yield return File.ReadAllText(saved).Trim();
        yield return GameExe(Path.Combine(Games,Patch(protocol)));
        foreach(var folder in Subfolders(Games,"*"))yield return GameExe(folder);
    }
    // Never target the Steam-managed copy, even through a saved path.
    static bool SteamManaged(string exe){
        string path=Path.GetFullPath(exe);
        foreach(var library in Libraries()){
            var common=Path.GetFullPath(Path.Combine(library,@"steamapps\common"))+"\\";
            if(path.StartsWith(common,StringComparison.OrdinalIgnoreCase))return true;
        }
        return false;
    }
    internal class Profile {
        public int protocol,gameProtocol;
        public string demoGame,game,exe,plugin,hlae,hlaeExe,installed,folder,message;
        public bool ready,estimated,alternative,canInstall;
    }
    static string FindGame(int p,HashSet<string> found){
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(string exe in GameCandidates(p)){
            if(String.IsNullOrWhiteSpace(exe)||!seen.Add(exe)||!File.Exists(exe)||SteamManaged(exe))continue;
            var root=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(exe),@"..\..\.."));
            if(File.Exists(Path.Combine(root,".installing")))continue;
            int id=GameVersion(exe);
            if(id==p)return Path.GetFullPath(exe);
            if(id!=0)found.Add(Patch(id));
        }
        return null;
    }
    // Candidate snapshots only. Sharing a CS:DM plugin is not sufficient proof
    // of playback compatibility. Never roll across a known breaking update.
    internal static int Candidate(int protocol){
        if(protocol>=14031&&protocol<14088)return 14088;
        if(protocol>=14113&&protocol<14129)return 14129;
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
        if(candidate==protocol||Plugin(candidate)!=Plugin(protocol))return protocol;
        exe=find(candidate);
        if(exe!=null)return candidate;
        return Array.IndexOf(Branches,protocol)>=0?protocol:candidate;
    }
    internal static Profile Resolve(int protocol,bool prepare,bool automatic=true,int expected=0){
        var found=new HashSet<string>();
        string exe;
        int target=ChooseGame(protocol,automatic,p=>FindGame(p,found),out exe);
        if(expected!=0&&target!=expected)
            throw new IOException("可用的 CS2 版本已变化，请重新检测并确认");
        string game=Patch(target);
        string plugin=Plugin(target);
        var dll=Path.Combine(Path.GetDirectoryName(ManagerPath()),@"resources\static\cs2",
            plugin=="latest"?"server.dll":"server_"+plugin+".dll");
        string pin;
        Versions.TryGetValue(target,out pin);
        // The next HLAE release adjusted the hook to CS2 1.41.6.8.
        // Label older builds in that window as estimates, never change CS2.
        if(target>=14153 && target<14167)pin="2.190.2";
        string hlaeDir=Path.Combine(Csdm,"hlae");
        if(pin!=null){
            Version version=new Version(pin);
            if(HlaeUpdater.Installed(hlaeDir)!=version||!HlaeUpdater.Complete(hlaeDir)){
                hlaeDir=Path.Combine(Csdm,"studio-hlae","versions",pin);
                if(prepare&&exe!=null)hlaeDir=new HlaeUpdater(Csdm,Send).Historical(version);
            }
        }
        var local=HlaeUpdater.Installed(hlaeDir);
        bool available=local!=null&&HlaeUpdater.Complete(hlaeDir)&&(pin==null||local.ToString()==pin);
        var result=new Profile{protocol=protocol,gameProtocol=target,demoGame=Patch(protocol),alternative=target!=protocol,
            game=game,exe=exe,plugin=plugin,
            canInstall=exe==null&&File.Exists(dll)&&Array.IndexOf(Branches,target)>=0,
            installed=String.Join("、",found),folder=Path.Combine(Games,game),
            hlae=pin??Convert.ToString(local),estimated=(target>=14153&&target<=14167)||target==14181||pin==null,
            hlaeExe=available?Path.Combine(hlaeDir,"HLAE.exe"):null};
        if(!File.Exists(dll)){
            result.message="CS:DM 缺少 "+Path.GetFileName(dll)+"，请更新 CS Demo Manager";
        }
        else if(exe==null)result.message="未找到离线 CS2 "+game+"，请选择独立游戏目录中的 cs2.exe";
        else if(!available&&pin==null)result.message="请先完成 HLAE 更新";
        else {
            result.ready=true;
            result.message=(result.alternative?"候选 CS2 ": "已匹配离线 CS2 ")+game+
                (result.alternative?" · 需试播":" · 同版")+(available?"":"，首次录制将下载并校验 HLAE "+pin);
        }
        return result;
    }
    static void SelectGame(int protocol,bool automatic,string[] args){
        using(var picker=new OpenFileDialog()){
            int candidate=automatic?Candidate(protocol):protocol;
            picker.Title="选择 CS2 "+Patch(protocol)+(candidate==protocol?"":" 或 "+Patch(candidate))+" 的游戏程序";
            picker.Filter="CS2 (cs2.exe)|cs2.exe";
            picker.RestoreDirectory=true;
            var owner=GetOwner(args);
            if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))!=DialogResult.OK)return;
            if(SteamManaged(picker.FileName))throw new IOException("请选择 Steam 游戏库之外的独立客户端");
            var actual=GameVersion(picker.FileName);
            if(actual==0)throw new IOException("缺少 cs2.exe、steam.inf 或客户端组件，请选择完整的 CS2 安装");
            if(actual!=protocol&&actual!=candidate)throw new IOException("选中的是 "+Patch(actual)+"，当前 Demo 需要 "+Patch(protocol));
            CheckValve(picker.FileName);
            var saved=Registered(actual);
            Directory.CreateDirectory(Path.GetDirectoryName(saved));
            File.WriteAllText(saved,picker.FileName);
        }
    }
}
