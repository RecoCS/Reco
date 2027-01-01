using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
[assembly: AssemblyTitle("RecoCS Native Host")]
[assembly: AssemblyProduct("RecoCS")]
[assembly: AssemblyVersion("0.15.0.0")]
[assembly: AssemblyInformationalVersion("0.15.0")]
partial class Host {
 static JavaScriptSerializer json=new JavaScriptSerializer();
 const string Origin="chrome-extension://nhkdimhkniogbpffhggkanemmhmnfkll/";
 static void Send(object value){
   var data=Encoding.UTF8.GetBytes(json.Serialize(value));
   var output=Console.OpenStandardOutput();
   output.Write(BitConverter.GetBytes(data.Length),0,4);
   output.Write(data,0,data.Length);
   output.Flush();
 }
 static Dictionary<string,object> ReadMessage(BinaryReader input){
   int n=input.ReadInt32();
   if(n<=0||n>1000000) throw new InvalidDataException("配置大小无效");
   var bytes=input.ReadBytes(n);
   if(bytes.Length!=n) throw new InvalidDataException("消息不完整");
   return json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes));
 }
 static void Run(string[] args) {
   if(args.Length==0 || args[0]!=Origin) throw new InvalidOperationException("扩展 ID 不匹配");
   var input=new BinaryReader(Console.OpenStandardInput());
   var cfg=ReadMessage(input);
   object action;
   if(cfg.TryGetValue("action",out action)){
     bool automatic=cfg.ContainsKey("autoVersion")&&true.Equals(cfg["autoVersion"]);
     string request=action as string;
     bool timeline=true.Equals(Value(cfg,"timeline"));
     if(request=="recordingHistory"||request=="playRecording"||request=="toggleRecordingLink"){
       RecordingHistory.Handle(cfg,request);return;
     }
     if(request=="getTools"||request=="pickTools"||request=="clearTools"||request=="setTools"){
       SetTools(request,cfg,args);return;
     }
     if((string)action=="checkDemoTools"){ Send(CheckDemoTools()); return; }
     if((string)action=="resolveVersion" || (string)action=="selectGame"){
       int protocol=Convert.ToInt32(cfg["protocol"]);
       bool selected=(string)action=="selectGame"&&SelectGame(protocol,automatic,args);
       bool? steam=selected?false:Value(cfg,"steam") as bool?;
       Send(new {state="profile",profile=ResolveImport(protocol,automatic,steam,Value(cfg,"convertedPath") as string)});
       return;
     }
     if((string)action=="pickDemo"){ PickDemo(args,input,timeline); return; }
     if((string)action=="pickRecordingFolder"){
       using(var picker=new FolderBrowserDialog()){
         picker.Description=true.Equals(Value(cfg,"preview"))?"选择预览目录":"选择正式录制目录";
         picker.ShowNewFolderButton=true;
         string current=Value(cfg,"current") as string;
         if(Directory.Exists(current))picker.SelectedPath=current;
         var owner=GetOwner(args);
         if((owner.Handle==IntPtr.Zero?picker.ShowDialog():picker.ShowDialog(owner))==DialogResult.OK)
           Send(new {state="recordingFolder",path=RecordingSettings.OutputFolder(picker.SelectedPath)});
         else Send(new {state="cancel"});
       }
       return;
     }
     if(!Tools.UseCsdm&&(request=="listCsdm"||request=="getCsdmDetails"||request=="listCsdmTags"||
        request=="createCsdmTag"||request=="changeCsdmTag"||request=="exportCsdm"||
        request=="analyzeCsdm"||request=="getCsdmPlayerNames"))
       throw new InvalidOperationException("CS:DM 已停用");
     if((string)action=="listCsdm"){ ListCsdm(); return; }
     if(request=="analyzeCsdm"){ AnalyzeCsdm();return; }
     if(request=="getCsdmPlayerNames"){ GetCsdmPlayerNames(cfg);return; }
     if((string)action=="getCsdmDetails"){ GetCsdmDetails(cfg); return; }
     if((string)action=="listCsdmTags"||(string)action=="createCsdmTag"||(string)action=="changeCsdmTag"){
       CsdmTags((string)action,cfg); return;
     }
     if((string)action=="exportCsdm"){ ExportCsdm(args); return; }
     if((string)action=="openCsdmDemo"){
       if(!Tools.UseCsdm)throw new InvalidOperationException("CS:DM 已停用");
       OpenDemo((string)cfg["path"],input,timeline);return;
     }
     if((string)action=="cacheDemo" || (string)action=="importDemo"){
       CacheDemo(input,Convert.ToInt64(cfg["size"]),(string)action=="importDemo",Value(cfg,"name") as string,timeline); return;
     }
   }
   if(cfg.TryGetValue("action",out action) && ((string)action=="loadSettings" || (string)action=="saveSettings")){
     Send(RecordingSettings.Handle(Studio,(string)action=="saveSettings" ? (Dictionary<string,object>)cfg["settings"] : null));
     return;
   }
   string operation=action as string;
   bool updating=operation=="updateHlae";
   if(!updating && operation!="recordBatch" && operation!="recordTransition" && operation!="installOffline" && operation!="selectOfflineFolder" && operation!="importSteamDepots")
     throw new InvalidDataException("请重新加载 RecoCS 扩展");
   // One session at a time across all extension tabs and Chrome profiles.
   using(var gate=new System.Threading.Mutex(false,@"Local\CSdemoStudioRecordingOrUpdate")){
     bool acquired;
     try {acquired=gate.WaitOne(0);} catch(System.Threading.AbandonedMutexException){acquired=true;}
     if(!acquired){
       Send(new {state="busy",message=updating ? "正在录制或更新，已暂缓检查" : "正在录制或更新，请稍后重试"});
       return;
     }
     try {
       if(operation=="selectOfflineFolder"){
         SelectOfflineFolder(args);
         Send(new {state="profile",profile=ResolveImport(Convert.ToInt32(cfg["protocol"]),true.Equals(Value(cfg,"autoVersion")),
           Value(cfg,"steam") as bool?,Value(cfg,"convertedPath") as string)});
         return;
       }
       Recover();
       if(operation=="installOffline"||operation=="importSteamDepots"){
         int protocol=Convert.ToInt32(cfg["protocol"]);
         bool automatic=true.Equals(Value(cfg,"autoVersion"));
         int target=Convert.ToInt32(cfg["gameProtocol"]);
         string folder=Value(cfg,"folder") as string;
         if(operation=="installOffline")InstallOffline(protocol,automatic,target,folder);
         else ImportSteamDepots(protocol,automatic,target,folder,Value(cfg,"commonManifest") as string,Value(cfg,"windowsManifest") as string);
         Send(new {state="profile",profile=Resolve(protocol,automatic)});
       } else if(operation=="recordTransition"){
         RecordTransition(cfg);
       } else if(updating) {
         var external=ExternalHlae().FirstOrDefault();
         var local=external??HlaeDirectory(null);
         var version=HlaeUpdater.Installed(local);
         if(version!=null&&(external!=null||!Tools.UseCsdm))
           Send(new {state="current",message="使用本机 HLAE",version=Convert.ToString(version),path=local});
         else if(version==null)
           Send(new {state="error",message="未找到 HLAE，请在录制设置中指定工具总目录"});
         else
           Send(new HlaeUpdater(Csdm,Send).Check());
       } else {
         RecordBatch(cfg);
         Send(new {state="done",message="HLAE 已完成录制"});
       }
     } finally {gate.ReleaseMutex();}
   }
 }
 static string recordingLog;
 static void LogRecording(string text){
   if(recordingLog==null)return;
   try{
     File.AppendAllText(recordingLog,DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss")+"  "+
       text.Replace('\r',' ').Replace('\n',' ')+Environment.NewLine,new UTF8Encoding(false));
   }catch(IOException){}catch(UnauthorizedAccessException){}
 }
 static void Progress(string text){
   LogRecording(text);
   try{Send(new {state="progress",message=text});}catch(IOException){}
 }
 internal static string RecordingOutput(Dictionary<string,object> request,string path){
   string output=RecordingSettings.OutputFolder(Value(request,"outputFolder")??"");
   if(output.Length>0&&!Directory.Exists(output))throw new IOException("录制目录当前不可用："+output);
   if(output.Length==0)output=VideoFolder(path);
   return true.Equals(Value(request,"previewSubfolder"))?Path.Combine(output,"Preview"):output;
 }
 static void RecordBatch(Dictionary<string,object> request){
   try{
     var logs=Directory.CreateDirectory(Path.Combine(Studio,"Logs"));
     recordingLog=Path.Combine(logs.FullName,"recording-"+DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+".log");
   }catch(IOException){}catch(UnauthorizedAccessException){}
   var jobs=(System.Collections.IList)request["jobs"];
   if(jobs.Count<1||jobs.Count>128)throw new InvalidDataException("录制人数不正确");
   string path=ValidDemo((string)((Dictionary<string,object>)jobs[0])["demoPath"]);
   int protocol=Protocol(path);
   if(protocol!=Convert.ToInt32(request["expectedProtocol"]))throw new InvalidDataException("Demo 已变化，请重新导入");
   bool automatic=true.Equals(request["autoVersion"]);
   string output=RecordingOutput(request,path);
   int expected=Convert.ToInt32(request["gameProtocol"]);
   Patch(expected);
   bool steam=true.Equals(Value(request,"steam"));
   string steamExe=Value(request,"steamExe") as string;
   Func<Profile> resolve=()=>{
     bool converted=protocol==14155&&expected==14202&&steam&&automatic&&VerifiedConversion(path);
     var target=converted?ConvertedClient():Resolve(protocol,automatic,expected,steam);
     if(target==null)throw new IOException("当前 Steam 版或 HLAE 已变化，请重新匹配转换副本");
     if(steam&&target.ready&&!String.Equals(target.exe,steamExe,StringComparison.OrdinalIgnoreCase))
       throw new IOException("Steam 客户端位置已变化，请重新检测并确认");
     return target;
   };
   var profile=resolve();
   if(!profile.ready)throw new IOException(profile.message);
   var startup=CaptureStartup.ForRequest(Value(request,"studioStartup") as Dictionary<string,object>);
   foreach(Dictionary<string,object> job in jobs)
     if(!String.Equals(path,(string)job["demoPath"],StringComparison.OrdinalIgnoreCase))
       throw new InvalidDataException("同一批任务必须来自同一份 Demo");
   CheckGameIdle();
   Progress("正在读取 Demo 中的观战位置");
   var demo=ReadAnalyzedDemo(path);
   string expectedChecksum=Value(request,"expectedChecksum") as string;
   if(!String.IsNullOrEmpty(expectedChecksum)&&!Equals(expectedChecksum,Value(demo,"checksum")))
       throw new IOException("Demo 文件已更换，请重新导入后录制");
   string sourceKey=Value(request,"sourceKey") as string;
   bool preview=true.Equals(Value(request,"preview"))||true.Equals(Value(request,"previewSubfolder"));
   int completed=0;
   foreach(Dictionary<string,object> job in jobs){
       Progress("正在录制 "+(completed+1)+"/"+jobs.Count+" · "+job["outputFileName"]);
       var live=resolve();
       if(!live.ready||live.hlaeExe==null||GameVersion(live.exe)!=expected||Protocol(path)!=protocol)
         throw new IOException("CS2 或 Demo 版本已变化，已暂停录制");
       string folder=Record(job,path,live,demo,output,startup,sourceKey,preview);
       completed++;
       LogRecording("已完成 "+completed+"/"+jobs.Count+" · "+folder);
       Send(new {state="recorded",completed=completed,folder=folder});
   }
 }
 internal static string RecordingFfmpeg() {
   var local=ToolFiles(ToolFolder("ffmpeg"),"ffmpeg.exe",3)
     .Concat(Subfolders(Tools.Root,"ffmpeg-*").OrderBy(path=>path,StringComparer.OrdinalIgnoreCase)
       .SelectMany(folder=>ToolFiles(folder,"ffmpeg.exe",2))).FirstOrDefault();
   if(local!=null)return local;
   var video=Tools.UseCsdm?Value(ReadCsdmSettings(),"video") as Dictionary<string,object>:null;
   var ffmpeg=Value(video,"ffmpegSettings") as Dictionary<string,object>;
   var custom=Value(ffmpeg,"customExecutableLocation") as string;
   if(true.Equals(Value(ffmpeg,"customLocationEnabled"))&&File.Exists(custom))
     return custom;
   var bundled=Path.Combine(Csdm,@"ffmpeg\bin\ffmpeg.exe");
   return File.Exists(bundled)?bundled:
     OnPath("ffmpeg.exe").Concat(ToolFiles(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"ffmpeg"),"ffmpeg.exe",2)).FirstOrDefault();
 }
 static string Record(Dictionary<string,object> cfg,string path,Profile profile,Dictionary<string,object> demo,string output,CaptureStartup startup,string sourceKey,bool preview) {
   string display=Value(cfg,"studioDisplay") as string;
   cfg.Remove("studioDisplay");
   if(display!=null&&display!="windowed"&&display!="borderless"&&display!="fullscreen")
     throw new InvalidDataException("CS2 录制窗口模式无效");
   var encoder=RecordingFfmpeg();
   if(encoder==null)throw new FileNotFoundException("未找到 FFmpeg，请在录制设置中选择工具总目录");
   RoundCapture.CheckHardware(encoder,cfg);
   if(!cfg.ContainsKey("roundCuts")){
     var cuts=new System.Collections.ArrayList();
     foreach(Dictionary<string,object> span in (System.Collections.IList)cfg["sequences"])
       cuts.Add(new Dictionary<string,object>{{"sequence",span["number"]},{"startTick",span["startTick"]},{"endTick",span["endTick"]}});
     cfg["roundCuts"]=cuts;
   }
   foreach(string range in new[]{"sequences","roundCuts"})
     foreach(Dictionary<string,object> clip in (System.Collections.IList)cfg[range]){
       clip["startTick"]=Math.Max(DirectCapture.FirstPlaybackTick,Convert.ToInt32(clip["startTick"]));
       clip["endTick"]=Math.Min(Convert.ToInt32(demo["tickCount"]),Convert.ToInt32(clip["endTick"]));
     }
   cfg["sourceRate"]=demo["tickrate"];
   // An already-open workbench may still request the deprecated drawn card.
   if(true.Equals(Value(cfg,"studioPovCard")))cfg["studioPov"]="native";
   if(Equals(Value(cfg,"studioPov"),"native")){
     var encoding=Value(cfg,"studioEncoding") as Dictionary<string,object>;
     if(encoding!=null)encoding["badge"]="";
   }
   var naming=Value(cfg,"studioNames") as Dictionary<string,object>;
   using(var capture=new RoundCapture(cfg,output,encoder)){
     bool tagged=false;
     capture.OnPublished((file,rounds)=>{
       var source=new RecordedSource(demo,sourceKey,(string)naming["demo"],(string)naming["player"],(string)cfg["outputFileName"],rounds);
       SaveVideo(file,output,"clip",preview,source);
       if(!tagged){SyncRecordedTags(new[]{source.key});tagged=true;}
     });
     LogRecording(cfg["width"]+"×"+cfg["height"]+" · "+cfg["framerate"]+" FPS · "+capture.Root);
     CheckValve(profile.exe);
     capture.PrepareFeed();
     try {
       new DirectCapture(cfg,profile,encoder,capture.Root,demo,display,capture.AudioCodec(),startup).Run(path);
     }catch(Exception ex){throw new IOException("HLAE 录制失败，请检查 "+capture.Root+"。"+ex.Message,ex);}
     Progress("正在处理镜头和画面图层，请保留临时目录");
     capture.Finish(Progress);
     return capture.ResultFolder;
   }
 }
 [STAThread]
 static void Main(string[] args){
   try{Run(args);}catch(Exception e){
     LogRecording("失败 · "+e.Message);
     var log=File.Exists(recordingLog)?" · 日志 "+recordingLog:"";
     try{Send(new {state="error",message=e.Message+log});}catch(IOException){}
   }
 }
}
