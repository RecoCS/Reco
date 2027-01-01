using System;
using System.IO;
using System.Text;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;
using Row = System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    sealed class Owner : IWin32Window { public IntPtr Handle {get;set;} }

    static bool DemoHeader(byte[] bytes) {
        return bytes.Length>=8 && Encoding.ASCII.GetString(bytes,0,8)=="PBDEMS2\0";
    }
    static string ValidDemo(string file) {
        if(!Path.IsPathRooted(file) || !file.EndsWith(".dem",StringComparison.OrdinalIgnoreCase)
           || !File.Exists(file)) throw new FileNotFoundException("未找到原始 Demo，请重新选择文件");
        using(var reader=new BinaryReader(File.OpenRead(file))){
            if(!DemoHeader(reader.ReadBytes(8)))throw new InvalidDataException("请选择已解压的 CS2 Demo 文件");
        }
        return Path.GetFullPath(file);
    }

    static DirectoryInfo CacheDir(){
        var path=Path.Combine(Studio,"Demos");
        if(Regex.IsMatch(path,@"[^\x20-\x7e]"))throw new IOException("本机缓存目录含非英文字符，请从纯英文路径选择 Demo");
        return Directory.CreateDirectory(path);
    }
    static string HashFile(string path){
        using(var input=File.OpenRead(path))
        using(var sha=SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
    }
    static string SafeDemoPath(string source,bool converted=false){
        // CS:DM checks the entire playback path for Basic Latin characters.
        if(!Regex.IsMatch(source,@"[^\x20-\x7e]") && source.EndsWith(".dem") && source.Length<170)
            return source;
        string digest=HashFile(source);
        string root=converted?Path.Combine(ConvertedRoot,"play"):CacheDir().FullName;
        string dir=Directory.CreateDirectory(Path.Combine(root,digest.Substring(0,16))).FullName;
        string name=Path.GetFileNameWithoutExtension(source);
        if(!Regex.IsMatch(name,@"\A[a-zA-Z0-9_.-]{1,80}\z"))name="match";
        string dest=Path.Combine(dir,converted?"match-S2DVR-current.dem":name+".dem");
        if(!File.Exists(dest)){
            string tmp=Path.Combine(dir,Guid.NewGuid().ToString("N")+".part");
            try {
                File.Copy(source,tmp);
                if(HashFile(tmp)!=digest)throw new IOException("Demo 在读取时发生变化，请重新导入");
                File.Move(tmp,dest);
            } finally {if(File.Exists(tmp))File.Delete(tmp);}
        } else if(HashFile(dest)!=digest)throw new IOException("本地 Demo 副本校验失败，请检查 "+dest);
        if(converted)File.WriteAllText(dest+".sha256",digest);
        return dest;
    }
    static string VideoFolder(string path){
        string videos=Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
        if(String.IsNullOrEmpty(videos))videos=Path.GetDirectoryName(path);
        return Path.Combine(videos,ProductName);
    }

    static Owner GetOwner(string[] args){
        var owner=new Owner();
        foreach(var arg in args){
            const string key="--parent-window=";
            long handle;
            if(arg.StartsWith(key) && Int64.TryParse(arg.Substring(key.Length),out handle))
                owner.Handle=new IntPtr(handle);
        }
        return owner;
    }
    static void PickDemo(string[] args,BinaryReader input,bool timeline){
        var owner=GetOwner(args);
        using(var dialog=new OpenFileDialog()){
            dialog.Title="选择 CS2 比赛录像";
            dialog.Filter="CS2 录像与官匹信息文件 (*.dem, *.dem.info)|*.dem;*.dem.info";
            dialog.CheckFileExists=true;
            dialog.RestoreDirectory=true;
            var result=owner.Handle==IntPtr.Zero?dialog.ShowDialog():dialog.ShowDialog(owner);
            if(result!=DialogResult.OK){Send(new {state="cancel"});return;}
            var file=dialog.FileName;
            if(file.EndsWith(".dem.info",StringComparison.OrdinalIgnoreCase)){
                file=Path.ChangeExtension(file,null);
                if(!File.Exists(file))throw new FileNotFoundException("这是官匹信息文件，请先在 CS2 下载同名 .dem 比赛录像");
            }
            OpenDemo(file,input,timeline);
        }
    }

    static void OpenDemo(string file,BinaryReader input,bool timeline){
        file=ValidDemo(file);
        Send(new {state="parsing",name=Path.GetFileName(file)});
        AnalyzeDemo(file,Send,null,input,timeline);
    }

    // Run the local analyzer directly, independently of the CS:DM daemon.
    internal static Row ReadAnalyzedDemo(string path) {
        var analyzer=DemoAnalyzer();
        if(analyzer==null)throw new FileNotFoundException("未找到 csda.exe。请将独立分析器放入工具总目录的 CSDA 子目录，或启用 CS:DM。");
        var temp=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"recocs-import-"+Guid.NewGuid().ToString("N")));
        try{
            var info=new ProcessStartInfo(analyzer,"-demo-path \""+path+"\" -format json -minify -output \""+temp.FullName+"\"");
            info.UseShellExecute=false;info.CreateNoWindow=true;
            info.RedirectStandardInput=true;info.RedirectStandardOutput=true;info.RedirectStandardError=true;
            using(var proc=Process.Start(info)){
                proc.StandardInput.Close();
                proc.BeginOutputReadLine();proc.BeginErrorReadLine();
                proc.WaitForExit();
                if(proc.ExitCode!=0)throw new InvalidDataException("CS:DM 未能解析此录像，请尝试拖入文件用浏览器解析");
            }
            var files=temp.GetFiles("*.json");
            if(files.Length!=1)throw new InvalidDataException("CS:DM 没有返回唯一的解析结果");
            var parser=new JavaScriptSerializer{MaxJsonLength=128*1024*1024};
            return parser.Deserialize<Row>(File.ReadAllText(files[0].FullName));
        } finally {
            foreach(var file in temp.GetFiles("*.json"))file.Delete();
            if(temp.GetFileSystemInfos().Length==0)temp.Delete();
        }
    }
    static void ReadInBrowser(BinaryReader input,Action<object> report,string path,string original,string conversion,bool uploaded){
        bool converted=path!=original||VerifiedConversion(path);
        string playback=SafeDemoPath(path,converted);
        bool useUploaded=uploaded&&path==original;
        if(!useUploaded){
            using(var file=File.OpenRead(playback)){
                byte[] bytes=new byte[512*1024];
                int count;
                while((count=file.Read(bytes,0,bytes.Length))>0){
                    report(new {state="browserChunk",chunk=Convert.ToBase64String(bytes,0,count)});
                    if(!true.Equals(Value(ReadMessage(input),"next")))throw new InvalidDataException("浏览器已取消读取录像");
                }
            }
        }
        report(new {state="browserReady",sourceKey=SourceKey(original),path=playback,original=uploaded?null:original,conversion=conversion,
            converted=converted,convertedFile=converted?path:null,output=VideoFolder(playback),useUploaded=useUploaded,
            name=Path.GetFileName(original)});
    }

    static string SourceKey(string file){
        var header=ReadCsdmDemoHeader(file);
        return header==null?null:header.checksum;
    }
    internal static void AnalyzeDemo(string path,Action<object> report,string importName=null,BinaryReader input=null,bool timeline=false) {
            string original=path,conversion;
            try{path=UpgradeDemo(original,importName??Path.GetFileName(original),report,out conversion);}
            catch(Exception error){
                conversion="转换失败，使用原片 · "+error.Message;
                path=original;
            }
            if(input!=null&&DemoAnalyzer()==null){
                ReadInBrowser(input,report,path,original,conversion,importName!=null);
                return;
            }
            Row data;
            while(true){
                try{data=ReadAnalyzedDemo(SafeDemoPath(path,path!=original));break;}
                catch(InvalidDataException){
                    if(path!=original){
                        path=original;
                        conversion="CS:DM 无法解析转换副本，已回退原片";
                        continue;
                    }
                    if(!timeline||input==null)throw;
                    ReadInBrowser(input,report,path,original,conversion,importName!=null);
                    return;
                }
            }
            var roster=new List<object>();
            var matchRounds=Value(data,"rounds") as IList;
            var firstRound=matchRounds!=null&&matchRounds.Count>0?matchRounds[0] as Row:null;
            foreach(var item in (Row)data["players"]){
                var p=(Row)item.Value;
                var team=Value(p,"team") as Row;
                string letter=Value(team,"letter") as string;
                roster.Add(new {id=item.Key,name=p["name"],userId=p["userId"],
                    team=Value(team,"name")??Value(p,"teamName"),
                    side=Value(firstRound,"team"+letter+"Side")??Value(p,"startSide")});
            }
            var header=new {map_name=data["mapName"],network_protocol=Convert.ToString(data["networkProtocol"]),
                game=data["game"],build_number=data["buildNumber"],date=data["date"],checksum=data["checksum"],
                source=data.ContainsKey("source")?data["source"]:null};
            var rounds=new List<object>();
            if(data.ContainsKey("rounds") && data["rounds"] is IEnumerable){
                foreach(Row round in (IEnumerable)data["rounds"]){
                    if(!round.ContainsKey("startTick"))continue;
                    rounds.Add(new {round=Value(round,"number"),start=round["startTick"],freezeEnd=Value(round,"freezeTimeEndTick"),
                        wonAt=Value(round,"endTick"),end=Value(round,"endOfficiallyTick")});
                }
            }
            var clutches=new List<object>();
            if(Value(data,"clutches") is IEnumerable)
                foreach(Row clutch in (IEnumerable)data["clutches"]){
                    clutches.Add(new {id=Convert.ToString(Value(clutch,"clutcherSteamId")),round=Value(clutch,"roundNumber"),
                        tick=Value(clutch,"tick"),opponents=Value(clutch,"opponentCount"),won=Value(clutch,"hasWon")??Value(clutch,"won")});
                }
            var events=new List<object>();
            foreach(Row k in (IEnumerable)data["kills"]){
                events.Add(new {
                    tick=k["tick"],total_rounds_played=Convert.ToInt32(k["roundNumber"])-1,
                    attacker_steamid=Convert.ToString(k["killerSteamId"]),user_steamid=Convert.ToString(k["victimSteamId"]),
                    attacker_name=k["killerName"],user_name=k["victimName"],
                    attacker_team_num=k["killerSide"],user_team_num=k["victimSide"],
                    attacker_X=k["killerX"],attacker_Y=k["killerY"],attacker_Z=k["killerZ"],
                    user_X=k["victimX"],user_Y=k["victimY"],user_Z=k["victimZ"],
                    weapon=k["weaponName"],headshot=k["isHeadshot"],
                    attackerblind=Value(k,"isKillerBlinded")??Value(k,"is_killer_blinded"),
                    attackerinair=Value(k,"isKillerAirborne")??Value(k,"is_killer_airborne"),
                    noscope=Value(k,"isNoScope"),thrusmoke=Value(k,"isThroughSmoke"),
                    penetrated=Value(k,"penetratedObjects"),assistedflash=Value(k,"isAssistedFlash"),
                    assister_steamid=Convert.ToString(Value(k,"assisterSteamId")),
                    assister_name=Value(k,"assisterName"),assister_team_num=Value(k,"assisterSide"),
                    dominated=Value(k,"dominated"),revenge=Value(k,"revenge"),kill360=Value(k,"kill360"),
                    tradeKill=Value(k,"isTradeKill"),distance=Value(k,"distance"),
                    victimAirborne=Value(k,"isVictimAirborne")??Value(k,"is_victim_airborne"),
                    victimBlinded=Value(k,"isVictimBlinded")??Value(k,"is_victim_blinded"),
                    victimInspectingWeapon=Value(k,"isVictimInspectingWeapon")
                });
                if(events.Count==200){report(new {state="events",events=events.ToArray()});events.Clear();}
            }
            bool upgraded=path!=original||VerifiedConversion(path);
            var playback=SafeDemoPath(path,upgraded);
            string timelineWarning=null;
            if(timeline){
                report(new {state="analyzing",message="正在提取射击、伤害、换弹和切枪记录…"});
                timelineWarning=TransitionEvents(playback,data,report);
            }
            report(new {state="ready",sourceKey=SourceKey(original),path=playback,original=original,conversion=conversion,converted=upgraded,convertedFile=upgraded?path:null,output=VideoFolder(playback),name=Path.GetFileName(original),roster=roster,events=events,
                header=header,rounds=rounds,clutches=clutches,limit=data["tickCount"],detected=data["tickrate"],timelineWarning});
    }

    // A browser drop provides bytes but no original Windows path. Store one
    // local, content-addressed copy for analysis, export and recording.
    static void CacheDemo(BinaryReader input,long size,bool analyze,string name,bool timeline){
        if(size<16||size>Int32.MaxValue)throw new InvalidDataException("拖入的文件超出支持范围，请改用“选择 Demo”");
        var dir=CacheDir();
        var temp=Path.Combine(dir.FullName,Guid.NewGuid().ToString("N")+".part");
        try {
            string digest;
            using(var sha=SHA256.Create())
            using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write)){
                while(file.Length<size){
                    Send(new {state="next",offset=file.Length});
                    var bytes=Convert.FromBase64String((string)ReadMessage(input)["chunk"]);
                    if(bytes.Length==0||file.Length+bytes.Length>size|| (file.Length==0&&!DemoHeader(bytes)))
                        throw new InvalidDataException("无效的 CS2 Demo 内容");
                    file.Write(bytes,0,bytes.Length);
                    sha.TransformBlock(bytes,0,bytes.Length,null,0);
                }
                sha.TransformFinalBlock(new byte[0],0,0);
                digest=BitConverter.ToString(sha.Hash).Replace("-","").ToLowerInvariant();
            }
            var dest=Path.Combine(dir.FullName,digest+".dem");
            if(!File.Exists(dest))File.Move(temp,dest);
            else if(HashFile(dest)!=digest)throw new IOException("已有副本校验失败");
            if(analyze){
                Send(new {state="analyzing"});
                AnalyzeDemo(dest,Send,name,input,timeline);
            }else Send(new {state="cached",path=dest,output=VideoFolder(dest)});
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }
}
