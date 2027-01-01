using System;
using System.Collections;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class CaptureNames {
        readonly string demo,player;
        readonly IList clips;
        readonly Row combined;
        internal readonly string Folder;
        internal Action<string,int[]> Published;

        internal CaptureNames(Row settings,string output,string steamId,int count) {
            demo=DemoName(Value(settings,"demo") as string);
            player=Component(Value(settings,"player") as string,steamId,32);
            Folder=Path.Combine(output,demo);
            clips=Value(settings,"clips") as IList;
            combined=Value(settings,"combined") as Row;
            if(clips==null||clips.Count!=count||combined==null)
                throw new InvalidDataException("输出命名信息与镜头数量不一致");
        }

        internal static string DemoName(string name) {
            return Component(Regex.Replace(name??"",@"\.dem(?:\.info)?\z","",RegexOptions.IgnoreCase),"Demo",100);
        }
        internal static string Component(string value,string fallback,int limit) {
            string safe=Regex.Replace(value??"",@"[<>:""/\\|?*\p{Cc}\p{Cf}]","_").Trim(' ','.');
            if(String.IsNullOrEmpty(safe))safe=fallback;
            var elements=StringInfo.ParseCombiningCharacters(safe);
            if(elements.Length>limit)safe=safe.Substring(0,elements[limit]).TrimEnd(' ','.');
            if(Regex.IsMatch(safe,@"\A(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|\z)",RegexOptions.IgnoreCase))safe="_"+safe;
            return safe;
        }
        internal string Stem(int index,bool alpha) {
            var info=index<0?combined:(Row)clips[index];
            var rounds=((IList)info["rounds"]).Cast<object>().Select(Convert.ToInt32).Distinct().OrderBy(r=>r).ToArray();
            if(rounds.Length==0||rounds[0]<1)throw new InvalidDataException("输出命名缺少回合编号");
            string round=rounds.Length>3?"R"+rounds[0]+"-R"+rounds[rounds.Length-1]:
                String.Join("+",rounds.Select(r=>"R"+r));
            int opponents=Convert.ToInt32(info["opponents"]);
            int kills=Convert.ToInt32(info["kills"]);
            string prefix=kills+"k_"+(rounds.Length==1&&opponents>0?"1v"+opponents+"_":"")+round+"_"+
                Component(Value(info,"weapon") as string,"Unknown",24)+"_"+player+(alpha?"_Alpha_":"_");
            return prefix+Component(demo,"Demo",Math.Max(1,Math.Min(100,234-Folder.Length-prefix.Length)));
        }

        static void Transfer(string source,string target,Action<string> progress) {
            bool copied=false;
            RecordingRetry.Run("输出 "+Path.GetFileName(target),attempt=>copied=MoveOrCopy(source,target),progress);
            if(copied)RecordingRetry.Run("清理已输出的临时文件",attempt=>File.Delete(source),progress);
        }
        static bool MoveOrCopy(string source,string target) {
            if(String.Equals(Path.GetPathRoot(source),Path.GetPathRoot(target),StringComparison.OrdinalIgnoreCase)){
                try{File.Move(source,target);return false;}
                catch(IOException){if(!File.Exists(source)||File.Exists(target))throw;}
            }
            string part=Path.Combine(Path.GetDirectoryName(target),".reco-"+Guid.NewGuid().ToString("N")+".part");
            try{
                File.Copy(source,part);
                File.Move(part,target);
            }finally{
                if(File.Exists(part))File.Delete(part);
            }
            return true;
        }
        internal void Publish(string dir,int index,string video,string alpha,Action<string> progress=null) {
            string videoStem=video==null?null:Stem(index,false);
            string alphaStem=alpha==null?null:Stem(index,true);
            RecordingRetry.Run("创建视频目录",attempt=>Directory.CreateDirectory(Folder),progress);
            for(int attempt=1;;attempt++){
                string suffix=attempt==1?"":"_"+attempt;
                string targetVideo=videoStem==null?null:Path.Combine(Folder,videoStem+suffix+Path.GetExtension(video));
                string targetAlpha=alphaStem==null?null:Path.Combine(Folder,alphaStem+suffix+Path.GetExtension(alpha));
                if(Exists(targetVideo)||Exists(targetAlpha))continue;
                if(targetVideo!=null){
                    Transfer(Path.Combine(dir,video),targetVideo,progress);
                    if(Published!=null){
                        var info=index<0?combined:(Row)clips[index];
                        Published(targetVideo,((IList)info["rounds"]).Cast<object>().Select(Convert.ToInt32).Distinct().ToArray());
                    }
                }
                if(targetAlpha!=null)Transfer(Path.Combine(dir,alpha),targetAlpha,progress);
                return;
            }
        }
        static bool Exists(string path){return path!=null&&(File.Exists(path)||Directory.Exists(path));}
    }
}
