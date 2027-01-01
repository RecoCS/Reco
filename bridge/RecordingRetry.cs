using System;
using System.IO;
using System.ComponentModel;
using System.Threading;

partial class Host {
    internal static class RecordingRetry {
        static readonly int[] Delays={2,5};

        // A failed encoder may have written a valid-looking but truncated file.
        // Give each attempt its own path and publish only after a clean exit.
        internal static void Encode(string encoder,string dir,string step,Func<int,string> arguments,string output,Action<string> progress){
            string final=Path.Combine(dir,output);
            if(File.Exists(final)||Directory.Exists(final))throw new IOException("目标已存在："+output);
            string temp=null;
            Run(step,attempt=>{
                string leaf="encoding-"+Guid.NewGuid().ToString("N")+Path.GetExtension(output);
                temp=Path.Combine(dir,leaf);
                string threads=attempt==0?"2":"1";
                try{
                    RoundCapture.RunTool(encoder,dir,"-nostdin -hide_banner -v error -n -filter_threads "+threads+
                        " -filter_complex_threads "+threads+" "+arguments(attempt)+" "+leaf);
                    if(!File.Exists(temp)||new FileInfo(temp).Length<128)throw new IOException("编码输出为空");
                }catch{
                    if(File.Exists(temp))File.Delete(temp);
                    throw;
                }
            },progress);
            // A transient file lock should never restart a completed encode.
            Run("保存 "+output,attempt=>File.Move(temp,final),progress);
        }

        internal static bool Transient(Exception error){
            if(error is FileNotFoundException||error is DirectoryNotFoundException||
                error is PathTooLongException||error is DriveNotFoundException)return false;
            if(error is System.Net.WebSockets.WebSocketException)return true;
            var win=error as Win32Exception;
            if(win!=null)return win.NativeErrorCode==8||win.NativeErrorCode==14||
                win.NativeErrorCode==32||win.NativeErrorCode==33||win.NativeErrorCode==1455;
            if(error is IOException){
                switch(error.HResult & 0xffff){
                    case 5: case 39: case 80: case 112: case 183: return false;
                }
                foreach(var reason in new[]{"no space left","disk full","permission denied","access is denied",
                    "no such file","file already exists","invalid argument","unknown encoder","unrecognized option",
                    "invalid data found","no such filter","moov atom not found","磁盘空间不足","拒绝访问"})
                    if(error.Message.IndexOf(reason,StringComparison.OrdinalIgnoreCase)>=0)return false;
                return true;
            }
            return error is TimeoutException||error is System.Net.WebException;
        }

        internal static void Run(string step,Action<int> work,Action<string> progress,
            Func<Exception,bool> retryable=null,Action<int> wait=null){
            if(retryable==null)retryable=Transient;
            for(int attempt=0;;attempt++){
                try{
                    work(attempt);
                }catch(Exception ex){
                    if(!retryable(ex))throw;
                    if(attempt==Delays.Length)
                        throw new IOException(step+" 已重试 "+attempt+" 次，仍然失败。"+ex.Message,ex);
                    int seconds=Delays[attempt];
                    if(progress!=null)progress(step+" 失败，"+seconds+" 秒后重试 "+(attempt+1)+"/"+Delays.Length+
                        " · "+ex.Message);
                    if(wait==null)Thread.Sleep(seconds*1000);
                    else wait(seconds);
                    continue;
                }
                if(attempt>0&&progress!=null)progress(step+" 重试成功");
                return;
            }
        }
    }
}
