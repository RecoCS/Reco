using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal static bool ContinueTransitionFeed(string sourceA,string sourceB,int roundA,int roundB,string playerA,string playerB){
        return !String.IsNullOrEmpty(sourceA)&&String.Equals(sourceA,sourceB,StringComparison.OrdinalIgnoreCase)&&
            roundA==roundB&&playerA==playerB;
    }
    sealed class TransitionJob {
        internal string Tag,FileName,Map,Build,Media;
        internal Profile Profile;
        internal Row Data;
        internal TransitionTake Take;
        internal Lens Eye;
        internal Lens[] Track;
        internal TransitionMesh Mesh;
        internal int Earliest,Latest,Round;
        internal double Seconds {get{return (double)(Take.Outgoing?Take.End-Take.Handoff:Take.Handoff-Take.Start)/Take.Rate;}}
        static int Tick(Row row,string field){
            int t;
            if(!Int32.TryParse(Convert.ToString(Value(row,field),CultureInfo.InvariantCulture),out t)||t<0)
                throw new InvalidDataException("无效的转场字段 "+field);
            return t;
        }
        internal TransitionJob(Row clip,bool outgoing,bool preview,bool automatic,int width,TransitionJob previous){
            Tag=outgoing?"A":"B";
            Row source=(Row)clip["demo"],evt=(Row)clip["event"],range=(Row)clip["recording"];
            FileName=ValidDemo((string)source["path"]);
            int protocol=Protocol(FileName);
            if(protocol!=Tick(source,"protocol"))throw new IOException(Tag+" 的 Demo 版本已变化");
            Profile=ResolveImport(protocol,automatic,null,FileName);
            if(!Profile.ready)throw new IOException(Tag+" · "+Profile.message);
            Build=TransitionMesh.Client(Profile);
            Data=previous!=null&&previous.FileName==FileName?previous.Data:ReadAnalyzedDemo(FileName);
            Map=(string)Data["mapName"];
            string checksum=Value(source,"checksum") as string;
            if(String.IsNullOrEmpty(Map)||Map!=(string)source["map"]||
                !String.IsNullOrEmpty(checksum)&&checksum!=(string)Data["checksum"])
                throw new IOException(Tag+" 的 Demo 与计划不符，请重新导入");
            int rate=Tick(Data,"tickrate"),limit=Tick(Data,"tickCount");
            if(rate<1||rate>512||Tick(source,"tickRate")!=rate)throw new IOException(Tag+" 的 Tick 率不符");
            string id=(string)((Row)clip["player"])["steamId"];
            int tick=Tick(evt,"tick"),handoff=Tick(clip,"handoffTick"),start=Tick(range,"startTick"),end=Tick(range,"endTick");
            bool death=outgoing&&Equals(evt["kind"],"death");
            var kills=((IEnumerable)Data["kills"]).Cast<Row>().ToList();
            var selected=kills.FirstOrDefault(k=>Tick(k,"tick")==tick&&
                Convert.ToString(k[death?"victimSteamId":"killerSteamId"])==id&&
                Convert.ToString(k["victimSteamId"])==Convert.ToString(evt["victim"]));
            if(selected==null||!death&&!Equals(evt["kind"],"kill"))throw new InvalidDataException(Tag+" 所选事件与原片不符");
            int round=Round=Tick(selected,"roundNumber");
            var rounds=((IEnumerable)Data["rounds"]).Cast<Row>().OrderBy(r=>Tick(r,"startTick")).ToList();
            var current=rounds.First(r=>Tick(r,"number")==round);
            int from=Tick(current,"startTick");
            var next=rounds.FirstOrDefault(r=>Tick(r,"startTick")>from);
            int to=next==null?limit:Math.Min(limit,Tick(next,"startTick"));
            int official=Convert.ToInt32(Value(current,"endOfficiallyTick"));
            if(official>from)to=Math.Min(to,official);
            int alive=kills.Where(k=>Convert.ToString(k["victimSteamId"])==id&&Tick(k,"roundNumber")==round)
                .Select(k=>Tick(k,"tick")).DefaultIfEmpty(to).Min();
            int sample=outgoing&&handoff==alive?handoff-1:handoff;
            Earliest=Math.Max(DirectCapture.FirstPlaybackTick,from);
            if(Value(clip,"life") is Row)Earliest=Math.Max(Earliest,Tick((Row)clip["life"],"start"));
            Latest=to;
            if(start<Math.Max(DirectCapture.FirstPlaybackTick,from)||end>to||start>=handoff||handoff>=end||
                start>tick||end<=tick||end-start>rate*120||Tick(clip,"povSampleTick")!=sample||
                (outgoing?(handoff>alive||!death&&handoff<tick):(handoff>tick||end>alive)))
                throw new InvalidDataException(Tag+" 的时间超出回合、生命、Demo 或 120 秒镜头范围");
            if((outgoing?end-handoff:handoff-start)<Math.Max(10,rate/4))
                throw new InvalidDataException("飞出和飞入各至少需要 0.25 秒以切换观战视角");
            if(preview){
                if(outgoing)start=Math.Max(start,tick-rate);
                else end=Math.Min(end,tick+rate);
            }
            Take=new TransitionTake{Id=id,Outgoing=outgoing,Start=start,End=end,Sample=sample,Handoff=handoff,
                Rate=rate,Limit=limit,Fps=60,Width=width,Height=width*9/16};
            Mesh=previous!=null&&previous.Map==Map&&previous.Build==Build?previous.Mesh:TransitionMesh.Open(Build,Map);
        }

        internal string MatchId {
            get{
                string checksum=Value(Data,"checksum") as string;
                return String.IsNullOrEmpty(checksum)?FileName:checksum;
            }
        }
        internal void PrepareHistory(){
            if(!Take.Outgoing&&!Take.CarryFeed)return;
            int visible=Take.Outgoing?Take.Start:Take.Handoff;
            int since=visible-Take.Recording.Lifetime*Take.Rate;
            Take.HistoryTick=((IEnumerable)Data["kills"]).Cast<Row>().Where(k=>Tick(k,"roundNumber")==Round&&
                (!Take.Recording.OnlyPlayer||Convert.ToString(k["killerSteamId"])==Take.Id))
                .Select(k=>Tick(k,"tick")).Where(t=>t>since&&t<visible).DefaultIfEmpty(0).Min();
        }

        internal void PrepareEntry(Row clip){
            int shot=Tick((Row)clip["event"],"tick");
            if(Value(clip,"reference") is Row)shot=Math.Min(shot,Tick((Row)clip["reference"],"tick"));
            var shots=Value(Data,"shots") as IEnumerable;
            if(shots!=null)foreach(Row row in shots){
                if(Convert.ToString(row["playerSteamId"])!=Take.Id)continue;
                int tick;
                if(!Int32.TryParse(Convert.ToString(Value(row,"tick")),out tick))continue;
                if(tick>=Take.Handoff)shot=Math.Min(shot,tick);
            }
            Take.PrepareEntry(Earliest,shot);
        }

        internal void Capture(string tmp,string dir,string encoder,Lens[] route=null){
            bool probe=route==null;
            if(Protocol(FileName)!=Profile.protocol||GameVersion(Profile.exe)!=Profile.gameProtocol||
                Build!=TransitionMesh.Client(Profile))throw new IOException("录像或客户端已变化，请重新检测");
            string root=Path.Combine(tmp,Tag+(probe?"-probe":"-take"));
            Directory.CreateDirectory(root);
            Take.Probe=probe;
            Take.Camera=Path.Combine(root,"eye.xml");
            Take.Flight=Path.Combine(root,"flight.xml");
            if(!probe)File.Copy(Path.Combine(dir,Tag+".xml"),Take.Flight);
            var capture=new DirectCapture(Take.Config(),Profile,encoder,root,Data,Take.Recording.Display,
                Take.Recording.AudioCodec,Take.Recording.Startup,Take.Recording.Presentation);
            capture.Run(FileName,Take);
            if(probe){
                Eye=Lens.Read(Take.Camera);
                File.Copy(Take.Camera,Path.Combine(dir,Tag+"-eye.xml"));
                if(Take.EyeStep>0&&File.Exists(Take.Track)){
                    File.Copy(Take.Track,Path.Combine(dir,"B-track.xml"));
                    try{
                        var points=Lens.ReadPoints(Take.Track,TransitionTake.EyeCount);
                        var track=new[]{Eye}.Concat(points.Reverse()).ToArray();
                        double maxStep=8+400.0*Take.EyeStep/Take.Rate;
                        if(track.Zip(track.Skip(1),(p,q)=>p.Distance(q)).All(d=>d<=maxStep))Track=track;
                        else Progress("B · 眼位采样出现位置跳变，跳过肩后跟拍");
                    }catch(InvalidDataException error){Progress("B · "+error.Message);}
                    catch(System.Xml.XmlException){Progress("B · 跟拍采样文件损坏");}
                }
                return;
            }
            string record=Path.Combine(root,"recording");
            string aligned=Path.Combine(record,"aligned.xml"),cam=Path.Combine(record,"actual.cam");
            if(!File.Exists(aligned))
                throw new IOException(Tag+" 没有加载 HLAE 摄影机路径，请检查 HLAE 版本");
            File.Copy(aligned,Path.Combine(dir,Tag+"-aligned.xml"));
            if(File.Exists(cam))File.Copy(cam,Path.Combine(dir,Tag+".cam"));
            else Progress(Tag+" · 此 HLAE 未导出逐帧相机数据，仅校验路径文件");
            var verification=TransitionPath.Verify(aligned,cam,route,Seconds,Take.CaptureFps);
            File.WriteAllText(Path.Combine(dir,Tag+"-verification.json"),json.Serialize(verification));
            Media=Take.Media(root);
            TransitionExport.CheckVideo(encoder,Media,Take.VideoWidth,Take.Height,
                Take.Frames(Take.End-Take.Start),Take.CaptureFps,Take.Tolerance,Take.Recording.Audio);
        }
    }

    static void RecordTransition(Row request){
        var plan=(Row)request["plan"];
        if(!Equals(plan["version"],1))throw new InvalidDataException("不支持的转场计划版本");
        bool preview=true.Equals(Value(request,"preview"));
        bool automatic=true.Equals(Value(request,"autoVersion"));
        var settings=Value(request,"recording") as Row;
        int width=settings!=null?Convert.ToInt32(settings["width"]):preview?1280:Convert.ToInt32(request["width"]);
        if(settings==null&&width!=1280&&width!=1920&&width!=2560&&width!=3840)throw new InvalidDataException("转场分辨率不支持");
        var encoder=RecordingFfmpeg();
        if(encoder==null||!File.Exists(Path.Combine(Path.GetDirectoryName(encoder),"ffprobe.exe")))
            throw new FileNotFoundException("转场录制需要 FFmpeg 和 FFprobe");
        CheckGameIdle();
        Progress("正在核对两份 Demo、事件、工具版本和地图网格");
        var a=new TransitionJob((Row)plan["A"],true,preview,automatic,width,null);
        var b=new TransitionJob((Row)plan["B"],false,preview,automatic,width,a);
        bool soul=!Equals(Value(plan,"entryMode"),"direct");
        if(soul)b.PrepareEntry((Row)plan["B"]);
        var jobs=new[]{a,b};
        var startup=CaptureStartup.ForRequest(Value(request,"studioStartup") as Row);
        foreach(var j in jobs){
            j.Take.Recording.Apply(settings,j.Take,j.Profile);
            j.Take.Recording.Startup=startup;
        }
        RoundCapture.CheckHardware(encoder,a.Take.Config());
        b.Take.CarryFeed=ContinueTransitionFeed(a.MatchId,b.MatchId,a.Round,b.Round,a.Take.Id,b.Take.Id);
        bool interior=Equals(Value(plan,"route"),"interior");
        bool sky=a.Map!=b.Map||true.Equals(Value(request,"sky"))||Equals(Value(plan,"route"),"sky");
        if(interior&&sky)throw new InvalidDataException("地图内穿行仅用于同地图转场");
        TransitionEdit[] edits=null;
        if(!sky){
            var handles=Value(plan,"editHandles") as Row;
            double flyOut=a.Seconds,flyIn=b.Seconds;
            Func<string,double,double> duration=(name,max)=>Value(handles,name)==null?Math.Min(1,max):
                Convert.ToDouble(handles[name],CultureInfo.InvariantCulture);
            edits=new[]{
                new TransitionEdit(a.Take,a.Earliest,a.Latest,flyIn,duration("tailSeconds",flyIn)),
                new TransitionEdit(b.Take,b.Earliest,b.Latest,flyOut,duration("headSeconds",flyOut))
            };
        }
        var missing=jobs.Where(j=>j.Mesh==null).Select(j=>j.Map+" / "+j.Build).Distinct().ToArray();
        foreach(var job in jobs)job.PrepareHistory();
        if(missing.Length>0&&interior)throw new IOException("地图内穿行缺少碰撞网格 "+String.Join("、",missing)+"，请运行 install-geometry.ps1 -Navigation");
        if(missing.Length>0&&!true.Equals(Value(request,"allowUnchecked")))
            throw new IOException("缺少对应版本的碰撞网格 "+String.Join("、",missing)+"。请安装地图数据，或显式允许未校验路线");
        var nav=interior?TransitionNav.Open(b.Build,b.Map):null;
        var preset=Value(plan,"routePreset");
        var via=TransitionPresets.Resolve(b.Map,preset,nav);
        string output=RecordingSettings.OutputFolder(Value(request,"outputFolder")??"");
        if(output.Length>0&&!Directory.Exists(output))throw new IOException("录制目录不可用 "+output);
        if(output.Length==0)output=VideoFolder(a.FileName);
        string key=DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N").Substring(0,6);
        string dir=Directory.CreateDirectory(Path.Combine(output,preview?"TransitionPreview":"Transitions",key)).FullName;
        string tmp=Directory.CreateDirectory(Path.Combine(Studio,"Capture","flight-"+key)).FullName;
        recordingLog=Path.Combine(dir,"recording.log");
        Progress("转场输出目录 · "+dir);
        Progress(a.Take.VideoWidth+" × "+a.Take.Height+" · "+a.Take.Fps+" FPS · "+a.Take.Recording.Codec+
            " · "+a.Take.Recording.Speed+"× · "+(b.Take.CarryFeed?"同人同回合，接管时延续击杀条":"接管时重新开始击杀条"));
        File.WriteAllText(Path.Combine(dir,"transition.plan.json"),json.Serialize(plan));
        try{
            foreach(var j in jobs){
                Progress("提取 "+j.Tag+" 的真实 POV · Tick "+j.Take.Sample);
                j.Capture(tmp,dir,encoder);
            }
            var log=new List<object>();
            Lens[][] paths=null;
            bool followed=false;
            try{
                Lens[] up=sky?TransitionPath.SkyRoute(a.Eye,a.Map,a.Seconds,true,a.Mesh,log):null;
                if(interior){
                    via=TransitionPresets.Order(a.Eye,b.Eye,via);
                    Progress("沿 "+(preset??b.Map)+" 寻路并检查转角 · "+(via.Length==0?"自动寻路":via.Length+" 个预设途经点"));
                }
                Func<Func<double,Lens>,Lens[][]> route=entry=>{
                    if(sky)return new[]{up,TransitionPath.SkyRoute(b.Eye,b.Map,b.Seconds,false,b.Mesh,log,entry)};
                    if(interior)return TransitionPath.Interior(a.Eye,b.Eye,nav,a.Mesh,b.Mesh,
                        edits[0].Flight,edits[1].Flight,edits[0].Extra,edits[1].Extra,entry,
                        (double)b.Take.EyeStep*TransitionTake.EyeCount/b.Take.Rate,log,via);
                    return TransitionPath.Bridge(a.Eye,b.Eye,a.Map,edits[0].Flight,edits[1].Flight,a.Mesh,b.Mesh,log,
                        edits[0].Extra,edits[1].Extra,entry);
                };
                if(b.Track!=null){
                    foreach(int side in new[]{14,-14,0}){
                        log.Add(new {shoulder=side});
                        try{
                            paths=route(s=>TransitionPath.Shoulder(b.Track,(double)b.Take.EyeStep/b.Take.Rate,s,side,side==0?44:86));
                            followed=true;
                            break;
                        }catch(IOException){ /* Try the other shoulder or the original route. */ }
                    }
                }
                if(paths==null)paths=route(null);
                if(soul)Progress((followed?"B · 肩后跟随进入眼位":"B · 跟拍采样或路线不可用，使用原路线")+
                    (b.Take.RaiseTicks>0?" · 抬枪 "+b.Take.RaiseTicks+" Tick":" · 首枪前时间不足，直接显示枪身"));
            }finally{
                File.WriteAllText(Path.Combine(dir,"collision.json"),json.Serialize(new {sky,interior,preset,via,missing,log,soul,followed,b.Take.RaiseTicks,
                    sources=jobs.Select(j=>new {j.Map,j.Build,j.Eye,j.Seconds})}));
            }
            Progress((sky?"天空转场":interior?"地图内穿行":"同地图空间转场")+(missing.Length>0?" · 部分地图未校验":" · 静态网格检查通过"));
            for(int i=0;i<2;i++)TransitionPath.Save(Path.Combine(dir,jobs[i].Tag+".xml"),jobs[i].Seconds,paths[i]);
            foreach(var j in jobs){
                Progress("录制 "+j.Tag+" · "+j.Map+" · Tick "+j.Take.Start+" – "+j.Take.End);
                j.Capture(tmp,dir,encoder,paths[j.Take.Outgoing?0:1]);
            }
            if(edits!=null){
                Progress("根据实拍相机时间对齐 A、B，导出两份带余量的剪辑素材");
                for(int i=0;i<2;i++)edits[i].Publish(encoder,dir,jobs[i].Media);
                Progress(TransitionEdit.WriteGuide(dir,edits[0],edits[1]));
            }
            Progress("合成画面与现场音频，核对帧数和时长");
            TransitionExport.Join(encoder,dir,jobs.Select(j=>j.Media).ToArray(),a.Take,b.Take,sky,preview||!sky,edits);
        }catch(Exception error){throw new IOException(error.Message+" · 诊断目录 "+tmp,error);}
        try{Directory.Delete(tmp,true);}catch(IOException){}catch(UnauthorizedAccessException){}
        string result=Path.Combine(dir,preview||!sky?"preview.mp4":"transition."+a.Take.Recording.Format);
        var sources=jobs.Select(j=>{
            var clip=(Row)plan[j.Tag];
            var source=(Row)clip["demo"];
            return new RecordedSource(j.Data,Value(source,"sourceKey") as string,Value(source,"name") as string,
                Value((Row)clip["player"],"name") as string,j.Take.Id,new[]{j.Round});
        }).ToArray();
        SaveVideo(result,output,"transition",preview,sources);
        SaveVideo(Path.Combine(dir,"flight.mp4"),output,"flight",preview,sources);
        if(edits!=null)for(int i=0;i<2;i++)SaveVideo(Path.Combine(dir,edits[i].Name),output,i==0?"A":"B",preview,sources);
        SyncRecordedTags(sources.Select(s=>s.key));
        Send(new {state="done",folder=dir,file=result,
            clips=edits==null?null:edits.Select(e=>Path.Combine(dir,e.Name)).ToArray(),
            guide=edits==null?null:File.ReadAllText(Path.Combine(dir,"edit.txt")),
            flight=Path.Combine(dir,"flight.mp4"),uncheckedMaps=missing});
    }
}
