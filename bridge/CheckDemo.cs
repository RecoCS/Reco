using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Collections;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;
class CheckDemo {
    static readonly JavaScriptSerializer parser=new JavaScriptSerializer();
    static void Require(bool ok,string reason){if(!ok)throw new Exception(reason);}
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
            Require(Host.FindSteamDepotPair(new[]{root},13993)==null,"reject mismatched Steam console depot");
        }finally{Directory.Delete(root,true);}
    }
    static void TestCapture(string folder){
        string encoder=Host.RecordingFfmpeg();
        var settings=parser.Deserialize<Row>(File.ReadAllText(Path.Combine(folder,"fixture.json")));
        var capture=new Host.RoundCapture(settings,folder,encoder);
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
        capture.Finish();
        Console.WriteLine(capture.ResultFolder);
    }
    static int Main(string[] args){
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
        if(args.Length==2&&args[0]=="--capture"){TestCapture(args[1]);return 0;}
        try{
            TestSwitch();
            TestDirectCapture();
            TestAttachedProcess();
            TestOutputPublication();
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
        Require(Host.ChooseGame(14168,true,p=>null,out found)==14168,"no cross-generation fallback");
        Require(Host.ChooseGame(13992,true,p=>p==14030?"pre-armory":null,out found)==14030&&found=="pre-armory",
            "reuse pre-Armory candidate");
        Require(Host.ChooseGame(13992,true,p=>null,out found)==13992,"keep verified same-version Steam Depot fallback");
        Require(Host.ChooseGame(14089,true,p=>p==14129?"phase2":null,out found)==14129&&Host.Plugin(14129)=="14152",
            "use the plugin for the chosen client across plugin snapshot boundaries");
        Require(Host.Candidate(14030)==14030&&Host.Candidate(14031)==14088&&Host.Candidate(13947)==13947,
            "respect pre-Armory and Limited Test boundaries");
        Console.WriteLine("Offline selection tests passed");
        int failed=0;
        foreach(var file in args){
            try{
                int count=0;
                int protocol=Host.Protocol(file);
                var profile=Host.Resolve(protocol,false);
                if(profile.ready)Host.CheckValve(profile.exe);
                Host.AnalyzeDemo(file,delegate(object obj) {
                    var row=parser.Deserialize<Row>(parser.Serialize(obj));
                    count+=((ICollection)row["events"]).Count;
                    if(!row.ContainsKey("roster"))return;
                    var h=(Row)row["header"];
                    Require(Convert.ToInt32(h["network_protocol"])==protocol,"header mismatch");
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
