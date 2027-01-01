using System;
using System.IO;
using System.Web.Script.Serialization;
using System.Collections;
using System.Linq;
using Row=System.Collections.Generic.Dictionary<string,object>;
class CheckDemo {
    static readonly JavaScriptSerializer parser=new JavaScriptSerializer();
    static void Require(bool ok,string reason){if(!ok)throw new Exception(reason);}
    static void TestTransitions(){
        var a=new Host.Lens{x=-120,y=10,z=60,pitch=3,yaw=179,fov=93};
        var b=new Host.Lens{x=120,y=20,z=75,pitch=-3,yaw=-179,fov=90};
        var log=new System.Collections.Generic.List<object>();
        var path=Host.TransitionPath.Bridge(a,b,"de_mirage",1.25,2.5,null,null,log);
        Require(path[0].Length==61&&path[1].Length==121&&path[0][0].Distance(a)<1e-6&&
            path[0].Last().Distance(path[1][0])<1e-6&&path[1].Last().Distance(b)<1e-6&&
            Math.Abs(path[0].Last().yaw-path[1][0].yaw)<1e-6&&Math.Abs(path[0].Last().yaw-180)<2,
            "common seam, different flight times and shortest yaw");
        var sky=Host.TransitionPath.SkyRoute(a,"de_cache",2.5,true,null,log);
        var down=Host.TransitionPath.SkyRoute(b,"de_inferno",2.5,false,null,log);
        Require(sky.Last().pitch==down[0].pitch&&sky.Last().fov==down[0].fov&&
            sky.Last().z>sky[0].z&&down.Last().Distance(b)<1e-6,"sky bridge");
        var stream=new MemoryStream();
        var writer=new BinaryWriter(stream);
        writer.Write(0x484d5741);writer.Write(1);writer.Write(3);writer.Write(1);
        foreach(float coordinate in new float[]{0,-10,0,0,50,0,0,10,200})writer.Write(coordinate);
        foreach(int index in new[]{0,1,2})writer.Write(index);
        writer.Flush();stream.Position=0;
        var mesh=new Host.TransitionMesh(stream,stream.Length);
        Require(mesh.FirstHit(new[]{a,b})==1&&mesh.FirstHit(sky)<0,"detect wall between samples");
        Require(!mesh.Clear(a,b,4)&&mesh.Clear(a,sky.Last(),4),"indexed visibility checks");
        TestInterior(a,b,mesh,log);
        var first=new Host.Lens{x=-100,y=180,z=70};
        var last=new Host.Lens{x=100,y=180,z=70};
        var via=new[]{first,last};
        Require(Host.TransitionPresets.Order(a,b,via)[0]==first&&Host.TransitionPresets.Order(b,a,via)[0]==last&&via[0]==first,
            "swap preset orientation without modifying the preset");
        var empty=new Host.TransitionNav(new Host.TransitionNav.Area[0]);
        try{
            Host.TransitionPresets.Resolve("de_cache","de_inferno/banana",empty);
            throw new Exception("accepted a preset for a different map");
        }catch(InvalidDataException){}
        try{
            Host.TransitionPresets.Resolve("de_inferno","de_inferno/banana",empty);
            throw new Exception("accepted absent NAV anchors");
        }catch(IOException){}
        log.Clear();
        var fixedPath=Host.TransitionPath.Bridge(a,b,"de_mirage",1.25,2.5,mesh,mesh,log);
        Require(log.Count>1&&mesh.FirstHit(fixedPath[0].Concat(fixedPath[1]).ToArray())<0,"avoid collision");
        var take=new Host.TransitionTake{Rate=64,Fps=60,Start=1000,Handoff=1160,End=1300,
            Sample=1160,Limit=4096,Flight=@"E:\test\in.xml",Camera=@"E:\test\eye.xml"};
        string schedule=parser.Serialize(take.Schedule(5,@"E:\test"));
        Require(schedule.Contains("mirv_campath edit start")&&schedule.Contains("mirv_campath hold 1")&&
            schedule.Contains("\"tick\":1152,\"cmd\":\"spec_player 5\"")&&
            schedule.Contains("\"tick\":1160,\"cmd\":\"mirv_campath enabled 0\""),"settle POV under path");
        Require(!schedule.Contains("mirv_viewmodel"),"direct entry leaves weapon unmodified");
        TestEntry(take,a,b,log);
        TestTransitionFeed();
        take.Probe=true;take.Outgoing=true;take.Sample=1159;
        string probe=parser.Serialize(take.Schedule(5,@"E:\test"));
        Require(probe.Contains("\"tick\":1159,\"cmd\":\"mirv_campath add\"")&&
            !probe.Contains("mirv_streams record start"),"sample before death without recording");
        Require(Host.TransitionExport.Frames(524,64,60)==491&&
            Host.TransitionExport.Filters(540,491,60,12).Contains("trim=end_frame=1031")&&
            !Host.TransitionExport.Filters(450,450,60,0).Contains("xfade"),"frame rounding and cut mode");
        var overlap=Host.TransitionPath.Bridge(a,b,"de_cache",2.5,2.5,null,null,log,1,.5);
        for(int i=0;i<=72;i++){
            var p=overlap[0][96+i];var q=overlap[1][i];
            Require(p.Distance(q)<1e-6&&Math.Abs(p.yaw-q.yaw)<1e-6&&Math.Abs(p.fov-q.fov)<1e-6,
                "handle curves must match throughout the overlap");
        }
        var edits=EditFixture();
        edits[0].Align(603,607.001,613.517);
        edits[1].Align(541,1600.46985,1600.40625);
        Require(edits[0].CutFrame==540&&edits[0].Handle==60&&edits[1].CutFrame==60&&
            edits[1].InFrame==4&&edits[1].Handle==60,"align using HLAE frame time");
        Require(Host.TransitionEdit.Code(edits[0].CutFrame-edits[1].CutFrame,60)=="00:00:08:00","NLE placement");
        var capped=new Host.TransitionEdit(new Host.TransitionTake{Outgoing=false,Rate=64,Fps=60,Start=1000,Handoff=1160,End=1400},
            987,1500,2.5,1);
        capped.Align(387,null,null);
        Require(capped.Take.Start==987&&capped.Handle==12&&!capped.Measured,"round boundary and CAM fallback");
        Console.WriteLine("Transition paths, mesh collision, observer handoff and FFmpeg timing passed");
    }
    static void TestInterior(Host.Lens a,Host.Lens b,Host.TransitionMesh mesh,System.Collections.Generic.List<object> log){
        var left=new Host.TransitionNav.Area{Id=1,Point=new Host.Lens{x=-100,y=180,z=70}};
        var right=new Host.TransitionNav.Area{Id=2,Point=new Host.Lens{x=100,y=180,z=70}};
        var nav=new Host.TransitionNav(new[]{left,right});
        try{
            nav.Find(a,b,(p,q,pad)=>p.Distance(q)<200);
            throw new Exception("disconnected graph must not climb to a sky route");
        }catch(IOException){}
        left.Neighbors.Add(2);
        Require(nav.Find(a,b,(p,q,pad)=>p.Distance(q)<=200).Count==4,"connected navigation areas");
        var path=Host.TransitionPath.Interior(a,b,nav,mesh,mesh,2.5,2.5,1,.5,null,0,log);
        Require(path[0][0].Distance(a)<1e-6&&path[1].Last().Distance(b)<1e-6&&
            path[0].Concat(path[1]).All(p=>p.z<=75)&&mesh.FirstHit(path[0])<0&&mesh.FirstHit(path[1])<0,
            "indoor path goes around the wall at eye level");
        for(int i=0;i<=72;i++)Require(path[0][96+i].Distance(path[1][i])<1e-6&&
            Math.Abs(path[0][96+i].yaw-path[1][i].yaw)<1e-6,"interior handle alignment");
        // The turn must not jump when the aim crosses +/-180 degrees. Use
        // consecutive deltas so constant-speed panning is not penalized.
        var samples=path[0].Take(120).Concat(path[1].Skip(24)).ToArray();
        var turns=samples.Zip(samples.Skip(1),(p,q)=>Math.IEEERemainder(q.yaw-p.yaw,360)).ToArray();
        double change=turns.Zip(turns.Skip(1),(u,v)=>Math.Abs(u-v)).Max();
        Require(change<.75,"interior aim changes continuously through corners: "+change);
        double acceleration=0;
        for(int i=1;i<samples.Length-1;i++){
            var p=samples[i-1];var q=samples[i+1];
            var mid=new Host.Lens{x=(p.x+q.x)/2,y=(p.y+q.y)/2,z=(p.z+q.z)/2};
            acceleration=Math.Max(acceleration,2*mid.Distance(samples[i]));
        }
        Require(acceleration<.35,"smooth position across navigation nodes: "+acceleration);
        Require(samples.Length==241&&samples.First().yaw==a.yaw&&samples.Last().yaw==b.yaw&&
            samples.First().fov==a.fov&&samples.Last().fov==b.fov,"preserve interior flight time and endpoint poses");
    }
    static void TestEntry(Host.TransitionTake take,Host.Lens a,Host.Lens b,System.Collections.Generic.List<object> log){
        take.PrepareEntry(900,1288);
        string actions=parser.Serialize(take.Schedule(5,@"E:\test"));
        Require(take.RaiseTicks==19&&actions.Contains("\"tick\":1152,\"cmd\":\"mirv_viewmodel set * * -19 * *\"")&&
            actions.Contains("\"tick\":1179,\"cmd\":\"mirv_viewmodel set * * -1.5 * *\"")&&
            actions.Contains("mirv_viewmodel enabled 0"),"smooth weapon lift starts hidden and ends before the first shot");
        take.Probe=true;
        string probe=parser.Serialize(take.Schedule(5,@"E:\test"));
        Require(take.EyeStep==4&&probe.Contains("\"tick\":1120,\"cmd\":\"mirv_campath add\"")&&
            probe.IndexOf("track.xml")<probe.IndexOf("eye.xml")&&probe.Contains("\"tick\":1160,\"cmd\":\"mirv_campath clear\"")&&
            !probe.Contains("mirv_viewmodel"),"sample approach without changing the handoff camera");
        take.PrepareEntry(900,1172);
        Require(take.RaiseTicks==10,"shorten lift to protect early fire");
        take.PrepareEntry(1148,1162);
        Require(take.EyeStep==0&&take.RaiseTicks==0,"insufficient room for motion");
        var track=Enumerable.Range(0,11).Select(i=>new Host.Lens{x=b.x+i*8,y=b.y,z=b.z,
            yaw=i<5?-179:179,fov=b.fov,pitch=b.pitch}).ToArray();
        Func<double,Host.Lens> entry=s=>Host.TransitionPath.Shoulder(track,1.0/16,s,14,86);
        Require(entry(.5).x>track[8].x+65&&entry(.5).z>b.z&&Math.Abs(entry(.28).yaw)>160&&
            entry(.3).fov>b.fov&&entry(0).Distance(b)<1e-6,"follow a moving shoulder, cross yaw wrap and settle at the eye");
        var paths=Host.TransitionPath.Bridge(a,b,"de_cache",2.5,2.5,null,null,log,2.5,1,entry);
        for(int i=0;i<paths[1].Length;i++)
            Require(paths[0][72+i].Distance(paths[1][i])<1e-6,"shared camera through extended shoulder overlap");
        var sky=Host.TransitionPath.SkyRoute(b,"de_cache",2.5,false,null,log,entry);
        Require(sky.Last().Distance(b)<1e-6&&paths[1].Last().Distance(b)<1e-6,"land at measured eye on both routes");
        var opposite=new Host.Lens{x=-100,y=10,z=60,yaw=3,fov=90};
        var turn=Host.TransitionPath.Bridge(opposite,b,"de_cache",1,1,null,null,log,0,0,entry)[1];
        Require(turn.Zip(turn.Skip(1),(p,q)=>Math.Abs(p.yaw-q.yaw)).Max()<5,"avoid reversing yaw as player turns");
        string file=Path.GetTempFileName();
        try{
            var points=track.Skip(1).Reverse().ToArray();
            Host.TransitionPath.Save(file,.5625,points);
            var read=Host.Lens.ReadPoints(file,Host.TransitionTake.EyeCount);
            Require(read.Length==10&&read[0].Distance(track[10])<1e-6&&read[9].Distance(track[1])<1e-6,
                "read ordered HLAE eye track");
        }finally{File.Delete(file);}
    }
    static Row Layout(){
        return new Row{{"hudRadar","square"},{"hudScore","numbers"},{"hudCenter","demo"},
            {"hudChat",true},{"hudFeed",false},{"hudWeapons",true},{"hudEnd",false},{"hudScoreboard",false},
            {"hudMvp",false},{"radioGrenade",false},{"radioBomb",true},{"radioWin",true}};
    }
    static void TestPresentationAndHistory(){
        var layout=Layout();
        Func<string> commands=()=>System.Text.Encoding.ASCII.GetString(new Host.CapturePresentation(layout).Radio);
        string cfg=commands();
        Require(cfg.StartsWith("mirv_cvar_unhide_all\n")&&cfg.Contains("snd_remove_soundevent sas.ct_smoke01")&&
            cfg.Contains("professional.t_molotov11")&&!cfg.Contains("BombPlanted")&&!cfg.Contains("CTWin"),"grenade-only events");
        layout["radioGrenade"]=true;layout["radioBomb"]=false;
        cfg=commands();
        Require(cfg.Contains("Event.BombDefused_Legacy3")&&cfg.Contains("sas.defusingbomb01")&&
            !cfg.Contains("sas.ct_smoke01")&&!cfg.Contains("CTWin"),"bomb-only events");
        layout["radioBomb"]=true;layout["radioWin"]=false;
        cfg=commands();
        Require(cfg.Contains("Announcer.TWin.CS2_Classic")&&cfg.Contains("Event.CTWin")&&!cfg.Contains("Bomb"),"win-only events");
        layout["radioWin"]=true;
        Require(new Host.CapturePresentation(layout).Radio==null,"no voice overrides");
        var dir=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"reco-history-"+Guid.NewGuid().ToString("N"))).FullName;
        try{
            string file=Path.Combine(dir,"take.mp4"),other=Path.Combine(dir,"renamed.mp4");
            var data=new Row{{"checksum","aaa"},{"mapName","de_mirage"}};
            var a=new Host.RecordedSource(data,"abc","a.dem","A","123",new[]{1,3});
            var b=new Host.RecordedSource(data,"def","b.dem","B","456",new[]{5});
            File.WriteAllText(file,"video-one");
            Host.RecordingHistory.Create(file,dir,"flight",true,a,b).Save(dir);
            File.Delete(file);
            var lost=Host.RecordingHistory.Read(dir).Single();
            Require(!lost.Resolve(dir)&&lost.sources.Length==2&&lost.sources[0].Matches("abc")&&
                lost.sources[1].Matches("def")&&lost.sources[0].rounds.SequenceEqual(new[]{1,3}),"preserve both links");
            File.WriteAllText(file,"video-two");
            Require(!lost.Resolve(dir,true),"same length replacement rejected");
            File.WriteAllText(other,"video-one");
            Require(lost.Resolve(dir)&&lost.path==other,"find renamed video");
            var found=Host.RecordingHistory.Read(dir).Single();
            Require(found.path==other&&found.Resolve(dir,true),"relinked path survives restart");
            found.detached=true;found.Save(dir);
            Require(!Host.RecordingHistory.Read(dir).Single().Resolve(dir),"manual unlink persists");
        }finally{Directory.Delete(dir,true);}
        Console.WriteLine("Radio groups, SHA-256 history, missing files and transition relinking passed");
    }
    static void TestTransitionFeed(){
        Require(Host.ContinueTransitionFeed("same","same",7,7,"A","A")&&
            !Host.ContinueTransitionFeed("same","other",7,7,"A","A")&&
            !Host.ContinueTransitionFeed("same","same",7,8,"A","A")&&
            !Host.ContinueTransitionFeed("same","same",7,7,"A","B"),"feed continuity requires match, round and player");
        var t=new Host.TransitionTake{Start=1000,Handoff=1160,End=1300,Rate=64,Fps=240,Limit=5000,
            Id="76561198142458333",Flight=@"E:\test\in.xml",CarryFeed=true,HistoryTick=350};
        var o=t.Recording;
        o.Pov="native";o.Hud="center";o.Highlight=false;o.Lifetime=28;
        o.Commands.Add("cl_crosshairsize 2.5");
        string next=parser.Serialize(t.Schedule(2,@"E:\test"));
        Require(next.Contains("demo_gototick 285")&&next.Contains("mirv_deathmsg lifetime 28")&&
            next.Contains("attackerMatch=x"+t.Id+" attackerIsLocal=0 block=0")&&
            next.Contains("mirv_streams record fps 240")&&next.Contains("HudSpecplayer__Avatar")&&
            next.Contains("\"tick\":1000,\"cmd\":\"cl_drawhud 0\"")&&
            next.Contains("\"tick\":974,\"cmd\":\"mirv_panorama panelStyle panelId=HudWinPanel opacity=0\"")&&
            next.Contains("\"tick\":1160,\"cmd\":\"mirv_panorama panelStyle panelId=HudWinPanel opacity=1\"")&&
            !next.Contains("r_drawpanorama")&&
            next.Contains("\"tick\":1160,\"cmd\":\"cl_crosshairsize 2.5\"")&&
            !next.Contains("\"tick\":1160,\"cmd\":\"mirv_deathmsg clear\""),"retain native feed while flight HUD hidden");
        var layout=Layout();
        layout["musicVolumes"]=new Row{{"snd_musicvolume",0.25m},{"snd_mvp_volume",0}};
        layout["grenadeTrail"]=3.5m;
        o.XRay=true;
        o.Presentation=new Host.CapturePresentation(layout);
        string customized=parser.Serialize(t.Schedule(2,@"E:\test"));
        Require(customized.Contains("exec reco-radio-")&&!customized.Contains("HudWinPanel opacity=1")&&
            customized.Contains("\"tick\":1160,\"cmd\":\"mirv_panorama panelStyle panelId=HudDeathNotice opacity=0\"")&&
            !customized.Contains("HudSpecplayer__Avatar"),"respect custom HUD when B takes over");
        Require(customized.Contains("\"tick\":1000,\"cmd\":\"sv_grenade_trajectory_time_spectator 0\"")&&
            customized.Contains("\"tick\":1000,\"cmd\":\"cl_drawhud_force_radar -1\"")&&
            customized.Contains("\"tick\":1153,\"cmd\":\"spec_show_xray 0\"")&&
            customized.Contains("\"tick\":1160,\"cmd\":\"sv_grenade_trajectory_time_spectator 3.5\"")&&
            customized.Contains("\"tick\":1160,\"cmd\":\"snd_musicvolume 0.25\"")&&
            customized.Contains("\"tick\":1161,\"cmd\":\"spec_show_xray 1\""),"hide in flight and restore after spec_player");
        t.Outgoing=true;
        string outgoing=parser.Serialize(t.Schedule(2,@"E:\test"));
        Require(outgoing.Contains("\"tick\":1000,\"cmd\":\"spec_show_xray 1\"")&&
            outgoing.Contains("\"tick\":1160,\"cmd\":\"spec_show_xray 0\"")&&
            outgoing.Contains("\"tick\":1161,\"cmd\":\"sv_grenade_trajectory_time_spectator 0\""),"suppress outgoing trails at handoff");
        o.XRay=false;
        layout["grenadeTrail"]=0;
        foreach(bool side in new[]{true,false}){
            t.Outgoing=side;
            string disabled=parser.Serialize(t.Schedule(2,@"E:\test"));
            Require(!disabled.Contains("spec_show_xray 1")&&!disabled.Contains("sv_grenade_trajectory_time_spectator 3")&&
                disabled.Contains("sv_grenade_trajectory_prac_pipreview 0")&&disabled.Contains("cl_drawhud_force_teamid_overhead -1"),
                "disabled observer overlays must stay off on both sides");
        }
        o.Presentation=null;
        t.CarryFeed=false;t.HistoryTick=0;o.OnlyPlayer=false;o.Audio=false;o.Pov="spectator";o.Hud="hidden";
        string clean=parser.Serialize(t.Schedule(2,@"E:\test"));
        Require(clean.Contains("\"tick\":1160,\"cmd\":\"mirv_deathmsg clear\"")&&
            clean.Contains("\"tick\":1160,\"cmd\":\"mirv_deathmsg filter clear\"")&&
            !clean.Contains("attackerMatch")&&!clean.Contains("HudSpecplayer")&&
            clean.Contains("mirv_streams record startMovieWav 0"),"clean handoff and no audio");
        t.Outgoing=true;o.OnlyPlayer=true;
        string prev=parser.Serialize(t.Schedule(2,@"E:\test"));
        Require(prev.Contains("\"tick\":1000,\"cmd\":\"cl_drawhud 1\"")&&
            prev.Contains("\"tick\":1134,\"cmd\":\"mirv_panorama panelStyle panelId=HudWinPanel opacity=0\"")&&
            !prev.Contains("HudWinPanel opacity=1")&&!prev.Contains("r_drawpanorama")&&
            prev.Contains("\"tick\":1160,\"cmd\":\"cl_drawhud 0\"")&&prev.Contains("attackerMatch=x"+t.Id),"show A kills up to flight");
    }
    static Host.TransitionEdit[] EditFixture(){
        var a=new Host.TransitionTake{Rate=64,Fps=60,Width=320,Height=180,Outgoing=true,Start=37058,Handoff=37474,End=37634};
        var b=new Host.TransitionTake{Rate=64,Fps=60,Width=320,Height=180,Start=100640,Handoff=100800,End=101146};
        return new[]{new Host.TransitionEdit(a,32782,37826,2.5,1),new Host.TransitionEdit(b,97184,102378,2.5,1)};
    }
    static void TestPresets(string build){
        foreach(var group in Host.TransitionPresets.Routes.Keys.GroupBy(key=>key.Split('/')[0])){
            var nav=Host.TransitionNav.Open(build,group.Key);
            var mesh=Host.TransitionMesh.Open(build,group.Key);
            foreach(string key in group){
                var via=Host.TransitionPresets.Resolve(group.Key,key,nav);
                var a=via.First();var b=via.Last();
                if(key=="de_inferno/banana"){
                    a=new Host.Lens{x=709,y=2478,z=200};
                    b=new Host.Lens{x=-22,y=891,z=143};
                }
                foreach(bool reverse in new[]{false,true}){
                    var from=reverse?b:a;var to=reverse?a:b;
                    var stops=Host.TransitionPresets.Order(from,to,via);
                    var log=new System.Collections.Generic.List<object>();
                    var path=Host.TransitionPath.Interior(from,to,nav,mesh,mesh,2.5,2.5,1,1,null,0,log,stops);
                    var points=path[0].Take(120).Concat(path[1].Skip(48)).ToArray();
                    Require(mesh.FirstHit(points)<0&&points[0].Distance(from)<.01&&points.Last().Distance(to)<.01,
                        key+" preset must clear geometry and reach the target");
                    int at=0;
                    foreach(var stop in stops){
                        at=Array.FindIndex(points,at,p=>p.Distance(stop)<96);
                        Require(at>=0,key+" must pass through all waypoints in order");
                    }
                    for(int i=0;i<=96;i++)Require(path[0][72+i].Distance(path[1][i])<1e-5,key+" overlap");
                    Console.WriteLine(key+" "+(reverse?"reverse":"forward")+" "+parser.Serialize(log.Last()));
                }
            }
        }
    }
    static Host.TransitionNames TransitionOutput(string root,string key,string format,bool review){
        var a=new Host.RecordedSource{rounds=new[]{7},player="Mads: A",name="比赛 A.dem"};
        var b=new Host.RecordedSource{rounds=new[]{12},steamId="76561198000000001",name="demoB.DEM.info"};
        return new Host.TransitionNames(root,key,a,b,format,review);
    }
    static void TestTransitionNames(){
        string root=AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        var request=new Row{{"outputFolder",root},{"preview",true},{"previewSubfolder",true}};
        string preview=Host.RecordingOutput(request,"a.dem");
        Require(preview==Path.Combine(root,"Preview"),"use ordinary fallback preview directory");
        request["previewSubfolder"]=false;
        Require(Host.RecordingOutput(request,"a.dem")==root,"explicit preview root");
        request["preview"]=false;
        var names=TransitionOutput(Host.RecordingOutput(request,"a.dem"),"first","mov",false);
        const string pair="R7_Mads_ A_R12_76561198000000001_比赛 A_demoB";
        Require(names.Folder==Path.Combine(root,"transition","transition_"+pair,"first")&&
            names.FlyOut=="flyout_R7_Mads_ A_比赛 A.mov"&&names.FlyIn=="flyin_R12_76561198000000001_demoB.mov"&&
            names.Mix=="mix_"+pair+".mov"&&names.Flight=="mix_flight_"+pair+".mp4","transition folder and file stems");
        var next=TransitionOutput(root,"second","mov",true);
        Require(next.Mix=="mix_"+pair+".mp4"&&next.Folder!=names.Folder&&
            Path.GetDirectoryName(next.Folder)==Path.GetDirectoryName(names.Folder),"separate takes in one group");
        var source=new Host.RecordedSource{rounds=new[]{25},player=new string('X',32),name=new string('长',100)+".dem"};
        var longNames=new Host.TransitionNames(preview,"20260101-012345-abcdef",source,source,"mkv",true);
        foreach(string name in new[]{longNames.FlyOut,longNames.FlyIn,longNames.Mix,longNames.Flight})
            Require(Path.Combine(longNames.Folder,name).Length<260&&name.Contains("R25_"),"long transition path");
    }
    static void TestEditExport(){
        string root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"reco-edit-"+Guid.NewGuid().ToString("N"))).FullName;
        var names=TransitionOutput(root,"preview","mp4",true);
        string dir=Directory.CreateDirectory(names.Folder).FullName;
        var encoder=Host.RecordingFfmpeg();
        var edits=EditFixture();
        var files=new string[2];
        try{
            for(int i=0;i<2;i++){
                var edit=edits[i];var t=edit.Take;string k=i==0?"A":"B";
                files[i]=Path.Combine(dir,k+".mp4");
                Host.RoundCapture.RunTool(encoder,dir,"-v error -f lavfi -i testsrc2=size=320x180:rate=60 -f lavfi -i sine=frequency="+
                    (i==0?400:800)+":sample_rate=48000 -t "+(i==0?"10.05":"9.016667")+" -c:v libx264 -preset ultrafast -c:a aac "+k+".mp4");
                File.WriteAllText(Path.Combine(dir,k+".cam"),"cam\n2\nchannels\ndata\n"+(i==0?"607.001":"1600.46985")+" 0 0 0 0 0 0 90");
                File.WriteAllText(Path.Combine(dir,k+"-verification.json"),parser.Serialize(new {start=i==0?613.517:1600.40625}));
                edit.Publish(encoder,names,files[i]);
            }
            string guide=Host.TransitionEdit.WriteGuide(dir,edits[0],edits[1]);
            var info=parser.Deserialize<Row>(File.ReadAllText(Path.Combine(dir,"edit.json")));
            Require(guide.Contains(names.FlyOut)&&guide.Contains(names.FlyIn)&&
                Equals(((Row)info["A"])["file"],names.FlyOut)&&Equals(((Row)info["B"])["file"],names.FlyIn),"guide uses published names");
            Host.TransitionExport.Join(encoder,names,files,edits[0].Take,edits[1].Take,false,edits);
            Require(edits[0].Count==600&&edits[1].Count==537,"published handle lengths");
            // Reuse the 60 fps sources at two different delivery rates.
            var mutedNames=TransitionOutput(root,"muted","mkv",true);
            string muted=Directory.CreateDirectory(mutedNames.Folder).FullName;
            var fast=EditFixture();
            for(int i=0;i<2;i++){
                var t=fast[i].Take;
                t.Fps=240;t.Recording.Speed=4;t.Recording.Audio=false;t.Recording.Format="mkv";
                string file=Path.Combine(muted,i==0?"A.mkv":"B.mkv");
                Host.RoundCapture.RunTool(encoder,muted,"-v error -i "+Host.DirectCapture.Arg(files[i])+
                    " -an -c:v copy "+Host.DirectCapture.Arg(file));
                fast[i].Publish(encoder,mutedNames,file);
            }
            Host.TransitionExport.Join(encoder,mutedNames,files,fast[0].Take,fast[1].Take,false,fast);
            var slow=TransitionOutput(root,"slow","mov",false);
            Directory.CreateDirectory(slow.Folder);
            foreach(var edit in edits){
                var t=edit.Take;
                t.Fps=30;t.Recording.Speed=.5;t.Recording.Format="mov";
                t.Recording.Codec="prores";t.Recording.Options="-profile:v 2 -pix_fmt yuv422p10le";
            }
            Host.TransitionExport.Join(encoder,slow,files,edits[0].Take,edits[1].Take,true);
            Console.WriteLine("240 fps muted MKV and slow-motion ProRes MOV passed");
            Console.WriteLine("Separate tracks, CAM synchronization and review mix passed");
        }finally{Directory.Delete(root,true);}
    }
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
    static void TestSteamConfigProtection(){
        var root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"reco-steam-"+Guid.NewGuid().ToString("N"))).FullName;
        try{
            var files=new[]{"cs2_video.txt","cs2_video.txt.bak","cs2_machine_convars.vcfg",
                "cs2_user_keys_0_slot0.vcfg","cs2_user_convars_0_slot0.vcfg_lastclouded"}.Select(n=>Path.Combine(root,n)).ToArray();
            foreach(var file in files)File.WriteAllText(file,"original");
            try{
                using(new Host.SteamConfigProtection(root)){
                    foreach(var file in files){
                        try{File.WriteAllText(file,"capture");throw new Exception("Steam config was writable");}
                        catch(IOException){}
                        try{File.Delete(file);throw new Exception("Steam config was deletable");}
                        catch(IOException){}
                        Require(File.ReadAllText(file)=="original","read-only Steam settings");
                    }
                    File.WriteAllText(Path.Combine(root,"unrelated.cfg"),"ok");
                    throw new OperationCanceledException();
                }
            }catch(OperationCanceledException){}
            foreach(var file in files)File.WriteAllText(file,"normal game");
            using(File.Open(files.Last(),FileMode.Open,FileAccess.Write,FileShare.Read)){
                try{using(new Host.SteamConfigProtection(root))throw new Exception("accepted busy config");}
                catch(IOException){}
                File.WriteAllText(files.First(),"no stale lock");
            }
        }finally{Directory.Delete(root,true);}
        Console.WriteLine("Steam config protection, cancellation and busy file tests passed");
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
        const string defaults="-worldwide -insecure -afxDisableSteamStorage -novid -width 1280 -height 720 -sw ";
        Require(capture.GameArguments("capture.dem")==defaults+"+playdemo \"capture.dem\"","default game arguments");
        var old=Host.CaptureStartup.ForRequest(new Row{{"useCsdmLaunch",true},{"launchArgs",""}});
        Require(old.Region=="-worldwide"&&old.Arguments=="","old client defaults");
        var steam=new Host.Profile{steam=true,exe=@"D:\Steam Library\cs2.exe",hlaeExe=@"D:\Tools\HLAE.exe"};
        var direct=new Host.DirectCapture(cfg,steam,"ffmpeg.exe",@"D:\Reco Capture",demo,"windowed",startup:Host.CaptureStartup.ForRequest(null));
        steam.hlae="2.185.4";
        Require(direct.LaunchCfgDirectory(@"D:\csgo")==@"D:\csgo\cfg","legacy HLAE CFG lookup");
        steam.hlae="2.194.0";
        Require(direct.LaunchCfgDirectory(@"D:\csgo")==@"D:\Reco Capture\recording\game-config\cfg","isolated launch CFG");
        var loader=direct.LoaderInfo(@"D:\Reco Capture\capture.dem");
        Require(loader.Arguments.Contains(" -addEnv \"USRLOCALCSGO=D:\\Reco Capture\\recording\\game-config\" ")&&
            !loader.EnvironmentVariables.ContainsKey("USRLOCALCSGO")&&loader.EnvironmentVariables["CSDM_WS_PORT"]=="65535"&&
            loader.Arguments.EndsWith(" -cmdLine "+Host.DirectCapture.Arg(defaults+"+playdemo \"D:\\Reco Capture\\capture.dem\"")),
            "isolated config and cloud flag passed to CS2 through HLAE");
        var startup=new Host.CaptureStartup("-console -perfectworld -fullscreen -w 1920 -insecure -afxDisableSteamStorage +exec \"my setup.cfg\"",
            "+worldwide -WORLDWIDE -secure -insecure +playdemo other.dem",RecordingSettings.DecodeLaunchCfg("dGVzdA=="));
        var custom=new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed",startup:startup);
        Require(custom.GameArguments("capture.dem")==defaults+
            "-console +exec \"my setup.cfg\" +exec "+startup.CfgFile+" +playdemo \"capture.dem\""&&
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
        var presentation=Layout();
        presentation["musicVolumes"]=new Row{{"snd_roundend_volume_casual",.09m},{"volume",.16m}};
        cfg["studioPresentation"]=presentation;
        var withCfg=new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed",startup:startup);
        string args=withCfg.GameArguments("capture.dem");
        Require(args.Contains("+exec "+startup.CfgFile+" +spec_show_xray 0 +sv_grenade_trajectory_time_spectator 0")&&
            args.Contains("+sv_grenade_trajectory_prac_pipreview 0 +playdemo"),"suppress CFG overlays before demo loading");
        string customHud=parser.Serialize(new Host.DirectCapture(cfg,new Host.Profile(),"ffmpeg.exe",@"D:\Test",demo,"windowed").Schedule());
        Require(customHud.Contains("\"tick\":200,\"cmd\":\"snd_roundend_volume_casual 0.09\"")&&
            customHud.Contains("\"tick\":200,\"cmd\":\"volume 0.16\"")&&
            customHud.Contains("\"tick\":200,\"cmd\":\"sv_grenade_trajectory_time_spectator 0\""),"apply music and observer settings on capture start");
        Require(customHud.Contains("exec reco-radio-")&&customHud.Contains("mirv_endofmatch 0")&&
            customHud.Contains("Scoreboard opacity=0")&&customHud.Contains("HudWinPanel opacity=0")&&
            customHud.Contains("HudChat opacity=1")&&customHud.Contains("HudWeaponSelection opacity=1")&&
            customHud.Contains("cl_radar_square_when_spectating 1")&&customHud.Contains("cl_teamcounter_playercount_instead_of_avatars 1")&&
            !customHud.Contains("HudSpecplayer__Avatar"),"custom native presentation schedule");
        cfg.Remove("studioPresentation");
        cfg["studioNativeInfo"]=false;
        var nativeSequence=(Row)((IList)cfg["sequences"])[0];
        nativeSequence["deathNoticesDuration"]=3000;
        var filter=new Row{{"steamId",id},{"showKill",true},{"highlightKill",true}};
        nativeSequence["playersOptions"]=new[]{filter};
        script=parser.Serialize(native.Schedule());
        Require(script.Contains("panelCssClass=HudSpecplayerParentContainer visibility=collapse")&&
            script.Contains("panelCssClass=HudSpecplayer__Avatar opacity=0")&&
            script.Contains("panelCssClass=hud-HA__stroke visibility=visible")&&
            script.Contains("cl_spec_show_bindings 0")&&!script.Contains("HudHealthAmmoCenter"),"POV status without observer banner");
        Require(script.Contains("mirv_deathmsg lifetime 3000")&&script.Contains("mirv_deathmsg lifetimeMod 1")&&
            script.Contains("mirv_deathmsg filter add block=1")&&
            script.Contains("attackerMatch=x"+id+" attackerIsLocal=1 block=0"),"native filtered feed");
        filter["highlightKill"]=false;
        Require(parser.Serialize(native.Schedule()).Contains("attackerMatch=x"+id+" attackerIsLocal=0 block=0"),"allow unhighlighted kills");
        nativeSequence["playersOptions"]=new Row[0];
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
        if(args.Length==1&&args[0]=="--test-edit-export"){
            try{TestEditExport();return 0;}catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
        }
        if(args.Length==2&&args[0]=="--test-presets"){
            try{TestPresets(args[1]);return 0;}catch(Exception ex){Console.Error.WriteLine(ex);return 1;}
        }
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
            TestTransitions();
            TestTransitionNames();
            TestPresentationAndHistory();
            TestSteamConfigProtection();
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
