using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Collections;
using Row=System.Collections.Generic.Dictionary<string,object>;
class CheckDemo {
    static readonly JavaScriptSerializer parser=new JavaScriptSerializer();
    static void Require(bool ok,string reason){if(!ok)throw new Exception(reason);}
    static void TestSwitch(){
        string root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"studio-test-"+Guid.NewGuid().ToString("N"))).FullName;
        string file=Path.Combine(root,"settings.json");
        var profile=new Host.Profile{exe=@"D:\Test\1.41.4.1\game\bin\win64\cs2.exe",plugin=Host.Plugin(14141),hlaeExe=@"D:\Test\2.189.7\HLAE.exe",ready=true};
        string before="{ \"playback\":{\"cs2PluginVersion\":\"latest\"},\"video\":{\"hlae\":{\"customLocationEnabled\":false}},\"other\":1 }";
        try{
            File.WriteAllText(file,before);
            try{
                using(var s=new Host.Session(root)){
                    s.Apply(profile);
                    var settings=parser.Deserialize<Row>(File.ReadAllText(file));
                    var player=(Row)settings["playback"];
                    var hlae=(Row)((Row)settings["video"])["hlae"];
                    Require((bool)player["customCs2LocationEnabled"]&&(string)player["cs2ExecutablePath"]==profile.exe&&
                        (string)player["cs2PluginVersion"]=="14152"&&(bool)hlae["customLocationEnabled"]&&
                        (string)hlae["customExecutableLocation"]==profile.hlaeExe,"profile selection");
                    throw new OperationCanceledException();
                }
            }catch(OperationCanceledException){}
            Require(File.ReadAllText(file)==before,"failure rollback");
            new Host.Session(root).Apply(profile);
            var changed=parser.Deserialize<Row>(File.ReadAllText(file));
            changed["other"]=2;
            File.WriteAllText(file,parser.Serialize(changed));
            new Host.Session(root).Dispose();
            var expected=parser.Deserialize<Row>(before);
            expected["other"]=2;
            Require(File.ReadAllText(file)==parser.Serialize(expected),"recover and preserve edits");
            Require(Host.Plugin(14167)=="14168"&&Host.Plugin(14202)=="latest","plugin selection");
            Require(Host.Patch(14088)=="1.40.8.8"&&Host.Patch(14201)=="1.42.0.1","version format");
            Console.WriteLine("Playback profile, rollback, recovery and plugin tests passed");
        }finally{Directory.Delete(root,true);}
    }
    static void TestCapture(string folder){
        string encoder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),@".csdm\ffmpeg\bin\ffmpeg.exe");
        var settings=parser.Deserialize<Row>(File.ReadAllText(Path.Combine(folder,"fixture.json")));
        var capture=new Host.RoundCapture(settings,folder,encoder);
        var dir=Directory.CreateDirectory(Path.Combine(capture.Root,"example")).FullName;
        var ff=(Row)settings["ffmpegSettings"];
        foreach(Row span in (IList)settings["sequences"]){
            int start=(int)span["startTick"],end=(int)span["endTick"];
            var file="sequence-"+span["number"]+"-tick-"+start+"-to-"+end+".mp4";
            var info=new System.Diagnostics.ProcessStartInfo(encoder,"-hide_banner -loglevel error -f lavfi -i color=c=0x325059:s="
                +settings["width"]+"x"+settings["height"]+":r="+settings["framerate"]+" -f lavfi -i sine=frequency=800:sample_rate=48000 -t "
                +((end-start)/64.0).ToString(System.Globalization.CultureInfo.InvariantCulture)+" -vf setsar=sar=1/1 -c:v libx264 -pix_fmt yuv420p "
                +ff["outputParameters"]+" -c:a aac "+file){UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=dir};
            using(var proc=System.Diagnostics.Process.Start(info)){
                proc.WaitForExit();
                Require(proc.ExitCode==0,"FFmpeg capture fixture failed");
            }
        }
        capture.Finish();
        Console.WriteLine(dir);
    }
    static int Main(string[] args){
        if(args.Length==2&&args[0]=="--capture"){TestCapture(args[1]);return 0;}
        TestSwitch();
        string found;
        Require(Host.ChooseGame(14160,true,p=>p==14167?"candidate":null,out found)==14167&&found=="candidate","Offline candidate");
        Require(Host.ChooseGame(14160,false,p=>p==14167?"candidate":null,out found)==14160&&found==null,"strict matching");
        Require(Host.ChooseGame(14160,true,p=>"exact",out found)==14160&&found=="exact","prefer installed match");
        Require(Host.ChooseGame(14168,true,p=>null,out found)==14168,"no cross-generation fallback");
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
