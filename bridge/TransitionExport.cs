using System;
using System.Globalization;
using System.IO;
using System.Linq;

partial class Host {
    internal static class TransitionExport {
        static string Num(double n){return n.ToString("0.########",CultureInfo.InvariantCulture);}
        internal static int Frames(int ticks,int rate,double fps){
            return (int)Math.Round((double)ticks*fps/rate,MidpointRounding.AwayFromZero);
        }
        internal static int CheckVideo(string encoder,string path,int width,int height,int frames,double fps,int tolerance,bool sound=true){
            var probe=Path.Combine(Path.GetDirectoryName(encoder),"ffprobe.exe");
            bool mkv=path.EndsWith(".mkv",StringComparison.OrdinalIgnoreCase);
            string data=RoundCapture.RunTool(probe,Path.GetDirectoryName(path),
                "-v error "+(mkv?"-count_packets ":"")+"-show_entries stream=codec_type,width,height,nb_frames,nb_read_packets,duration:format=duration -of json "+DirectCapture.Arg(path));
            var result=json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(data);
            var streams=((System.Collections.IEnumerable)result["streams"])
                .Cast<System.Collections.Generic.Dictionary<string,object>>().ToArray();
            var video=streams.FirstOrDefault(s=>Equals(s["codec_type"],"video"));
            var audio=streams.FirstOrDefault(s=>Equals(s["codec_type"],"audio"));
            if(video==null||(audio!=null)!=sound||Convert.ToInt32(video["width"])!=width||Convert.ToInt32(video["height"])!=height)
                throw new IOException("转场画面尺寸或音视频轨道不符，请检查 "+path);
            int n=Convert.ToInt32(video[mkv?"nb_read_packets":"nb_frames"]);
            var clock=mkv?(System.Collections.Generic.Dictionary<string,object>)result["format"]:audio??video;
            double duration=Double.Parse((string)clock["duration"],CultureInfo.InvariantCulture);
            if(Math.Abs(n-frames)>tolerance||Math.Abs(duration-(double)frames/fps)>.08+(double)tolerance/fps)
                throw new IOException("转场画面或音轨时长不符，预期 "+frames+" 帧，实际 "+n+" 帧");
            return n;
        }
        internal static string Timeline(TransitionTake take,int pov,int count){
            string badge=take.Recording.Badge;
            // Preserve one output frame per captured frame at the delivery rate.
            // Give fps a final timestamp, then discard its sentinel frame.
            string retime=take.Recording.Speed==1?"":",tpad=stop_mode=clone:stop=1";
            retime+=",settb=1/"+take.Fps+",setpts=N";
            if(take.Recording.Speed!=1)retime+=",fps="+take.Fps+",trim=end_frame="+count;
            return retime+",setsar=1"+
                (String.IsNullOrEmpty(badge)?"":","+badge+":enable='"+(take.Outgoing?"lt":"gte")+"(n,"+pov+")'");
        }
        internal static string Filters(int a,int b,int fps,int fade,TransitionTake left=null,TransitionTake right=null,bool published=false){
            // Pad by half of the blend on both sides. The crossfade therefore
            // spends no additional demo time and the B kill keeps its offset.
            bool audio=left==null||left.Recording.Audio;
            Func<int,int,string> part=(i,n)=>{
                string pad=fade==0?"":",tpad="+(i==0?"stop":"start")+"_mode=clone:"+(i==0?"stop":"start")+"="+fade;
                double ramp=Math.Min(.14,n/(double)fps/3);
                var take=published?null:(i==0?left:right);
                string time=take==null?",settb=1/"+fps+",setpts=N,setsar=1":Timeline(take,take.Frames(take.Handoff-take.Start),n);
                string video="["+i+":v]tpad=stop_mode=clone:stop=8,trim=end_frame="+n+time+pad+"[v"+i+"];";
                if(!audio)return video;
                return video+"["+i+":a]aresample=48000,aformat=channel_layouts=stereo,"+
                    (take==null?"":take.Recording.Tempo)+"apad,atrim=end_sample="+(n*48000L/fps)+
                    ",asetpts=PTS-STARTPTS,afade=t="+(i==0?"out:st="+Num(n/(double)fps-ramp):"in:st=0")+
                    ":d="+Num(ramp)+"[a"+i+"];";
            };
            return part(0,a)+part(1,b)+"[v0][v1]"+(fade==0?"concat=n=2:v=1:a=0":
                "xfade=transition=fade:duration="+Num(2.0*fade/fps)+":offset="+Num((a-fade)/(double)fps))+
                ",fps="+fps+",tpad=stop_mode=clone:stop=2,trim=end_frame="+(a+b)+
                "[v]"+(audio?";[a0][a1]concat=n=2:v=0:a=1[a]":"");
        }
        // Only the viewing copy mixes the two scenes. Its overlap uses moving
        // frames from each demo and never changes the duration of the plan.
        internal static string ReviewFilter(TransitionEdit a,TransitionEdit b,int first,int second){
            int fps=a.Take.Fps;
            int pre=Math.Min(fps/5,b.Handle),post=Math.Min(fps/5,a.Handle);
            int n=pre+post;
            bool audio=a.Take.Recording.Audio;
            if(n==0)return Filters(first,second,fps,0,a.Take,b.Take,true);
            Func<int,int,int,string> trim=(i,from,to)=>
                "["+i+":v]trim=start_frame="+from+":end_frame="+to+",settb=1/"+fps+",setpts=N,setsar=1[v"+i+"];"+
                (audio?"["+i+":a]aresample=48000,apad,atrim=start_sample="+(from*48000L/fps)+
                ":end_sample="+(to*48000L/fps)+",asetpts=PTS-STARTPTS[a"+i+"];":"");
            return trim(0,0,first+post)+trim(1,b.CutFrame-pre,b.Count)+
                "[v0][v1]xfade=transition=fade:duration="+Num((double)n/fps)+":offset="+Num((double)(first-pre)/fps)+
                ",fps="+fps+",tpad=stop_mode=clone:stop=2,trim=end_frame="+(first+second)+",format=yuv420p[v]"+
                (audio?";[a0][a1]acrossfade=ns="+(n*48000L/fps)+"[a]":"");
        }
        internal static void Join(string encoder,TransitionNames names,string[] files,TransitionTake a,TransitionTake b,bool sky,
            TransitionEdit[] edits=null){
            string dir=names.Folder;
            bool preview=names.Review;
            int fps=a.Fps;
            int first=a.Frames(a.End-a.Start),second=b.Frames(b.End-b.Start);
            int handleA=a.Frames(a.Handoff-a.Start),handleB=b.Frames(b.End-b.Handoff);
            int fade=sky?Math.Min(fps/5,Math.Min(first-handleA,second-handleB)/2):0;
            string filter=Filters(first,second,fps,fade,a,b);
            int blend=2*fade;
            if(edits!=null){
                var left=edits[0];var right=edits[1];
                first=left.CutFrame;second=right.Count-right.CutFrame;
                handleA=first-a.Frames(left.Cut-a.Handoff);
                handleB=second-b.Frames(b.Handoff-right.Cut);
                blend=Math.Min(fps/5,left.Handle)+Math.Min(fps/5,right.Handle);
                filter=ReviewFilter(left,right,first,second);
                files=new[]{left.Name,right.Name};
            }
            var options=a.Recording;
            string sound=options.Audio?" "+options.AudioCodec:" -an";
            string review=" -c:v libx264 -crf "+options.FinalCrf+" -preset veryfast -threads 6 -pix_fmt yuv420p -movflags +faststart";
            string video=names.Mix;
            RecordingRetry.Encode(encoder,dir,"合成转场",i=>"-i "+DirectCapture.Arg(files[0])+" -i "+DirectCapture.Arg(files[1])+
                " -filter_complex_threads 4 -filter_complex "+DirectCapture.Arg(filter)+" -map [v]"+(options.Audio?" -map [a]":"")+
                (preview?review:options.Delivery)+sound,video,Progress);
            CheckVideo(encoder,Path.Combine(dir,video),a.VideoWidth,a.Height,first+second,fps,0,options.Audio);
            int count=first+second-handleA-handleB;
            RecordingRetry.Encode(encoder,dir,"生成独立运镜预览",i=>"-ss "+Num((double)handleA/fps)+" -i "+DirectCapture.Arg(video)+
                " -t "+Num((double)count/fps)+review+sound,names.Flight,Progress);
            CheckVideo(encoder,Path.Combine(dir,names.Flight),a.VideoWidth,a.Height,count,fps,1,options.Audio);
            File.WriteAllText(Path.Combine(dir,"join.json"),json.Serialize(new {fps,first,second,flightStartFrame=handleA,
                flightFrames=count,blendFrames=blend,sky,preview}));
        }
    }
}
