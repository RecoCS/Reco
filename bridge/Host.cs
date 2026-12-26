using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Web.Script.Serialization;
using System.Collections.Generic;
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
     if((string)action=="resolveVersion" || (string)action=="selectGame"){
       int protocol=Convert.ToInt32(cfg["protocol"]);
       if((string)action=="selectGame")SelectGame(protocol,automatic,args);
       Send(new {state="profile",profile=Resolve(protocol,false,automatic)});
       return;
     }
     if((string)action=="pickDemo"){ PickDemo(args); return; }
     if((string)action=="cacheDemo" || (string)action=="importDemo"){
       CacheDemo(input,Convert.ToInt64(cfg["size"]),(string)action=="importDemo"); return;
     }
   }
   if(cfg.TryGetValue("action",out action) && ((string)action=="loadSettings" || (string)action=="saveSettings")){
     var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CS Demo Studio");
     Send(RecordingSettings.Handle(folder,(string)action=="saveSettings" ? (Dictionary<string,object>)cfg["settings"] : null));
     return;
   }
   string operation=action as string;
   bool updating=operation=="updateHlae";
   if(!updating && operation!="recordBatch" && operation!="installOffline")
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
       Recover();
       if(operation=="installOffline"){
         int protocol=Convert.ToInt32(cfg["protocol"]);
         bool automatic=true.Equals(cfg["autoVersion"]);
         InstallOffline(protocol,automatic,Convert.ToInt32(cfg["gameProtocol"]));
         Send(new {state="profile",profile=Resolve(protocol,false,automatic)});
       } else if(updating) {
         var root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),".csdm");
         var updater=new HlaeUpdater(root, Send);
         Send(updater.Check());
       } else {
         RecordBatch(cfg);
         Send(new {state="done",message="CS:DM 已完成录制"});
       }
     } finally {gate.ReleaseMutex();}
   }
 }
 static string ManagerPath(){
   var config=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"csdm.txt");
   if(!File.Exists(config))throw new FileNotFoundException("请先安装 CS Demo Manager，再运行助手安装脚本配置录制路径");
   var exe=File.ReadAllText(config).Trim();
   if(!File.Exists(exe))throw new FileNotFoundException("找不到 CS Demo Manager，请重新配置助手");
   return exe;
 }
 static string RunCli(string command,string label){
   var exe=ManagerPath();
   var cli=Path.Combine(Path.GetDirectoryName(exe),@"resources\app.asar\cli.js");
   var info=new ProcessStartInfo(exe,"\""+cli+"\" "+command);
   info.UseShellExecute=false;info.CreateNoWindow=true;
   info.RedirectStandardOutput=true;info.RedirectStandardError=true;info.RedirectStandardInput=true;
   info.EnvironmentVariables["ELECTRON_RUN_AS_NODE"]="1";
   info.StandardErrorEncoding=Encoding.UTF8;
   using(var proc=Process.Start(info)){
     proc.StandardInput.Close();
     var errors=proc.StandardError.ReadToEndAsync();
     var output=proc.StandardOutput.ReadToEndAsync();
     proc.WaitForExit();
     if(proc.ExitCode!=0){
       var reason=errors.Result.Trim();
       throw new IOException(label+"失败 ("+proc.ExitCode+") "+reason.Substring(0,Math.Min(450,reason.Length)));
     }
     return output.Result.Trim();
   }
 }
 static void Progress(string text){
   try{Send(new {state="progress",message=text});}catch(IOException){}
 }
 static void RecordBatch(Dictionary<string,object> request){
   var jobs=(System.Collections.IList)request["jobs"];
   if(jobs.Count<1||jobs.Count>128)throw new InvalidDataException("录制人数不正确");
   string path=ValidDemo((string)((Dictionary<string,object>)jobs[0])["demoPath"]);
   int protocol=Protocol(path);
   if(protocol!=Convert.ToInt32(request["expectedProtocol"]))throw new InvalidDataException("Demo 已变化，请重新导入");
   bool automatic=true.Equals(request["autoVersion"]);
   int expected=Convert.ToInt32(request["gameProtocol"]);
   Patch(expected);
   var profile=Resolve(protocol,false,automatic,expected);
   if(!profile.ready)throw new IOException(profile.message);
   foreach(Dictionary<string,object> job in jobs)
     if(!String.Equals(path,(string)job["demoPath"],StringComparison.OrdinalIgnoreCase))
       throw new InvalidDataException("同一批任务必须来自同一份 Demo");
   CheckIdle();
   Progress("正在检查录制组件并分析录像");
   RunCli("analyze \""+path+"\"","Demo 入库");
   var prepared=Resolve(protocol,true,automatic,expected);
   if(!prepared.ready || prepared.hlaeExe==null)throw new IOException("录制环境已改变，请重新检测版本");
   int completed=0;
   foreach(Dictionary<string,object> job in jobs){
       Progress("正在录制 "+(completed+1)+"/"+jobs.Count+" · "+job["outputFileName"]);
       var live=Resolve(protocol,false,automatic,expected);
       if(!live.ready||live.hlaeExe==null||GameVersion(live.exe)!=expected||Protocol(path)!=protocol)
         throw new IOException("CS2 或 Demo 版本已变化，已暂停录制");
       string folder=Record(job,path,live);
       completed++;
       Send(new {state="recorded",completed=completed,folder=folder});
   }
 }
 static string Record(Dictionary<string,object> cfg,string path,Profile profile) {
   cfg["keepRawFilesOnGameError"]=true;
   RoundCapture capture=null;
   if(cfg.ContainsKey("roundCuts"))
     capture=new RoundCapture(cfg,VideoFolder(path),Path.Combine(Csdm,@"ffmpeg\bin\ffmpeg.exe"));
   var tmp=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString()+".json");
   try {
     // CS:DM removes JSONC comments before parsing, including # inside names.
     File.WriteAllText(tmp,json.Serialize(cfg).Replace("#",@"\u0023").Replace("/",@"\u002f"),new UTF8Encoding(false));
     CheckValve(profile.exe);
     CheckIdle();
     using(var session=new Session(Csdm)){
       session.Apply(profile);
       try{RunCli("video --config-file \""+tmp+"\"","CS:DM 录制");}
       catch(IOException ex){
         throw new IOException("CS:DM 录制失败，请检查 "+cfg["outputFolderPath"]+" 和 "+Path.Combine(Csdm,@"logs\csdm.log")+"。"+ex.Message,ex);
       }
     }
     if(capture==null)return (string)cfg["outputFolderPath"];
     Progress("正在切分镜头并处理成片，请保留临时目录");
     capture.Finish();
     return capture.ResultFolder;
   } finally {File.Delete(tmp);}
 }
 [STAThread]
 static void Main(string[] args){
   try{Run(args);}catch(Exception e){
     try{Send(new {state="error",message=e.Message});}catch(IOException){}
   }
 }
}
