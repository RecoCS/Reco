using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Xml;

partial class Host {
    internal sealed class Lens {
        public double x,y,z,pitch,yaw,roll,fov;
        internal double Distance(Lens b){
            double dx=x-b.x,dy=y-b.y,dz=z-b.z;
            return Math.Sqrt(dx*dx+dy*dy+dz*dz);
        }
        internal static Lens Read(string file){
            return ReadPoints(file,1)[0];
        }
        internal static Lens[] ReadPoints(string file,int count){
            var doc=new XmlDocument{XmlResolver=null};
            using(var xml=XmlReader.Create(file,new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,MaxCharactersInDocument=65536}))
                doc.Load(xml);
            var points=doc.SelectNodes("/campath/points/p");
            if(points.Count!=count)throw new InvalidDataException("HLAE 视角采样数量不符");
            return points.Cast<XmlElement>().Select(ReadPoint).ToArray();
        }
        static Lens ReadPoint(XmlElement point){
            Func<string,double> field=k=>{
                double value;
                if(!Double.TryParse(point.GetAttribute(k),NumberStyles.Float,CultureInfo.InvariantCulture,out value)||
                    Double.IsNaN(value)||Math.Abs(value)>65536)throw new InvalidDataException("相机字段异常 "+k);
                return value;
            };
            var lens=new Lens{x=field("x"),y=field("y"),z=field("z"),pitch=field("ry"),yaw=field("rz"),roll=field("rx"),fov=field("fov")};
            if(lens.fov<=0||lens.fov>=180||lens.x==0&&lens.y==0&&lens.z==0)
                throw new InvalidDataException("未采集到可用的 POV 视角");
            return lens;
        }
        internal void Write(XmlWriter w,double time){
            w.WriteStartElement("p");
            Action<string,double> attr=(key,val)=>w.WriteAttributeString(key,val.ToString("0.######",CultureInfo.InvariantCulture));
            attr("t",time);attr("x",x);attr("y",y);attr("z",z);
            attr("rx",roll);attr("ry",pitch);attr("rz",yaw);attr("fov",fov);
            w.WriteEndElement();
        }
    }

    internal static partial class TransitionPath {
        static double Smooth(double t){return t*t*(3-2*t);}
        static double Mix(double a,double b,double t){return a+(b-a)*t;}
        static double Turn(double a,double b,double t){return a+Math.IEEERemainder(b-a,360)*t;}
        // Relative to eye level. A low arc keeps short moves inside the site.
        internal static double Lift(string map,double distance){
            double roof=map=="de_nuke"?920:map=="de_vertigo"?420:map=="de_mirage"?640:
                map=="de_inferno"?720:map=="de_dust2"?520:680;
            return Math.Min(roof,Math.Max(110,distance*.48));
        }
        internal static Lens Sky(Lens eye,string map,double u,double lateral=0,double angle=0,double scale=1){
            double t=Smooth(u);
            double shift=lateral*Smooth(Math.Min(1,u*2));
            double rise=lateral==0?t:Smooth(Math.Max(0,(u-.32)/.68));
            return new Lens{x=eye.x+Math.Cos(angle)*shift,y=eye.y+Math.Sin(angle)*shift,
                z=eye.z+Lift(map,2000)*scale*rise,pitch=Mix(eye.pitch,-88,t),
                yaw=eye.yaw,roll=eye.roll*(1-t),fov=Mix(eye.fov,98,t)};
        }
        internal static Lens Arc(Lens a,Lens b,double u,double lift,double bend){
            double t=Smooth(u),rise=Math.Pow(Math.Sin(Math.PI*u),2);
            double dx=b.x-a.x,dy=b.y-a.y,length=Math.Max(1,Math.Sqrt(dx*dx+dy*dy));
            return new Lens{x=Mix(a.x,b.x,t)-dy/length*bend*rise,y=Mix(a.y,b.y,t)+dx/length*bend*rise,
                z=Mix(a.z,b.z,t)+lift*rise,pitch=Mix(Mix(a.pitch,b.pitch,t),34,rise),
                yaw=Turn(a.yaw,b.yaw,t),roll=Mix(a.roll,b.roll,t),fov=Mix(Mix(a.fov,b.fov,t),97,rise)};
        }
        internal static Lens[] Samples(double seconds,Func<double,Lens> path){
            int n=Math.Max(8,(int)Math.Ceiling(seconds*48));
            return Enumerable.Range(0,n+1).Select(i=>path((double)i/n)).ToArray();
        }
        // Index zero is the handoff. Earlier samples follow it in reverse time.
        // Ease the tracking clock into motion, then match the player's velocity.
        internal static Lens Shoulder(Lens[] track,double step,double remaining,double side,double reach){
            if(remaining<=0)return track[0];
            double duration=step*(track.Length-1);
            double t=Math.Min(1,remaining/duration);
            double ease=Math.Max(0,(t-.65)/.35);
            double clock=t+.35*ease*ease*(1-ease);
            double index=clock*(track.Length-1);
            int i=Math.Min(track.Length-2,(int)index);
            Lens a=track[i],b=track[i+1];
            double f=index-i,yaw=Turn(a.yaw,b.yaw,f),angle=yaw*Math.PI/180;
            double chase=Smooth(t),back=reach*chase,offset=side*chase;
            return new Lens{
                x=Mix(a.x,b.x,f)-Math.Cos(angle)*back+Math.Sin(angle)*offset,
                y=Mix(a.y,b.y,f)-Math.Sin(angle)*back-Math.Cos(angle)*offset,
                z=Mix(a.z,b.z,f)+back*.19,
                pitch=Mix(a.pitch,b.pitch,f)+chase*12,yaw=yaw+offset*.55,
                roll=Turn(a.roll,b.roll,f),fov=Mix(a.fov,b.fov,f)+5*Math.Pow(Math.Sin(Math.PI*t),2)};
        }
        internal static Lens[] SkyRoute(Lens eye,string map,double seconds,bool outgoing,TransitionMesh mesh,List<object> log,
            Func<double,Lens> entry=null){
            // Try the open sky first, then short horizontal escapes at eye
            // height for doorways, overhangs and indoor spawn points.
            foreach(double distance in new double[]{0,160,384,640})
                for(int k=0;k<(distance==0?1:8);k++){
                    double angle=eye.yaw*Math.PI/180+k*Math.PI/4;
                    // Finish the high descent before tracking at shoulder height.
                    double lead=entry==null?0:Math.Min(.45,seconds*.4);
                    var path=Samples(seconds,u=>Sky(entry==null?eye:entry(seconds*(1-u)),map,
                        outgoing?u:Math.Max(0,1-u*seconds/(seconds-lead)),distance,angle));
                    int hit=mesh==null?-1:mesh.FirstHit(path);
                    log.Add(new {map,outgoing,distance,angle,hit,checkedMesh=mesh!=null});
                    if(hit<0)return path;
                }
            throw new IOException(map+" 附近没有找到无碰撞的升空线路，请更换接管或飞出 Tick");
        }
        internal static Lens[][] Bridge(Lens a,Lens b,string map,double secondsA,double secondsB,
            TransitionMesh meshA,TransitionMesh meshB,List<object> log,double tail=0,double head=0,Func<double,Lens> entry=null){
            // Both cameras travel along the same curve, at the original speed.
            // The two local clocks now overlap instead of meeting on one frame.
            double total=secondsA+secondsB;
            if(tail<0||head<0||tail>secondsB||head>secondsA)throw new ArgumentOutOfRangeException("handles");
            double height=Lift(map,a.Distance(b));
            Lens approach=entry==null?b:entry(total);
            foreach(double lift in new[]{height,height*1.6,height*.5,0,960})
                foreach(double bend in new double[]{0,128,-128,384,-384,768,-768}){
                    Func<double,Lens> at=s=>{
                        double u=s/total;
                        Lens target=entry==null?b:entry(total-s);
                        Lens camera=Arc(a,target,u,lift,bend);
                        // Keep the turn direction even if the moving player's
                        // heading crosses the antipode of the outgoing view.
                        if(entry!=null)camera.yaw=Turn(a.yaw,approach.yaw,Smooth(u))+
                            Math.IEEERemainder(target.yaw-approach.yaw,360)*Smooth(u);
                        return camera;
                    };
                    var left=Samples(secondsA+tail,u=>at(u*(secondsA+tail)));
                    var right=Samples(secondsB+head,u=>at(secondsA-head+u*(secondsB+head)));
                    int hitA=meshA==null?-1:meshA.FirstHit(left);
                    int hitB=meshB==null?-1:meshB.FirstHit(right);
                    log.Add(new {map,lift,bend,hitA,hitB,checkedMesh=meshA!=null&&meshB!=null});
                    if(hitA<0&&hitB<0)return new[]{left,right};
                }
            throw new IOException(map+" 的候选路线均碰撞，请调整镜头时间或切换天空路线");
        }
        internal static void Save(string file,double seconds,Lens[] samples){
            using(var w=XmlWriter.Create(file,new XmlWriterSettings{Indent=true,Encoding=new System.Text.UTF8Encoding(false)})){
                w.WriteStartElement("campath");
                w.WriteAttributeString("positionInterp","linear");
                w.WriteAttributeString("rotationInterp","sLinear");
                w.WriteAttributeString("fovInterp","linear");
                w.WriteStartElement("points");
                for(int i=0;i<samples.Length;i++)samples[i].Write(w,seconds*i/(samples.Length-1));
                w.WriteEndElement();
                w.WriteEndElement();
            }
        }
        // Use HLAE's aligned time, not the demo's tick / rate. Demo seeks
        // change that origin and the first captured frame may lag the command.
        internal static object Verify(string aligned,string cam,Lens[] path,double seconds,double fps){
            double start=0;
            int count=0;
            using(var xml=XmlReader.Create(aligned,new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,MaxCharactersInDocument=4000000})){
                while(xml.Read())if(xml.NodeType==XmlNodeType.Element&&xml.Name=="p"){
                    if(count++==0)start=Double.Parse(xml.GetAttribute("t"),CultureInfo.InvariantCulture);
                }
            }
            if(count!=path.Length)throw new InvalidDataException("HLAE 载入的路径点数不符");
            if(!File.Exists(cam))return new {available=false};
            int frames=0,misses=0;
            double maxError=0;
            foreach(string line in File.ReadLines(cam).Skip(4)){
                var values=line.Split(new[]{' ','\t'},StringSplitOptions.RemoveEmptyEntries);
                if(values.Length!=8)continue;
                Func<int,double> at=i=>Double.Parse(values[i],CultureInfo.InvariantCulture);
                double u=(at(0)-start)/seconds;
                if(!(u>=0&&u<1))continue;
                double v=u*(path.Length-1);
                int k=Math.Min(path.Length-2,(int)v);
                Lens a=path[k],b=path[k+1];
                var target=new Lens{x=Mix(a.x,b.x,v-k),y=Mix(a.y,b.y,v-k),z=Mix(a.z,b.z,v-k)};
                double error=target.Distance(new Lens{x=at(1),y=at(2),z=at(3)});
                frames++;
                if(error>2)misses++;
                maxError=Math.Max(maxError,error);
            }
            if(frames<seconds*fps*.65||misses>Math.Max(2,frames*.05))
                throw new InvalidDataException("导出的相机数据与规划路径偏差过大，请核对 HLAE 视角和版本");
            return new {available=true,start,frames,misses,maxPositionError=maxError};
        }
    }
}
