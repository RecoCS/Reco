using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class CaptureStartup {
        internal readonly string Arguments;
        internal readonly byte[] Cfg;
        internal readonly string CfgFile;

        internal CaptureStartup(string inherited,string additional,byte[] cfg) {
            Arguments=String.Join(" ",Tokens(inherited).Concat(Tokens(additional)));
            Cfg=cfg;
            if(cfg.Length!=0)CfgFile="reco-"+Guid.NewGuid().ToString("N")+".cfg";
        }

        internal static CaptureStartup ForRequest(Row options) {
            string inherited="";
            if(!false.Equals(Value(options,"useCsdmLaunch"))){
                var playback=Value(ReadCsdmSettings(),"playback") as Row;
                inherited=Value(playback,"launchParameters") as string??"";
            }
            return new CaptureStartup(inherited,RecordingSettings.LaunchArguments(Value(options,"launchArgs")??""),
                RecordingSettings.DecodeLaunchCfg(Value(options,"launchCfg")??""));
        }

        [DllImport("shell32.dll",CharSet=CharSet.Unicode,SetLastError=true,ExactSpelling=true)]
        static extern IntPtr CommandLineToArgvW(string command,out int count);
        [DllImport("kernel32.dll")]
        static extern IntPtr LocalFree(IntPtr memory);

        static IEnumerable<string> Tokens(string args) {
            if(String.IsNullOrWhiteSpace(args))yield break;
            int count;
            IntPtr memory=CommandLineToArgvW("cs2.exe "+RecordingSettings.LaunchArguments(args),out count);
            if(memory==IntPtr.Zero)throw new IOException("无法读取 CS2 启动指令");
            try {
                var tokens=new string[count];
                for(int i=1;i<count;i++)tokens[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory,i*IntPtr.Size));
                for(int i=1;i<count;i++){
                    string token=tokens[i];
                    // Reco sets its offline launch, demo, camera and video dimensions.
                    if(Regex.IsMatch(token,@"\A(?:-(?:game|width|w|height|h)|\+(?:playdemo|mirv_pov))\z",RegexOptions.IgnoreCase)){
                        if(i+1<count&&!tokens[i+1].StartsWith("+")&&!tokens[i+1].StartsWith("-"))i++;
                        continue;
                    }
                    if(Regex.IsMatch(token,@"\A-(?:sw|window|windowed|startwindowed|noborder|full|fullscreen|secure|insecure|novid)\z",RegexOptions.IgnoreCase))
                        continue;
                    yield return token.Length==0||Regex.IsMatch(token,"[\\s\"]")?DirectCapture.Arg(token):token;
                }
            }finally{LocalFree(memory);}
        }
    }
}
