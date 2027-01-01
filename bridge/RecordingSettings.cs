using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

static class RecordingSettings {
    const int MaxLaunchCfgBytes=65536;
    internal const string DefaultLaunchArgs="-worldwide -insecure";
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static readonly string[] Fields = {
        "framerate", "tickrate", "resolution", "beforeSeconds", "afterSeconds",
        "recordAudio", "playerVoicesEnabled", "showXRay", "showAssists", "showOnlyDeathNotices", "concatenateSequences", "roundKillFeed",
        "showPlayerInfo", "showPlayerSteamId", "autoVersion", "playerInfoPosition", "speed",
        "feedRedBorder", "feedDuration", "stripPlatformTags", "captureCrf", "finalCrf", "capturePreset", "chroma",
        "crosshairMode", "crosshairSize", "crosshairThickness", "crosshairGap", "crosshairColor",
        "crosshairAlpha", "crosshairDot", "crosshairOutline", "crosshairCfg",
        "gameDisplay", "videoFormat", "encodingPreset", "previewFolder", "recordingFolder",
        "musicVolumes","grenadeTrail",
        "hudRadar","hudScore","hudCenter","hudChat","hudFeed","hudWeapons","hudScoreboard","hudEnd","hudMvp","radioGrenade","radioBomb","radioWin",
        "povMode","povHud","povStopAtDeath","useCsdmLaunch","launchArgs","launchCfg","launchCfgName"
    };
    static readonly Dictionary<string,object> CaptureDefaults=new Dictionary<string,object>{
        {"feedRedBorder",true},{"feedDuration",3000},{"stripPlatformTags",true},{"captureCrf",4},{"finalCrf",8},
        {"capturePreset","superfast"},{"chroma","420"},{"crosshairMode","purple"},{"crosshairSize",3.5m},
        {"crosshairThickness",1},{"crosshairGap",-0.5m},{"crosshairColor","#00ff00"},{"crosshairAlpha",255},
        {"crosshairDot",false},{"crosshairOutline",false},{"crosshairCfg",""},
        {"gameDisplay","windowed"},{"videoFormat","auto"},{"encodingPreset","c1"},
        {"previewFolder",""},{"recordingFolder",""},
        {"hudRadar","off"},{"hudScore","off"},{"hudCenter","pov"},
        {"hudChat",false},{"hudFeed",true},{"hudWeapons",false},
        {"hudScoreboard",false},{"hudEnd",false},{"hudMvp",false},
        {"radioGrenade",true},{"radioBomb",true},{"radioWin",true},
        {"povMode","auto"},{"povHud","center"},{"povStopAtDeath",true},
        {"useCsdmLaunch",false},{"launchArgs",DefaultLaunchArgs},{"launchCfg",""},{"launchCfgName",""}
    };
    static readonly string[] Resolutions = {
        "1280x720", "1920x1080", "2560x1440", "3840x2160", "1280x960", "1440x1080"
    };

    static decimal Number(Dictionary<string,object> data, string key, int min, int max, bool whole) {
        var x = data[key];
        if (!(x is decimal || x is int || x is double || x is long)) throw new InvalidDataException(key);
        decimal n = Convert.ToDecimal(x);
        if (n<min || n>max || n!=Decimal.Round(n,whole?0:1)) throw new InvalidDataException(key);
        return n;
    }

    static void Validate(Dictionary<string,object> data) {
        if (data==null) throw new InvalidDataException("录制配置格式有误");
        data.Remove("gapSeconds");
        // 0.3 settings do not contain a player list.
        if(!data.ContainsKey("favoriteSteamIds")) data.Add("favoriteSteamIds",new string[0]);
        if(!data.ContainsKey("favoritePlayers")) data.Add("favoritePlayers",new Dictionary<string,object>());
        if(!data.ContainsKey("roundKillFeed")) data.Add("roundKillFeed",true);
        if(!data.ContainsKey("autoVersion")) data.Add("autoVersion",true);
        if(!data.ContainsKey("musicVolumes"))data.Add("musicVolumes",new Dictionary<string,object>());
        if(!data.ContainsKey("grenadeTrail"))data.Add("grenadeTrail",0);
        if(!data.ContainsKey("speed")) data.Add("speed","1");
        if(Array.IndexOf(new[]{"0.25","0.5","1","2","4"},data["speed"] as string)<0)
            throw new InvalidDataException("成片倍速无效");
        if(!data.ContainsKey("showPlayerInfo")) data.Add("showPlayerInfo",true);
        if(!data.ContainsKey("showPlayerSteamId")) data.Add("showPlayerSteamId",false);
        if(!data.ContainsKey("playerInfoPosition")) data.Add("playerInfoPosition","bottom-left");
        if(Array.IndexOf(new[]{"bottom-left","bottom-right","top-left"},data["playerInfoPosition"] as string)<0)
            throw new InvalidDataException("玩家信息位置无效");
        // Older workbenches saved false unconditionally, without a merge switch.
        if(!data.ContainsKey("feedDuration"))data["concatenateSequences"]=true;
        data.Remove("feedOutput");
        data.Remove("feedComposite");
        data.Remove("feedKeepAlpha");
        if(data.ContainsKey("capturePreset")&&!data.ContainsKey("encodingPreset"))
            data.Add("encodingPreset",MatchesDefaults(data,"capturePreset","captureCrf","chroma")?"c1":"custom");
        object oldCrosshair;
        if(!data.ContainsKey("crosshairCfg")&&data.TryGetValue("crosshairMode",out oldCrosshair)&&Equals(oldCrosshair,"custom")&&
            MatchesDefaults(data,"crosshairSize","crosshairThickness","crosshairGap","crosshairColor",
                "crosshairAlpha","crosshairDot","crosshairOutline"))
            data["crosshairMode"]="purple";
        if(!data.ContainsKey("hudCenter")&&Equals(data.ContainsKey("povHud")?data["povHud"]:null,"hidden"))
            data["hudCenter"]="off";
        foreach(var option in CaptureDefaults)
            if(!data.ContainsKey(option.Key))data.Add(option.Key,option.Value);
        var ids=data["favoriteSteamIds"] as System.Collections.IList;
        if(ids==null || ids.Count>128) throw new InvalidDataException("常用玩家列表无效");
        foreach(var id in ids) {
            if(!(id is string) || !System.Text.RegularExpressions.Regex.IsMatch((string)id,@"\A[1-9][0-9]{16}\z"))
                throw new InvalidDataException("SteamID64 必须是 17 位数字字符串");
        }
        var players=data["favoritePlayers"] as Dictionary<string,object>;
        if(players==null||players.Count>ids.Count)throw new InvalidDataException("常用玩家信息无效");
        foreach(var player in players){
            var profile=player.Value as Dictionary<string,object>;
            object name,uses;
            if(!ids.Contains(player.Key)||profile==null||profile.Count!=2||
                !profile.TryGetValue("name",out name)||!(name is string)||((string)name).Length>128||
                !profile.TryGetValue("uses",out uses)||!(uses is int)||(int)uses<0)
                throw new InvalidDataException("常用玩家信息无效");
        }
        foreach (var key in Fields)
            if (!data.ContainsKey(key)) throw new InvalidDataException("缺少录制配置项 " + key);
        Number(data,"framerate",1,1000,true);
        Number(data,"tickrate",0,512,true);
        if (Number(data,"beforeSeconds",0,3600,false)+Number(data,"afterSeconds",0,3600,false)<=0)
            throw new InvalidDataException("击杀前后时长不能同时为零");
        if (Array.IndexOf(Resolutions, data["resolution"] as string)<0) throw new InvalidDataException("分辨率无效");
        for (int i=5;i<Array.IndexOf(Fields,"playerInfoPosition");i++)
            if (!(data[Fields[i]] is bool)) throw new InvalidDataException(Fields[i]);
        foreach(var option in CaptureDefaults)
            if(option.Value is bool&&!(data[option.Key] is bool))throw new InvalidDataException(option.Key);
        Number(data,"captureCrf",0,51,true);
        Number(data,"feedDuration",1,3600,true);
        if(Array.IndexOf(new[]{"auto","fixed","mod","spectator"},data["povMode"] as string)<0||
            Array.IndexOf(new[]{"center","hidden","full"},data["povHud"] as string)<0)
            throw new InvalidDataException("POV 录制视角无效");
        ValidatePresentation(data);
        Number(data,"finalCrf",0,51,true);
        Number(data,"crosshairSize",0,20,false);
        Number(data,"crosshairThickness",0,10,false);
        Number(data,"crosshairGap",-20,20,false);
        Number(data,"crosshairAlpha",0,255,true);
        if(!System.Text.RegularExpressions.Regex.IsMatch(data["crosshairColor"] as string??"", @"\A#[0-9a-fA-F]{6}\z")||
            Array.IndexOf(new[]{"purple","cfg","custom","game","hidden"},data["crosshairMode"] as string)<0||
            Array.IndexOf(new[]{"ultrafast","superfast","veryfast","fast","medium"},data["capturePreset"] as string)<0||
            Array.IndexOf(new[]{"420","444"},data["chroma"] as string)<0)
            throw new InvalidDataException("准星或编码配置无效");
        var cfg=data["crosshairCfg"] as string;
        var encoding=data["encodingPreset"] as string;
        if(cfg==null||cfg.Length>4096||encoding==null||
            !System.Text.RegularExpressions.Regex.IsMatch(encoding,@"\A(?:custom|p0a?|phq|p[1-3]s?|(?:c|he|n)(?:[02]p?|1[ps]?)|nav1s?|[ai](?:[02]|1s?))\z")||
            Array.IndexOf(new[]{"windowed","borderless","fullscreen"},data["gameDisplay"] as string)<0||
            Array.IndexOf(new[]{"auto","mp4","mkv","mov"},data["videoFormat"] as string)<0)
            throw new InvalidDataException("录制格式、预设或准星 CFG 无效");
        data["previewFolder"]=OutputFolder(data["previewFolder"]);
        data["recordingFolder"]=OutputFolder(data["recordingFolder"]);
        string args=LaunchArguments(data["launchArgs"]);
        if(String.IsNullOrWhiteSpace(args)){
            // Older installations saved the default as inherit=true with empty arguments.
            data["useCsdmLaunch"]=false;
            data["launchArgs"]=DefaultLaunchArgs;
        }
        var launchCfg=DecodeLaunchCfg(data["launchCfg"]);
        var launchName=data["launchCfgName"] as string;
        if(launchName==null||launchName.Length>255||launchName.IndexOfAny(new[]{'\0','\r','\n'})>=0||
            (launchCfg.Length!=0&&!launchName.EndsWith(".cfg",StringComparison.OrdinalIgnoreCase)))
            throw new InvalidDataException("录制 CFG 文件名无效");
    }
    internal static void ValidatePresentation(Dictionary<string,object> data){
        if(data.ContainsKey("grenadeTrail"))Number(data,"grenadeTrail",0,8,false);
        if(data.ContainsKey("musicVolumes")){
            var gains=data["musicVolumes"] as Dictionary<string,object>;
            if(gains==null||gains.Count>43)throw new InvalidDataException("音乐设置无效");
            foreach(var entry in gains){
                if(!System.Text.RegularExpressions.Regex.IsMatch(entry.Key,
                    @"\A(?:volume|snd_musicvolume|snd_mute_mvp_music_live_players|snd_(?:menumusic|roundstart|roundaction|roundend|mvp|mapobjective|tensecondwarning|deathcamera)_volume(?:_casual|_armsrace|_deathmatch|_rush)?)\z")||
                    !(entry.Value is decimal||entry.Value is double||entry.Value is int||entry.Value is long))
                    throw new InvalidDataException("音乐参数无效");
                decimal gain=Convert.ToDecimal(entry.Value);
                if(gain<0||gain>1||(entry.Key=="snd_mute_mvp_music_live_players"&&gain!=0&&gain!=1))
                    throw new InvalidDataException("音乐音量超出范围");
            }
        }
        foreach(var key in new[]{"hudChat","hudFeed","hudWeapons","hudScoreboard","hudEnd","hudMvp","radioGrenade","radioBomb","radioWin"})
            if(!data.ContainsKey(key)||!(data[key] is bool))throw new InvalidDataException("HUD 或无线电选项无效");
        if(Array.IndexOf(new[]{"off","round","square"},data["hudRadar"] as string)<0||
           Array.IndexOf(new[]{"off","numbers","avatars"},data["hudScore"] as string)<0||
           Array.IndexOf(new[]{"off","pov","demo"},data["hudCenter"] as string)<0)
            throw new InvalidDataException("HUD 模式无效");
    }
    internal static string LaunchArguments(object value) {
        string args=value as string;
        if(args==null||args.Length>4096||args.IndexOfAny(new[]{'\0','\r','\n'})>=0)
            throw new InvalidDataException("启动指令须为一行，最多 4096 字符");
        return args;
    }
    internal static byte[] DecodeLaunchCfg(object value) {
        var encoded=value as string;
        if(encoded==null||encoded.Length>((MaxLaunchCfgBytes+2)/3)*4)
            throw new InvalidDataException("录制 CFG 必须小于或等于 64 KB");
        try {
            var bytes=Convert.FromBase64String(encoded);
            if(bytes.Length<=MaxLaunchCfgBytes)return bytes;
        }catch(FormatException){}
        throw new InvalidDataException("录制 CFG 无效或超过 64 KB");
    }
    internal static string OutputFolder(object value) {
        var folder=value as string;
        if(folder=="")return folder;
        if(String.IsNullOrWhiteSpace(folder)||!System.Text.RegularExpressions.Regex.IsMatch(folder,@"\A(?:[a-zA-Z]:\\|\\\\[^\\])")||
            folder.StartsWith(@"\\?\",StringComparison.Ordinal)||folder.StartsWith(@"\\.\",StringComparison.Ordinal))
            throw new InvalidDataException("录制目录必须是完整的磁盘路径");
        return Path.GetFullPath(folder);
    }
    static bool MatchesDefaults(Dictionary<string,object> data,params string[] keys){
        foreach(var key in keys){
            object value;
            if(!data.TryGetValue(key,out value)||Json.Serialize(value)!=Json.Serialize(CaptureDefaults[key]))return false;
        }
        return true;
    }

    // The browser can never supply the file path or arbitrary file contents.
    public static object Handle(string folder,Dictionary<string,object> settings) {
        var path=Path.Combine(folder,"recording.json");
        using(var gate=new Mutex(false,@"Local\CSDemoStudioSettings")){
            try { if(!gate.WaitOne(5000)) throw new IOException("配置文件繁忙"); }
            catch(AbandonedMutexException){}
            try {
                if(settings==null){
                    if(File.Exists(path)){
                        settings=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(path));
                        Validate(settings);
                    }
                } else {
                    Validate(settings);
                    Directory.CreateDirectory(folder);
                    var tmp=Path.Combine(folder,Guid.NewGuid().ToString("N")+".tmp");
                    var lines=new List<string>();
                    foreach(var key in Fields)
                        lines.Add("  "+Json.Serialize(key)+": "+Json.Serialize(settings[key]));
                    lines.Add("  \"favoriteSteamIds\": "+Json.Serialize(settings["favoriteSteamIds"]));
                    lines.Add("  \"favoritePlayers\": "+Json.Serialize(settings["favoritePlayers"]));
                    try {
                        File.WriteAllText(tmp,"{\r\n"+String.Join(",\r\n",lines)+"\r\n}\r\n",new UTF8Encoding(false));
                        if(File.Exists(path)) File.Replace(tmp,path,path+".bak");
                        else File.Move(tmp,path);
                    } finally { if(File.Exists(tmp)) File.Delete(tmp); }
                }
                return new {state="ok",path=path,settings=settings,favoritePlayersSupported=true};
            } finally {gate.ReleaseMutex();}
        }
    }
}
