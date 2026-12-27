using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

partial class Host {
    public sealed class ToolPreferences {
        public string Root {get;set;}
        public bool UseCsdm {get;set;}
        public bool AutoAnalyze {get;set;}
        public Dictionary<string,string> Directories {get;set;}
        public ToolPreferences(){Root="";UseCsdm=true;AutoAnalyze=true;Directories=new Dictionary<string,string>();}
    }

    static ToolPreferences toolPreferences;
    static string ToolConfig {get{return Path.Combine(Studio,"tool-locations.json");}}
    static ToolPreferences Tools {
        get {
            if(toolPreferences==null){
                var saved=ReadGameFile(ToolConfig);
                toolPreferences=saved==null?new ToolPreferences():json.Deserialize<ToolPreferences>(saved)??new ToolPreferences();
            }
            return toolPreferences;
        }
    }

    static string ToolFolder(string name){
        string folder;
        if(Tools.Directories!=null&&Tools.Directories.TryGetValue(name,out folder)&&!String.IsNullOrEmpty(folder))
            return folder;
        return String.IsNullOrEmpty(Tools.Root)?null:Path.Combine(Tools.Root,name);
    }

    static IEnumerable<string> ToolFiles(string folder,string name,int depth){
        if(!Directory.Exists(folder))yield break;
        var candidate=Path.Combine(folder,name);
        if(File.Exists(candidate))yield return candidate;
        if(depth==0)yield break;
        foreach(var child in Subfolders(folder,"*").OrderBy(path=>path,StringComparer.OrdinalIgnoreCase)){
            if(InstallLink(new DirectoryInfo(child)))continue;
            foreach(var file in ToolFiles(child,name,depth-1))yield return file;
        }
    }

    static IEnumerable<string> OnPath(string name){
        foreach(var entry in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
            var folder=entry.Trim().Trim('"');
            if(!Path.IsPathRooted(folder))continue;
            var path=Path.Combine(folder,name);
            if(File.Exists(path))yield return path;
        }
    }

    static IEnumerable<string> ExternalHlae(){
        var paths=ToolFiles(ToolFolder("HLAE"),"hlae.exe",3);
        if(Tools.UseCsdm){
            var video=Value(ReadCsdmSettings(),"video") as Dictionary<string,object>;
            var config=Value(video,"hlae") as Dictionary<string,object>;
            var custom=Value(config,"customExecutableLocation") as string;
            if(true.Equals(Value(config,"customLocationEnabled"))&&File.Exists(custom))
                paths=paths.Concat(new[]{custom});
        }
        foreach(var parent in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)}){
            if(!String.IsNullOrEmpty(parent))
                paths=paths.Concat(ToolFiles(Path.Combine(parent,"HLAE"),"hlae.exe",1));
        }
        return paths.Concat(OnPath("hlae.exe"))
            .Select(Path.GetDirectoryName).Distinct(StringComparer.OrdinalIgnoreCase)
            .Where(dir=>HlaeUpdater.Complete(dir));
    }

    static string DemoAnalyzer(){
        var manager=FindManager();
        var installed=manager==null?null:Path.Combine(Path.GetDirectoryName(manager),@"resources\static\csda.exe");
        return ToolFiles(ToolFolder("CSDA"),"csda.exe",2).FirstOrDefault()??
            (File.Exists(installed)?installed:OnPath("csda.exe").FirstOrDefault());
    }

    static string PlaybackPlugin(string plugin){
        string name=plugin=="latest"?"server.dll":"server_"+plugin+".dll";
        var folder=ToolFolder("CS2");
        var standalone=folder==null?null:Path.Combine(folder,"Plugins",name);
        if(File.Exists(standalone))return standalone;
        var manager=FindManager();
        var installed=manager==null?null:Path.Combine(Path.GetDirectoryName(manager),@"resources\static\cs2",name);
        return File.Exists(installed)?installed:null;
    }

    static object ToolStatus(){
        var hlaeDir=HlaeDirectory(null);
        var libraries=Libraries().ToArray();
        var known=Versions.Keys.Concat(Branches).Distinct().Select(p=>ReadGameFile(Registered(p)))
            .Where(file=>file!=null).Select(file=>file.Trim());
        var offline=GameCandidates(14202,SavedOfflineRoot()).Concat(known)
            .FirstOrDefault(exe=>File.Exists(exe)&&!SteamManaged(exe,libraries)&&GameVersion(exe)!=0);
        Version s2Version;
        var s2dvr=InstalledS2(out s2Version);
        var paths=new Dictionary<string,string>{
            {"HLAE",HlaeUpdater.Complete(hlaeDir)&&HlaeUpdater.Installed(hlaeDir)!=null?hlaeDir:null},
            {"CS2",offline==null?null:OfflineRootFromExecutable(offline)},
            {"ffmpeg",ToolExecutableDirectory(RecordingFfmpeg())},
            {"CSDM",ToolExecutableDirectory(FindManager())},
            {"CSDA",ToolExecutableDirectory(DemoAnalyzer())},
            {"S2DVR",ToolExecutableDirectory(s2dvr)}
        };
        return new {state="tools",root=Tools.Root,useCsdm=Tools.UseCsdm,
            autoAnalyze=Tools.AutoAnalyze,paths=paths,directories=Tools.Directories};
    }

    static string ToolExecutableDirectory(string exe){return exe==null?null:Path.GetDirectoryName(exe);}
    static string OfflineRootFromExecutable(string exe){
        const string suffix=@"\game\bin\win64\cs2.exe";
        return exe.EndsWith(suffix,StringComparison.OrdinalIgnoreCase)?
            exe.Substring(0,exe.Length-suffix.Length):Path.GetDirectoryName(exe);
    }

    static void SetTools(string operation,Dictionary<string,object> request,string[] args){
        if(operation=="getTools"){Send(ToolStatus());return;}
        string name=Value(request,"tool") as string;
        if(name!=null&&!new[]{"HLAE","CS2","ffmpeg","CSDM","CSDA","S2DVR"}.Contains(name))
            throw new InvalidDataException("未知的工具目录");
        string root=null;
        if(operation=="pickTools"){
            using(var picker=new FolderBrowserDialog()){
                picker.Description=name==null?"选择工具总目录":"选择 "+name+" 的目录";
                var current=name==null?Tools.Root:ToolFolder(name);
                if(!Directory.Exists(current))current=Value(request,"detected") as string;
                if(Directory.Exists(current))picker.SelectedPath=current;
                var owner=GetOwner(args);
                if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))!=DialogResult.OK){
                    Send(new {state="cancel"});return;
                }
                root=Path.GetFullPath(picker.SelectedPath);
            }
        }
        if(operation=="clearTools")root="";
        using(var gate=new Mutex(false,@"Local\RecoToolLocations")){
            try{if(!gate.WaitOne(5000))throw new IOException("工具配置正在保存，请重试");}
            catch(AbandonedMutexException){}
            try{
                toolPreferences=null;
                if(root!=null){
                    if(name==null)Tools.Root=root;
                    else{
                        if(Tools.Directories==null)Tools.Directories=new Dictionary<string,string>();
                        if(root.Length==0)Tools.Directories.Remove(name);
                        else Tools.Directories[name]=root;
                    }
                }
                if(Value(request,"useCsdm") is bool)Tools.UseCsdm=(bool)request["useCsdm"];
                if(Value(request,"autoAnalyze") is bool)Tools.AutoAnalyze=(bool)request["autoAnalyze"];
                Directory.CreateDirectory(Studio);
                var temp=Path.Combine(Studio,Guid.NewGuid().ToString("N")+".tmp");
                try{
                    File.WriteAllText(temp,json.Serialize(Tools));
                    if(File.Exists(ToolConfig))File.Replace(temp,ToolConfig,null);
                    else File.Move(temp,ToolConfig);
                }finally{File.Delete(temp);}
            }finally{gate.ReleaseMutex();}
        }
        Send(ToolStatus());
    }
}
