using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;

partial class Host {
    // Only static polygon centers and connected areas are needed. Never use
    // camera coordinates or navigation from a different map build.
    internal sealed class TransitionNav {
        internal sealed class Area {
            internal int Id;
            internal Lens Point;
            internal List<int> Neighbors=new List<int>();
        }
        readonly Dictionary<int,Area> areas;
        internal TransitionNav(IEnumerable<Area> nodes){areas=nodes.ToDictionary(n=>n.Id);}
        static int Count(BinaryReader r,int max){
            int n=r.ReadInt32();
            if(n<0||n>max)throw new InvalidDataException("导航区域数量或索引无效");
            return n;
        }
        static void Skip(BinaryReader r,int bytes){
            if(bytes<0||r.BaseStream.Position+bytes>r.BaseStream.Length)throw new InvalidDataException("导航数据不完整");
            r.BaseStream.Position+=bytes;
        }
        static void Metadata(BinaryReader r){
            Skip(r,(int)((8-r.BaseStream.Position%8)%8));
            // Source 2 NAV v36 embeds KV3 v5 before both polygon and area tables.
            if(r.ReadUInt32()!=0x4B563305)throw new InvalidDataException("不支持的导航元数据版本");
            Skip(r,44);
            int bytes=Count(r,16000000);
            Skip(r,68+bytes);
        }
        internal static TransitionNav Read(BinaryReader r){
            uint magic=r.ReadUInt32(),version=r.ReadUInt32();
            if(magic!=0xFEEDFACE||(version!=35&&version!=36))throw new InvalidDataException("地图内穿行需要 Source 2 NAV v35 或 v36");
            Skip(r,5);
            int names=r.ReadUInt16();
            for(int i=0;i<names;i++)Skip(r,r.ReadUInt16());
            Skip(r,1);
            if(version==36)Metadata(r);
            var corners=new Lens[Count(r,500000)];
            for(int i=0;i<corners.Length;i++){
                var p=new Lens{x=r.ReadSingle(),y=r.ReadSingle(),z=r.ReadSingle()};
                if(!(Math.Max(Math.Max(Math.Abs(p.x),Math.Abs(p.y)),Math.Abs(p.z))<=65536))
                    throw new InvalidDataException("导航坐标无效");
                corners[i]=p;
            }
            int n=Count(r,200000);
            var centers=new Lens[n];var edges=new int[n];
            for(int i=0;i<n;i++){
                int k=edges[i]=r.ReadByte();
                if(k<3)throw new InvalidDataException("导航多边形无效");
                var center=new Lens();
                for(int j=0;j<k;j++){
                    Lens p=corners[Count(r,corners.Length-1)];
                    center.x+=p.x/k;center.y+=p.y/k;center.z+=p.z/k;
                }
                center.z+=64;
                if(r.ReadUInt32()==UInt32.MaxValue)centers[i]=center;
            }
            if((r.ReadUInt32()&1)!=0)Skip(r,12*Count(r,500000));
            int movable=Count(r,10000);
            for(int i=0;i<movable;i++){
                while(r.ReadByte()!=0){}
                Skip(r,48);
            }
            if(version==36)Metadata(r);
            var nodes=new List<Area>();
            int count=Count(r,200000);
            for(int i=0;i<count;i++){
                int id=r.ReadInt32();
                Skip(r,8);
                int hull=r.ReadByte(),poly=Count(r,n-1);
                var area=new Area{Id=id,Point=centers[poly]};
                Skip(r,4);
                for(int j=0;j<edges[poly];j++){
                    int links=Count(r,4096);
                    for(int k=0;k<links;k++){area.Neighbors.Add(r.ReadInt32());Skip(r,4);}
                }
                Skip(r,17*r.ReadByte());
                Count(r,0);
                Skip(r,4*Count(r,10000));Skip(r,4*Count(r,10000));
                if(hull==0&&area.Point!=null)nodes.Add(area);
            }
            if(nodes.Count==0)throw new InvalidDataException("没有可用的地面导航区域");
            return new TransitionNav(nodes);
        }
        internal static TransitionNav Open(string build,string map){
            string file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"geometry",build+"-navs.zip");
            if(!File.Exists(file))throw new IOException("地图内穿行需要安装 "+build+" 的导航数据，请运行 install-geometry.ps1 -ClientVersion "+build+" -Navigation");
            using(var zip=ZipFile.OpenRead(file)){
                var item=zip.GetEntry(map+".nav");
                if(item==null||item.Length>16000000)throw new IOException("没有可用的导航文件 "+map);
                using(var ms=new MemoryStream()){
                    using(var src=item.Open())src.CopyTo(ms);
                    ms.Position=0;
                    using(var reader=new BinaryReader(ms))return Read(reader);
                }
            }
        }
        internal Lens Anchor(Lens hint){
            var point=areas.Values.Where(a=>a.Neighbors.Count>0).Select(a=>a.Point)
                .Where(p=>Math.Abs(p.z-hint.z)<36&&p.Distance(hint)<72).OrderBy(p=>p.Distance(hint)).FirstOrDefault();
            if(point==null)throw new IOException("当前地图版本缺少预设途经点，请改用自动寻路");
            return point;
        }
        internal List<Lens> Find(Lens from,Lens to,Func<Lens,Lens,double,bool> clear){
            // Connect exact POVs by sight, so a nearby point on the other
            // side of a wall or a different floor cannot become the anchor.
            Func<Lens,IEnumerable<Area>> near=p=>areas.Values.Where(a=>a.Point.Distance(p)<256&&
                Math.Abs(a.Point.z-p.z)<84).OrderBy(a=>a.Point.Distance(p)).Where(a=>clear(p,a.Point,4)).Take(10);
            var goals=new HashSet<int>(near(to).Select(a=>a.Id));
            var open=new SortedSet<Tuple<double,int>>();
            var cost=new Dictionary<int,double>();
            var parent=new Dictionary<int,Area>();
            foreach(var a in near(from)){
                cost[a.Id]=from.Distance(a.Point);
                parent[a.Id]=null;
                open.Add(Tuple.Create(cost[a.Id]+a.Point.Distance(to),a.Id));
            }
            if(goals.Count==0||open.Count==0)throw new IOException("玩家附近找不到可见的导航区域");
            while(open.Count>0){
                var current=open.Min;open.Remove(current);
                Area a=areas[current.Item2];
                if(goals.Contains(a.Id)){
                    var result=new List<Lens>{to};
                    for(Area p=a;p!=null;p=parent[p.Id])result.Add(p.Point);
                    result.Add(from);result.Reverse();
                    return result;
                }
                foreach(int id in a.Neighbors){
                    Area b;
                    if(!areas.TryGetValue(id,out b))continue;
                    double old,next=cost[a.Id]+a.Point.Distance(b.Point)+Math.Abs(a.Point.z-b.Point.z)*.45;
                    bool known=cost.TryGetValue(id,out old);
                    if(known&&old<=next||!clear(a.Point,b.Point,4))continue;
                    double h=b.Point.Distance(to);
                    if(known)open.Remove(Tuple.Create(old+h,id));
                    cost[id]=next;parent[id]=a;
                    open.Add(Tuple.Create(next+h,id));
                }
            }
            throw new IOException("找不到连通的地图内路线，请调整接管点或另选运镜方式");
        }
    }
}
