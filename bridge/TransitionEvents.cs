using System;
using System.IO;
using System.Text;
using System.Collections;
using System.Collections.Generic;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // Only the transition editor requests the additional, potentially large streams.
    static string TransitionEvents(string path,Row data,Action<object> report) {
        foreach(string key in new[]{"shots","damages","playerEconomies"}){
            var rows=new List<object>();
            var records=Value(data,key) as IEnumerable;
            if(records==null)continue;
            foreach(Row r in records){
                if(key=="shots")rows.Add(new {
                    tick=r["tick"],round=r["roundNumber"],id=Convert.ToString(r["playerSteamId"]),weapon=r["weaponName"],
                    x=Value(r,"x"),y=Value(r,"y"),z=Value(r,"z"),yaw=Value(r,"yaw"),pitch=Value(r,"pitch"),
                    recoil=Value(r,"recoilIndex")
                });
                else if(key=="damages")rows.Add(new {
                    tick=r["tick"],round=r["roundNumber"],id=Convert.ToString(r["attackerSteamId"]),
                    victim=Convert.ToString(r["victimSteamId"]),weapon=r["weaponName"],
                    damage=Value(r,"healthDamage"),armor=Value(r,"armorDamage"),health=Value(r,"victimNewHealth"),
                    hitgroup=Value(r,"hitgroup")
                });
                else rows.Add(new {round=r["roundNumber"],id=Convert.ToString(r["steamId"])});
                if(rows.Count==400){report(new {state="transitionEvents",kind=key,rows=rows.ToArray()});rows.Clear();}
            }
            report(new {state="transitionEvents",kind=key,rows=rows.ToArray()});
        }
        try {
            var reader=new DemoActions();
            var rows=reader.Read(path,(Row)data["players"]);
            for(int i=0;i<rows.Count;i+=400)
                report(new {state="transitionEvents",kind="actions",rows=rows.GetRange(i,Math.Min(400,rows.Count-i))});
            return reader.Warning;
        } catch(InvalidDataException) {
            return "未能读取换弹、切枪和出生记录，存活区间按回合与死亡记录估算";
        } catch(EndOfStreamException) {
            return "录像不完整，缺少换弹、切枪和出生记录";
        }
    }

    // CSDA exports shots and damage, but not reloads or item_equip. Read only
    // legacy game events from Source 2 packets, skipping all entity updates.
    // Wire schemas: GameTracking-CS2/Protobufs/{demo,gameevents}.proto.
    sealed class DemoActions {
        const int MaxPacket=16*1024*1024;
        readonly Dictionary<int,string[]> descriptors=new Dictionary<int,string[]>();
        readonly Dictionary<int,string> players=new Dictionary<int,string>();
        readonly List<object> actions=new List<object>();
        readonly HashSet<string> wanted=new HashSet<string>{"weapon_reload","item_equip","player_spawn","player_disconnect"};
        public string Warning;
        static void Require(bool valid){if(!valid)throw new InvalidDataException();}
        static int Number(BinaryReader input){
            uint n=0;
            for(int shift=0;shift<35;shift+=7){
                byte b=input.ReadByte();
                n|=(uint)(b&127)<<shift;
                if(b<128)return (int)n;
            }
            throw new InvalidDataException();
        }

        // Raw Snappy block, with both input and expanded length bounded per packet.
        static byte[] Expand(byte[] data){
            var input=new BinaryReader(new MemoryStream(data));
            int size=Number(input),pos=0;
            Require(size>=0&&size<=MaxPacket);
            byte[] output=new byte[size];
            while(pos<size){
                int tag=input.ReadByte(),kind=tag&3,len=(tag>>2)+1;
                if(kind==0){
                    if(len>60){
                        int bytes=len-60;
                        len=1;
                        for(int j=0;j<bytes;j++)len+=input.ReadByte()<<(8*j);
                    }
                    Require(len>0&&len<=size-pos&&input.Read(output,pos,len)==len);
                    pos+=len;
                }else{
                    int distance;
                    if(kind==1){
                        len=4+((tag>>2)&7);
                        distance=((tag&224)<<3)+input.ReadByte();
                    }else distance=kind==2?input.ReadUInt16():input.ReadInt32();
                    Require(distance>0&&distance<=pos&&len<=size-pos);
                    for(int j=0;j<len;j++,pos++)output[pos]=output[pos-distance];
                }
            }
            Require(input.BaseStream.Position==data.Length);
            return output;
        }

        // A bounded slice of a protobuf message. Unknown fields are skipped.
        struct Fields {
            readonly byte[] data;
            int pos,end;
            public int Key,Int;
            public Fields(byte[] bytes):this(){data=bytes;end=bytes.Length;}
            int Var(){
                uint v=0;
                for(int i=0;i<70;i+=7){
                    Require(pos<end);
                    int b=data[pos++];
                    if(i<32)v|=(uint)(b&127)<<i;
                    if(b<128)return (int)v;
                }
                throw new InvalidDataException();
            }
            public bool Next(){
                if(pos>=end)return false;
                Key=Var();
                switch(Key&7){
                    case 0:Int=Var();return true;
                    case 1:Int=8;break;
                    case 2:Int=Var();break;
                    case 5:Int=4;break;
                    default:throw new InvalidDataException();
                }
                Require(Int>=0&&Int<=end-pos);
                pos+=Int;
                return true;
            }
            public Fields Child(){var f=this;f.end=pos;f.pos=pos-Int;return f;}
            public string Text(){Require(Int<=1024);return Encoding.UTF8.GetString(data,pos-Int,Int);}
            public int Offset{get{return pos-Int;}}
        }

        void Describe(Fields list){
            while(list.Next()){
                if(list.Key!=10)continue;
                var desc=list.Child();
                int id=-1;
                string name=null;
                var columns=new List<string>();
                while(desc.Next()){
                    if(desc.Key==8)id=desc.Int;
                    if(desc.Key==18)name=desc.Text();
                    if(desc.Key==26){
                        var key=desc.Child();
                        string field=null;
                        while(key.Next())if(key.Key==18)field=key.Text();
                        columns.Add(field);
                    }
                }
                if(wanted.Contains(name)){
                    columns.Insert(0,name);
                    descriptors[id]=columns.ToArray();
                }
            }
        }
        void Event(Fields evt,int tick){
            string[] columns=null;
            int index=0,slot=-1;
            string weapon=null;
            while(evt.Next()){
                if(evt.Key==16&&!descriptors.TryGetValue(evt.Int,out columns))return;
                if(evt.Key!=26||columns==null||++index>=columns.Length)continue;
                var key=evt.Child();
                while(key.Next()){
                    if(columns[index]=="userid"&&(key.Key==32||key.Key==40||key.Key==48))slot=key.Int;
                    if(columns[index]=="item"&&key.Key==18)weapon=key.Text();
                }
            }
            string id;
            if(columns==null||slot<0||!players.TryGetValue(slot,out id)||id==null)return;
            Require(weapon==null||weapon.Length<=128);
            string kind=columns[0]=="item_equip"?"equip":columns[0]=="weapon_reload"?"reload":
                columns[0]=="player_spawn"?"spawn":"disconnect";
            Require(actions.Count<500000);
            actions.Add(new {tick,id,kind,weapon});
        }

        struct Bits {
            readonly byte[] data;
            int pos,end;
            public Bits(byte[] data,int start,int length){
                this.data=data;pos=start*8;end=pos+length*8;
            }
            public int Left{get{return end-pos;}}
            public int Take(int count){
                Require(count<=Left);
                int value=0,shift=0;
                while(count>0){
                    int n=Math.Min(count,8-(pos&7));
                    value|=((data[pos>>3]>>(pos&7))&((1<<n)-1))<<shift;
                    pos+=n;shift+=n;count-=n;
                }
                return value;
            }
            public int Message(){
                int n=Take(6),flag=n>>4;
                return flag==0?n:(n&15)|(Take(flag==1?4:flag==2?8:28)<<4);
            }
            public int Size(){
                int n=0;
                for(int shift=0;shift<28;shift+=7){
                    int b=Take(8);
                    n|=(b&127)<<shift;
                    if(b<128){Require(n<=Left/8);return n;}
                }
                throw new InvalidDataException();
            }
            public void Skip(int length){pos+=length*8;}
        }
        void Packet(byte[] data,int tick){
            var packet=new Fields(data);
            while(packet.Next()){
                if(packet.Key!=26)continue;
                var bits=new Bits(data,packet.Offset,packet.Int);
                while(bits.Left>=14){
                    int type=bits.Message(),size=bits.Size();
                    if(type!=205&&type!=207){bits.Skip(size);continue;}
                    byte[] payload=new byte[size];
                    for(int i=0;i<size;i++)payload[i]=(byte)bits.Take(8);
                    if(type==205)Describe(new Fields(payload));
                    else if(tick>=0)Event(new Fields(payload),tick);
                }
            }
        }
        public List<object> Read(string path,Row roster){
            foreach(var entry in roster){
                int slot;
                if(!Int32.TryParse(Convert.ToString(Value((Row)entry.Value,"userId")),out slot))continue;
                if(players.ContainsKey(slot)){
                    players[slot]=null;
                    Warning="有多个玩家使用过同一观战位置，已省略无法确认归属的动作记录";
                }else players[slot]=entry.Key;
            }
            using(var input=new BinaryReader(File.OpenRead(path))){
                var stream=input.BaseStream;
                stream.Position=16;
                while(stream.Position<stream.Length){
                    int cmd=Number(input),kind=cmd&~64;
                    if(kind==0)break;
                    int tick=Number(input),size=Number(input);
                    Require(size>=0&&size<=stream.Length-stream.Position);
                    // FullPacket is a seek snapshot, not another playback tick.
                    if(kind!=7&&kind!=8){stream.Position+=size;continue;}
                    Require(size<=MaxPacket);
                    var data=input.ReadBytes(size);
                    Packet((cmd&64)!=0?Expand(data):data,tick);
                }
            }
            if(descriptors.Count==0||actions.Count==0)Warning="此录像没有可识别的换弹、切枪和出生记录";
            return actions;
        }
    }
}
