using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

class TestUpdate {
    static void Assert(bool ok, string what) {
        if (!ok) throw new Exception(what);
        Console.WriteLine("PASS " + what);
    }
    static void Reject(Action operation, string name) {
        try { operation(); } catch (InvalidDataException) { Assert(true, name); return; }
        throw new Exception("Accepted invalid " + name);
    }
    static void Main() {
        string root = Path.Combine(Path.GetTempPath(), "csdemo-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        try {
            var prefs = new System.Collections.Generic.Dictionary<string,object>{
                {"framerate",120},{"tickrate",128},{"resolution","2560x1440"},
                {"beforeSeconds",2.5m},{"afterSeconds",3},{"gapSeconds",4.5m},
                {"recordAudio",true},{"playerVoicesEnabled",false},{"showXRay",true},
                {"showAssists",true},{"showOnlyDeathNotices",true},{"concatenateSequences",false}
            };
            RecordingSettings.Handle(root,prefs);
            var file = Path.Combine(root,"recording.json");
            var first = File.ReadAllText(file);
            var serializer = new JavaScriptSerializer();
            Assert(serializer.Serialize(RecordingSettings.Handle(root,null)).Contains("\"beforeSeconds\":2.5"), "reload decimal settings");
            Assert((bool)prefs["roundKillFeed"]&&(bool)prefs["showPlayerInfo"]&&!(bool)prefs["showPlayerSteamId"],"migrate HUD settings");
            Assert((bool)prefs["autoVersion"]&&(string)prefs["speed"]=="1","auto match and speed migration");
            Assert(!(bool)prefs["useCsdmLaunch"]&&(string)prefs["launchArgs"]=="-worldwide -insecure","recording launch defaults");
            prefs["useCsdmLaunch"]=true;
            prefs["launchArgs"]="";
            RecordingSettings.Handle(root,prefs);
            Assert(!(bool)prefs["useCsdmLaunch"]&&(string)prefs["launchArgs"]=="-worldwide -insecure","migrate old launch defaults");
            prefs["useCsdmLaunch"]=true;
            prefs["launchArgs"]="-console";
            Assert((string)prefs["povMode"]=="auto"&&(string)prefs["povHud"]=="center"&&(bool)prefs["povStopAtDeath"],"POV migration preserves center HUD");
            prefs["speed"]="0.25";
            prefs["autoVersion"]=false;
            prefs["playerInfoPosition"]="bottom-right";
            prefs["showPlayerSteamId"]=true;
            prefs["tickrate"] = 64;
            RecordingSettings.Handle(root,prefs);
            Assert(File.ReadAllText(file+".bak")==first, "back up prior settings");
            Assert((bool)prefs["useCsdmLaunch"]&&(string)prefs["launchArgs"]=="-console","preserve explicit launch options");
            Assert(File.ReadAllText(file).Contains("\"speed\": \"0.25\"")&&File.ReadAllText(file).Contains("\"autoVersion\": false"),"speed and match preferences");
            Assert((int)prefs["feedDuration"]==3000&&(bool)prefs["concatenateSequences"],"native feed and merged output defaults");
            prefs["feedKeepAlpha"]=true;
            prefs["feedComposite"]=false;
            Assert((bool)prefs["hudFeed"]&&(string)prefs["hudCenter"]=="pov"&&(bool)prefs["radioGrenade"],"presentation defaults");
            var gains=new System.Collections.Generic.Dictionary<string,object>{{"snd_roundend_volume_casual",0.0625m}};
            prefs["musicVolumes"]=gains;
            prefs["grenadeTrail"]=2.5m;
            prefs["radioGrenade"]=false;
            prefs["hudCenter"]="demo";
            prefs["feedDuration"]=12;
            prefs["feedRedBorder"]=false;
            prefs["concatenateSequences"]=false;
            RecordingSettings.Handle(root,prefs);
            var saved=File.ReadAllText(file);
            Assert(saved.Contains("\"radioGrenade\": false")&&saved.Contains("\"hudCenter\": \"demo\""),"save radio and HUD");
            var restored=serializer.Serialize(RecordingSettings.Handle(root,null));
            Assert(restored.Contains("\"snd_roundend_volume_casual\":0.0625")&&restored.Contains("\"grenadeTrail\":2.5"),"music gain and spectator trail duration");
            gains["snd_mvp_volume;quit"]=0;
            Reject(()=>RecordingSettings.Handle(root,prefs),"unknown music key");
            gains.Remove("snd_mvp_volume;quit");
            gains["snd_mvp_volume"]=1.2m;
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid music gain");
            gains.Remove("snd_mvp_volume");
            prefs["grenadeTrail"]=9;
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid trail duration");
            prefs["grenadeTrail"]=0;
            prefs["hudRadar"]="wrong";
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid radar mode");
            prefs["hudRadar"]="round";
            Assert(!saved.Contains("feedKeepAlpha")&&!saved.Contains("feedComposite")&&
                saved.Contains("\"feedDuration\": 12")&&saved.Contains("\"feedRedBorder\": false")&&
                saved.Contains("\"concatenateSequences\": false"),"persist native settings without legacy overlay flags");
            foreach(var duration in new[]{0m,1.5m,3601m}){
                prefs["feedDuration"]=duration;
                Reject(()=>RecordingSettings.Handle(root,prefs),"invalid kill feed lifetime "+duration);
            }
            prefs["feedDuration"]=3000;
            prefs["speed"]="0";
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid speed");
            prefs["speed"]="1";
            Assert(File.ReadAllText(file).Contains("bottom-right")&&File.ReadAllText(file).Contains("\"showPlayerSteamId\": true"),"player label options");
            prefs["playerInfoPosition"]="invalid";
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid label position");
            prefs["playerInfoPosition"]="top-left";
            prefs["framerate"] = 0;
            Reject(()=>RecordingSettings.Handle(root,prefs), "invalid FPS");
            Assert(File.ReadAllText(file).Contains("\"framerate\": 120"), "preserve settings after rejection");
            prefs["framerate"] = 120;
            prefs["favoriteSteamIds"]=new []{"76561198073049527","76561197964020430"};
            RecordingSettings.Handle(root,prefs);
            Assert(serializer.Serialize(RecordingSettings.Handle(root,null)).Contains("[\"76561198073049527\",\"76561197964020430\"]"),"SteamID64 list round-trip");
            prefs["favoritePlayers"]=serializer.DeserializeObject("{\"76561198073049527\":{\"name\":\"常用队友\",\"uses\":3}}");
            RecordingSettings.Handle(root,prefs);
            Assert(serializer.Serialize(RecordingSettings.Handle(root,null)).Contains("\"uses\":3"),"favorite player nickname and use count round-trip");
            prefs["favoriteSteamIds"]=new []{"123"};
            Reject(()=>RecordingSettings.Handle(root,prefs),"invalid SteamID64");
            var updater = new HlaeUpdater(root, delegate {});
            var settings = Path.Combine(root, "settings.json");
            Assert(!updater.Pinned(), "default installation");
            File.WriteAllText(settings, @"{""playback"":{""cs2PluginVersion"":""14088""},""video"":{""hlae"":{}}}");
            Assert(updater.Pinned(), "legacy plugin is protected");
            File.WriteAllText(settings, @"{""playback"":{""customCs2LocationEnabled"":true},""video"":{""hlae"":{}}}");
            Assert(updater.Pinned(), "custom CS2 is protected");
            File.WriteAllText(settings, @"{""playback"":{},""video"":{""hlae"":{""customLocationEnabled"":true,""customExecutableLocation"":""D:\\legacy\\hlae.exe""}}}");
            Assert(updater.Pinned(), "custom HLAE is protected");
            string tag = "v2.200.0", digest = "sha256:" + new string('a',64);
            string asset = "/advancedfx/advancedfx/releases/download/" + tag + "/hlae_2_200_0.zip";
            var json = new JavaScriptSerializer().Serialize(new {tag_name=tag, assets=new [] {
                new {browser_download_url="https://github.com"+asset, digest=digest}}});
            Assert(HlaeRelease.FromApi(json).Version > new Version(2,99,0), "official API and numeric comparison");
            Assert(HlaeRelease.FromAssets(tag, "href=\"" + asset + "\">" + digest + "</li>").Sha256 == digest.Substring(7), "release page digest");
            Reject(()=>HlaeRelease.FromAssets(tag, "href=\"" + asset + "\"></li><li>" + digest + "</li>"), "cross-asset digest");
            string stage = Path.Combine(root, "stage"), archive = Path.Combine(root, "test.zip");
            using(var zip = ZipFile.Open(archive, ZipArchiveMode.Create)) {zip.CreateEntry("../outside");}
            Reject(()=>HlaeUpdater.Unpack(archive,stage,new HlaeRelease(tag,digest)), "corrupt download");
            using(var sha = SHA256.Create()) digest = "sha256:" + BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(archive))).Replace("-","");
            Reject(()=>HlaeUpdater.Unpack(archive,stage,new HlaeRelease(tag,digest)), "unsafe archive");
            string target = Path.Combine(root,"hlae");
            Directory.CreateDirectory(target);
            File.WriteAllText(Path.Combine(target,"old"),"preserve");
            try { updater.Activate(stage, target, new Version(2,99,0)); throw new Exception("missing stage"); }
            catch (IOException) {}
            Assert(File.Exists(Path.Combine(target,"old")), "restore previous folder after failed activation");
            File.WriteAllText(Path.Combine(target, "hlaeconfig.xml"), "settings");
            Directory.CreateDirectory(stage);
            File.WriteAllText(Path.Combine(stage,"new"),"current");
            string backup = updater.Activate(stage, target, new Version(2,99,0));
            Assert(File.Exists(Path.Combine(backup,"old")) && File.Exists(Path.Combine(target,"new")) &&
                File.ReadAllText(Path.Combine(target,"hlaeconfig.xml"))=="settings", "version backup and config preservation");
        } finally {Directory.Delete(root,true);}
    }
}
