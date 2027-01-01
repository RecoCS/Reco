using System;
using System.IO;
using System.Linq;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // The plan identifies the two shots. Only the current workbench request
    // supplies launch, UI and encoding preferences.
    internal sealed class TransitionRecording {
        internal bool Audio=true,Voices,XRay,Assists=true,OnlyPlayer=true,Highlight=true;
        internal int Lifetime=3000,FinalCrf=16;
        internal double Speed=1;
        internal string Format="mp4",Codec="libx264",Display="windowed",Pov="spectator",Hud="hidden",Badge="";
        internal string AudioCodec="-c:a aac -b:a 256k",Options="-preset veryfast -crf 15 -pix_fmt yuv420p";
        internal readonly List<string> Commands=new List<string>();
        internal bool Stretch;
        internal CaptureStartup Startup;
        internal CapturePresentation Presentation;
        internal string Delivery {
            get{
                string args=Options.Split(new[]{" -vf "},StringSplitOptions.None)[0];
                return " -c:v "+Codec+" "+args+(Codec=="libx264"||Codec=="libx265"?" -threads 6":"");
            }
        }
        internal string Tempo {
            get{return Speed==1?"":"atempo="+(Speed==.25?"0.5,atempo=0.5":Speed==4?"2,atempo=2":
                Speed.ToString(CultureInfo.InvariantCulture))+",";}
        }
        static void Check(bool ok){
            if(!ok)throw new InvalidDataException("转场录制配置无效，请检查录制设置并刷新工作台");
        }
        internal void Apply(Row settings,TransitionTake take,Profile profile){
            if(settings==null)return;
            int w=Convert.ToInt32(settings["width"]),h=Convert.ToInt32(settings["height"]);
            Check(new[]{"1280x720","1920x1080","2560x1440","3840x2160","1280x960","1440x1080"}.Contains(w+"x"+h));
            take.Width=w;take.Height=h;take.Fps=Convert.ToInt32(settings["framerate"]);
            Speed=Convert.ToDouble(settings["speed"],CultureInfo.InvariantCulture);
            Check(new[]{.25,.5,1,2,4}.Contains(Speed)&&take.Fps>=Speed&&take.Fps<=1000);
            Display=(string)settings["gameDisplay"];
            Check(new[]{"windowed","borderless","fullscreen"}.Contains(Display));
            Pov=(string)settings["povMode"];
            if(Pov=="auto"){
                Version version;
                Pov=profile.povFixed||Version.TryParse(profile.hlae,out version)&&version>=new Version(2,194)?"native":"spectator";
            }
            if(Pov=="mod"&&!profile.povMod||Pov=="fixed"&&!profile.povFixed)
                throw new InvalidDataException("当前 Demo 的回放版本不支持所选仿 POV 模式");
            Hud=Pov=="spectator"?"hidden":(string)settings["povHud"];
            Check(new[]{"native","mod","fixed","spectator"}.Contains(Pov)&&new[]{"hidden","center","full"}.Contains(Hud));
            var data=Value(settings,"presentation") as Row;
            if(data!=null)Presentation=new CapturePresentation(data);
            Audio=(bool)settings["recordAudio"];Voices=Audio&&(bool)settings["playerVoicesEnabled"];
            XRay=(bool)settings["showXRay"];Assists=(bool)settings["showAssists"];
            OnlyPlayer=(bool)settings["roundKillFeed"];Highlight=(bool)settings["feedRedBorder"];
            Lifetime=Convert.ToInt32(settings["feedDuration"]);
            FinalCrf=Convert.ToInt32(settings["finalCrf"]);
            Check(Lifetime>=1&&Lifetime<=3600&&FinalCrf>=0&&FinalCrf<=51);
            foreach(string cmd in (IList)settings["crosshair"]){
                Check(Commands.Count<128&&cmd.Length<=96&&Regex.IsMatch(cmd,@"\A(?:crosshair|cl_(?:crosshair[a-z_0-9]*|fixedcrosshairgap|show_observer_crosshair|grenadecrosshair_[a-z]+)) [+-]?(?:\d+(?:\.\d+)?|\.\d+)\z"));
                Commands.Add(cmd);
            }
            var label=(Row)((IList)settings["labels"])[take.Outgoing?0:1];
            foreach(Row rename in (IList)label["rename"]){
                string id=(string)rename["id"],name=(string)rename["name"];
                Check(Commands.Count<512&&Regex.IsMatch(id,@"\A[1-9][0-9]{16}\z")&&name.Length<=256&&
                    !Regex.IsMatch(name,"[\"\\\\;\\x00-\\x1f\\x7f\\u2028\\u2029]"));
                Commands.Add("mirv_replace_name byXuid add x"+id+" \""+name+"\"");
            }
            Badge=Pov=="spectator"?(string)label["badge"]:"";
            RoundCapture.ValidateBadge(Badge);
            var ff=(Row)settings["ffmpegSettings"];
            Codec=(string)ff["videoCodec"];Format=(string)ff["videoContainer"];
            Options=(string)ff["outputParameters"];Stretch=(bool)settings["stretch"];
            Check(new[]{"mp4","mov","mkv"}.Contains(Format)&&(!Codec.StartsWith("prores")||Format=="mov")&&
                new[]{"libx264","libx265","hevc_nvenc","av1_nvenc","hevc_amf","hevc_qsv","prores","prores_ks"}.Contains(Codec));
            const string scale=" -vf scale=trunc(ih*8/9)*2:ih,setsar=1";
            Check(Options.Length<=512&&Options.EndsWith(scale,StringComparison.Ordinal)==Stretch);
            string args=Stretch?Options.Substring(0,Options.Length-scale.Length):Options;
            Check(Regex.IsMatch(args,@"\A(?:-(?:profile:v|alpha_bits|g|keyint_min|preset|crf|qmax|x264-params|x265-params|qp|tune|rc|usage|quality|qp_i|qp_p|global_quality|pix_fmt|bf) [a-zA-Z0-9_.,:=\-]+(?: |\z))+\z"));
            int bitrate=Convert.ToInt32(ff["audioBitrate"]),sampleRate=Convert.ToInt32(settings["audioSampleRate"]);
            Check(bitrate>=32&&bitrate<=512&&(sampleRate==0||sampleRate==24000));
            AudioCodec="-c:a aac -b:a "+bitrate+"k"+(sampleRate==0?"":" -ar "+sampleRate);
        }
    }
}
