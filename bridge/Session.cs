using System;
using System.IO;
using System.Text;
using System.Collections;
using System.Linq;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // The CLI's video JSON does not contain game paths or launch options.
    internal sealed class Session : IDisposable {
        readonly string file,journal;
        static readonly string[] Keys={"cs2ExecutablePath","customCs2LocationEnabled","cs2PluginVersion","launchParameters",
            "customExecutableLocation","customLocationEnabled"};
        static Row Section(Row settings,int i){
            return i<4?(Row)settings["playback"]:(Row)((Row)settings["video"])["hlae"];
        }
        internal static string DisplayArguments(string current,string mode){
            if(mode==null)return current;
            string flag;
            switch(mode){
                case "windowed":flag="-sw";break;
                case "borderless":flag="-noborder";break;
                case "fullscreen":flag="-fullscreen";break;
                default:throw new InvalidDataException("CS2 录制窗口模式无效");
            }
            var tokens=Regex.Matches(current??"", @"(?:[^\s""]+|""[^""]*"")+").Cast<Match>();
            return String.Join(" ",tokens.Select(token=>token.Value).Where(value=>!Regex.IsMatch(value,
                @"\A-(?:sw|window|windowed|startwindowed|noborder|full|fullscreen)\z",RegexOptions.IgnoreCase)).Concat(new[]{flag}));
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
        internal void Apply(Profile p,string mode=null){
            if(Pending)throw new IOException("上一场录制的配置尚未恢复");
            if(!p.ready||p.exe==null||p.hlaeExe==null)throw new IOException(p.message);
            string before=File.ReadAllText(file);
            var settings=json.Deserialize<Row>(before);
            object[] values={p.exe,true,p.plugin,DisplayArguments(Value(Section(settings,3),Keys[3]) as string,mode),p.hlaeExe,true};
            for(int i=0;i<Keys.Length;i++)
                if(i!=3||mode!=null)Section(settings,i)[Keys[i]]=values[i];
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
                    if(!section.ContainsKey(key)||!Object.Equals(section[key],Value(Section(expected,i),key)))continue;
                    if(Section(old,i).ContainsKey(key))section[key]=Section(old,i)[key];
                    else section.Remove(key);
                }
                Replace(file,current,json.Serialize(now));
            }
            File.Delete(journal);
        }
    }
    static void CheckGameIdle(){
        if(HlaeUpdater.Playing())throw new IOException("请先关闭已运行的 CS2 和 HLAE，避免打断当前游戏");
    }
    static void Recover(){
        var session=new Session(Csdm);
        if(session.Pending){CheckGameIdle();session.Dispose();}
    }
}
