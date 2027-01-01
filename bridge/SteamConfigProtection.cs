using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using Microsoft.Win32;

partial class Host {
    // Deny writes and replacement without changing file attributes or restoring
    // stale copies. Windows releases the handles even if the host exits abruptly.
    internal sealed class SteamConfigProtection : IDisposable {
        readonly List<FileStream> handles=new List<FileStream>();

        internal static SteamConfigProtection ForActiveUser() {
            var active=Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam\ActiveProcess","ActiveUser",0);
            if(!(active is int)||(int)active==0){
                LogRecording("未检测到活动 Steam 账号，仅使用独立录制配置");
                return null;
            }
            var account=unchecked((uint)(int)active).ToString(CultureInfo.InvariantCulture);
            var protection=new SteamConfigProtection(Path.Combine(Libraries().First(),"userdata",account,@"730\local\cfg"));
            LogRecording("Steam 个人配置写保护 · "+protection.handles.Count+" 个文件");
            return protection;
        }

        internal SteamConfigProtection(string cfg) {
            try{
                string[] files;
                try{files=Directory.GetFiles(cfg,"cs2_*");}
                catch(DirectoryNotFoundException){return;} // No settings yet on a fresh account.
                foreach(var file in files){
                    var name=Path.GetFileName(file);
                    if(!name.StartsWith("cs2_video.txt",StringComparison.OrdinalIgnoreCase)&&
                        name.IndexOf(".vcfg",StringComparison.OrdinalIgnoreCase)<0)continue;
                    handles.Add(File.Open(file,FileMode.Open,FileAccess.Read,FileShare.Read));
                }
            }catch(Exception ex){
                Dispose();
                throw new IOException("无法保护 Steam 个人配置，请等待游戏退出和云同步完成后重试。"+ex.Message,ex);
            }
        }

        public void Dispose(){
            foreach(var handle in handles)handle.Dispose();
            handles.Clear();
        }
    }
}
