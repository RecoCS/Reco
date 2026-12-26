using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

static class RecordingSettings {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static readonly string[] Fields = {
        "framerate", "tickrate", "resolution", "beforeSeconds", "afterSeconds", "gapSeconds",
        "recordAudio", "playerVoicesEnabled", "showXRay", "showAssists", "showOnlyDeathNotices", "concatenateSequences", "roundKillFeed",
        "showPlayerInfo", "showPlayerSteamId", "autoVersion", "playerInfoPosition", "speed"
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
        // 0.3 settings do not contain a player list.
        if(!data.ContainsKey("favoriteSteamIds")) data.Add("favoriteSteamIds",new string[0]);
        if(!data.ContainsKey("roundKillFeed")) data.Add("roundKillFeed",true);
        if(!data.ContainsKey("autoVersion")) data.Add("autoVersion",true);
        if(!data.ContainsKey("speed")) data.Add("speed","1");
        if(Array.IndexOf(new[]{"0.25","0.5","1","2","4"},data["speed"] as string)<0)
            throw new InvalidDataException("成片倍速无效");
        if(!data.ContainsKey("showPlayerInfo")) data.Add("showPlayerInfo",true);
        if(!data.ContainsKey("showPlayerSteamId")) data.Add("showPlayerSteamId",false);
        if(!data.ContainsKey("playerInfoPosition")) data.Add("playerInfoPosition","bottom-left");
        if(Array.IndexOf(new[]{"bottom-left","bottom-right","top-left"},data["playerInfoPosition"] as string)<0)
            throw new InvalidDataException("玩家信息位置无效");
        if(data.Count!=Fields.Length+1) throw new InvalidDataException("录制配置格式有误");
        var ids=data["favoriteSteamIds"] as System.Collections.IList;
        if(ids==null || ids.Count>128) throw new InvalidDataException("常用玩家列表无效");
        foreach(var id in ids) {
            if(!(id is string) || !System.Text.RegularExpressions.Regex.IsMatch((string)id,@"\A[1-9][0-9]{16}\z"))
                throw new InvalidDataException("SteamID64 必须是 17 位数字字符串");
        }
        foreach (var key in Fields)
            if (!data.ContainsKey(key)) throw new InvalidDataException("缺少录制配置项 " + key);
        Number(data,"framerate",1,1000,true);
        Number(data,"tickrate",0,512,true);
        Number(data,"gapSeconds",0,3600,false);
        if (Number(data,"beforeSeconds",0,3600,false)+Number(data,"afterSeconds",0,3600,false)<=0)
            throw new InvalidDataException("击杀前后时长不能同时为零");
        if (Array.IndexOf(Resolutions, data["resolution"] as string)<0) throw new InvalidDataException("分辨率无效");
        for (int i=6;i<Fields.Length-2;i++)
            if (!(data[Fields[i]] is bool)) throw new InvalidDataException(Fields[i]);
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
                    try {
                        File.WriteAllText(tmp,"{\r\n"+String.Join(",\r\n",lines)+"\r\n}\r\n",new UTF8Encoding(false));
                        if(File.Exists(path)) File.Replace(tmp,path,path+".bak");
                        else File.Move(tmp,path);
                    } finally { if(File.Exists(tmp)) File.Delete(tmp); }
                }
                return new {state="ok",path=path,settings=settings};
            } finally {gate.ReleaseMutex();}
        }
    }
}
