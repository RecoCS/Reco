using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Windows.Forms;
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
     if((string)action=="checkDemoTools"){ Send(CheckDemoTools()); return; }
     if((string)action=="resolveVersion" || (string)action=="selectGame"){
       int protocol=Convert.ToInt32(cfg["protocol"]);
       bool selected=(string)action=="selectGame"&&SelectGame(protocol,automatic,args);
       bool steam=!selected&&true.Equals(Value(cfg,"steam"));
       Send(new {state="profile",profile=ResolveImport(protocol,automatic,steam,Value(cfg,"convertedPath") as string,
         !selected&&true.Equals(Value(cfg,"preferCurrent")))});
       return;
     }
     if((string)action=="pickDemo"){ PickDemo(args); return; }
     if((string)action=="pickRecordingFolder"){
       using(var picker=new FolderBrowserDialog()){
         picker.Description=true.Equals(Value(cfg,"preview"))?"选择低分辨率预览目录":"选择正式录制目录";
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
     if((string)action=="listCsdm"){ ListCsdm(); return; }
     if((string)action=="getCsdmDetails"){ GetCsdmDetails(cfg); return; }
     if((string)action=="listCsdmTags"||(string)action=="createCsdmTag"||(string)action=="changeCsdmTag"){
       CsdmTags((string)action,cfg); return;
     }
     if((string)action=="exportCsdm"){ ExportCsdm(args); return; }
     if((string)action=="openCsdmDemo"){ OpenDemo((string)cfg["path"]); return; }
     if((string)action=="cacheDemo" || (string)action=="importDemo"){
       CacheDemo(input,Convert.ToInt64(cfg["size"]),(string)action=="importDemo",Value(cfg,"name") as string); return;
     }
   }
   if(cfg.TryGetValue("action",out action) && ((string)action=="loadSettings" || (string)action=="saveSettings")){
     var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CS Demo Studio");
     Send(RecordingSettings.Handle(folder,(string)action=="saveSettings" ? (Dictionary<string,object>)cfg["settings"] : null));
     return;
   }
   string operation=action as string;
   bool updating=operation=="updateHlae";
   if(!updating && operation!="recordBatch" && operation!="installOffline" && operation!="selectOfflineFolder" && operation!="importSteamDepots")
     throw new InvalidDataException("请重新加载 CS Demo Studio 扩展");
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
         bool selected=SelectOfflineFolder(args);
         Send(new {state="profile",profile=Resolve(Convert.ToInt32(cfg["protocol"]),false,true.Equals(Value(cfg,"autoVersion")),
           steam:!selected&&true.Equals(Value(cfg,"steam")))});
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
         if(target==13992){
           Progress("正在核对 HLAE 2.155.1 与 CS:DM 播放插件");
           try{Resolve(protocol,true,automatic,target);}
           catch(IOException e){Progress("离线版已安装，HLAE 准备失败 · "+e.Message);}
           catch(System.Net.WebException e){Progress("离线版已安装，HLAE 下载失败 · "+e.Message);}
         }
         Send(new {state="profile",profile=Resolve(protocol,false,automatic)});
       } else if(updating) {
         var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".csdm");
         var updater=new HlaeUpdater(root, Send);
         Send(updater.Check());
       } else {
         RecordBatch(cfg);
         Send(new {state="done",message="HLAE 已完成录制"});
       }
     } finally {gate.ReleaseMutex();}
   }
 }
 static string ManagerPath(){
   var exe=FindManager();
   if(exe==null)throw new FileNotFoundException("未找到 CS Demo Manager，可用 install.ps1 -Exe 指定程序路径");
   return exe;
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
   string output=RecordingSettings.OutputFolder(Value(request,"outputFolder")??"");
   if(output.Length>0&&!Directory.Exists(output))throw new IOException("录制目录当前不可用："+output);
   if(output.Length==0)output=VideoFolder(path);
   if(true.Equals(Value(request,"previewSubfolder")))output=Path.Combine(output,"Preview");
   int expected=Convert.ToInt32(request["gameProtocol"]);
   Patch(expected);
   bool steam=true.Equals(Value(request,"steam"));
   string steamExe=Value(request,"steamExe") as string;
   Func<bool,Profile> resolve=prepare=>{
     bool converted=protocol==14155&&expected==14202&&steam&&automatic&&VerifiedConversion(path);
     var target=converted?ConvertedClient(prepare):Resolve(protocol,prepare,automatic,expected,steam);
     if(target==null)throw new IOException("当前 Steam 版或 HLAE 已变化，请重新匹配转换副本");
     if(steam&&target.ready&&!String.Equals(target.exe,steamExe,StringComparison.OrdinalIgnoreCase))
       throw new IOException("Steam 客户端位置已变化，请重新检测并确认");
     return target;
   };
   var profile=resolve(false);
   if(!profile.ready)throw new IOException(profile.message);
   foreach(Dictionary<string,object> job in jobs)
     if(!String.Equals(path,(string)job["demoPath"],StringComparison.OrdinalIgnoreCase))
       throw new InvalidDataException("同一批任务必须来自同一份 Demo");
   CheckGameIdle();
   Progress("正在读取 Demo 中的观战位置");
   var demo=ReadAnalyzedDemo(path);
   var prepared=resolve(true);
   if(!prepared.ready || prepared.hlaeExe==null)throw new IOException("录制环境已改变，请重新检测版本");
   int completed=0;
   foreach(Dictionary<string,object> job in jobs){
       Progress("正在录制 "+(completed+1)+"/"+jobs.Count+" · "+job["outputFileName"]);
       var live=resolve(false);
       if(!live.ready||live.hlaeExe==null||GameVersion(live.exe)!=expected||Protocol(path)!=protocol)
         throw new IOException("CS2 或 Demo 版本已变化，已暂停录制");
       string folder=Record(job,path,live,demo,output);
       completed++;
       LogRecording("已完成 "+completed+"/"+jobs.Count+" · "+folder);
       Send(new {state="recorded",completed=completed,folder=folder});
   }
 }
 internal static string RecordingFfmpeg() {
   var video=Value(ReadCsdmSettings(),"video") as Dictionary<string,object>;
   var ffmpeg=Value(video,"ffmpegSettings") as Dictionary<string,object>;
   var custom=Value(ffmpeg,"customExecutableLocation") as string;
   if(true.Equals(Value(ffmpeg,"customLocationEnabled"))&&!String.IsNullOrWhiteSpace(custom))
     return custom;
   return Path.Combine(Csdm,@"ffmpeg\bin\ffmpeg.exe");
 }
 static string Record(Dictionary<string,object> cfg,string path,Profile profile,Dictionary<string,object> demo,string output) {
   string display=Value(cfg,"studioDisplay") as string;
   cfg.Remove("studioDisplay");
   if(display!=null&&display!="windowed"&&display!="borderless"&&display!="fullscreen")
     throw new InvalidDataException("CS2 录制窗口模式无效");
   var encoder=RecordingFfmpeg();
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
   using(var capture=new RoundCapture(cfg,output,encoder)){
     LogRecording(cfg["width"]+"×"+cfg["height"]+" · "+cfg["framerate"]+" FPS · "+capture.Root);
     CheckValve(profile.exe);
     capture.PrepareFeed();
     try {
       new DirectCapture(cfg,profile,encoder,capture.Root,demo,display,capture.AudioCodec()).Run(path);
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
