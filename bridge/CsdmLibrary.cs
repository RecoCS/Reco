using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Threading;
using System.IO;
using System.Linq;
using System.Security;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    const string ManagerExe="cs-demo-manager.exe";
    static string FindManager(){
        if(!Tools.UseCsdm)return null;
        var portable=ToolFiles(ToolFolder("CSDM"),ManagerExe,3).FirstOrDefault();
        if(portable!=null)return portable;
        var config=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"csdm.txt");
        if(File.Exists(config)){
            var explicitExe=File.ReadAllText(config).Trim();
            if(File.Exists(explicitExe))return explicitExe;
        }
        foreach(var basePath in new[]{Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86)}){
            if(String.IsNullOrEmpty(basePath))continue;
            foreach(var folder in new[]{@"Programs\cs-demo-manager","cs-demo-manager","CS Demo Manager"}){
                var exe=Path.Combine(basePath,folder,ManagerExe);
                if(File.Exists(exe))return exe;
            }
        }
        foreach(var folder in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
            var path=folder.Trim().Trim('"');
            if(!Path.IsPathRooted(path))continue;
            var exe=Path.Combine(path,ManagerExe);
            if(File.Exists(exe))return exe;
        }
        return RegisteredManager(Registry.CurrentUser)??RegisteredManager(Registry.LocalMachine);
    }
    static string RegisteredManager(RegistryKey hive){
        foreach(var location in new[]{@"Software\Microsoft\Windows\CurrentVersion\Uninstall",
            @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"}){
            try{
                using(var programs=hive.OpenSubKey(location)){
                    if(programs==null)continue;
                    foreach(string name in programs.GetSubKeyNames()){
                        using(var program=programs.OpenSubKey(name)){
                            if(program==null||!String.Equals(program.GetValue("DisplayName") as string,
                                "CS Demo Manager",StringComparison.OrdinalIgnoreCase))continue;
                            var folder=program.GetValue("InstallLocation") as string;
                            if(!String.IsNullOrWhiteSpace(folder)){
                                var exe=Path.Combine(folder,ManagerExe);
                                if(File.Exists(exe))return exe;
                            }
                            var icon=program.GetValue("DisplayIcon") as string;
                            if(icon==null)continue;
                            var end=icon.IndexOf(ManagerExe,StringComparison.OrdinalIgnoreCase);
                            if(end<0)continue;
                            var iconExe=icon.Substring(0,end+ManagerExe.Length).TrimStart('"');
                            if(File.Exists(iconExe))return iconExe;
                        }
                    }
                }
            }catch(SecurityException){}
             catch(UnauthorizedAccessException){}
             catch(IOException){}
        }
        return null;
    }
    static object Value(Row row,string key){
        object value;
        return row!=null&&row.TryGetValue(key,out value)?value:null;
    }
    static Row ReadCsdmSettings(){
        var file=Path.Combine(Csdm,"settings.json");
        return File.Exists(file)?json.Deserialize<Row>(File.ReadAllText(file)):null;
    }
    static bool DemoPath(string path){
        return !String.IsNullOrEmpty(path)&&Path.IsPathRooted(path)&&path.EndsWith(".dem",StringComparison.OrdinalIgnoreCase);
    }
    static FileInfo CsdmFileInfo(string path){
        try{
            var file=new FileInfo(path);
            return file.Exists?file:null;
        }catch(IOException){return null;}
         catch(UnauthorizedAccessException){return null;}
    }
    sealed class CsdmDemoHeader {
        public string checksum,game,map;
    }
    static string HeaderText(BinaryReader reader,int offset,int length){
        reader.BaseStream.Position=offset;
        return Encoding.UTF8.GetString(reader.ReadBytes(length)).Replace("\0","");
    }
    static CsdmDemoHeader ReadCsdmDemoHeader(string path){
        try{
            using(var reader=new BinaryReader(new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite))){
                string magic=HeaderText(reader,0,8);
                string identity,game,map;
                if(magic=="HL2DEMO"){
                    game="CSGO";
                    map=HeaderText(reader,536,260);
                    string server=HeaderText(reader,16,260),client=HeaderText(reader,276,260);
                    reader.BaseStream.Position=12;
                    uint protocol=reader.ReadUInt32();
                    reader.BaseStream.Position=1060;
                    uint ticks=reader.ReadUInt32(),frames=reader.ReadUInt32(),signon=reader.ReadUInt32();
                    identity=map+server+client+frames+ticks+protocol+signon;
                }else if(magic=="PBDEMS2"){
                    game="CS2";
                    reader.BaseStream.Position=16;
                    if(Varint(reader)!=1)return null;
                    Varint(reader);
                    uint size=Varint(reader);
                    if(size>65536||size>reader.BaseStream.Length-reader.BaseStream.Position)return null;
                    var strings=new Dictionary<uint,string>();
                    uint protocol=0,build=0;
                    long end=reader.BaseStream.Position+size;
                    while(reader.BaseStream.Position<end){
                        uint key=Varint(reader),field=key>>3;
                        switch(key&7){
                            case 0:
                                uint number=Varint(reader);
                                if(field==2)protocol=number;
                                if(field==13)build=number;
                                break;
                            case 2:
                                uint length=Varint(reader);
                                if(length>end-reader.BaseStream.Position)return null;
                                strings[field]=Encoding.UTF8.GetString(reader.ReadBytes((int)length));
                                break;
                            case 1:reader.BaseStream.Seek(8,SeekOrigin.Current);break;
                            case 5:reader.BaseStream.Seek(4,SeekOrigin.Current);break;
                            default:return null;
                        }
                    }
                    if(reader.BaseStream.Position!=end||protocol==0||build==0 ||
                        new uint[]{3,4,5,11,12}.Any(field=>!strings.ContainsKey(field)||strings[field].Length==0))return null;
                    map=strings[5];
                    identity=map+strings[3].Replace("\ufffd","")+strings[4].Replace("\ufffd","")+
                        unchecked((int)protocol)+unchecked((int)build)+strings[12]+strings[11];
                }else return null;
                // CS:DM uses the reflected CRC-64 of selected header fields and size as its Demo identifier.
                ulong crc=UInt64.MaxValue;
                foreach(byte b in Encoding.UTF8.GetBytes(identity+reader.BaseStream.Length)){
                    crc^=b;
                    for(int i=0;i<8;i++)crc=(crc>>1)^((crc&1)!=0?0xc96c5795d7870f42UL:0UL);
                }
                return new CsdmDemoHeader{checksum=(~crc).ToString("x"),game=game,map=map};
            }
        }catch(IOException){return null;}
         catch(InvalidDataException){return null;}
         catch(UnauthorizedAccessException){return null;}
    }
    static void ScanDemos(string root,bool recursive,HashSet<string> files,HashSet<string> visited,HashSet<string> skipped){
        if(String.IsNullOrWhiteSpace(root)||!Path.IsPathRooted(root))return;
        var pending=new Stack<string>();
        pending.Push(Path.GetFullPath(root));
        while(pending.Count>0){
            string folder=pending.Pop();
            if(!visited.Add(folder.TrimEnd('\\','/')))continue;
            try{
                foreach(var file in Directory.EnumerateFiles(folder,"*.dem"))
                    if(DemoPath(file))files.Add(file);
                if(recursive)
                    foreach(var child in new DirectoryInfo(folder).EnumerateDirectories())
                        if((child.Attributes&FileAttributes.ReparsePoint)==0)pending.Push(child.FullName);
            }catch(IOException){skipped.Add(root);}
             catch(UnauthorizedAccessException){skipped.Add(root);}
        }
    }
    static HashSet<string> ScanCsdmFolders(Row settings,HashSet<string> skipped){
        var files=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var folders=new Dictionary<string,bool>(StringComparer.OrdinalIgnoreCase);
        var configured=Value(settings,"folders") as IEnumerable;
        if(configured!=null)
            foreach(var folder in configured.OfType<Row>()){
                string path=Value(folder,"path") as string;
                if(!String.IsNullOrWhiteSpace(path))folders[path]=true.Equals(Value(folder,"includeSubFolders"));
            }
        var downloads=Value(Value(settings,"download") as Row,"folderPath") as string;
        if(!String.IsNullOrWhiteSpace(downloads)&&!folders.ContainsKey(downloads))folders.Add(downloads,true);
        foreach(var recursive in new[]{true,false}){
            var visited=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach(var folder in folders)
                if(folder.Value==recursive)ScanDemos(folder.Key,recursive,files,visited,skipped);
        }
        return files;
    }
    static void ListCsdm(){
        string manager=FindManager();
        var settings=ReadCsdmSettings();
        Send(new {state="csdmDetected",manager=manager,configured=settings!=null});
        var skipped=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var files=ScanCsdmFolders(settings,skipped);
        var indexed=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var headers=files.ToDictionary(file=>file,ReadCsdmDemoHeader,StringComparer.OrdinalIgnoreCase);
        var recorded=new HashSet<string>(RecordingHistory.Read(RecordingHistory.Store).SelectMany(r=>r.sources)
            .Select(s=>s.key).Where(IsCsdmChecksum));
        var diskPaths=headers.Where(item=>item.Value!=null).ToLookup(item=>item.Value.checksum,item=>item.Key);
        var batch=new List<object>();
        Action<object> add=entry=>{
            batch.Add(entry);
            if(batch.Count==40){Send(new {state="csdmEntries",entries=batch});batch.Clear();}
        };
        string databaseMessage=null;
        bool database=false;
        if(settings!=null){
            try{
                using(var db=new CsdmDatabase(manager,Value(settings,"database") as Row)){
                    foreach(var match in db.Matches()){
                        string checksum=(string)match["checksum"];
                        var paths=((IEnumerable)match["paths"]).Cast<string>().Where(DemoPath).Select(Path.GetFullPath).ToArray();
                        var available=paths.Where(path=>{
                            if(!File.Exists(path))return false;
                            CsdmDemoHeader header;
                            if(!headers.TryGetValue(path,out header))header=ReadCsdmDemoHeader(path);
                            return header==null||header.checksum==checksum;
                        }).Concat(diskPaths[checksum]).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
                        foreach(string path in available.DefaultIfEmpty(paths.FirstOrDefault())){
                            if(available.Length!=0)indexed.Add(path);
                            var file=available.Length!=0?CsdmFileInfo(path):null;
                            add(new {name=match["name"],map=match["map"],date=match["date"],game=match["game"],
                                checksum=checksum,recorded=recorded.Contains(checksum),analyzed=match["analyzed"],kills=match["kills"],
                                duration=match["duration"],bytes=file==null?(long?)null:file.Length,
                                modified=file==null?null:file.LastWriteTimeUtc.ToString("o"),
                                path=path,available=available.Length!=0,stored=true});
                        }
                    }
                    database=true;
                    try{db.MarkRecorded(recorded.ToArray());}
                    catch(IOException e){databaseMessage="已录制标签同步失败 · "+e.Message;}
                }
            }catch(IOException e){databaseMessage=e.Message;}
        }
        foreach(var item in headers)
            if(!indexed.Contains(item.Key)){
                var file=CsdmFileInfo(item.Key);
                add(new {name=Path.GetFileName(item.Key),path=item.Key,available=true,
                    modified=file==null?null:file.LastWriteTimeUtc.ToString("o"),bytes=file==null?(long?)null:file.Length,
                    recorded=item.Value!=null&&recorded.Contains(item.Value.checksum),
                    checksum=item.Value==null?null:item.Value.checksum,game=item.Value==null?null:item.Value.game,
                    map=item.Value==null?null:item.Value.map});
            }
        if(batch.Count>0)Send(new {state="csdmEntries",entries=batch});
        Send(new {state="csdmDone",database=database,message=databaseMessage,skipped=skipped.Count});
    }
    static void AnalyzeCsdm(){
        if(!Tools.AutoAnalyze)throw new InvalidOperationException("已关闭启动时分析");
        var manager=FindManager();
        var settings=ReadCsdmSettings();
        if(manager==null||settings==null)throw new IOException("请先安装并配置 CS:DM");
        var folder=Path.GetDirectoryName(manager);
        var archive=Path.Combine(folder,@"resources\app.asar");
        if(!File.Exists(archive)||!File.Exists(Path.Combine(folder,"csdm.cmd")))
            throw new IOException("此 CS:DM 安装缺少 Windows 命令行工具");
        using(var gate=new Mutex(false,@"Local\RecoCsdmAnalysis")){
            try{
                if(!gate.WaitOne(0)){Send(new {state="csdmAnalysisBusy"});return;}
            }catch(AbandonedMutexException){}
            try{
                var skipped=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var files=ScanCsdmFolders(settings,skipped)
                    .Where(path=>Path.GetFileName(path).IndexOf("s2dvr-current",StringComparison.OrdinalIgnoreCase)<0).ToArray();
                var prefix=DirectCapture.Arg(Path.Combine(archive,"cli.js"))+" analyze --quiet";
                int processed=0,failedBatches=0;
                for(int index=0;index<files.Length;){
                    var args=new StringBuilder(prefix);
                    int start=index;
                    while(index<files.Length){
                        var arg=DirectCapture.Arg(files[index]);
                        if(index>start&&args.Length+arg.Length+1>24000)break;
                        args.Append(' ').Append(arg);
                        index++;
                    }
                    Send(new {state="csdmAnalysisProgress",processed=processed,total=files.Length});
                    var launch=new ProcessStartInfo(manager,args.ToString()){
                        WorkingDirectory=folder,UseShellExecute=false,CreateNoWindow=true,
                        RedirectStandardOutput=true,RedirectStandardError=true
                    };
                    launch.EnvironmentVariables["ELECTRON_RUN_AS_NODE"]="1";
                    using(var process=Process.Start(launch)){
                        var output=process.StandardOutput.BaseStream.CopyToAsync(Stream.Null);
                        var errors=process.StandardError.BaseStream.CopyToAsync(Stream.Null);
                        process.WaitForExit();
                        System.Threading.Tasks.Task.WaitAll(output,errors);
                        if(process.ExitCode!=0)failedBatches++;
                    }
                    processed=index;
                }
                Send(new {state="csdmAnalysisDone",processed=processed,failedBatches=failedBatches,skipped=skipped.Count});
            }finally{gate.ReleaseMutex();}
        }
    }

    static void GetCsdmPlayerNames(Row request){
        var supplied=Value(request,"ids") as IList;
        if(supplied==null||supplied.Count==0||supplied.Count>128)
            throw new InvalidDataException("每次可读取 1–128 位玩家的昵称");
        var ids=supplied.Cast<object>().Select(id=>id as string).Distinct().ToArray();
        if(ids.Any(id=>id==null||!Regex.IsMatch(id,@"\A[1-9][0-9]{16}\z")))
            throw new InvalidDataException("SteamID64 无效");
        using(var db=new CsdmDatabase(FindManager(),Value(ReadCsdmSettings(),"database") as Row))
            db.SendPlayerNames(ids);
        Send(new {state="csdmPlayerNamesDone"});
    }

    static bool IsCsdmChecksum(string value){
        return value!=null&&Regex.IsMatch(value,@"\A[0-9a-f]{1,16}\z");
    }
    static void GetCsdmDetails(Row request){
        var items=Value(request,"checksums") as IList;
        if(items==null||items.Count==0||items.Count>12)
            throw new InvalidDataException("每次可读取 1–12 份 Demo 的详情");
        var checksums=items.Cast<object>().Select(item=>item as string).Distinct().ToArray();
        if(!checksums.All(IsCsdmChecksum))
            throw new InvalidDataException("缺少有效的 CS:DM Demo 标识，请刷新录像库");
        using(var db=new CsdmDatabase(FindManager(),Value(ReadCsdmSettings(),"database") as Row)){
            db.SendDetails(checksums);
            Send(new {state="csdmDetailsDone"});
        }
    }
    static void CsdmTags(string action,Row request){
        using(var db=new CsdmDatabase(FindManager(),Value(ReadCsdmSettings(),"database") as Row)){
            if(action=="listCsdmTags"){
                db.SendTags();
                Send(new {state="csdmTagsDone"});
            }else if(action=="createCsdmTag"){
                string name=(Value(request,"name") as string??"").Trim();
                string color=Value(request,"color") as string??"";
                if(name.Length==0||name.Length>40||name.Any(Char.IsControl)||!Regex.IsMatch(color,@"\A#[a-fA-F0-9]{6}\z"))
                    throw new InvalidDataException("请输入 1–40 个字符的标签名，并选择颜色");
                Send(new {state="csdmTagSaved",id=db.CreateTag(name,color)});
            }else{
                var items=Value(request,"checksums") as IList;
                if(items==null||items.Count==0||items.Count>10000)
                    throw new InvalidDataException("请选择要标记的 Demo（每次最多 10000 条）");
                var checksums=items.Cast<object>().Select(item=>item as string).Distinct().ToArray();
                if(!checksums.All(IsCsdmChecksum))
                    throw new InvalidDataException("缺少有效的 CS:DM Demo 标识，请刷新录像库");
                long id;
                var tag=Value(request,"tagId") as string;
                var add=Value(request,"add");
                if(!Int64.TryParse(tag,out id)||id<=0||!(add is bool))
                    throw new InvalidDataException("请选择有效的 CS:DM 标签");
                db.ChangeTag(checksums,id.ToString(),(bool)add);
                Send(new {state="csdmTagSaved"});
            }
        }
    }
    static void ExportCsdm(string[] args){
        string path;
        using(var picker=new SaveFileDialog()){
            picker.Title="导出 CS:DM 比赛数据";
            picker.Filter="逐行 JSON 文件 (*.jsonl)|*.jsonl";
            picker.FileName="csdm-match-data.jsonl";
            picker.RestoreDirectory=true;
            var owner=GetOwner(args);
            if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))!=DialogResult.OK){
                Send(new {state="cancel"});
                return;
            }
            path=picker.FileName;
        }
        var temp=Path.Combine(Path.GetDirectoryName(path),Guid.NewGuid().ToString("N")+".tmp");
        try{
            using(var db=new CsdmDatabase(FindManager(),Value(ReadCsdmSettings(),"database") as Row))
            using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))
            using(var writer=new StreamWriter(stream,new System.Text.UTF8Encoding(false))){
                db.Export(writer);
            }
            if(File.Exists(path))File.Replace(temp,path,null);
            else File.Move(temp,path);
            Send(new {state="csdmExported",path=path});
        }finally{File.Delete(temp);}
    }
}
