using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text.RegularExpressions;

partial class Host {
    // AWMH v1: indexed world-space triangles. Never use geometry from a
    // different ClientVersion, even when both demos have the same protocol.
    internal sealed class TransitionMesh {
        struct V {
            public double x,y,z;
            public V(double x,double y,double z){this.x=x;this.y=y;this.z=z;}
            public V(Lens l):this(l.x,l.y,l.z){}
            public static V operator -(V a,V b){return new V(a.x-b.x,a.y-b.y,a.z-b.z);}
            public static V operator +(V a,V b){return new V(a.x+b.x,a.y+b.y,a.z+b.z);}
            public V Cross(V b){return new V(y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x);}
            public double Dot(V b){return x*b.x+y*b.y+z*b.z;}
            public static V Min(V a,V b){return new V(Math.Min(a.x,b.x),Math.Min(a.y,b.y),Math.Min(a.z,b.z));}
            public static V Max(V a,V b){return new V(Math.Max(a.x,b.x),Math.Max(a.y,b.y),Math.Max(a.z,b.z));}
            public bool Below(V b){return x<b.x||y<b.y||z<b.z;}
        }
        readonly V[] vertices;
        readonly int[] indices;
        // A* tests many short segments. Index triangles in XY only for this
        // mode. The final 48 Hz path still passes the full 3D FirstHit check.
        readonly Dictionary<long,List<int>> cells=new Dictionary<long,List<int>>();
        readonly List<int> large=new List<int>();
        static int Cell(double d){return (int)Math.Floor(d/128);}
        static long Key(int x,int y){return ((long)x<<32)|(uint)y;}
        internal bool Clear(Lens from,Lens to,double pad){
            if(cells.Count==0&&large.Count==0){
                for(int i=0;i<indices.Length;i+=3){
                    V a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
                    V min=V.Min(a,V.Min(b,c)),max=V.Max(a,V.Max(b,c));
                    if(max.x-min.x>1024||max.y-min.y>1024){large.Add(i);continue;}
                    for(int x=Cell(min.x);x<=Cell(max.x);x++)for(int y=Cell(min.y);y<=Cell(max.y);y++){
                        List<int> list;
                        if(!cells.TryGetValue(Key(x,y),out list))cells[Key(x,y)]=list=new List<int>();
                        list.Add(i);
                    }
                }
            }
            var start=new V(from);var end=new V(to);var size=new V(pad,pad,pad);
            var low=V.Min(start,end)-size;var high=V.Max(start,end)+size;
            if(Blocked(large,low,high,start,end-start,pad))return false;
            for(int x=Cell(low.x);x<=Cell(high.x);x++)for(int y=Cell(low.y);y<=Cell(high.y);y++){
                List<int> list;
                if(cells.TryGetValue(Key(x,y),out list)&&Blocked(list,low,high,start,end-start,pad))return false;
            }
            return true;
        }
        bool Blocked(List<int> triangles,V low,V high,V origin,V direction,double pad){
            foreach(int i in triangles){
                V a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
                if(V.Max(a,V.Max(b,c)).Below(low)||high.Below(V.Min(a,V.Min(b,c))))continue;
                foreach(var d in offsets){
                    V offset=new V(d.x*pad/4,d.y*pad/4,d.z*pad/4);
                    if(Intersects(a,b-a,c-a,origin+offset,direction))return true;
                }
            }
            return false;
        }
        static readonly V[] offsets={new V(),new V(-4,0,0),new V(4,0,0),new V(0,-4,0),
            new V(0,4,0),new V(0,0,-4),new V(0,0,4)};

        internal TransitionMesh(Stream source,long length){
            using(var r=new BinaryReader(source)){
                if(r.ReadInt32()!=0x484D5741||r.ReadInt32()!=1)throw new InvalidDataException("地图网格版本不支持");
                int n=r.ReadInt32(),m=r.ReadInt32();
                if(n<3||m<1||n>2000000||m>4000000||length!=16L+12L*(n+m))
                    throw new InvalidDataException("地图网格长度不符");
                vertices=new V[n];
                for(int i=0;i<n;i++){
                    V p=new V(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
                    if(!(p.Dot(p)<1e12))throw new InvalidDataException("地图顶点异常");
                    vertices[i]=p;
                }
                indices=new int[3*m];
                for(int i=0;i<indices.Length;i++){
                    int v=r.ReadInt32();
                    if(v<0||v>=n)throw new InvalidDataException("地图索引异常");
                    indices[i]=v;
                }
            }
        }
        internal static string Client(Profile p){
            string file=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(p.exe),@"..\..\csgo\steam.inf"));
            return Regex.Match(File.ReadAllText(file),@"(?im)^ClientVersion\s*=\s*([0-9]+)").Groups[1].Value;
        }
        internal static TransitionMesh Open(string build,string map){
            if(!Regex.IsMatch(build,@"\A[0-9]{1,10}\z")||!Regex.IsMatch(map,@"\A[a-zA-Z0-9_]+\z"))return null;
            string file=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"geometry",build+".zip");
            if(!File.Exists(file))return null;
            using(var zip=ZipFile.OpenRead(file)){
                var item=zip.GetEntry(map+".mesh");
                return item==null?null:new TransitionMesh(item.Open(),item.Length);
            }
        }
        static bool Intersects(V a,V ab,V ac,V origin,V direction){
            V p=direction.Cross(ac);
            double det=ab.Dot(p);
            if(Math.Abs(det)<1e-9)return false;
            V t=origin-a;
            double u=t.Dot(p)/det;
            if(u<0||u>1)return false;
            V q=t.Cross(ab);
            double v=direction.Dot(q)/det;
            if(v<0||u+v>1)return false;
            double d=ac.Dot(q)/det;
            return d>=0&&d<=1;
        }
        // The XML uses linear position interpolation. Test the whole segment,
        // including thin walls in between consecutive 48 Hz samples.
        internal int FirstHit(Lens[] path){
            var positions=path.Select(l=>new V(l)).ToArray();
            var pad=new V(4,4,4);
            var low=positions.Aggregate(V.Min)-pad;
            var high=positions.Aggregate(V.Max)+pad;
            int best=path.Length;
            for(int i=0;i<indices.Length;i+=3){
                V a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]];
                V min=V.Min(a,V.Min(b,c)),max=V.Max(a,V.Max(b,c));
                if(max.Below(low)||high.Below(min))continue;
                for(int j=1;j<best;j++){
                    V start=positions[j-1],end=positions[j];
                    if(max.Below(V.Min(start,end)-pad)||(V.Max(start,end)+pad).Below(min))continue;
                    foreach(var d in offsets)
                        if(Intersects(a,b-a,c-a,start+d,end-start)){best=j;break;}
                }
            }
            return best==path.Length?-1:best;
        }
    }
}
