using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // Use the published renderer in an isolated local Chrome session. The
    // page reads the same state it normally loads from its own session storage.
    internal sealed class PurpleDeathNotice : IDisposable {
        const string Site="https://hlae.site/hud/deathmsg";
        const int Density=2;
        readonly JavaScriptSerializer serializer=new JavaScriptSerializer{MaxJsonLength=32*1024*1024};
        readonly string profile;
        Process browser;
        ClientWebSocket socket;
        int message;
        internal PurpleDeathNotice() {
            string chrome=new[]{
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Google\Chrome\Application\chrome.exe")
            }.FirstOrDefault(File.Exists);
            if(chrome==null)throw new FileNotFoundException("找不到可用于渲染 Purp1e 击杀条的 Chrome");
            profile=Path.Combine(Path.GetTempPath(),"reco-hud-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(profile);
            try{
                browser=Process.Start(new ProcessStartInfo(chrome,
                    "--headless --no-first-run --no-default-browser-check --disable-background-networking "+
                    "--remote-debugging-port=0 --user-data-dir="+DirectCapture.Arg(profile)+" about:blank"){
                    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true
                });
                browser.BeginOutputReadLine();
                browser.BeginErrorReadLine();
                var portFile=Path.Combine(profile,"DevToolsActivePort");
                var ready=Stopwatch.StartNew();
                while(!File.Exists(portFile)&&!browser.HasExited&&ready.Elapsed<TimeSpan.FromSeconds(12))
                    Thread.Sleep(100);
                if(!File.Exists(portFile))throw new IOException("Chrome 未能启动独立的击杀条渲染会话");
                using(var client=new WebClient()){
                    string port=File.ReadLines(portFile).First();
                    var targets=serializer.DeserializeObject(client.DownloadString("http://127.0.0.1:"+port+"/json/list")) as IList;
                    var tab=targets.Cast<Row>().FirstOrDefault(row=>Equals(Value(row,"type"),"page"));
                    if(tab==null)throw new IOException("Chrome 没有可用的渲染页面");
                    socket=new ClientWebSocket();
                    using(var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(12)))
                        socket.ConnectAsync(new Uri((string)tab["webSocketDebuggerUrl"]),timeout.Token).GetAwaiter().GetResult();
                }
                Send("Emulation.setDeviceMetricsOverride",new {width=1920,height=1080,deviceScaleFactor=Density,mobile=false});
                Send("Emulation.setDefaultBackgroundColorOverride",new {color=new {r=0,g=0,b=0,a=0}});
                Send("Page.navigate",new {url=Site});
                ready.Restart();
                while(ready.Elapsed<TimeSpan.FromSeconds(20)){
                    try{
                        if(true.Equals(Evaluate("location.origin==='https://hlae.site' && !!document.querySelector('#deathnotice li') && !!document.querySelector('input[type=file]')")))
                            return;
                    }catch(IOException){}
                    Thread.Sleep(200);
                }
                throw new IOException("无法加载 Purp1e 的击杀生成页面，请检查 hlae.site 是否可访问");
            }catch{Dispose();throw;}
        }

        Row Send(string method,object args) {
            int id=++message;
            byte[] request=Encoding.UTF8.GetBytes(serializer.Serialize(new {id,method,@params=args}));
            using(var timeout=new CancellationTokenSource(TimeSpan.FromSeconds(32))){
                socket.SendAsync(new ArraySegment<byte>(request),WebSocketMessageType.Text,true,timeout.Token).GetAwaiter().GetResult();
                var buffer=new byte[65536];
                while(true){
                    using(var bytes=new MemoryStream()){
                        WebSocketReceiveResult received;
                        do{
                            received=socket.ReceiveAsync(new ArraySegment<byte>(buffer),timeout.Token).GetAwaiter().GetResult();
                            if(received.MessageType==WebSocketMessageType.Close)throw new IOException("击杀条渲染页面已关闭");
                            bytes.Write(buffer,0,received.Count);
                        }while(!received.EndOfMessage);
                        var response=serializer.Deserialize<Row>(Encoding.UTF8.GetString(bytes.ToArray()));
                        if(!Equals(Value(response,"id"),id))continue;
                        var error=Value(response,"error") as Row;
                        if(error!=null)throw new IOException("网页渲染失败："+Value(error,"message"));
                        return (Row)response["result"];
                    }
                }
            }
        }
        object Evaluate(string expression){
            var result=Send("Runtime.evaluate",new {expression,awaitPromise=true,returnByValue=true});
            var exception=Value(result,"exceptionDetails") as Row;
            if(exception!=null){
                var detail=Value(exception,"exception") as Row;
                throw new IOException(Convert.ToString(Value(detail,"description")??Value(exception,"text")));
            }
            return Value(Value(result,"result") as Row,"value");
        }

        internal List<Bitmap> RenderRows(IList<Row> notices){
            var output=new List<Bitmap>();
            try{
                const int batch=24;
                for(int offset=0;offset<notices.Count;offset+=batch){
                    var input=notices.Skip(offset).Take(batch).ToList();
                    string marker="Reco-"+Guid.NewGuid().ToString("N");
                    input.Add(new Row{{"attacker",marker},{"attackerCamp","T"},{"victim",""},{"victimCamp","CT"},
                        {"weapon","ak47"},{"redBorder",false},{"prefixIcons",new string[0]},{"suffixIcons",new string[0]}});
                    Evaluate(@"(()=>{
                        if(location.origin!=='https://hlae.site')throw Error('unexpected renderer origin');
                        const saved=JSON.parse(sessionStorage.getItem('deathmsg')||'{""state"":{},""version"":0}');
                        saved.state={...saved.state,gameType:'cs2',w:1920,h:1080,dNotices:"+serializer.Serialize(input)+@"};
                        sessionStorage.setItem('deathmsg',JSON.stringify(saved));
                        return true;
                    })()");
                    Send("Page.reload",new {});
                    var elapsed=Stopwatch.StartNew();
                    while(elapsed.Elapsed<TimeSpan.FromSeconds(18)){
                        try{
                            if(true.Equals(Evaluate("document.querySelector('#deathnotice')?.textContent.includes("+
                                serializer.Serialize(marker)+")===true")))break;
                        }catch(IOException){}
                        Thread.Sleep(150);
                    }
                    var box=Evaluate(@"(async()=>{
                        if(location.origin!=='https://hlae.site')throw Error('unexpected renderer origin');
                        const rows=[...document.querySelectorAll('#deathnotice li')];
                        if(rows.length!=="+input.Count.ToString(System.Globalization.CultureInfo.InvariantCulture)+@"||
                            !rows.at(-1).textContent.includes("+serializer.Serialize(marker)+@"))
                          throw Error('deathmsg did not restore the kill data from its renderer session');
                        const canvas=document.querySelector('#deathnotice');
                        let sheet=document.getElementById('reco-render');
                        if(!sheet){
                          sheet=document.createElement('style');
                          sheet.id='reco-render';
                          sheet.textContent='html,body{background:transparent!important} body{visibility:hidden!important} #deathnotice,#deathnotice *{visibility:visible!important} #deathnotice{position:fixed!important;top:0!important;left:0!important;bottom:auto!important;right:auto!important;margin:0!important;z-index:2147483647!important} #deathnotice *{animation:none!important;transition:none!important}';
                          document.head.append(sheet);
                        }
                        await document.fonts.ready;
                        await Promise.all(rows.flatMap(row=>[...row.querySelectorAll('img')]).map(img=>img.decode()));
                        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                        document.getAnimations().forEach(a=>{try{a.finish()}catch{}});
                        const bounds=canvas.getBoundingClientRect();
                        const items=rows.slice(0,-1).map(el=>{
                          const r=el.getBoundingClientRect();
                          return {x:Math.floor(r.x-bounds.x),y:Math.floor(r.y-bounds.y),w:Math.ceil(r.right-bounds.x)-Math.floor(r.x-bounds.x),h:Math.ceil(r.bottom-bounds.y)-Math.floor(r.y-bounds.y)};
                        });
                        return {w:Math.ceil(bounds.width),h:Math.max(...items.map(r=>r.y+r.h)),items};
                    })()") as Row;
                    if(box==null)throw new IOException("无法读取网页的击杀条布局");
                    var screenshot=Send("Page.captureScreenshot",new {format="png",captureBeyondViewport=true,
                        clip=new {x=0,y=0,width=box["w"],height=box["h"],scale=1}});
                    using(var bytes=new MemoryStream(Convert.FromBase64String((string)screenshot["data"])))
                    using(var bitmap=new Bitmap(bytes)){
                        foreach(Row item in (IList)box["items"]){
                            var r=new Rectangle(Density*Convert.ToInt32(item["x"]),Density*Convert.ToInt32(item["y"]),
                                Density*Convert.ToInt32(item["w"]),Density*Convert.ToInt32(item["h"]));
                            output.Add(bitmap.Clone(r,PixelFormat.Format32bppArgb));
                        }
                    }
                }
                return output;
            }catch{
                foreach(var row in output)row.Dispose();
                throw;
            }
        }
        public void Dispose(){
            if(socket!=null)socket.Dispose();
            if(browser!=null){
                using(browser){
                    if(!browser.HasExited){browser.Kill();browser.WaitForExit(3000);}
                }
            }
            try{if(Directory.Exists(profile))Directory.Delete(profile,true);}
            catch(IOException){}
            catch(UnauthorizedAccessException){}
        }
    }
}
