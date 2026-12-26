using System;
using System.IO;
using System.Text;
using System.Collections;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // The CLI's video JSON does not contain game paths. The CS:DM daemon
    // reads these five keys from settings.json when the recording starts.
    internal sealed class Session : IDisposable {
        readonly string file,journal;
        static readonly string[] Keys={"cs2ExecutablePath","customCs2LocationEnabled","cs2PluginVersion",
            "customExecutableLocation","customLocationEnabled"};
        static Row Section(Row settings,int i){
            return i<3?(Row)settings["playback"]:(Row)((Row)settings["video"])["hlae"];
        }
        internal Session(string root){
            file=Path.Combine(root,"settings.json");
            journal=Path.Combine(root,"studio-session.json");
        }
        internal bool Pending{get{return File.Exists(journal);}}
        static void Replace(string file,string before,string after){
            var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                File.WriteAllText(temp,after,new UTF8Encoding(false));
                if(File.ReadAllText(file)!=before)throw new IOException("CS:DM 配置已改变，请稍后重试");
                File.Replace(temp,file,null);
            } finally {if(File.Exists(temp))File.Delete(temp);}
        }
        internal void Apply(Profile p){
            if(Pending)throw new IOException("上一场录制的配置尚未恢复");
            if(!p.ready||p.exe==null||p.hlaeExe==null)throw new IOException(p.message);
            string before=File.ReadAllText(file);
            var settings=json.Deserialize<Row>(before);
            object[] values={p.exe,true,p.plugin,p.hlaeExe,true};
            for(int i=0;i<Keys.Length;i++)Section(settings,i)[Keys[i]]=values[i];
            var applied=json.Serialize(settings);
            string tmp=journal+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                File.WriteAllText(tmp,json.Serialize(new {before=before,applied=applied}));
                File.Move(tmp,journal);
            }finally{if(File.Exists(tmp))File.Delete(tmp);}
            try{Replace(file,before,applied);}
            catch{File.Delete(journal);throw;}
        }
        public void Dispose(){
            if(!Pending)return;
            var saved=json.Deserialize<Row>(File.ReadAllText(journal));
            string current=File.ReadAllText(file),before=(string)saved["before"],applied=(string)saved["applied"];
            if(current==applied)Replace(file,current,before);
            else if(current!=before){
                // Preserve preferences changed in the manager during the job.
                var now=json.Deserialize<Row>(current);
                var old=json.Deserialize<Row>(before);
                var expected=json.Deserialize<Row>(applied);
                for(int i=0;i<Keys.Length;i++){
                    var key=Keys[i];
                    var section=Section(now,i);
                    if(!section.ContainsKey(key)||!Object.Equals(section[key],Section(expected,i)[key]))continue;
                    if(Section(old,i).ContainsKey(key))section[key]=Section(old,i)[key];
                    else section.Remove(key);
                }
                Replace(file,current,json.Serialize(now));
            }
            File.Delete(journal);
        }
    }
    static void CheckIdle(){
        if(HlaeUpdater.Playing())throw new IOException("请先关闭已运行的 CS2 和 HLAE，避免打断当前游戏");
        var queue=json.Deserialize<Row>(RunCli("video list --json","读取录制队列"));
        if(true.Equals(queue["isPaused"]))throw new IOException("CS:DM 录制队列已暂停，请先恢复队列");
        foreach(Row job in (IEnumerable)queue["videos"]){
            var state=(string)job["status"];
            if(state!="success" && state!="error")throw new IOException("CS:DM 正在处理其他任务，请等待其完成");
        }
    }
    static void Recover(){
        var session=new Session(Csdm);
        if(session.Pending){CheckIdle();session.Dispose();}
    }
}
