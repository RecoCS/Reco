using System;
using System.Globalization;
using System.IO;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // Source ticks are local to each demo. Material and timeline indices below
    // are zero-based frames, with an exclusive end, just like the editor plan.
    internal sealed class TransitionEdit {
        internal readonly TransitionTake Take;
        internal readonly int Cut,OriginalStart,OriginalEnd,RequestedFrames;
        internal readonly double Flight,Extra;
        internal int InFrame,OutFrame,CutFrame;
        internal bool Measured;
        internal string Name {get;private set;}
        internal int Count {get{return OutFrame-InFrame;}}
        internal int Handle {get{return Take.Outgoing?Count-CutFrame:CutFrame;}}
        int Frames(int ticks){return Take.Frames(ticks);}

        internal TransitionEdit(TransitionTake take,int from,int to,double otherFlight,double seconds){
            if(!(seconds>=0&&seconds<=otherFlight+1e-6))
                throw new InvalidDataException("剪辑余量不可为负或超过另一侧的飞行时长");
            Take=take;
            OriginalStart=take.Start;OriginalEnd=take.End;
            Cut=take.Outgoing?OriginalEnd:OriginalStart;
            Flight=(double)Math.Abs(take.Handoff-Cut)/take.Rate;
            RequestedFrames=(int)Math.Round(seconds*take.CaptureFps,MidpointRounding.AwayFromZero);
            int available=take.Outgoing?to-Cut:Cut-from;
            int room=Math.Min(available,(int)Math.Floor(otherFlight*take.Rate+1e-6));
            // Record real guard frames for HLAE startup/stop latency. They
            // are discarded using the CAM clock, never added as still frames.
            int ticks=Math.Max(0,Math.Min(room,(int)Math.Ceiling(seconds*take.Rate)+(take.Outgoing?2:8)));
            Extra=(double)ticks/take.Rate;
            if(take.Outgoing){
                take.Start=Math.Max(from,take.Start-2);
                take.End+=ticks;
            }else take.Start-=ticks;
        }
        internal void Align(int count,double? firstTime,double? pathTime){
            Measured=firstTime.HasValue&&pathTime.HasValue;
            double offset=Take.Outgoing?Flight:Extra;
            int cut=Measured?(int)Math.Round((pathTime.Value+offset-firstTime.Value)*Take.CaptureFps,
                MidpointRounding.AwayFromZero):Frames(Cut-Take.Start);
            if(cut<0||cut>count)throw new InvalidDataException("相机记录的参考点超出实拍范围");
            InFrame=Math.Max(0,cut-(Take.Outgoing?Frames(Cut-OriginalStart):RequestedFrames));
            OutFrame=Take.Outgoing?Math.Min(count,cut+RequestedFrames):count;
            CutFrame=cut-InFrame;
            if(Count<1)throw new InvalidDataException("剪辑素材无可用画面");
        }
        internal void Publish(string encoder,TransitionNames names,string source){
            string dir=names.Folder;
            Name=Take.Outgoing?names.FlyOut:names.FlyIn;
            int n=TransitionExport.CheckVideo(encoder,source,Take.VideoWidth,Take.Height,
                Frames(Take.End-Take.Start),Take.CaptureFps,Take.Tolerance,Take.Recording.Audio);
            string cam=Path.Combine(dir,Take.Outgoing?"A.cam":"B.cam");
            double? first=null,start=null;
            if(File.Exists(cam)){
                first=Double.Parse(File.ReadLines(cam).Skip(4).First().Split(' ')[0],CultureInfo.InvariantCulture);
                var report=json.Deserialize<Row>(File.ReadAllText(Path.Combine(dir,Take.Outgoing?"A-verification.json":"B-verification.json")));
                start=Convert.ToDouble(report["start"],CultureInfo.InvariantCulture);
            }
            Align(n,first,start);
            var options=Take.Recording;
            int pov=CutFrame+(Take.Outgoing?-1:1)*Frames(Math.Abs(Cut-Take.Handoff));
            string graph="[0:v]trim=start_frame="+InFrame+":end_frame="+OutFrame+
                TransitionExport.Timeline(Take,pov,Count)+"[v]";
            if(options.Audio)graph+=";[0:a]aresample=48000,atrim=start_sample="+(long)Math.Round(InFrame*48000/Take.CaptureFps)+
                ",asetpts=PTS-STARTPTS,"+options.Tempo+"apad,atrim=end_sample="+(Count*48000L/Take.Fps)+"[a]";
            RecordingRetry.Encode(encoder,dir,"导出独立素材 "+Name,i=>"-i "+DirectCapture.Arg(source)+
                " -filter_complex_threads 4 -filter_complex "+DirectCapture.Arg(graph)+" -map [v]"+
                (options.Audio?" -map [a] "+options.AudioCodec:" -an")+options.Delivery,Name,Progress);
            TransitionExport.CheckVideo(encoder,Path.Combine(dir,Name),Take.VideoWidth,Take.Height,Count,Take.Fps,0,options.Audio);
        }
        internal object Info(int timelineStart){
            return new {file=Name,timelineStart,cutFrame=CutFrame,frames=Count,requestedFrames=RequestedFrames,
                handleFrames=Handle,measured=Measured,rawIn=InFrame,rawOut=OutFrame,sourceCutTick=Cut};
        }
        internal static string Code(int frame,int fps){
            return String.Format(CultureInfo.InvariantCulture,"{0:00}:{1:00}:{2:00}:{3:00}",frame/fps/3600,
                frame/fps/60%60,frame/fps%60,frame%fps);
        }
        internal static string WriteGuide(string dir,TransitionEdit a,TransitionEdit b){
            int fps=a.Take.Fps,place=a.CutFrame-b.CutFrame,overlap=a.Handle+b.Handle;
            var guide="按 "+fps+" fps 非丢帧时间线放置，帧号从 0 开始。\r\n"+
                "V1  "+a.Name+"  起点 00:00:00:00，素材内参考点 "+Code(a.CutFrame,fps)+"\r\n"+
                "V2  "+b.Name+"  起点 "+Code(place,fps)+"，素材内参考点 "+Code(b.CutFrame,fps)+"\r\n"+
                "重叠区间 "+Code(place,fps)+" 至 "+Code(a.Count,fps)+"，共 "+overlap+" 帧（结束帧不含）。\r\n"+
                "可在重叠区间移动切点、做遮罩或关键帧。请单独处理音轨，避免叠加两份游戏声。\r\n";
            if(a.Handle<a.RequestedFrames||b.Handle<b.RequestedFrames)
                guide+="部分余量受回合或可用运镜帧数限制，已按实拍范围缩短。\r\n";
            if(!a.Measured||!b.Measured)guide+="未取得完整 CAM 时钟，按 Tick 估算对齐，请手动复核。\r\n";
            File.WriteAllText(Path.Combine(dir,"edit.txt"),guide,System.Text.Encoding.UTF8);
            File.WriteAllText(Path.Combine(dir,"edit.json"),json.Serialize(new {fps,overlapFrames=overlap,
                referenceFrame=a.CutFrame,A=a.Info(0),B=b.Info(place)}));
            return guide;
        }
    }
}
