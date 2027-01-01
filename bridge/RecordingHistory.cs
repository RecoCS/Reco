using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class RecordedSource {
        public string key,checksum,name,map,player,steamId;
        public int[] rounds;
        public bool Matches(string id){return key==id||checksum==id;}
        public RecordedSource(){}
        internal RecordedSource(Row data,string original,string name,string player,string id,int[] rounds){
            checksum=Value(data,"checksum") as string;
            key=IsCsdmChecksum(original)?original:checksum;
            if(!IsCsdmChecksum(key))throw new InvalidDataException("无法识别录像校验值");
            this.name=name;this.player=player;this.steamId=id;this.rounds=rounds;
            map=Value(data,"mapName") as string;
        }
    }
    internal sealed class RecordingHistory {
        public string id,path,folder,root,hash,kind,created;
        public long bytes,modified;
        public bool preview,detached;
        public RecordedSource[] sources;
        internal static string Store {get{return Path.Combine(Studio,"Recordings");}}
        static bool Video(string file){
            return new[]{".mp4",".mov",".mkv"}.Contains(Path.GetExtension(file),StringComparer.OrdinalIgnoreCase);
        }
        internal static RecordingHistory Create(string file,string root,string kind,bool preview,params RecordedSource[] sources){
            var info=new FileInfo(file);
            if(!Video(file)||info.Length<=0)throw new IOException("成片格式或大小无效");
            return new RecordingHistory{id=Guid.NewGuid().ToString("N"),path=info.FullName,
                folder=info.DirectoryName,root=root,hash=HashFile(file),bytes=info.Length,modified=info.LastWriteTimeUtc.Ticks,
                kind=kind,preview=preview,sources=sources,created=DateTime.UtcNow.ToString("o")};
        }
        internal void Save(string store){
            Directory.CreateDirectory(store);
            string target=Path.Combine(store,id+".json"),temp=target+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                File.WriteAllText(temp,json.Serialize(this),new UTF8Encoding(false));
                if(File.Exists(target))File.Replace(temp,target,null);
                else File.Move(temp,target);
            }finally{if(File.Exists(temp))File.Delete(temp);}
        }
        internal static IEnumerable<RecordingHistory> Read(string store){
            if(!Directory.Exists(store))yield break;
            foreach(string file in Directory.EnumerateFiles(store,"*.json")){
                RecordingHistory item;
                try{item=json.Deserialize<RecordingHistory>(File.ReadAllText(file));}
                catch(ArgumentException){continue;}
                catch(IOException){continue;}
                if(item!=null&&item.sources!=null&&item.id==Path.GetFileNameWithoutExtension(file))yield return item;
            }
        }
        // Only search the original output locations. No browser-supplied launch paths.
        bool Match(string file,bool verify){
            try{
                var info=new FileInfo(file);
                if(!Video(file)||!info.Exists||info.Length!=bytes||(info.Attributes&FileAttributes.ReparsePoint)!=0)return false;
                if(!verify&&file==path&&info.LastWriteTimeUtc.Ticks==modified)return true;
                return HashFile(file)==hash;
            }catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
        }
        internal bool Resolve(string store,bool verify=false){
            if(detached)return false;
            if(Match(path,verify)){
                long stamp=File.GetLastWriteTimeUtc(path).Ticks;
                if(stamp!=modified){modified=stamp;Save(store);}
                return true;
            }
            foreach(string dir in new[]{folder,root}.Distinct(StringComparer.OrdinalIgnoreCase)){
                if(!Directory.Exists(dir))continue;
                try{
                    foreach(string file in Directory.EnumerateFiles(dir)){
                        if(file==path||!Match(file,true))continue;
                        path=file;modified=File.GetLastWriteTimeUtc(file).Ticks;
                        Save(store);
                        return true;
                    }
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
            return false;
        }
        internal static void Handle(Row cfg,string action){
            string key=Value(cfg,"key") as string;
            if(!IsCsdmChecksum(key))throw new InvalidDataException("缺少 Demo 校验值");
            var matches=Read(Store).Where(item=>item.sources.Any(s=>s.Matches(key)));
            if(action=="recordingHistory"){
                foreach(var r in matches){
                    bool linked=r.Resolve(Store);
                    Send(new {state="recordingItem",r.id,r.kind,r.preview,r.created,r.sources,r.detached,linked,
                        name=Path.GetFileName(r.path),path=r.path});
                }
                Send(new {state="historyDone"});
                return;
            }
            var itemToOpen=matches.SingleOrDefault(r=>r.id==Value(cfg,"id") as string);
            if(itemToOpen==null)throw new IOException("找不到视频记录");
            if(action=="toggleRecordingLink"&&itemToOpen.sources.Length==2){
                itemToOpen.detached=true.Equals(Value(cfg,"detached"));
                itemToOpen.Save(Store);
            }else if(action=="playRecording"){
                if(!itemToOpen.Resolve(Store,true))throw new IOException("视频已移走或内容变化，请放回原目录");
                Process.Start(new ProcessStartInfo(itemToOpen.path){UseShellExecute=true,Verb="open"});
            }else throw new InvalidDataException("无效的录像操作");
            Send(new {state="historyDone"});
        }
    }
    static void SaveVideo(string file,string root,string kind,bool preview,params RecordedSource[] sources){
        try{
            RecordingHistory.Create(file,root,kind,preview,sources).Save(RecordingHistory.Store);
        }catch(Exception e){Progress("成片已输出，保存指纹失败 · "+e.Message);}
    }
    static void SyncRecordedTags(IEnumerable<string> keys){
        if(!Tools.UseCsdm)return;
        try{
            var ids=keys.Where(IsCsdmChecksum).Distinct().ToArray();
            if(ids.Length==0)return;
            using(var db=new CsdmDatabase(FindManager(),Value(ReadCsdmSettings(),"database") as Row))
                db.MarkRecorded(ids);
        }catch(Exception e){Progress("已保留本机历史，标签待同步 · "+e.Message);}
    }
}
