using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

partial class Host {
    internal static class TransitionPresets {
        // World-space hints near walkable eye heights. Do not reuse area IDs
        // across builds. The installed NAV and both collision meshes decide
        // whether a corridor can actually be used for this pair of demos.
        static Lens Point(int x,int y,int z){return new Lens{x=x,y=y,z=z};}
        internal static readonly Dictionary<string,Lens[]> Routes=new Dictionary<string,Lens[]>{
            {"de_inferno/banana",new[]{Point(782,2280,204),Point(543,1980,204),Point(311,1676,190),Point(99,1096,154)}},
            {"de_inferno/ct",new[]{Point(1691,2302,228),Point(1622,1751,228),Point(1721,1201,238)}},
            {"de_cache/mid",new[]{Point(-114,403,1675),Point(-137,548,1687),Point(-157,813,1728)}},
            {"de_mirage/site-a",new[]{Point(-686,-2212,-112),Point(-491,-2028,-112)}},
            {"de_mirage/mid",new[]{Point(-620,-912,-168),Point(-296,-715,-193),Point(58,-499,-115)}},
            {"de_dust2/long-a",new[]{Point(1406,624,6),Point(1408,1472,57),Point(1341,1956,64)}}
        };
        internal static Lens[] Resolve(string map,object key,TransitionNav nav){
            if(key==null)return new Lens[0];
            string id=key as string;
            Lens[] hints;
            if(nav==null||id==null||!id.StartsWith(map+"/",StringComparison.Ordinal)||!Routes.TryGetValue(id,out hints))
                throw new InvalidDataException("所选穿行预设与地图或运镜方式不匹配，请重新选择路线");
            var via=hints.Select(nav.Anchor).ToArray();
            if(via.Distinct().Count()!=via.Length)throw new IOException("当前版本的预设途经点重合，请改用自动寻路");
            return via;
        }
        internal static Lens[] Order(Lens a,Lens b,Lens[] via){
            if(via.Length<2)return via;
            var first=via.First();var last=via.Last();
            return a.Distance(last)+b.Distance(first)<a.Distance(first)+b.Distance(last)?via.Reverse().ToArray():via;
        }
    }
}
