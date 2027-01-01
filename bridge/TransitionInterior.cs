using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

partial class Host {
    internal static partial class TransitionPath {
        // Retain the navigation corridor, skipping only nearby corners that
        // have a clear line of sight. The end anchors stay in world space.
        static List<Lens> Simplify(List<Lens> path,Func<Lens,Lens,double,bool> clear,double pad){
            var points=new List<Lens>{path[0]};
            for(int i=0;i<path.Count-1;){
                int next=i+1;
                double distance=path[i].Distance(path[next]);
                for(int j=i+2;j<path.Count;j++){
                    distance+=path[j-1].Distance(path[j]);
                    if(distance>550)break;
                    if(clear(path[i],path[j],pad))next=j;
                }
                if(path[i].Distance(path[next])>.001)points.Add(path[next]);
                i=next;
            }
            return points;
        }
        static Lens Position(Lens a,Lens b,double t){
            return new Lens{x=Mix(a.x,b.x,t),y=Mix(a.y,b.y,t),z=Mix(a.z,b.z,t)};
        }
        sealed class Corridor {
            readonly List<Lens> keys;
            readonly double[] distances;
            internal readonly double Length;
            internal Corridor(List<Lens> points){
                keys=points;
                distances=new double[keys.Count];
                for(int i=1;i<keys.Count;i++)distances[i]=distances[i-1]+keys[i].Distance(keys[i-1]);
                Length=distances.Last();
            }
            // Integrating smoothstep gives a quartic Bezier fillet. It joins
            // both rays with matching tangent and zero curvature at the ends.
            // The speed drops gradually in proportion to the turn angle.
            void Round(Lens p,int i,double d,double radius){
                if(i<=0||i>=keys.Count-1)return;
                double before=distances[i]-distances[i-1],after=distances[i+1]-distances[i];
                double w=Math.Min(radius,Math.Min(before,after)),x=Math.Abs(d-distances[i]);
                if(x>=w)return;
                double t=(1-x/w)*.5,offset=w*t*t*t*(2-t);
                Lens a=keys[i-1],b=keys[i],c=keys[i+1];
                p.x+=offset*((c.x-b.x)/after-(b.x-a.x)/before);
                p.y+=offset*((c.y-b.y)/after-(b.y-a.y)/before);
                p.z+=offset*((c.z-b.z)/after-(b.z-a.z)/before);
            }
            Lens At(double d,double radius){
                if(d<=0||Length==0)return Position(keys[0],keys[0],0);
                if(d>=Length)return Position(keys.Last(),keys.Last(),0);
                int i=Array.BinarySearch(distances,d);
                if(i<0)i=~i;
                Lens p=Position(keys[i-1],keys[i],(d-distances[i-1])/(distances[i]-distances[i-1]));
                Round(p,i-1,d,radius);
                Round(p,i,d,radius);
                return p;
            }
            // Integral of a smooth acceleration ramp, followed by cruise.
            static double EaseDistance(double t,double ramp){
                if(t>=ramp)return t-ramp*.5;
                double u=t/ramp;
                return ramp*u*u*u*(1-.5*u);
            }
            internal Lens Camera(double time,double travel,Lens start,Lens end,double radius){
                double ramp=Math.Min(.28*travel,.65);
                double cruise=Length/(travel-ramp);
                double d=time<travel*.5?cruise*EaseDistance(time,ramp):Length-cruise*EaseDistance(travel-time,ramp);
                Lens pos=At(d,radius);
                double look=Math.Min(260,Math.Max(45,.36*cruise));
                Lens ahead=At(d+look,radius),behind=At(d-.35*look,radius);
                double dx=ahead.x-behind.x,dy=ahead.y-behind.y;
                double yaw=Math.Atan2(dy,dx)*180/Math.PI;
                double pitch=-Math.Atan2(ahead.z-behind.z,Math.Max(1,Math.Sqrt(dx*dx+dy*dy)))*180/Math.PI;
                double leave=Smooth(Math.Min(1,time/Math.Min(1.25,travel*.42)));
                double arrive=Smooth(Math.Max(0,1-(travel-time)/Math.Min(1.3,travel*.48)));
                if(Length<30){yaw=Turn(start.yaw,end.yaw,Smooth(time/travel));pitch=Mix(start.pitch,end.pitch,Smooth(time/travel));}
                pos.yaw=Turn(Turn(start.yaw,yaw,leave),end.yaw,arrive);
                pos.pitch=Mix(Mix(start.pitch,pitch,leave),end.pitch,arrive);
                pos.roll=Mix(start.roll*(1-leave),end.roll,arrive);
                pos.fov=Mix(Mix(start.fov,96,leave),end.fov,arrive);
                return pos;
            }
        }
        // One continuous time base through the shoulder approach. Use a wider
        // cubic B-spline for aim than for position, so the camera looks through
        // a corner without swinging as fast as the local path tangent.
        sealed class CameraSpline {
            readonly Lens[] controls;
            internal CameraSpline(double duration,double period,Func<double,Lens> sample){
                int count=Math.Max(8,(int)Math.Ceiling(duration/period));
                controls=new Lens[count+1];
                for(int i=0;i<=count;i++){
                    Lens p=sample(duration*i/count);
                    controls[i]=new Lens{x=p.x,y=p.y,z=p.z,pitch=p.pitch,fov=p.fov,
                        yaw=i==0?p.yaw:Turn(controls[i-1].yaw,p.yaw,1),
                        roll=i==0?p.roll:Turn(controls[i-1].roll,p.roll,1)};
                }
            }
            internal Lens At(double u){
                int n=controls.Length-1;
                double index=Math.Max(0,Math.Min(1,u))*n;
                int i=Math.Min(n-1,(int)index);
                double t=index-i,s=1-t;
                double a=s*s*s/6,b=(4-6*t*t+3*t*t*t)/6,c=(4-6*s*s+3*s*s*s)/6,d=t*t*t/6;
                // Extrapolate the two virtual outer controls, keeping the
                // measured POVs exact without holding on the first/last frame.
                if(i==0){b+=2*a;c-=a;a=0;}
                if(i==n-1){c+=2*d;b-=d;d=0;}
                Lens p=controls[Math.Max(i-1,0)],q=controls[i],r=controls[i+1],v=controls[Math.Min(i+2,n)];
                return new Lens{
                    x=a*p.x+b*q.x+c*r.x+d*v.x,y=a*p.y+b*q.y+c*r.y+d*v.y,z=a*p.z+b*q.z+c*r.z+d*v.z,
                    pitch=a*p.pitch+b*q.pitch+c*r.pitch+d*v.pitch,yaw=a*p.yaw+b*q.yaw+c*r.yaw+d*v.yaw,
                    roll=a*p.roll+b*q.roll+c*r.roll+d*v.roll,fov=a*p.fov+b*q.fov+c*r.fov+d*v.fov};
            }
        }
        internal static Lens[][] Interior(Lens a,Lens b,TransitionNav nav,TransitionMesh meshA,TransitionMesh meshB,
            double secondsA,double secondsB,double tail,double head,Func<double,Lens> entry,double approach,List<object> log,
            Lens[] via=null){
            if(nav==null||meshA==null||meshB==null)throw new IOException("地图内穿行需要导航和碰撞网格");
            double total=secondsA+secondsB;
            if(entry==null)approach=0;
            double travel=total-approach;
            if(travel<=0||approach>secondsB)throw new IOException("飞入时间不足以完成跟拍");
            Lens target=entry==null?b:entry(approach);
            Func<Lens,Lens,double,bool> clear=(p,q,pad)=>meshA.Clear(p,q,pad)&&
                (meshA==meshB||meshB.Clear(p,q,pad));
            // Simplify each leg separately so a visible shortcut cannot erase
            // a requested waypoint. Smooth the joined legs on one clock.
            var stops=new[]{a}.Concat(via??new Lens[0]).Concat(new[]{target}).ToArray();
            var legs=stops.Zip(stops.Skip(1),(p,q)=>nav.Find(p,q,clear)).ToArray();
            int areas=legs.Sum(leg=>leg.Count-2);
            foreach(double radius in new double[]{300,210,140,90,48,20,8}){
                var points=new List<Lens>{a};
                foreach(var leg in legs)
                    foreach(var point in (radius<=8?leg:Simplify(leg,clear,radius>48?20:10)).Skip(1))
                        if(points.Last().Distance(point)>.001)points.Add(point);
                var corridor=new Corridor(points);
                Func<double,Lens> pose=s=>s>=total-1e-8?b:s<=0?a:
                    entry!=null&&s>=travel?entry(total-s):corridor.Camera(s,travel,a,target,radius);
                var movement=new CameraSpline(total,Math.Min(.12,Math.Max(.02,radius*travel/Math.Max(1,corridor.Length))),pose);
                var aim=new CameraSpline(total,.26,pose);
                Func<double,Lens> at=s=>{
                    if(s<=0)return a;
                    if(s>=total-1e-8)return b;
                    Lens p=movement.At(s/total),view=aim.At(s/total);
                    p.yaw=view.yaw;p.pitch=view.pitch;p.roll=view.roll;
                    return p;
                };
                var left=Samples(secondsA+tail,u=>at(u*(secondsA+tail)));
                var right=Samples(secondsB+head,u=>at(secondsA-head+u*(secondsB+head)));
                int hitA=meshA.FirstHit(left),hitB=meshB.FirstHit(right);
                // Verify ordered passage on the actual exported samples, counting
                // the overlap only once. Tighten wide turns that skip a stop.
                int passed=0;
                if(via!=null&&via.Length>0){
                    int cutA=(int)Math.Ceiling((left.Length-1)*secondsA/(secondsA+tail));
                    int cutB=(int)Math.Ceiling((right.Length-1)*head/(secondsB+head));
                    foreach(var p in left.Take(cutA).Concat(right.Skip(cutB))){
                        if(p.Distance(via[passed])<=96&&++passed==via.Length)break;
                    }
                }
                log.Add(new {route="interior",curve="bezier-bspline",areas,radius,keys=points.Count,corridor.Length,hitA,hitB,passed});
                if(hitA<0&&hitB<0&&(via==null||passed==via.Length))return new[]{left,right};
            }
            throw new IOException("穿行曲线无法安全通过所有转角，请延长运镜时间、调整接管位置或另选路线");
        }
    }
}
