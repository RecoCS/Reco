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
    internal sealed class RoundCapture {
        sealed class Part {
            internal int Sequence,Start,End;
            internal long First,Frames;
        }
        readonly List<Part> parts=new List<Part>();
        readonly List<string> sources=new List<string>();
        readonly string player,ffmpeg,badge,destination;
        readonly bool join;
        readonly int fps;
        readonly double rate,speed,inputFps;
        internal readonly string Root;
        internal string ResultFolder { get; private set; }
        long Frame(int ticks){
            return (long)Math.Round(ticks*inputFps/rate,MidpointRounding.AwayFromZero);
        }
        string Time(double frame){
            return (frame/(double)fps).ToString("0.000000",CultureInfo.InvariantCulture);
        }
        string SourceTime(double frame){
            return (frame/inputFps).ToString("0.000000",CultureInfo.InvariantCulture);
        }
        string Retiming(){
            string interval="1/("+fps+"*TB)";
            return " -r:v "+fps+" -bsf:v setts=ts=N*"+interval+":duration="+interval;
        }
        string Audio(){
            string tempo=speed==0.25?"0.5,atempo=0.5":speed==4?"2,atempo=2":speed.ToString(CultureInfo.InvariantCulture);
            // Avoid accumulating AAC encoder delay at each join.
            return " -af atempo="+tempo+",apad "+(join?"-c:a alac":"-c:a aac -b:a 256k");
        }
        static void Check(bool ok){
            if(!ok)throw new InvalidDataException("回合与镜头范围不一致，请重新导入 Demo");
        }
        internal RoundCapture(Row cfg,string output,string encoder){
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
            join=(bool)cfg["concatenateSequences"];
            var spans=(IList)cfg["sequences"];
            var cuts=(IList)cfg["roundCuts"];
            Check(spans.Count>0&&cuts.Count>=spans.Count);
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
                sources.Add("sequence-"+number+"-tick-"+start+"-to-"+end+".mp4");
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
            var ffsettings=(Row)cfg["ffmpegSettings"];
            Check((string)ffsettings["videoContainer"]=="mp4" && (string)ffsettings["videoCodec"]=="libx264");
            // Avoid passing font paths, backslashes and long filters through
            // the game's console parser. Apply the badge after HLAE exits.
            string raw=(string)ffsettings["outputParameters"];
            int pos=raw.IndexOf(" -vf ",StringComparison.Ordinal);
            if(pos>=0){
                badge=raw.Substring(pos+5);
                if(!badge.StartsWith("setsar=1,drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text=")
                  ||badge.IndexOfAny(new[]{' ','"','\r','\n',';','\t'})>=0 ||badge.Length>512)
                    throw new InvalidDataException("玩家信息格式无效");
            }
            string options="-preset veryfast -crf 16 -bf 0";
            if(times.Count>0)options+=" -force_key_frames "+String.Join(",",times);
            // Use a fresh job directory, never search or replace an earlier recording.
            string tag="r-"+Guid.NewGuid().ToString("N").Substring(0,12);
            destination=Path.Combine(output,player,tag);
            Root=destination;
            if(output.EndsWith("_clips") && destination.Length>90 && Path.GetPathRoot(destination)==Path.GetPathRoot(Studio))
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
        }
        void Run(string directory,string args){
            var info=new ProcessStartInfo(ffmpeg,"-nostdin -hide_banner -v error -n "+args){
                WorkingDirectory=directory,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                StandardErrorEncoding=Encoding.UTF8
            };
            using(var proc=Process.Start(info)){
                proc.StandardInput.Close();
                proc.BeginOutputReadLine();
                var error=proc.StandardError.ReadToEndAsync();
                proc.WaitForExit();
                if(proc.ExitCode!=0)throw new IOException(error.Result.Substring(0,Math.Min(360,error.Result.Length)));
            }
        }
        internal void Finish(){
            try{
                var dirs=Directory.GetDirectories(Root);
                if(dirs.Length!=1||(File.GetAttributes(dirs[0])&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("找不到唯一的 CS:DM 输出目录");
                string dir=dirs[0];
                foreach(var file in sources)if(!File.Exists(Path.Combine(dir,file)))throw new FileNotFoundException(file);
                var clips=new List<string>();
                foreach(var part in parts){
                    string name="clip-"+(clips.Count+1).ToString("D3")+"-tick-"+part.Start+"-to-"+part.End+".mp4";
                    string scale=speed==1?"":" -itsscale:v "+(1/speed).ToString(CultureInfo.InvariantCulture);
                    string codecs=speed==1?" -c copy":" -c:v copy"+Retiming()+Audio();
                    Run(dir,"-ss "+SourceTime(part.First)+scale+" -i "+sources[part.Sequence-1]+" -t "+Time(part.Frames)
                        +" -map 0:v:0 -map 0:a?"+codecs+" "+name);
                    if(new FileInfo(Path.Combine(dir,name)).Length<128)throw new IOException("镜头文件为空");
                    clips.Add(name);
                }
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
                    var enc=speed==1?"-c copy":"-c:v copy -c:a aac -b:a 256k";
                    Run(dir,"-f concat -safe 1 -i studio-clips.txt "+enc+Retiming()+" "+player+".mp4");
                    File.Delete(list);
                    foreach(var file in clips)File.Delete(Path.Combine(dir,file));
                }
                if(!String.IsNullOrEmpty(badge)){

                    foreach(var file in join?new[]{player+".mp4"}:clips.ToArray()){
                        var labeled="labeled-"+file;
                        Run(dir,"-i "+file+" -map 0:v:0 -map 0:a? -vf "+badge+
                            " -c:v libx264 -preset veryfast -crf 17 -bf 0 -pix_fmt yuv420p -c:a copy -movflags +faststart "+labeled);
                        File.Replace(Path.Combine(dir,labeled),Path.Combine(dir,file),null);
                    }
                }
                // Only the generated round intermediates in this new job are removed.
                foreach(var file in sources)File.Delete(Path.Combine(dir,file));
                if(destination!=Root){
                    Directory.CreateDirectory(Path.GetDirectoryName(destination));
                    Directory.Move(Root,destination);
                }
                ResultFolder=Path.Combine(destination,Path.GetFileName(dir));
            }catch(Exception ex){
                throw new IOException("回合录像切分失败，请检查 "+Root+"。"+ex.Message,ex);
            }
        }
    }
}
