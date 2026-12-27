using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Collections;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;
class CheckDemo {
    static readonly JavaScriptSerializer parser=new JavaScriptSerializer();
    static void Require(bool ok,string reason){if(!ok)throw new Exception(reason);}
    static void TestRecordingRetry(){
        int calls=0;
        var waits=new System.Collections.Generic.List<int>();
        try{
            Host.RecordingRetry.Run("cut",attempt=>{calls++;throw new IOException("Cannot allocate memory");},
                null,null,waits.Add);
            throw new Exception("persistent failure should stop the job");
        }catch(IOException ex){
            Require(calls==3&&waits.SequenceEqual(new[]{2,5})&&ex.Message.Contains("Cannot allocate memory"),
                "retry cap, backoff and cause");
        }
        foreach(Exception error in new Exception[]{new IOException("No space left on device"),
            new UnauthorizedAccessException(),new FileNotFoundException(),new InvalidDataException()}){
            calls=0;
            try{
                Host.RecordingRetry.Run("cut",attempt=>{calls++;throw error;},null,null,waits.Add);
                throw new Exception("permanent error was swallowed");
            }catch(Exception ex){Require(ex==error&&calls==1,"do not retry permanent failures");}
        }
        var dir=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"reco-retry-"+Guid.NewGuid().ToString("N"))).FullName;
        try{
            var messages=new System.Collections.Generic.List<string>();
            string exe=System.Reflection.Assembly.GetExecutingAssembly().Location;
            Func<int,string> args=attempt=>"--simulate-oom "+Host.RoundCapture.VideoInput(attempt,"input.mp4")+
                Host.RoundCapture.X264Limits(attempt);
            Host.RecordingRetry.Encode(exe,dir,"test",args,"final.mp4",messages.Add);
            Require(messages.Count==2&&messages[0].Contains("1/2")&&messages[1].Contains("重试成功"),
                "report failure and recovery");
            string final=Path.Combine(dir,"final.mp4");
            Require(new FileInfo(final).Length==1024&&Directory.GetFiles(dir,"encoding-*").Length==0,
                "keep only successful output");
            try{
                Host.RecordingRetry.Encode(exe,dir,"test",args,"final.mp4",messages.Add);
                throw new Exception("overwrote completed clip");
            }catch(IOException){Require(new FileInfo(final).Length==1024&&messages.Count==2,"protect prior clip");}
        }finally{Directory.Delete(dir,true);}
        Console.WriteLine("Encoder recovery, partial cleanup, permanent errors and retry limit passed");
    }
    static int SimulateEncoder(string[] args){
        string output=args.Last();
        if(!System.Text.RegularExpressions.Regex.IsMatch(output,@"^encoding-[a-f0-9]{32}\.mp4$"))return 1;
        if(!File.Exists("first-attempt")){
            File.WriteAllBytes(output,new byte[512]);
            File.WriteAllText("first-attempt",output);
            Console.Error.WriteLine("Error while filtering: Cannot allocate memory");
            return 12;
        }
        if(File.Exists(File.ReadAllText("first-attempt"))||
           !String.Join(" ",args).Contains("-threads:v 1 -i input.mp4 -threads:v 6 -rc-lookahead 8"))return 2;
        File.WriteAllBytes(output,new byte[1024]);
        return 0;
    }
    static void TestAttachedProcess(){
        using(var child=System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(
            System.Reflection.Assembly.GetExecutingAssembly().Location,"--test-exit"){
            UseShellExecute=false,CreateNoWindow=true
        }))
        using(var attached=System.Diagnostics.Process.GetProcessById(child.Id)){
            var handle=attached.SafeHandle;
            Require(attached.WaitForExit(5000),"attached game exited");
            Require(Host.DirectCapture.CaptureExitCode(handle)==7,"exit code through HLAE child process handle");
        }
        Console.WriteLine("Exit status accessible after attaching to a launched child");
    }
    static void TestOutputPublication(){
        string source=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"stage-test-"+Guid.NewGuid().ToString("N"));
        string target=Path.Combine(Path.GetTempPath(),"publish-test-"+Guid.NewGuid().ToString("N"));
        try{
            var recording=Directory.CreateDirectory(Path.Combine(source,"recording")).FullName;
            File.WriteAllText(Path.Combine(recording,"clip.mp4"),"capture");
            Host.RoundCapture.PublishDirectory(source,target);
            Require(!Directory.Exists(source)&&File.ReadAllText(Path.Combine(target,@"recording\clip.mp4"))=="capture",
                "publish staged recording into output folder");
        }finally{
            if(Directory.Exists(source))Directory.Delete(source,true);
            if(Directory.Exists(target))Directory.Delete(target,true);
        }
        Console.WriteLine("Capture output publication passed");
    }
    static void TestLongFeedGap(){
        var settings=new Row{{"composite",true},{"redBorder",true},{"clips",new[]{new Row[0]}}};
        const int fps=120,frames=54*fps+1;
        string folder=Path.GetTempPath();
        using(var feed=new Host.KillFeed(settings,320,180,fps,1)){
            feed.WithStates(0,0,frames,frames,t=>t,folder,relative=>{
                var file=Path.Combine(folder,relative);
                var steps=File.ReadAllLines(file).Where(line=>line.StartsWith("duration "))
                    .Select(line=>Double.Parse(line.Substring(9),System.Globalization.CultureInfo.InvariantCulture)*fps).ToArray();
                Require(steps.All(n=>n>0&&n<=12.000001)&&Math.Abs(steps.Sum()-frames)<0.001,
                    "bounded overlay intervals must preserve total frames");
                Require(Directory.GetFiles(Path.GetDirectoryName(file),"*.png").Length==1,
                    "reuse the same image for long static periods");
            });
        }
        Console.WriteLine("54-second static kill feed passed at 120 FPS");
    }
    static void TestCaptureNames(){
        const string demo="match730_003861602987004657916_1005857914_308";
        const string stem="5k_1v3_R22_AK47_Mads_"+demo;
        var settings=parser.Deserialize<Row>("{\"demo\":\""+demo+".dem\",\"player\":\"Mads\","+
            "\"clips\":[{\"kills\":5,\"opponents\":3,\"weapon\":\"AK47\",\"rounds\":[22]}],"+
            "\"combined\":{\"kills\":5,\"opponents\":3,\"weapon\":\"AK47\",\"rounds\":[22]}}");
        var path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"names-"+Guid.NewGuid().ToString("N").Substring(0,8));
        string stage=Directory.CreateDirectory(Path.Combine(path,"stage")).FullName;
        try{
            var names=new Host.CaptureNames(settings,path,"76561198000000001",1);
            Require(names.Folder==Path.Combine(path,demo)&&names.Stem(0,false)==stem,"name from demo and stats");
            Require(names.Stem(0,true)==stem.Replace("_Mads_","_Mads_Alpha_"),"alpha marker after player ID");
            for(int i=0;i<2;i++){
                File.WriteAllText(Path.Combine(stage,"clip.mp4"),"video"+i);
                File.WriteAllText(Path.Combine(stage,"alpha.mov"),"alpha"+i);
                names.Publish(stage,0,"clip.mp4","alpha.mov");
            }
            Require(File.ReadAllText(Path.Combine(names.Folder,stem+".mp4"))=="video0"&&
                File.ReadAllText(Path.Combine(names.Folder,stem+"_2.mp4"))=="video1"&&
                File.Exists(Path.Combine(names.Folder,stem.Replace("_Mads_","_Mads_Alpha_")+"_2.mov")),"flat output and collision-safe alpha pairs");
            File.WriteAllText(Path.Combine(stage,"clip.mp4"),"video2");
            File.WriteAllText(Path.Combine(stage,"alpha.mov"),"alpha2");
            int retries=0;
            using(var locked=File.Open(Path.Combine(stage,"alpha.mov"),FileMode.Open,FileAccess.Read,FileShare.None)){
                names.Publish(stage,0,"clip.mp4","alpha.mov",message=>{
                    if(message.Contains("1/2")){retries++;locked.Dispose();}
                });
            }
            Require(retries==1&&Directory.GetFiles(names.Folder,"*.mp4").Length==3&&
                File.Exists(Path.Combine(names.Folder,stem.Replace("_Mads_","_Mads_Alpha_")+"_3.mov")),
                "retry only locked alpha without duplicating published video");
            ((Row)((IList)settings["clips"])[0])["opponents"]=0;
            Require(names.Stem(0,false)=="5k_R22_AK47_Mads_"+demo,"omit clutch field when unavailable");
        }finally{Directory.Delete(path,true);}
        Console.WriteLine("Demo folders, round file names and alpha pairs passed");
    }
    static void TestDirectCapture(){
        const string id="76561198000000001";
        var cfg=parser.Deserialize<Row>("{\"outputFileName\":\""+id+"\",\"framerate\":60,"+
            "\"ffmpegSettings\":{\"videoContainer\":\"mp4\",\"videoCodec\":\"libx264\",\"outputParameters\":\"-crf 4\"},"+
            "\"sequences\":[{\"startTick\":200,\"endTick\":400,\"playerVoicesEnabled\":false,\"recordAudio\":true,"+
            "\"deathNoticesDuration\":10,\"cfg\":\"crosshair 1\",\"playersOptions\":[]}]}");
        var demo=parser.Deserialize<Row>("{\"tickrate\":64,\"tickCount\":800,\"players\":{\""+id+"\":{\"userId\":4}}}");
        var capture=new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Reco Capture",demo,"windowed");
        string script=parser.Serialize(capture.Schedule());
        Require(script.Contains("\"tick\":96,\"cmd\":\"demo_gototick 135\"")&&
            script.Contains("\"tick\":200,\"cmd\":\"spec_player 5\"")&&
            script.Contains("\"tick\":200,\"cmd\":\"mirv_streams record start\"")&&
            script.Contains("\"tick\":400,\"cmd\":\"mirv_streams record end\"")&&
            script.Contains("\"tick\":432,\"cmd\":\"quit\""),"direct HLAE playback schedule");
        cfg["width"]=1280;cfg["height"]=720;
        var startup=new Host.CaptureStartup("-console -fullscreen -w 1920 +exec \"my setup.cfg\"",
            "+worldwide +playdemo other.dem",RecordingSettings.DecodeLaunchCfg("dGVzdA=="));
        var custom=new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed",startup:startup);
        Require(custom.GameArguments("capture.dem")=="-insecure -novid -width 1280 -height 720 -sw "+
            "-console +exec \"my setup.cfg\" +worldwide +exec "+startup.CfgFile+" +playdemo \"capture.dem\""&&
            System.Text.Encoding.UTF8.GetString(startup.Cfg)=="test","capture launch parameters and CFG");
        cfg["studioPov"]="native";
        cfg["studioNativeInfo"]=true;
        var native=new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed");
        script=parser.Serialize(native.Schedule());
        Require(!native.GameArguments("capture.dem").Contains("mirv_pov")&&
            script.Contains("\"tick\":184,\"cmd\":\"spec_player 5\"")&&
            script.Contains("\"tick\":200,\"cmd\":\"spec_player 5\"")&&
            script.Contains("cl_hud_color 0")&&script.Contains("panelId=HudRadar opacity=0")&&
            !script.Contains("HudSpecplayer__Avatar")&&script.Contains("cl_draw_only_deathnotices 0"),"native POV schedule");
        cfg["studioNativeInfo"]=false;
        Require(parser.Serialize(native.Schedule()).Contains("HudSpecplayer__Avatar opacity=0"),"native panel toggle");
        cfg["studioPov"]="fixed";
        var supported=new Host.Profile{povFixed=true,povMod=true};
        var fixedPov=new Host.DirectCapture(cfg,supported,"ffmpeg.exe",@"D:\Test",demo,"windowed");
        script=parser.Serialize(fixedPov.Schedule());
        Require(fixedPov.GameArguments("capture.dem").Contains("+mirv_pov x"+id+" +playdemo \"capture.dem\"")&&
            !script.Contains("spec_player")&&!script.Contains("spec_mode")&&!script.Contains("mirv_pov_mod")&&
            script.Contains("cl_draw_only_deathnotices 0")&&!script.Contains("cl_draw_only_deathnotices 1")&&
            new[]{"HudRadar","HudMoney","HudWeaponSelection","HudTeamCounter"}.All(panel=>
                script.Contains("panelId="+panel+" opacity=0"))&&!script.Contains("HudHealthAmmoCenter"),"fixed POV and center-only HUD");
        cfg["studioPovHud"]="hidden";
        script=parser.Serialize(new Host.DirectCapture(cfg,supported,"ffmpeg.exe",@"D:\Test",demo,"windowed").Schedule());
        Require(script.Contains("\"tick\":200,\"cmd\":\"cl_draw_only_deathnotices 1\""),"clean POV");
        cfg["studioPovHud"]="full";
        cfg["studioPov"]="mod";
        var sequence=(Row)((IList)cfg["sequences"])[0];
        sequence["showXRay"]=true;
        sequence["showAssists"]=true;
        var enhanced=new Host.DirectCapture(cfg,supported,"ffmpeg.exe",@"D:\Test",demo,"windowed");
        script=parser.Serialize(enhanced.Schedule());
        Require(!script.Contains("mirv_panorama")&&enhanced.GameArguments("capture.dem").Contains("+mirv_pov -1 +playdemo")&&
            script.Contains("\"tick\":184,\"cmd\":\"spec_player 5\"")&&
            script.Contains("\"tick\":192,\"cmd\":\"mirv_pov_mod 1\"")&&
            script.Contains("mirv_pov_mod_chat 0")&&script.Contains("mirv_pov_mod_voice off")&&
            script.Contains("\"tick\":200,\"cmd\":\"spec_show_xray 1\"")&&
            script.Contains("\"tick\":200,\"cmd\":\"mp_display_kill_assists 1\"")&&
            script.Contains("\"tick\":400,\"cmd\":\"mirv_pov_mod 0\""),"enhanced POV target and teardown");
        try{
            new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed");
            throw new Exception("accepted unsupported POV");
        }catch(InvalidDataException){}
        string gameInfo="SearchPaths\r\n{\r\n\tGame\tcsgo\r\n\tGame\tcsgo_core\r\n}";
        string patched=Host.DirectCapture.AddPlaybackPlugin(gameInfo);
        Require(patched.IndexOf("Game\tcsgo/csdm",StringComparison.Ordinal)<patched.IndexOf("Game\tcsgo\r",StringComparison.Ordinal)&&
            Host.DirectCapture.AddPlaybackPlugin(patched)==patched,"mount only the CS:DM playback plugin");
        Require(Host.DirectCapture.Arg("D:\\A B\\")=="\"D:\\A B\\\\\""&&
            Host.DirectCapture.Arg("+playdemo \"D:\\A B.dem\"")=="\"+playdemo \\\"D:\\A B.dem\\\"\"","HLAE launch argument quoting");
        Console.WriteLine("Direct HLAE schedule, plugin mount and launch argument tests passed");
    }
    static void TestSwitch(){
        string root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"studio-test-"+Guid.NewGuid().ToString("N"))).FullName;
        string file=Path.Combine(root,"settings.json");
        var profile=new Host.Profile{exe=@"D:\Test\1.41.4.1\game\bin\win64\cs2.exe",plugin=Host.Plugin(14141),hlaeExe=@"D:\Test\2.189.7\HLAE.exe",ready=true};
        string before="{ \"playback\":{\"cs2PluginVersion\":\"latest\"},\"video\":{\"hlae\":{\"customLocationEnabled\":false}},\"other\":1 }";
        try{
            File.WriteAllText(file,before);
            try{
                using(var s=new Host.Session(root)){
                    s.Apply(profile,"borderless");
                    var settings=parser.Deserialize<Row>(File.ReadAllText(file));
                    var player=(Row)settings["playback"];
                    var hlae=(Row)((Row)settings["video"])["hlae"];
                    Require((bool)player["customCs2LocationEnabled"]&&(string)player["cs2ExecutablePath"]==profile.exe&&
                        (string)player["cs2PluginVersion"]=="14152"&&(bool)hlae["customLocationEnabled"]&&
                        (string)hlae["customExecutableLocation"]==profile.hlaeExe,"profile selection");
                    Require((string)player["launchParameters"]=="-noborder","borderless launch");
                    throw new OperationCanceledException();
                }
            }catch(OperationCanceledException){}
            Require(File.ReadAllText(file)==before,"failure rollback");
            new Host.Session(root).Apply(profile,"fullscreen");
            var changed=parser.Deserialize<Row>(File.ReadAllText(file));
            changed["other"]=2;
            File.WriteAllText(file,parser.Serialize(changed));
            new Host.Session(root).Dispose();
            var expected=parser.Deserialize<Row>(before);
            expected["other"]=2;
            Require(File.ReadAllText(file)==parser.Serialize(expected),"recover and preserve edits");
            Require(Host.Session.DisplayArguments("-sw -noborder +exec \"test mode.cfg\"","fullscreen")
                =="+exec \"test mode.cfg\" -fullscreen","display flags preserve unrelated launch arguments");
            Require(Host.Plugin(14167)=="14168"&&Host.Plugin(14202)=="latest","plugin selection");
            Require(Host.Patch(14088)=="1.40.8.8"&&Host.Patch(14201)=="1.42.0.1","version format");
            Console.WriteLine("Playback profile, rollback, recovery and plugin tests passed");
        }finally{Directory.Delete(root,true);}
    }
    static string FixtureClient(string root,string version){
        var exe=Path.Combine(root,@"game\bin\win64\cs2.exe");
        var csgo=Path.Combine(root,@"game\csgo");
        Directory.CreateDirectory(Path.GetDirectoryName(exe));
        Directory.CreateDirectory(Path.Combine(csgo,@"bin\win64"));
        File.WriteAllText(exe,"");
        File.WriteAllText(Path.Combine(csgo,"steam.inf"),"PatchVersion="+version);
        File.WriteAllText(Path.Combine(csgo,"gameinfo.gi"),"");
        File.WriteAllText(Path.Combine(csgo,@"bin\win64\client.dll"),"");
        return exe;
    }
    static void TestGameFolders(){
        var root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"studio-games-"+Guid.NewGuid().ToString("N"))).FullName;
        try{
            var offline=FixtureClient(Path.Combine(root,@"archive\arbitrary-name"),"1.41.6.7");
            Require(Host.OfflineCandidates(root,2).Where(File.Exists).Single()==offline,"scan saved folder by game structure");
            var steam=FixtureClient(Path.Combine(root,@"steamapps\common\Counter-Strike Global Offensive"),"1.42.0.2");
            var manifest=Path.Combine(root,@"steamapps\appmanifest_730.acf");
            const string app=@"""appid"" ""730"" ""installdir"" ""Counter-Strike Global Offensive"" ";
            File.WriteAllText(manifest,app+@"""StateFlags"" ""4"" ""BetaKey"" ""public""");
            Require(Host.PublicSteamGame(root,14202)==steam,"installed Steam public exact match");
            Require(Host.PublicSteamGame(root,14201)==null,"Steam mismatched protocol");
            File.WriteAllText(manifest,app+@"""StateFlags"" ""6""");
            Require(Host.PublicSteamGame(root,14202)==null,"Steam pending update");
            File.WriteAllText(manifest,app+@"""StateFlags"" ""4"" ""BetaKey"" ""old_version""");
            Require(Host.PublicSteamGame(root,14202)==null,"Steam non-public branch");
            var content=Path.Combine(root,@"steamapps\content\app_730");
            var main=Path.Combine(content,"depot_2347770");
            var windows=Path.Combine(content,"depot_2347771");
            Directory.CreateDirectory(Path.Combine(main,@"game\csgo"));
            File.WriteAllText(Path.Combine(main,@"game\csgo\steam.inf"),"PatchVersion=1.39.9.2");
            Require(Host.FindSteamDepotPair(new[]{root},13992)==null,"both Steam console depots required");
            FixtureClient(windows,"1.39.9.2");
            Require(Host.FindSteamDepotPair(new[]{root},13992)==content,"Steam console depots found");
            string log=Path.Combine(root,"console_log.txt");
            string[] ids={"6535426252465670104","1582393735542174870"};
            string cmd=Host.DepotArgs(13992,@"D:\CS2 Versions\1.39.9.2");
            Require(cmd.Contains("-depot 2347770 2347771 -manifest "+String.Join(" ",ids))&&
                cmd.Contains("-validate -qr"),"trusted manifest pair and Steam QR login");
            File.WriteAllLines(log,new[]{0,1}.Select(i=>"Depot download complete : \""+
                Path.Combine(content,"depot_234777"+i)+"\" (manifest "+ids[i]+")"));
            Require(Host.SteamCacheComplete(content,log,ids),"completed pair");
            Require(!Host.SteamCacheComplete(content,log,new[]{ids[0],"123"}),"wrong Windows manifest");
            File.AppendAllText(log,"Downloading depot 2347771 (110 files) ...");
            Require(!Host.SteamCacheComplete(content,log,ids),"do not import unfinished depots");
            Require(Host.FindSteamDepotPair(new[]{root},13993)==null,"reject mismatched Steam console depot");
        }finally{Directory.Delete(root,true);}
    }
    static void TestCapture(string folder){
        string encoder=Host.RecordingFfmpeg();
        var settings=parser.Deserialize<Row>(File.ReadAllText(Path.Combine(folder,"fixture.json")));
        // RoundCapture consumes the studio-specific fields when preparing the game config.
        bool separate=settings.ContainsKey("studioNames")&&!(bool)settings["concatenateSequences"];
        string demo=separate?Path.GetFileNameWithoutExtension((string)((Row)settings["studioNames"])["demo"]):null;
        using(var capture=new Host.RoundCapture(settings,folder,encoder)){
        var dir=Directory.CreateDirectory(Path.Combine(capture.Root,"example")).FullName;
        var ff=(Row)settings["ffmpegSettings"];
        foreach(Row span in (IList)settings["sequences"]){
            int start=(int)span["startTick"],end=(int)span["endTick"];
            var file="sequence-"+span["number"]+"-tick-"+start+"-to-"+end+"."+ff["videoContainer"];
            var info=new System.Diagnostics.ProcessStartInfo(encoder,"-hide_banner -loglevel error -f lavfi -i color=c=0x325059:s="
                +settings["width"]+"x"+settings["height"]+":r="+settings["framerate"]+" -f lavfi -i sine=frequency=800:sample_rate=48000 -t "
                +((end-start)/64.0).ToString(System.Globalization.CultureInfo.InvariantCulture)+" -c:v "+ff["videoCodec"]+" -pix_fmt yuv420p "
                +ff["outputParameters"]+" "+capture.AudioCodec()+" "+file){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=dir};
            using(var proc=System.Diagnostics.Process.Start(info)){
                proc.WaitForExit();
                Require(proc.ExitCode==0,"FFmpeg capture fixture failed");
            }
        }
        bool checkedFirst=false;
        capture.Finish(message=>{
            if(separate&&message.StartsWith("正在处理镜头 2/")){
                Require(Directory.GetFiles(Path.Combine(folder,demo),"*."+ff["videoContainer"]).Length==1,
                    "first clip must be published before processing the second");
                checkedFirst=true;
            }
        });
        if(separate&&((IList)settings["sequences"]).Count>1)Require(checkedFirst,"missing clip progress");
        Console.WriteLine(capture.ResultFolder);
        }
    }
    static int Main(string[] args){
        if(args.Length>0&&args[0]=="-nostdin"&&args.Contains("--simulate-oom"))return SimulateEncoder(args);
        if(args.Length==1&&args[0]=="--purple"){
            try{
                using(var renderer=new Host.PurpleDeathNotice()){
                    var notices=new Row[]{
                        new Row{{"attacker","测试 Mads"},{"attackerCamp","T"},{"victim","Target"},{"victimCamp","CT"},
                            {"weapon","ak47"},{"redBorder",true},{"prefixIcons",new[]{"blind_kill"}},{"suffixIcons",new[]{"headshot"}}},
                        new Row{{"attacker","Studio"},{"attackerCamp","CT"},{"victim","Other"},{"victimCamp","T"},
                            {"weapon","awp"},{"redBorder",false},{"prefixIcons",new string[0]},{"suffixIcons",new[]{"noscope"}}}
                    };
                    var images=renderer.RenderRows(notices);
                    try{
                        Require(images.Count==2&&images.All(row=>row.Height==64&&row.Width>100),"native Purp1e row dimensions");
                        Require(images[0].GetPixel(50,1).R>170&&images[0].GetPixel(50,1).A>200&&
                            images[1].GetPixel(50,1).A<220,"Purp1e red border and transparent row");
                        Console.WriteLine("Official Purp1e renderer produced transparent rows with correct red border");
                    }finally{foreach(var row in images)row.Dispose();}
                }
                return 0;
            }catch(Exception ex){Console.Error.WriteLine(ex.Message);return 1;}
        }
        if(args.Length==1&&args[0]=="--test-exit"){System.Threading.Thread.Sleep(450);return 7;}
        if(args.Length==1&&args[0]=="--ffmpeg"){Console.WriteLine(Host.RecordingFfmpeg());return 0;}
        if(args.Length==2&&args[0]=="--motion"){
            string file=Path.GetFullPath(args[1]);
            try{Host.RoundCapture.CheckMotion(Host.RecordingFfmpeg(),Path.GetDirectoryName(file),Path.GetFileName(file),3);}
            catch(InvalidDataException){Console.WriteLine("static");return 0;}
            Console.WriteLine("motion");return 0;
        }
        if(args.Length==2&&args[0]=="--capture"){TestCapture(args[1]);return 0;}
        try{
            TestSwitch();
            TestDirectCapture();
            TestAttachedProcess();
            TestOutputPublication();
            TestRecordingRetry();
            TestLongFeedGap();
            TestCaptureNames();
            TestGameFolders();
        }catch(Exception ex){
            Console.Error.WriteLine(ex.GetType().Name+": "+ex.Message);
            return 1;
        }
        string found;
        Require(Host.ChooseGame(14160,true,p=>p==14167?"candidate":null,out found)==14167&&found=="candidate","Offline candidate");
        Require(Host.ChooseGame(14160,false,p=>p==14167?"candidate":null,out found)==14160&&found==null,"strict matching");
        Require(Host.ChooseGame(14160,true,p=>"exact",out found)==14160&&found=="exact","prefer installed match");
        var offline=new Host.Profile{canInstall=true};
        var live=new Host.Profile{ready=true,steam=true,exe="steam"};
        Require(Host.PreferredImportClient(offline,live,null)==live&&!live.canUseOffline,"auto select playable Steam");
        offline.ready=true;
        Require(Host.PreferredImportClient(offline,live,null)==offline&&offline.canUseSteam,"prefer playable offline");
        Require(Host.PreferredImportClient(offline,live,true)==live&&live.canUseOffline,"manual Steam selection");
        live.ready=false;
        Require(Host.PreferredImportClient(offline,live,true)==offline,"recover to playable offline");
        offline.ready=false;
        Require(Host.PreferredImportClient(offline,live,null)==live,"surface missing tools for an installed Steam client");
        live.exe=null;
        Require(Host.PreferredImportClient(offline,live,null)==offline&&offline.canInstall,"offer download when no client is installed");
        Require(Host.ChooseGame(14168,true,p=>null,out found)==14168,"no cross-generation fallback");
        Require(Host.ChooseGame(13992,true,p=>p==14030?"pre-armory":null,out found)==14030&&found=="pre-armory",
            "reuse pre-Armory candidate");
        Require(Host.ChooseGame(13992,true,p=>null,out found)==13992,"keep verified same-version Steam Depot fallback");
        Require(Host.ChooseGame(14089,true,p=>p==14129?"phase2":null,out found)==14129&&Host.Plugin(14129)=="14152",
            "use the plugin for the chosen client across plugin snapshot boundaries");
        Require(Host.Candidate(14030)==14030&&Host.Candidate(14031)==14088&&Host.Candidate(13947)==13947,
            "respect pre-Armory and Limited Test boundaries");
        Require(!Host.AutoUpgrade(13947)&&Host.AutoUpgrade(13948)&&Host.AutoUpgrade(14074)&&
            Host.AutoUpgrade(14141)&&!Host.AutoUpgrade(14142)&&!Host.AutoUpgrade(14155),"S2DVR import boundaries");
        Require(Host.CopyName("比赛 1.dem")=="比赛 1"&&Host.CopyName(@"..\bad.dem")=="match"&&
            Host.CopyName("CON.dem")=="match","safe conversion names");
        string asset="<li><a href=\"/jhohen217/S2DVR-DemoTools/releases/download/v1.12.0/S2DVR-DemoTools-windows-x64.zip\">Windows</a>";
        var digest=new string('a',64);
        Require(Host.S2Digest(asset+"sha256:"+digest+"</li>",new Version("1.12.0"))==digest,"S2DVR digest");
        try{
            Host.S2Digest(asset+"</li><li>sha256:"+digest+"</li>",new Version("1.12.0"));
            throw new Exception("accepted a different asset's digest");
        }catch(InvalidDataException){}
        Console.WriteLine("Offline selection and S2DVR tests passed");
        int failed=0;
        foreach(var file in args){
            try{
                int count=0;
                int protocol=Host.Protocol(file);
                Host.AnalyzeDemo(file,delegate(object obj) {
                    var row=parser.Deserialize<Row>(parser.Serialize(obj));
                    if(!row.ContainsKey("events"))return;
                    count+=((ICollection)row["events"]).Count;
                    if(!row.ContainsKey("roster"))return;
                    var h=(Row)row["header"];
                    int playback=Convert.ToInt32(h["network_protocol"]);
                    bool converted=true.Equals(row["converted"]);
                    Require(converted==Host.AutoUpgrade(protocol),"unexpected automatic conversion: "+row["conversion"]);
                    Require(playback==(converted?14155:protocol),"header mismatch");
                    var profile=Host.ResolveImport(playback,true,null,converted?(string)row["path"]:null);
                    if(profile.ready)Host.CheckValve(profile.exe);
                    Require(((ICollection)row["roster"]).Count>0&&count>0,"no players or kills");
                    Console.WriteLine("{0} {1} {2} players, {3} kills, plugin {4}, HLAE {5}, ready {6}",
                        h["network_protocol"],h["map_name"],((ICollection)row["roster"]).Count,count,profile.plugin,profile.hlae,profile.ready);
                });
            }catch(Exception ex){
                failed++;
                Console.Error.WriteLine(Path.GetFileName(file)+" "+ex.ToString().Substring(0,Math.Min(600,ex.ToString().Length)));
            }
        }
        return failed;
    }
}
