using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class DirectCapture {
        readonly string encoder,root,output;
        readonly Row config,ff;
        readonly int slot,rate,limit;
        readonly string display,audioCodec;
        readonly string pov;
        readonly string povHud;
        readonly CapturePresentation presentation;
        readonly Profile profile;
        readonly CaptureStartup startup;
        readonly string isolated;
        readonly List<string> takes=new List<string>();
        internal const int FirstPlaybackTick=96;

        internal DirectCapture(Row config,Profile profile,string encoder,string root,Row demo,string display,
            string audioCodec="-c:a aac -b:a 256k",CaptureStartup startup=null,CapturePresentation transitionLayout=null) {
            this.config=config;
            this.profile=profile;
            var data=Value(config,"studioPresentation") as Row;
            presentation=data==null?transitionLayout:new CapturePresentation(data);
            this.startup=startup;
            pov=(Value(config,"studioPov") as string)??"spectator";
            if(pov!="native"&&pov!="spectator"&&pov!="fixed"&&pov!="mod")throw new InvalidDataException("未知 POV 模式");
            if((pov=="fixed"&&!profile.povFixed)||(pov=="mod"&&!profile.povMod))
                throw new InvalidDataException("当前 CS2 或 HLAE 构建不支持所选 POV，请重新检测版本");
            povHud=Value(config,"studioPovHud") as string??"center";
            if(povHud!="center"&&povHud!="hidden"&&povHud!="full")throw new InvalidDataException("POV HUD 设置无效");
            this.encoder=encoder;
            this.root=root;
            this.display=display;
            this.audioCodec=audioCodec;
            output=Path.Combine(root,"recording");
            isolated=Path.Combine(output,"game-config");
            ff=(Row)config["ffmpegSettings"];
            var id=config["outputFileName"] as string;
            if(!Regex.IsMatch(id??"",@"\A[1-9][0-9]{16}\z"))throw new InvalidDataException("POV 玩家 SteamID64 无效");
            Row player=Value((Row)demo["players"],id) as Row;
            object userId=Value(player,"userId");
            int index;
            if(userId==null||!Int32.TryParse(Convert.ToString(userId,CultureInfo.InvariantCulture),out index)||index<0||index>255)
                throw new InvalidDataException("Demo 中找不到录制玩家的观战位置："+id);
            slot=index+1;
            rate=Math.Max(1,Convert.ToInt32(demo["tickrate"]));
            limit=Convert.ToInt32(demo["tickCount"]);
        }

        internal object Schedule() {
            var sequences=(IList)config["sequences"];
            var schedule=new List<object>();
            string format=(string)ff["videoContainer"];
            string codec=(string)ff["videoCodec"];
            for(int i=0;i<sequences.Count;i++){
                var sequence=(Row)sequences[i];
                int start=Convert.ToInt32(sequence["startTick"]),end=Convert.ToInt32(sequence["endTick"]);
                if(start<FirstPlaybackTick||end<=start||end>limit)
                    throw new InvalidDataException("镜头超出此 Demo 可录制的 Tick 范围");
                int setup=Math.Max(FirstPlaybackTick, start-rate);
                string take=Path.Combine(output,"take-"+(i+1).ToString("D3")).Replace('\\','/');
                string preset="reco"+(i+1);
                var actions=new List<object>();
                Action<int,string> add=(tick,cmd)=>actions.Add(new {tick,cmd});
                if(setup>FirstPlaybackTick+1)add(FirstPlaybackTick,"demo_gototick "+(setup-1));
                foreach(string cmd in new[]{"sv_cheats 1","volume 1","cl_demo_predict 0",
                    "cl_hud_telemetry_frametime_show 0","cl_hud_telemetry_net_misdelivery_show 0",
                    "cl_hud_telemetry_ping_show 0","cl_trueview_show_status 0","r_show_build_info 0",
                    "mirv_streams record screen enabled 1","mirv_deathmsg clear","mirv_deathmsg filter clear"})
                    add(setup,cmd);
                bool explicitHud=config.ContainsKey("studioPovHud");
                int hideHud=!explicitHud&&pov=="spectator"?Flag(sequence,"showOnlyDeathNotices"):povHud=="hidden"?1:0;
                add(setup,"cl_draw_only_deathnotices "+hideHud);
                bool xray=Flag(sequence,"showXRay")==1;
                CapturePresentation.Observer(add,setup,xray,presentation);
                add(setup,"mp_display_kill_assists "+Flag(sequence,"showAssists"));
                int voices=true.Equals(sequence["playerVoicesEnabled"])?-1:0;
                add(setup,"voice_modenable "+(voices==0?0:1));
                add(setup,"tv_listen_voice_indices "+voices);
                add(setup,"tv_listen_voice_indices_h "+voices);
                var players=(IList)sequence["playersOptions"];
                int lifetime=Convert.ToInt32(sequence["deathNoticesDuration"]);
                add(setup,"mirv_deathmsg lifetime "+lifetime);
                if(players.Count>0)add(setup,"mirv_deathmsg lifetimeMod 1");
                add(setup,"mirv_streams record startMovieWav "+Flag(sequence,"recordAudio"));
                add(setup,"mirv_streams record name \""+take+"\"");
                add(setup,"mirv_streams settings add ffmpeg "+preset+" \"-c:v "+codec+" "+
                    (string)ff["outputParameters"]+" {QUOTE}"+take+"\\\\video."+format+"{QUOTE}\"");
                add(setup,"mirv_streams record screen settings "+preset);
                add(setup,"mirv_streams record fps "+Convert.ToDouble(config["framerate"]).ToString(CultureInfo.InvariantCulture));
                foreach(string cmd in ((string)sequence["cfg"]).Split(new[]{'\n'},StringSplitOptions.RemoveEmptyEntries)){
                    if((explicitHud||pov!="spectator")&&cmd.StartsWith("cl_draw_only_deathnotices ",StringComparison.Ordinal))continue;
                    // The standalone CS:DM export repeats these in its CFG.
                    if(cmd=="mirv_deathmsg clear"||cmd=="mirv_deathmsg lifetime "+lifetime||
                        (players.Count>0&&cmd=="mirv_deathmsg lifetimeMod 1"))continue;
                    add(setup,cmd);
                }
                if(players.Count>0){
                    add(setup,"mirv_deathmsg filter add block=1");
                    foreach(Row option in players){
                        if(!Equals(option["steamId"],config["outputFileName"]))
                            throw new InvalidDataException("击杀过滤玩家与录制玩家不一致");
                        if(true.Equals(option["showKill"]))
                            add(setup,"mirv_deathmsg filter add attackerMatch=x"+(string)option["steamId"]+
                                " attackerIsLocal="+Flag(option,"highlightKill")+" block=0");
                    }
                }
                if(presentation==null)SetupHud(add,setup,pov,povHud);
                else{
                    if(i==0)presentation.Setup(add,setup);
                    SetupHud(add,setup,pov,"full");
                    presentation.Apply(add,setup,pov);
                }
                if(pov=="native"){
                    // Use the actual CS2 spectator HUD. Select before capture so
                    // the first frame after a seek already has the right target.
                    int lockTick=Math.Max(setup,start-16);
                    add(lockTick,"spec_mode 1");
                    add(lockTick,"spec_player "+slot);
                    if(presentation==null&&hideHud==0&&!true.Equals(Value(config,"studioNativeInfo")))ApplyPovHud(add,lockTick);
                }
                if(pov=="mod"){
                    int lockTick=Math.Max(setup,start-16);
                    add(lockTick,"spec_mode 1");
                    add(lockTick,"spec_player "+slot);
                    int enable=Math.Max(lockTick,start-8);
                    add(enable,"mirv_pov_mod 1");
                    add(enable,"mirv_pov_mod_chat 0");
                    add(enable,"mirv_pov_mod_voice "+(voices==0?"off":"team"));
                    if(voices==0)add(enable,"tv_listen_voice_indices 0");
                }
                if(start-4>setup)add(start-4,"pause_playback");
                if(pov=="spectator"||pov=="native"){
                    add(start,"spec_mode 1");
                    add(start,"spec_player "+slot);
                }
                // Demo seeks and POV initialization can reset these cvars.
                add(start,"cl_draw_only_deathnotices "+hideHud);
                if(presentation!=null)presentation.Apply(add,start,pov);
                else if(pov=="native"&&hideHud==0&&!true.Equals(Value(config,"studioNativeInfo")))
                    ApplyPovHud(add,start);
                CapturePresentation.Observer(add,start,xray,presentation);
                add(start,"mp_display_kill_assists "+Flag(sequence,"showAssists"));
                add(start,"tv_listen_voice_indices "+voices);
                add(start,"tv_listen_voice_indices_h "+voices);
                add(start,"mirv_streams record start");
                if(start+1<end)CapturePresentation.Observer(add,start+1,xray,presentation);
                add(end,"mirv_streams record end");
                if(pov=="mod")add(end,"mirv_pov_mod 0");
                int advance=Math.Max(end,Math.Min(end+Math.Min(rate,32),limit-1));
                add(advance,i==sequences.Count-1?"quit":"go_to_next_sequence");
                schedule.Add(new {actions});
            }
            return schedule;
        }

        // CS2 rebuilds the observer panel when the target changes. Preserve the
        // health/ammo root and restore its two strokes hidden by spectator CSS.
        internal static void SetupHud(Action<int,string> add,int tick,string mode,string hud){
            if(mode!="spectator"&&hud=="center"){
                add(tick,"cl_drawhud_force_radar -1");
                foreach(string panel in new[]{"HudRadar","HudTeamCounter","HudMoney","HudWeaponSelection",
                    "HudHintText","HudAlerts","HudChat","HudGameIcons"}){
                    add(tick,"mirv_panorama panelStyle panelId="+panel+" opacity=0");
                    add(tick,"mirv_panorama panelStyle panelClassName=CSGO"+panel+" opacity=0");
                }
            }
            if(mode=="native"){
                add(tick,"cl_force_spec_hud_color_to_team 0");
                add(tick,"cl_hud_color 0");
                add(tick,"cl_teammate_colors_show 0");
            }
        }
        internal static void ApplyPovHud(Action<int,string> add,int tick){
            add(tick,"cl_spec_show_bindings 0");
            add(tick,"mirv_panorama panelStyle panelCssClass=HudSpecplayerParentContainer visibility=collapse");
            add(tick,"mirv_panorama panelStyle panelCssClass=HudSpecplayer__Avatar opacity=0");
            add(tick,"mirv_panorama panelStyle panelId=jsHudSpecplayer__Bg opacity=0");
            add(tick,"mirv_panorama panelStyle panelCssClass=hud-HA__stroke visibility=visible");
        }
        static int Flag(Row row,string key){return true.Equals(Value(row,key))?1:0;}
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]
        static extern bool CreateHardLink(string alias,string source,IntPtr reserved);
        [DllImport("kernel32.dll",SetLastError=true)]
        static extern bool GetExitCodeProcess(SafeProcessHandle process,out uint code);
        internal static uint CaptureExitCode(SafeProcessHandle process) {
            uint code;
            if(!GetExitCodeProcess(process,out code))
                throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(),"无法读取 CS2 退出状态");
            return code;
        }

        // Quote one Windows argv element, including an embedded quoted playdemo path.
        internal static string Arg(string value) {
            return "\""+Regex.Replace(value,@"(\\*)(?:""|$)",m=>
                new string('\\',m.Groups[1].Length*2)+(m.Value.EndsWith("\"")?"\\\"":""))+"\"";
        }
        static void WriteNew(string file,byte[] data) {
            using(var stream=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                stream.Write(data,0,data.Length);
        }
        sealed class TemporaryFile : IDisposable {
            readonly string file;
            readonly byte[] before,after;
            internal TemporaryFile(string file,byte[] after) {
                this.file=file;
                this.after=after;
                before=File.Exists(file)?File.ReadAllBytes(file):null;
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                Set(after,before!=null);
            }
            void Set(byte[] data,bool exists) {
                string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
                try{
                    WriteNew(temp,data);
                    if(exists)File.Replace(temp,file,null);
                    else File.Move(temp,file);
                }finally{if(File.Exists(temp))File.Delete(temp);}
            }
            public void Dispose() {
                if(!File.Exists(file)||!File.ReadAllBytes(file).SequenceEqual(after))return;
                if(before==null)File.Delete(file);
                else Set(before,true);
            }
        }
        internal static string AddPlaybackPlugin(string gameInfo) {
            var mount=new Regex(@"(?m)^([ \t]*Game[ \t]+)csgo(?=[ \t\r]*$)");
            if(!mount.IsMatch(gameInfo))throw new InvalidDataException("gameinfo.gi 缺少 CS2 的默认资源路径");
            if(Regex.IsMatch(gameInfo,@"(?m)^[ \t]*Game[ \t]+csgo/csdm(?=[ \t\r]*$)"))return gameInfo;
            return mount.Replace(gameInfo,m=>m.Groups[1].Value+"csgo/csdm\n"+m.Value,1);
        }

        internal string LaunchCfgDirectory(string csgo) {
            // HLAE 2.187+ mounts USRLOCALCSGO in the game's search paths.
            Version version;
            return Version.TryParse(profile.hlae,out version)&&version>=new Version(2,187,0)
                ?Path.Combine(isolated,"cfg"):Path.Combine(csgo,"cfg");
        }
        internal void Run(string source,TransitionTake flight=null) {
            CheckGameIdle();
            if((pov=="fixed"||pov=="mod")&&profile.povMod)profile.hlaeExe=Path.Combine(PovRoot,"HLAE.exe");
            Progress("录制视角 · "+(pov=="native"?"仿 POV":pov=="fixed"?"固定 POV":pov=="mod"?"增强 POV":"第一人称观战")+
                (pov=="spectator"?"":" · HUD "+povHud)+" · "+config["outputFileName"]+" · 观战位置 "+slot);
            var layout=presentation;
            var schedule=flight==null?Schedule():flight.Schedule(slot,output);
            if(root.IndexOfAny(new[]{';','"','\r','\n'})>=0)
                throw new IOException("录制目录含游戏命令无法使用的字符");
            Directory.CreateDirectory(output);
            var demo=Path.Combine(root,"capture.dem");
            var sidecar=demo+".json";
            string csgo=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(profile.exe),@"..\..\csgo"));
            string gameInfo=Path.Combine(csgo,"gameinfo.gi");
            string backup=gameInfo+".backup";
            var plugin=PlaybackPlugin(profile.plugin);
            if(plugin==null)throw new FileNotFoundException("回放插件已不可用，请重新检查工具目录");
            var settings=Encoding.UTF8.GetBytes("[Ffmpeg]\nPath="+encoder+"\n");
            if(File.Exists(backup))throw new IOException("发现尚未恢复的 CS2 gameinfo.gi.backup，请结束上一次回放后再录制");
            if(Directory.Exists(isolated))throw new IOException("录制配置目录已存在，请重新开始录制");
            Directory.CreateDirectory(Path.Combine(isolated,"cfg"));
            try{
                if(!CreateHardLink(demo,source,IntPtr.Zero))File.Copy(source,demo);
                WriteNew(sidecar,Encoding.UTF8.GetBytes(json.Serialize(schedule)));
                byte[] original=File.ReadAllBytes(gameInfo);
                string patched=AddPlaybackPlugin(File.ReadAllText(gameInfo));
                WriteNew(backup,original);
                try{
                    using(var configFile=new TemporaryFile(gameInfo,Encoding.UTF8.GetBytes(patched)))
                    using(var server=new TemporaryFile(Path.Combine(csgo,@"csdm\bin\server.dll"),File.ReadAllBytes(plugin)))
                    using(var radioCfg=layout==null||layout.Radio==null?null:
                        new TemporaryFile(Path.Combine(LaunchCfgDirectory(csgo),layout.RadioFile),layout.Radio))
                    using(var launchCfg=startup==null||startup.CfgFile==null?null:
                        new TemporaryFile(Path.Combine(LaunchCfgDirectory(csgo),startup.CfgFile),startup.Cfg))
                    using(var ffmpegIni=new TemporaryFile(Path.Combine(Path.GetDirectoryName(profile.hlaeExe),@"ffmpeg\ffmpeg.ini"),settings)){
                        // Only retry a failed loader. Never replay a session after
                        // attaching to CS2, including when the user closed the game.
                        RecordingRetry.Run("启动 HLAE",attempt=>Launch(demo),Progress,
                            error=>error is LoaderFailure);
                    }
                }finally{
                    if(File.Exists(backup)&&File.ReadAllBytes(backup).SequenceEqual(original)&&
                        File.ReadAllBytes(gameInfo).SequenceEqual(original))File.Delete(backup);
                }
            }finally{
                if(File.Exists(sidecar))File.Delete(sidecar);
                if(File.Exists(demo))File.Delete(demo);
                if(Directory.Exists(isolated))Directory.Delete(isolated,true);
            }
            if(flight==null||!flight.Probe)MuxTakes(flight!=null);
        }

        sealed class LoaderFailure : IOException {
            internal LoaderFailure(string message):base(message){}
        }
        internal string GameArguments(string demo){
            string mode=display=="fullscreen"?"-fullscreen":display=="borderless"?"-sw -noborder":"-sw";
            // mirv_pov is read at demo initialization. Never issue spec_player
            // for a fixed POV and never treat slot 1 as the mod's on switch.
            string select=pov=="fixed"?" +mirv_pov x"+config["outputFileName"]:pov=="mod"?" +mirv_pov -1":"";
            string extra=startup==null||String.IsNullOrEmpty(startup.Arguments)?"":" "+startup.Arguments;
            string cfg=startup==null||startup.CfgFile==null?"":" +exec "+startup.CfgFile;
            // Start clean even if +exec enabled spectator overlays. The schedule
            // restores requested values after the observer is attached.
            if(presentation!=null)cfg+=" +spec_show_xray 0 +sv_grenade_trajectory_time_spectator 0"+
                " +sv_grenade_trajectory_prac_trailtime 0 +sv_grenade_trajectory_prac_pipreview 0";
            string region=startup==null?"-worldwide":startup.Region;
            return region+" -insecure -afxDisableSteamStorage -novid -width "+config["width"]+" -height "+config["height"]+
                " "+mode+extra+cfg+select+" +playdemo "+Arg(demo);
        }
        internal ProcessStartInfo LoaderInfo(string demo) {
            string gameArgs=GameArguments(demo);
            var hlaeDir=Path.GetDirectoryName(profile.hlaeExe);
            var info=new ProcessStartInfo(profile.hlaeExe,"-customLoader -noGui -autoStart -noConfig"+
                " -addEnv "+Arg("USRLOCALCSGO="+isolated)+
                " -hookDllPath "+Arg(Path.Combine(hlaeDir,@"x64\AfxHookSource2.dll"))+
                " -programPath "+Arg(profile.exe)+" -cmdLine "+Arg(gameArgs)){
                UseShellExecute=false,WorkingDirectory=hlaeDir,CreateNoWindow=true
            };
            // Custom Loader appends -addEnv to its inherited environment. Avoid duplicate keys.
            info.EnvironmentVariables.Remove("USRLOCALCSGO");
            // The playback plugin reads its local sequence file at boot.
            // Do not attach this session to any running CS:DM daemon.
            info.EnvironmentVariables["CSDM_WS_PORT"]="65535";
            return info;
        }
        void Launch(string demo) {
            var info=LoaderInfo(demo);
            CheckGameIdle();
            LogRecording("独立录制配置 · "+isolated+" · 已指定 -afxDisableSteamStorage");
            DateTime launch=DateTime.UtcNow;
            using(var protection=profile.steam?SteamConfigProtection.ForActiveUser():null)
            using(var loader=Process.Start(info)){
                var startup=Stopwatch.StartNew();
                while(startup.Elapsed<TimeSpan.FromSeconds(90)){
                    if(loader.HasExited&&loader.ExitCode!=0)
                        throw new LoaderFailure("HLAE 启动失败（"+loader.ExitCode+"）");
                    foreach(var game in Process.GetProcessesByName("cs2")){
                        using(game){
                            if(!IsCaptureGame(game,launch))continue;
                            WaitForGame(game);
                            return;
                        }
                    }
                    Thread.Sleep(400);
                }
                if(!loader.HasExited){loader.Kill();loader.WaitForExit(3000);}
                throw new LoaderFailure("HLAE 未启动选中的 CS2 客户端");
            }
        }

        bool IsCaptureGame(Process game,DateTime launch) {
            try{
                return game.StartTime.ToUniversalTime()>=launch.AddSeconds(-1)&&
                    String.Equals(game.MainModule.FileName,profile.exe,StringComparison.OrdinalIgnoreCase);
            }catch(InvalidOperationException){return false;}
             catch(System.ComponentModel.Win32Exception){return false;}
        }
        void WaitForGame(Process game) {
            // This is the game process launched by HLAE, attached by PID. Keep
            // the native handle open across exit instead of using Process.ExitCode.
            var handle=game.SafeHandle;
            long size=-1;
            var inactivity=Stopwatch.StartNew();
            while(!game.WaitForExit(2000)){
                long bytes=0;
                foreach(var take in Directory.GetDirectories(output,"take-*"))
                    foreach(var file in Directory.GetFiles(take,"video.*"))bytes+=new FileInfo(file).Length;
                if(bytes!=size){size=bytes;inactivity.Restart();}
                if(inactivity.Elapsed<TimeSpan.FromMinutes(6))continue;
                if(!game.HasExited){game.Kill();game.WaitForExit();}
                throw new IOException("HLAE 长时间没有写入新画面，已停止本次采集");
            }
            uint exitCode=CaptureExitCode(handle);
            if(exitCode!=0)throw new IOException("CS2 采集异常退出（0x"+exitCode.ToString("X8")+"）");
        }
        void MuxTakes(bool keepCamera) {
            var sequences=(IList)config["sequences"];
            string format=(string)ff["videoContainer"];
            for(int i=0;i<sequences.Count;i++){
                var span=(Row)sequences[i];
                string take="take-"+(i+1).ToString("D3");
                string folder=Path.Combine(output,take);
                if(keepCamera){
                    var files=Directory.GetFiles(folder,"*.cam",SearchOption.AllDirectories);
                    if(files.Length==1)File.Copy(files[0],Path.Combine(output,"actual.cam"));
                }
                string video=Path.Combine(folder,"video."+format);
                if(!File.Exists(video)||new FileInfo(video).Length<128)
                    throw new IOException("HLAE 未生成第 "+(i+1)+" 个镜头的底片");
                string name="sequence-"+span["number"]+"-tick-"+span["startTick"]+"-to-"+span["endTick"]+"."+format;
                string audio="";
                if(true.Equals(span["recordAudio"])){
                    var files=Directory.GetFiles(folder,"audio.wav",SearchOption.AllDirectories);
                    if(files.Length!=1)throw new IOException("第 "+(i+1)+" 个镜头缺少唯一的 HLAE 音轨");
                    audio=" -i "+Arg(files[0])+" -map 1:a:0 "+audioCodec;
                }
                RecordingRetry.Encode(encoder,output,"封装底片 "+(i+1)+"/"+sequences.Count,
                    attempt=>"-i "+Arg(video)+audio+" -map 0:v:0 -c:v copy",name,Progress);
                takes.Add(folder);
            }
            foreach(string take in takes)Directory.Delete(take,true);
        }
    }
}
