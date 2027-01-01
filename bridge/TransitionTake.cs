using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class TransitionTake {
        internal bool Probe,Outgoing;
        internal int Start,End,Sample,Handoff,Rate,Limit,Fps,Width,Height;
        internal string Camera,Flight,Id;
        internal readonly TransitionRecording Recording=new TransitionRecording();
        internal bool CarryFeed;
        internal int HistoryTick;
        internal double CaptureFps {get{return Fps/Recording.Speed;}}
        internal int VideoWidth {get{return Recording.Stretch?Height*8/9*2:Width;}}
        internal int Frames(int ticks){return TransitionExport.Frames(ticks,Rate,CaptureFps);}
        internal int Tolerance {get{return Math.Max(4,(int)Math.Ceiling(CaptureFps*.08));}}
        internal int EyeStep,RaiseTicks;
        internal const int EyeCount=10;
        internal string Track {get{return Path.Combine(Path.GetDirectoryName(Camera),"track.xml");}}

        internal void PrepareEntry(int earliest,int firstShot){
            int room=Handoff-Math.Max(earliest,Start);
            EyeStep=Math.Min(Math.Max(1,(int)Math.Round(Rate/16.0)),room/EyeCount);
            if(EyeStep<2||EyeStep*EyeCount<Rate*.4)EyeStep=0;
            RaiseTicks=Math.Min((int)Math.Round(Rate*.30),Math.Min(End,firstShot)-Handoff-2);
            if(RaiseTicks<Math.Max(4,Rate*.10))RaiseTicks=0;
        }

        static string GunHeight(double t){
            // Ease to rest without touching handedness, X, Y or viewmodel FOV.
            double z=-19+17.5*t*t*(3-2*t);
            return "mirv_viewmodel set * * "+z.ToString("0.###",CultureInfo.InvariantCulture)+" * *";
        }

        internal Row Config(){
            var span=new Row{{"startTick",Start},{"endTick",End},{"number",1},{"recordAudio",Recording.Audio}};
            return new Row{{"sequences",new[]{span}},{"ffmpegSettings",new Row{{"videoContainer",Recording.Format},
                {"videoCodec",Recording.Codec},{"outputParameters",Recording.Options}}},
                {"outputFileName",Id},{"width",Width},{"height",Height},{"framerate",CaptureFps},
                {"studioPov",Recording.Pov},{"studioPovHud",Recording.Hud}};
        }
        internal string Media(string root){
            return Path.Combine(root,"recording","sequence-1-tick-"+Start+"-to-"+End+"."+Recording.Format);
        }
        static string Quote(string path){
            if(path.IndexOfAny(new[]{'"',';','\r','\n'})>=0)throw new IOException("转场路径含无效字符");
            return "\""+path.Replace('\\','/')+"\"";
        }
        void Feed(Action<int,string> add,int tick,bool block){
            add(tick,"mirv_deathmsg filter clear");
            if(block||Recording.OnlyPlayer)add(tick,"mirv_deathmsg filter add block=1");
            if(!block&&Recording.OnlyPlayer)add(tick,"mirv_deathmsg filter add attackerMatch=x"+Id+
                " attackerIsLocal="+(Recording.Highlight?1:0)+" block=0");
        }
        void HideFlightHud(Action<int,string> add,int tick){
            add(tick,"cl_drawhud 0");
            if(Recording.Presentation!=null){
                add(tick,"cl_drawhud_force_radar -1");
                add(tick,"cl_drawhud_force_deathnotices -1");
            }
        }
        void Pov(Action<int,string> add,int tick){
            add(tick,"cl_drawhud 1");
            add(tick,"cl_draw_only_deathnotices "+(Recording.Hud=="hidden"?1:0));
            CapturePresentation.Observer(add,tick,Recording.XRay,Recording.Presentation);
            add(tick,"mp_display_kill_assists "+(Recording.Assists?1:0));
            if(Recording.Presentation!=null)Recording.Presentation.Apply(add,tick,Recording.Pov);
            else if(Recording.Pov=="native"&&Recording.Hud!="hidden")DirectCapture.ApplyPovHud(add,tick);
            foreach(var command in Recording.Commands)if(!command.StartsWith("mirv_replace_name "))add(tick,command);
        }
        internal object Schedule(int slot,string output){
            var actions=new List<Tuple<int,string>>();
            Action<int,string> add=(tick,cmd)=>actions.Add(Tuple.Create(tick,cmd));
            int begin=Probe?Sample:Start, finish=Probe?Sample+4:End;
            int setup=Math.Max(DirectCapture.FirstPlaybackTick,begin-Rate*2);
            if(!Probe&&HistoryTick>0)setup=Math.Max(DirectCapture.FirstPlaybackTick,Math.Min(setup,HistoryTick-Rate));
            if(setup>DirectCapture.FirstPlaybackTick+1)add(DirectCapture.FirstPlaybackTick,"demo_gototick "+(setup-1));
            foreach(string cmd in new[]{"sv_cheats 1","volume 1","cl_demo_predict 0","r_show_build_info 0",
                "cl_hud_telemetry_frametime_show 0","cl_hud_telemetry_net_misdelivery_show 0","cl_hud_telemetry_ping_show 0",
                "fps_max 0","cl_trueview_show_status 0","hud_showtargetid 0","mirv_deathmsg clear",
                "mirv_campath enabled 0","mirv_campath clear"})
                add(setup,cmd);
            CapturePresentation.Observer(add,setup,Outgoing&&Recording.XRay,Outgoing?Recording.Presentation:null);
            int voices=Recording.Voices?-1:0;
            add(setup,"voice_modenable "+(Recording.Voices?1:0));
            add(setup,"tv_listen_voice_indices "+voices);
            add(setup,"tv_listen_voice_indices_h "+voices);
            add(setup,"mp_display_kill_assists "+(Recording.Assists?1:0));
            add(setup,"mirv_deathmsg lifetime "+Recording.Lifetime);
            if(Recording.OnlyPlayer)add(setup,"mirv_deathmsg lifetimeMod 1");
            Feed(add,setup,Probe||!Outgoing&&!CarryFeed);
            DirectCapture.SetupHud(add,setup,Recording.Pov,Recording.Presentation==null?Recording.Hud:"full");
            if(Recording.Presentation!=null&&!Probe){
                Recording.Presentation.Setup(add,setup);
                Recording.Presentation.Apply(add,setup,Recording.Pov);
            }
            foreach(string cmd in Recording.Commands)if(cmd.StartsWith("mirv_replace_name "))add(setup,cmd);
            if(!Probe&&begin-setup>Rate*4){
                add(setup,"demo_timescale 4");
                add(begin-Rate*2,"demo_timescale 1");
            }
            int lockAt=Math.Max(setup,begin-Rate-(Probe?EyeStep*EyeCount:0));
            if(Recording.Pov!="fixed"){
                add(lockAt,"spec_mode 1");
                add(lockAt,"spec_player "+slot);
            }
            if(Recording.Pov=="mod"&&(Probe||Outgoing)){
                add(lockAt+1,"mirv_pov_mod 1");
                add(lockAt+1,"mirv_pov_mod_chat 0");
                add(lockAt+1,"mirv_pov_mod_voice "+(Recording.Voices?"team":"off"));
            }
            if(Probe){
                add(lockAt,"host_framerate "+(Rate*2));
                if(EyeStep>0){
                    for(int i=EyeCount;i>0;i--)add(Sample-i*EyeStep,"mirv_campath add");
                    add(Sample-1,"mirv_campath save "+Quote(Track));
                    add(Sample,"mirv_campath clear");
                }
                add(Sample,"mirv_campath add");
                add(Sample+1,"mirv_campath save "+Quote(Camera));
                add(Sample+2,"host_framerate 0");
            }else{
                string take=Path.Combine(output,"take-001").Replace('\\','/');
                add(setup,"mirv_streams record screen enabled 1");
                add(setup,"mirv_streams record startMovieWav "+(Recording.Audio?1:0));
                add(setup,"mirv_streams record cam enabled 1");
                add(setup,"mirv_streams record name "+Quote(take));
                add(setup,"mirv_streams settings add ffmpeg recotr \"-c:v "+Recording.Codec+" "+Recording.Options+
                    " {QUOTE}"+take+"\\\\video."+Recording.Format+"{QUOTE}\"");
                add(setup,"mirv_streams record screen settings recotr");
                add(setup,"mirv_streams record fps "+CaptureFps.ToString(CultureInfo.InvariantCulture));
                // Both spec_mode and spec_player can reset observer state on the following tick.
                if(lockAt+1<Start)CapturePresentation.Observer(add,lockAt+1,Outgoing&&Recording.XRay,Outgoing?Recording.Presentation:null);
                if(Outgoing)Pov(add,Start);
                add(lockAt,"mirv_campath load "+Quote(Flight));
                if(Start-4>setup)add(Start-4,"pause_playback");
                int fly=Outgoing?Handoff:Start, land=Outgoing?End:Handoff;
                add(fly,"mirv_campath edit start");
                add(fly,"mirv_campath hold 1");
                add(fly,"mirv_campath enabled 1");
                add(fly,"mirv_campath save "+Quote(Path.Combine(output,"aligned.xml")));
                if(Outgoing&&Recording.Pov=="mod")add(fly,"mirv_pov_mod 0");
                if(Recording.Pov!="fixed")add(fly,"spec_mode 3");
                CapturePresentation.Observer(add,fly,false,null);
                if(fly+1<land)CapturePresentation.Observer(add,fly+1,false,null);
                // The end-of-round and MVP panels can outlive cl_drawhud 0.
                // Keep Panorama running: the HLAE screen stream depends on it.
                // CS2 fades the panel for several frames. Give the opacity
                // transition time to finish before the first flight frame.
                add(Math.Max(setup,fly-(int)Math.Ceiling(Rate*.4)),"mirv_panorama panelStyle panelId=HudWinPanel opacity=0");
                HideFlightHud(add,fly);
                add(fly,"r_drawviewmodel 0");
                add(Start,"mirv_streams record start");
                if(!Outgoing){
                    // The observer changes a few rendered frames after spec_player.
                    // Let it settle under the path before showing the viewmodel.
                    int prepare=Math.Max(fly,land-8);
                    if(Recording.Pov!="fixed"){
                        add(prepare,"spec_mode 1");
                        add(prepare,"spec_player "+slot);
                    }
                    if(Recording.Pov=="mod"){
                        add(prepare+1,"mirv_pov_mod 1");
                        add(prepare+1,"mirv_pov_mod_chat 0");
                        add(prepare+1,"mirv_pov_mod_voice "+(Recording.Voices?"team":"off"));
                        add(End,"mirv_pov_mod 0");
                    }
                    HideFlightHud(add,prepare);
                    CapturePresentation.Observer(add,prepare,false,null);
                    if(prepare+1<land)CapturePresentation.Observer(add,prepare+1,false,null);
                    if(RaiseTicks>0){
                        add(prepare,GunHeight(0));
                        add(prepare,"mirv_viewmodel enabled 1");
                        for(int i=1;i<=RaiseTicks;i++)add(land+i,GunHeight((double)i/RaiseTicks));
                        add(End,"mirv_viewmodel enabled 0");
                    }
                    add(land,"mirv_campath enabled 0");
                    add(land,"r_drawviewmodel 1");
                    if(!CarryFeed){
                        add(land,"mirv_deathmsg clear");
                        Feed(add,land,false);
                    }
                    Pov(add,land);
                    if(land+1<End)CapturePresentation.Observer(add,land+1,Recording.XRay,Recording.Presentation);
                    if(Recording.Presentation==null)add(land,"mirv_panorama panelStyle panelId=HudWinPanel opacity=1");
                }
                add(End,"mirv_streams record end");
                add(End,"mirv_campath enabled 0");
            }
            add(Math.Min(Limit,finish+16),"quit");
            return new[]{new {actions=actions.OrderBy(a=>a.Item1).Select(a=>new {tick=a.Item1,cmd=a.Item2}).ToArray()}};
        }
    }
}
