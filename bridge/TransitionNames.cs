using System;
using System.Globalization;
using System.IO;
using System.Linq;

partial class Host {
    internal sealed class TransitionNames {
        internal readonly string Folder,FlyOut,FlyIn,Mix,Flight;
        internal readonly bool Review;

        internal TransitionNames(string output,string key,RecordedSource a,RecordedSource b,string format,bool review){
            Review=review;
            string playerA=CaptureNames.Component(a.player,a.steamId,32),playerB=CaptureNames.Component(b.player,b.steamId,32);
            string demoA=CaptureNames.DemoName(a.name),demoB=CaptureNames.DemoName(b.name);
            string left="R"+a.rounds.Single(),right="R"+b.rounds.Single();
            string pair=left+"_{0}_"+right+"_{1}_{2}_{3}";
            string root=Path.Combine(output,"transition");
            // Leave space for the encoder's temporary filename on .NET Framework.
            string group=Fit(210-root.Length-key.Length-2,"transition_"+pair,playerA,playerB,demoA,demoB);
            Folder=Path.Combine(root,group,key);
            int limit=259-Folder.Length-1;
            FlyOut=Fit(limit,"flyout_"+left+"_{0}_{1}."+format,playerA,demoA);
            FlyIn=Fit(limit,"flyin_"+right+"_{0}_{1}."+format,playerB,demoB);
            Mix=Fit(limit,"mix_"+pair+"."+(review?"mp4":format),playerA,playerB,demoA,demoB);
            Flight=Fit(limit,"mix_flight_"+pair+".mp4",playerA,playerB,demoA,demoB);
        }

        // Shorten the longest field first, keeping both round numbers and whole characters.
        static string Fit(int limit,string pattern,params string[] parts){
            string name=String.Format(CultureInfo.InvariantCulture,pattern,parts);
            while(name.Length>limit){
                int i=Enumerable.Range(0,parts.Length).OrderByDescending(k=>parts[k].Length).First();
                int[] starts=StringInfo.ParseCombiningCharacters(parts[i]);
                if(starts.Length<=1)throw new PathTooLongException("转场输出路径过长，请选择更短的录制目录");
                parts[i]=parts[i].Substring(0,starts[starts.Length-1]).TrimEnd(' ','.');
                name=String.Format(CultureInfo.InvariantCulture,pattern,parts);
            }
            return name;
        }
    }
}
