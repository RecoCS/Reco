using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // CS:DM clears death notices on each seek. For a round with separated kills,
    // preserve one continuous game capture and cut its MP4 on forced keyframes.
    internal sealed class RoundCapture : IDisposable {
        sealed class Part {
            internal int Sequence,Start,End;
            internal long First,Frames;
        }
        readonly List<Part> parts=new List<Part>();
        readonly List<string> sources=new List<string>();
        readonly string player,ffmpeg,badge,destination;
        readonly string container,pixel,overlayFormat;
        readonly bool prores;
        readonly int finalCrf;
        readonly int audioBitrate,audioSampleRate;
        readonly KillFeed feed;
        readonly bool verifyMotion;
        readonly CaptureNames names;
        internal void OnPublished(Action<string,int[]> save){if(names!=null)names.Published=save;}
        readonly bool join;
        readonly List<int> chapterRounds=new List<int>();
        readonly int fps;
        Action<string> report;
        readonly double rate,speed,inputFps;
        internal readonly string Root;
        internal string ResultFolder { get; private set; }
        long Frame(int ticks){
            return (long)Math.Round(ticks*inputFps/rate,MidpointRounding.AwayFromZero);
        }
        long EventFrame(int ticks){return (long)Math.Ceiling(ticks*inputFps/rate);}
        string Time(double frame){
            return (frame/(double)fps).ToString("0.000000",CultureInfo.InvariantCulture);
        }
        string SourceTime(double frame){
            return (frame/inputFps).ToString("0.000000",CultureInfo.InvariantCulture);
        }
        string Retiming(){
            return Retiming(fps);
        }
        static string Retiming(double frameRate){
            string frequency=frameRate.ToString(CultureInfo.InvariantCulture);
            string interval="1/("+frequency+"*TB)";
            return " -r:v "+frequency+" -bsf:v setts=ts=N*"+interval+":duration="+interval;
        }
        string Audio(){
            string tempo=speed==0.25?"0.5,atempo=0.5":speed==4?"2,atempo=2":speed.ToString(CultureInfo.InvariantCulture);
            // Avoid accumulating AAC encoder delay at each join.
            return " -af atempo="+tempo+",apad "+(join?"-c:a alac":AudioCodec());
        }
        internal string AudioCodec(){
            return "-c:a aac -b:a "+audioBitrate+"k"+(audioSampleRate==0?"":" -ar "+audioSampleRate);
        }
        internal void PrepareFeed(){
            if(feed==null)return;
            Progress("正在用 Purp1e 的网页渲染击杀条");
            RecordingRetry.Run("渲染击杀条",attempt=>feed.Prepare(),Progress,
                error=>RecordingRetry.Transient(error)||error is OperationCanceledException);
        }
        public void Dispose(){if(feed!=null)feed.Dispose();}
        static void Check(bool ok){
            if(!ok)throw new InvalidDataException("回合与镜头范围不一致，请重新导入 Demo");
        }
        internal static void ValidateBadge(string badge){
            if(String.IsNullOrEmpty(badge))return;
            if(!badge.StartsWith("setsar=1,drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text=")
              ||badge.IndexOfAny(new[]{' ','"','\r','\n',';','\t'})>=0 ||badge.Length>512)
                throw new InvalidDataException("玩家信息格式无效");
        }
        static bool ValidEncoderArguments(string options){
            return options!=null&&options.Length<=512&&Regex.IsMatch(options,@"\A[-a-zA-Z0-9_ .,:=/*()]+\z");
        }
        internal static void CheckHardware(string encoder,Row config){
            var settings=(Row)config["ffmpegSettings"];
            var codec=settings["videoCodec"] as string;
            if(Array.IndexOf(new[]{"hevc_nvenc","av1_nvenc","hevc_amf","hevc_qsv"},codec)<0)return;
            string options=settings["outputParameters"] as string;
            if(!ValidEncoderArguments(options))throw new InvalidDataException("硬件编码参数无效");
            try{
                RunTool(encoder,Path.GetDirectoryName(encoder),"-hide_banner -v error -nostdin -f lavfi "+
                    "-i color=s=320x180:r=60 -frames:v 1 -c:v "+codec+" "+options+" -f null -");
            }catch(Exception ex){
                throw new IOException("所选硬件编码预设无法启动 ("+codec+")。"+ex.Message,ex);
            }
        }
        internal RoundCapture(Row cfg,string output,string encoder){
            verifyMotion=cfg.ContainsKey("studioPov");
            ffmpeg=encoder;
            if(!File.Exists(ffmpeg))throw new FileNotFoundException("找不到 CS:DM 的 FFmpeg，无法按回合切分镜头");
            player=(string)cfg["outputFileName"];
            Check(Regex.IsMatch(player,@"\A[1-9][0-9]{16}\z"));
            fps=Convert.ToInt32(cfg["framerate"]);
            speed=cfg.ContainsKey("speed")?Convert.ToDouble(cfg["speed"],CultureInfo.InvariantCulture):1;
            Check(Array.IndexOf(new[]{0.25,0.5,1.0,2.0,4.0},speed)>=0);
            inputFps=fps/speed;
            Check(inputFps>=1);
            rate=Convert.ToDouble(cfg["sourceRate"]);
            Check(fps>0&&fps<=1000&&rate>=1&&rate<=512);
            var spans=(IList)cfg["sequences"];
            var cuts=(IList)cfg["roundCuts"];
            Check(spans.Count>0&&cuts.Count>=spans.Count);
            var encoding=Value(cfg,"studioEncoding") as Row;
            var ffsettings=(Row)cfg["ffmpegSettings"];
            audioBitrate=Convert.ToInt32(Value(ffsettings,"audioBitrate")??256);
            audioSampleRate=Convert.ToInt32(Value(encoding,"audioSampleRate"));
            if(audioBitrate<32||audioBitrate>512||(audioSampleRate!=0&&audioSampleRate!=24000))
                throw new InvalidDataException("录制音频参数无效");
            container=(string)ffsettings["videoContainer"];
            var codec=(string)ffsettings["videoCodec"];
            prores=codec=="prores"||codec=="prores_ks";
            Check(Array.IndexOf(new[]{"mp4","mov","mkv"},container)>=0&&(!prores||container=="mov")&&
                Array.IndexOf(new[]{"libx264","libx265","hevc_nvenc","av1_nvenc","hevc_amf","hevc_qsv","prores","prores_ks"},codec)>=0);
            int captureCrf=encoding==null?16:Convert.ToInt32(encoding["captureCrf"]);
            finalCrf=encoding==null?17:Convert.ToInt32(encoding["finalCrf"]);
            var preset=encoding==null?"veryfast":encoding["preset"] as string;
            var chroma=encoding==null?"420":encoding["chroma"] as string;
            Check(captureCrf>=0&&captureCrf<=51&&finalCrf>=0&&finalCrf<=51&&(chroma=="420"||chroma=="444")&&
                Array.IndexOf(new[]{"ultrafast","superfast","veryfast","fast","medium"},preset)>=0);
            var capturePixel=Value(encoding,"pixel") as string??("yuv"+chroma+"p");
            Check(Array.IndexOf(new[]{"nv12","yuv420p","yuv422p","yuv444p","yuv422p10le","yuv444p10le","yuva444p10le"},capturePixel)>=0);
            pixel=capturePixel=="nv12"?"yuv420p":capturePixel=="yuva444p10le"?"yuv444p10le":capturePixel;
            overlayFormat=pixel.EndsWith("p10le")?pixel.Replace("le",""):pixel.TrimEnd('p');
            var overlay=Value(cfg,"studioFeed") as Row;
            if(overlay!=null){
                if(!File.Exists(Path.Combine(Path.GetDirectoryName(ffmpeg),"ffprobe.exe")))
                    throw new FileNotFoundException("请使用同一目录中包含 FFprobe 的 FFmpeg 来处理击杀图层");
                int height=Convert.ToInt32(cfg["height"]);
                int width=true.Equals(Value(encoding,"stretch"))?height*8/9*2:Convert.ToInt32(cfg["width"]);
                feed=new KillFeed(overlay,width,height,fps,cuts.Count);
            }
            var naming=Value(cfg,"studioNames") as Row;
            if(naming!=null)names=new CaptureNames(naming,output,player,cuts.Count);
            bool merge=(bool)cfg["concatenateSequences"];
            join=feed==null?merge:feed.Composite&&(names==null||merge);
            var chapterList=Value(cfg,"studioRoundChapters") as IList;
            if(chapterList!=null){
                Check(join&&container=="mkv"&&chapterList.Count==cuts.Count);
                foreach(var rawRound in chapterList){
                    int round=Convert.ToInt32(rawRound);
                    Check(round>0);
                    chapterRounds.Add(round);
                }
            }
            cfg.Remove("studioRoundChapters");
            var keys=new SortedSet<long>();
            int number=0;
            foreach(Row span in spans){
                Check(Convert.ToInt32(span["number"])==++number);
                var camera=(Row)((IList)span["playerCameras"])[0];
                var filters=(IList)span["playersOptions"];
                Check((string)camera["playerSteamId"]==player);
                if(filters.Count>0)Check((string)((Row)filters[0])["steamId"]==player);
                int start=Convert.ToInt32(span["startTick"]),end=Convert.ToInt32(span["endTick"]);
                Check(start>=0&&end>start);
                sources.Add("sequence-"+number+"-tick-"+start+"-to-"+end+"."+container);
            }
            int lastSequence=0;
            foreach(Row cut in cuts){
                int seq=Convert.ToInt32(cut["sequence"]);
                Check(seq>=1&&seq<=spans.Count&&(seq==lastSequence||seq==lastSequence+1));
                lastSequence=seq;
                var span=(Row)spans[seq-1];
                int baseTick=Convert.ToInt32(span["startTick"]);
                int start=Convert.ToInt32(cut["startTick"]),end=Convert.ToInt32(cut["endTick"]);
                Check(start>=baseTick&&end>start&&end<=Convert.ToInt32(span["endTick"]));
                long first=Frame(start-baseTick);
                if(first>0)keys.Add(first);
                parts.Add(new Part{Sequence=seq,Start=start,End=end,First=first,
                    Frames=Math.Max(1,Frame(end-baseTick)-first)});
            }
            Check(lastSequence==spans.Count);
            var times=new List<string>();
            // FFmpeg chooses the first frame at or after the timestamp. A
            // rounded-up decimal (80/300 = 0.266667) could otherwise force
            // frame 81 and leave the previous GOP in the cut.
            foreach(var k in keys)times.Add(SourceTime(k-0.125));
            // Avoid passing font paths, backslashes and long filters through
            // the game's console parser. Apply the badge after HLAE exits.
            string raw=(string)ffsettings["outputParameters"];
            badge=Value(encoding,"badge") as string;
            if(badge==null){
                int pos=raw.IndexOf(" -vf setsar=1,drawtext=",StringComparison.Ordinal);
                if(pos>=0)badge=raw.Substring(pos+5);
            }
            ValidateBadge(badge);
            string options=Value(encoding,"args") as string;
            if(options==null){
                options="-preset "+preset+" -crf "+captureCrf+" -pix_fmt yuv"+chroma+"p -bf 0";
                if(encoding!=null)
                    options+=" -g 120 -keyint_min 1";
            }
            if(!ValidEncoderArguments(options))throw new InvalidDataException("录制预设参数无效");
            if(times.Count>0)options+=" -force_key_frames "+String.Join(",",times);
            // Use a fresh job directory, never search or replace an earlier recording.
            string tag="r-"+Guid.NewGuid().ToString("N").Substring(0,12);
            destination=names==null?Path.Combine(output,player,tag):names.Folder;
            Root=destination;
            if(names!=null||destination.Length>90||Regex.IsMatch(destination,@"[^\x20-\x7e]|[;]")||
                destination.StartsWith(@"\\",StringComparison.Ordinal))
                Root=Path.Combine(Studio,"Capture",tag);
            if(Directory.Exists(Root))throw new IOException("录制目录已存在");
            cfg["outputFolderPath"]=Root;
            cfg["concatenateSequences"]=false;
            cfg["recordingOutput"]="video";
            cfg["encoderSoftware"]="FFmpeg";
            cfg["framerate"]=inputFps;
            cfg.Remove("speed");
            ffsettings["outputParameters"]=options;
            cfg.Remove("sourceRate");
            cfg.Remove("roundCuts");
            cfg.Remove("studioFeed");
            cfg.Remove("studioEncoding");
            cfg.Remove("studioNames");
        }
        void Run(string directory,string args,string output){
            Run(directory,attempt=>args,output);
        }
        void Run(string directory,Func<int,string> args,string output){
            RecordingRetry.Encode(ffmpeg,directory,"FFmpeg · "+output,args,output,report);
        }
        internal static string RunTool(string exe,string directory,string args){
            var info=new ProcessStartInfo(exe,args){
                WorkingDirectory=directory,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,
                StandardErrorEncoding=Encoding.UTF8
            };
            using(var proc=Process.Start(info)){
                proc.StandardInput.Close();
                var output=proc.StandardOutput.ReadToEndAsync();
                var error=proc.StandardError.ReadToEndAsync();
                proc.WaitForExit();
                if(proc.ExitCode!=0){
                    var reason=error.Result.Trim();
                    if(reason.Length==0)reason="进程退出码 "+proc.ExitCode;
                    if(reason.Length>600)reason=reason.Substring(0,300)+" … "+reason.Substring(reason.Length-300);
                    throw new IOException(reason);
                }
                return output.Result.Trim();
            }
        }
        long CountFrames(string dir,string file) {
            string probe=Path.Combine(Path.GetDirectoryName(ffmpeg),"ffprobe.exe");
            string result=RunTool(probe,dir,"-v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "+file);
            long frames;
            if(result=="N/A")
                result=RunTool(probe,dir,"-v error -count_frames -select_streams v:0 -show_entries stream=nb_read_frames -of csv=p=0 "+file);
            if(!Int64.TryParse(result,out frames)||frames<1)throw new IOException("无法读取镜头帧数 "+file);
            return frames;
        }
        internal static string VideoInput(int attempt,string name){
            return "-threads:v "+(attempt==0?3:1)+" -i "+name;
        }
        internal static string X264Limits(int attempt){
            if(attempt==0)return " -threads:v 12 -rc-lookahead 16";
            if(attempt==1)return " -threads:v 6 -rc-lookahead 8";
            return " -threads:v 2 -rc-lookahead 0";
        }
        string FinalVideo(int attempt) {
            return (prores?" -c:v prores -profile:v "+(pixel=="yuv444p10le"?4:3):
                " -c:v libx264 -preset fast -crf "+finalCrf+" -bf 0"+X264Limits(attempt))+" -pix_fmt "+pixel;
        }
        void CompositeClip(string dir,string name,string overlayInput,string output,Part part,bool sparse){
            long frames=part.Frames;
            string inputs=" -threads:v 1"+(sparse?" -f concat -safe 0":"")+" -i "+overlayInput;
            string filter=(sparse?"[1:v]fps="+fps+"[feed];[0:v][feed]":"[0:v][1:v]")+
                "overlay=alpha=straight:format="+overlayFormat+":eof_action=pass";
            if(!String.IsNullOrEmpty(badge))filter+=","+badge;
            Run(dir,attempt=>VideoInput(attempt,name)+inputs+
                " -filter_complex \""+filter+"[v]\" -map \"[v]\" -map 0:a? -frames:v "+
                frames+FinalVideo(attempt)+" -c:a copy",output);
        }
        internal static void PublishDirectory(string source,string target) {
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            // Directory.Move cannot cross Windows volumes. Stage the copy beside
            // its final location and keep the source until publication succeeds.
            if(String.Equals(Path.GetPathRoot(source),Path.GetPathRoot(target),StringComparison.OrdinalIgnoreCase)){
                try{Directory.Move(source,target);return;}
                catch(IOException){if(!Directory.Exists(source)||Directory.Exists(target))throw;}
            }
            string partial=target+".partial-"+Guid.NewGuid().ToString("N").Substring(0,8);
            Directory.CreateDirectory(partial);
            try{
                CopyCapture(new DirectoryInfo(source),partial);
                Directory.Move(partial,target);
            }finally{
                if(Directory.Exists(partial))Directory.Delete(partial,true);
            }
            Directory.Delete(source,true);
        }
        static void CopyCapture(DirectoryInfo source,string target) {
            foreach(var entry in source.EnumerateFileSystemInfos()){
                if((entry.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException("录制暂存目录包含链接");
                var output=Path.Combine(target,entry.Name);
                var folder=entry as DirectoryInfo;
                if(folder==null)File.Copy(entry.FullName,output);
                else{
                    Directory.CreateDirectory(output);
                    CopyCapture(folder,output);
                }
            }
        }
        string FinalizeVideo(string dir,string file,string workFormat,bool chapters=false){
            if(feed==null&&!String.IsNullOrEmpty(badge)){
                var labeled="labeled-"+file;
                Run(dir,attempt=>VideoInput(attempt,file)+" -map 0:v:0 -map 0:a? -vf "+badge+
                    FinalVideo(attempt)+" -c:a copy -movflags +faststart",labeled);
                RecordingRetry.Run("保存昵称图层",attempt=>File.Replace(Path.Combine(dir,labeled),Path.Combine(dir,file),null),report);
            }
            if(container==workFormat)return file;
            var result=Path.ChangeExtension(file,container);
            string metadata="";
            if(chapters&&chapterRounds.Count>0){
                var lines=new List<string>{";FFMETADATA1"};
                long start=0,end=0;
                for(int i=0;i<parts.Count;i++){
                    end+=parts[i].Frames;
                    if(i+1<parts.Count&&chapterRounds[i]==chapterRounds[i+1])continue;
                    lines.AddRange(new[]{"[CHAPTER]","TIMEBASE=1/"+fps,"START="+start,"END="+end,
                        "title=Round "+chapterRounds[i]});
                    start=end;
                }
                File.WriteAllLines(Path.Combine(dir,"studio-chapters.ffmeta"),lines,new UTF8Encoding(false));
                metadata=" -f ffmetadata -i studio-chapters.ffmeta -map_chapters 1";
            }
            Run(dir,"-copyts -i "+file+metadata+" -map 0:v:0 -map 0:a? -c copy -avoid_negative_ts disabled",result);
            if(metadata.Length>0)File.Delete(Path.Combine(dir,"studio-chapters.ffmeta"));
            File.Delete(Path.Combine(dir,file));
            return result;
        }
        // Check the cropped game scene before adding the round feed. Sample
        // keyframes first so healthy 4K clips need very little decoding.
        internal static void CheckMotion(string encoder,string dir,string file,double seconds){
            if(seconds<2)return;
            for(int pass=0;pass<2;pass++){
                string args="-nostdin -v error -threads:v 3 -filter_threads 1 "+
                    (pass==0?"-skip_frame nokey ":"")+"-i "+DirectCapture.Arg(file)+
                    " -an -vf \""+(pass==0?"":"fps=3,")+
                    "crop=iw*0.7:ih*0.55,scale=96:54:flags=area,format=gray,tblend=all_mode=difference,"+
                    "signalstats,metadata=mode=print:key=lavfi.signalstats.YAVG:file=-\" -f null NUL";
                int count=0,moving=0;
                foreach(string line in RunTool(encoder,dir,args).Split('\n')){
                    const string key="lavfi.signalstats.YAVG=";
                    double delta;
                    if(!line.StartsWith(key,StringComparison.Ordinal)||
                        !Double.TryParse(line.Substring(key.Length),NumberStyles.Float,CultureInfo.InvariantCulture,out delta))continue;
                    count++;
                    if(delta>0.5)moving++;
                }
                if(moving>=2||moving==1&&count<=2&&pass==0)return;
                if(pass==1&&count>=2&&moving>0&&moving*12>=count)return;
            }
            throw new InvalidDataException("游戏画面几乎静止或有效帧不足，疑似未跟随玩家。已保留底片，请检查视角并使用原生第一人称观战重录。");
        }
        internal void Finish(Action<string> progress=null){
            report=progress;
            int current=0;
            try{
                var dirs=Directory.GetDirectories(Root);
                if(dirs.Length!=1||(File.GetAttributes(dirs[0])&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("找不到唯一的 CS:DM 输出目录");
                string dir=dirs[0];
                foreach(var file in sources)if(!File.Exists(Path.Combine(dir,file)))throw new FileNotFoundException(file);
                string workFormat=container=="mkv"?"mp4":container;
                var workingSources=new List<string>(sources);
                if(container!=workFormat){
                    for(int i=0;i<sources.Count;i++){
                        string working=Path.ChangeExtension(sources[i],workFormat);
                        // Matroska AAC can start before the first video frame.
                        // Preserve that priming and use a frame-based video clock for the cuts.
                        Run(dir,"-copyts -i "+sources[i]+" -map 0:v:0 -map 0:a? -c copy -avoid_negative_ts disabled"+
                            Retiming(inputFps),working);
                        workingSources[i]=working;
                    }
                }
                var clips=new List<string>();
                var layers=new List<string>();
                bool publishEach=names!=null&&!join;
                for(int i=0;i<parts.Count;i++){
                    var part=parts[i];
                    current=i+1;
                    if(progress!=null)progress("正在处理镜头 "+current+"/"+parts.Count+" · tick "+part.Start+"–"+part.End);
                    string name="clip-"+(clips.Count+1).ToString("D3")+"-tick-"+part.Start+"-to-"+part.End+"."+workFormat;
                    string scale=speed==1?"":" -itsscale:v "+(1/speed).ToString(CultureInfo.InvariantCulture);
                    string codecs=speed==1?" -c copy":" -c:v copy"+Retiming()+Audio();
                    Run(dir,"-ss "+SourceTime(part.First)+scale+" -i "+workingSources[part.Sequence-1]+" -t "+Time(part.Frames)
                        +" -map 0:v:0 -map 0:a?"+codecs,name);
                    string layer=null;
                    if(verifyMotion)CheckMotion(ffmpeg,dir,name,part.Frames/(double)fps);
                    if(feed!=null){
                        RecordingRetry.Run("读取帧数 · "+name,attempt=>part.Frames=CountFrames(dir,name),progress);
                        string alpha=Path.ChangeExtension(name,null)+"-alpha.mov";
                        if(feed.KeepAlpha){
                            feed.Render(i,part.Start,part.End,part.Frames,EventFrame,dir,alpha,Run);
                            layer=alpha;
                        }
                        if(feed.Composite){
                            string composite="composite-"+name;
                            if(feed.KeepAlpha)CompositeClip(dir,name,alpha,composite,part,false);
                            else feed.WithStates(i,part.Start,part.End,part.Frames,EventFrame,dir,
                                manifest=>CompositeClip(dir,name,manifest,composite,part,true));
                            File.Delete(Path.Combine(dir,name));
                            name=composite;
                        }
                    }
                    clips.Add(name);
                    layers.Add(layer);
                    if(publishEach){
                        names.Publish(dir,i,FinalizeVideo(dir,name,workFormat),layer,progress);
                        if(progress!=null)progress("已输出镜头 "+current+"/"+parts.Count+" · "+names.Folder);
                    }
                }
                current=0;
                if(join){
                    string list=Path.Combine(dir,"studio-clips.txt");
                    var lines=new List<string>();
                    for(int i=0;i<clips.Count;i++){
                        lines.Add("file '"+clips[i]+"'");
                        lines.Add("duration "+Time(parts[i].Frames));
                    }
                    File.WriteAllLines(list,lines,new UTF8Encoding(false));
                    // The capture has no B frames. Ignore AAC packet rounding
                    // when calculating the frame times of the joined video.
                    var enc=speed==1?"-c copy":"-c:v copy "+AudioCodec();
                    Run(dir,"-f concat -safe 1 -i studio-clips.txt "+enc+Retiming(),player+"."+workFormat);
                    File.Delete(list);
                    foreach(var file in clips)File.Delete(Path.Combine(dir,file));
                    string result=FinalizeVideo(dir,player+"."+workFormat,workFormat,true);
                    if(names!=null){
                        names.Publish(dir,-1,result,null,progress);
                        for(int i=0;i<layers.Count;i++)
                            if(layers[i]!=null)names.Publish(dir,i,null,layers[i],progress);
                    }
                }else if(!publishEach){
                    foreach(var file in clips)FinalizeVideo(dir,file,workFormat);
                }
                // Keep the source recordings until all named outputs have been published.
                if(container!=workFormat)foreach(var file in workingSources)File.Delete(Path.Combine(dir,file));
                foreach(var file in sources)File.Delete(Path.Combine(dir,file));
                if(names==null){
                    if(destination!=Root)PublishDirectory(Root,destination);
                    ResultFolder=Path.Combine(destination,Path.GetFileName(dir));
                }else{
                    if(Directory.GetFileSystemEntries(dir).Length==0)Directory.Delete(dir);
                    if(Directory.GetFileSystemEntries(Root).Length==0)Directory.Delete(Root);
                    ResultFolder=destination;
                }
            }catch(Exception ex){
                string step=current==0?"回合录像":"镜头 "+current+"/"+parts.Count;
                throw new IOException(step+" 处理失败，请检查 "+Root+"。"+ex.Message,ex);
            }
        }
    }
}
