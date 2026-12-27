using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    internal sealed class KillFeed : IDisposable {
        sealed class Notice {
            internal string Attacker,Victim,Weapon;
            internal int Tick,AttackerTeam,VictimTeam;
            internal readonly List<string> Prefix=new List<string>(),Suffix=new List<string>();
            internal Notice(Row data) {
                Tick=Convert.ToInt32(data["tick"]);
                Attacker=Name(data["attacker"],"?");
                var assister=Name(Value(data,"assister"),"");
                if(assister.Length>0)Attacker=Name(Attacker+" + "+assister,"?");
                Victim=Name(data["victim"],"?");
                Weapon=Name(data["weapon"],"?");
                Weapon=Regex.Replace(Weapon,@"_(?:txz\d+|vip)$","",RegexOptions.IgnoreCase);
                AttackerTeam=Convert.ToInt32(data["attackerTeam"]);
                VictimTeam=Convert.ToInt32(data["victimTeam"]);
                if(true.Equals(data["revenge"]))Prefix.Add("复仇");
                if(true.Equals(data["domination"]))Prefix.Add("压制");
                if(true.Equals(data["blind"]))Prefix.Add("致盲");
                if(true.Equals(data["noScope"]))Suffix.Add("盲狙");
                if(true.Equals(data["airborne"]))Suffix.Add("跳杀");
                if(true.Equals(data["smoke"]))Suffix.Add("穿烟");
                int penetration=Convert.ToInt32(data["penetration"]);
                if(penetration>0)Suffix.Add(penetration==1?"穿墙":"穿墙×"+penetration);
                if(true.Equals(data["headshot"]))Suffix.Add("爆头");
                if(true.Equals(data["spin"]))Suffix.Add("360°");
            }
        }
        readonly List<List<Notice>> clips=new List<List<Notice>>();
        readonly Dictionary<Notice,Bitmap> rendered=new Dictionary<Notice,Bitmap>();
        readonly bool border;
        readonly bool purple;
        readonly int width,height,fps;
        internal readonly bool Composite,KeepAlpha;

        internal KillFeed(Row settings,int width,int height,int fps,int count) {
            var legacy=Value(settings,"output") as string;
            var composite=Value(settings,"composite")??(legacy=="composite");
            var keepAlpha=Value(settings,"keepAlpha")??(legacy=="intermediate");
            if(!(composite is bool)||!(keepAlpha is bool)||(!(bool)composite&&!(bool)keepAlpha)||
                !(settings["redBorder"] is bool)||
                width<2||width>7680||height<2||height>4320)
                throw new InvalidDataException("击杀图层设置无效");
            this.width=width;
            this.height=height;
            this.fps=fps;
            border=(bool)settings["redBorder"];
            purple=Equals(Value(settings,"style"),"purple");
            Composite=(bool)composite;
            KeepAlpha=(bool)keepAlpha;
            var timelines=(IList)settings["clips"];
            if(timelines.Count!=count)throw new InvalidDataException("击杀图层与镜头数量不一致");
            foreach(IList timeline in timelines){
                var clip=new List<Notice>();
                foreach(Row data in timeline)clip.Add(new Notice(data));
                clips.Add(clip);
            }
        }

        static readonly HashSet<string> WebsiteWeapons=new HashSet<string>((
            "ak47 aug awp axe bayonet bizon breachcharge bumpmine c4 cz75a deagle decoy disconnect elite famas fiveseven "+
            "flashbang g3sg1 galilar glock hammer hegrenade hkp2000 incgrenade inferno knife knife_bowie knife_butterfly "+
            "knife_canis knife_cord knife_css knife_falchion knife_flip knife_gut knife_gypsy_jackknife knife_karambit "+
            "knife_kukri knife_m9_bayonet knife_push knife_skeleton knife_stiletto knife_survival_bowie knife_t "+
            "knife_tactical knife_twinblade knife_ursus knife_widowmaker knifegg m4a1 m4a1_silencer m4a1_silencer_off "+
            "m249 mac10 mag7 melee molotov mp5sd mp7 mp9 negev nova p90 p250 p2000 planted_c4 revolver sawedoff "+
            "scar20 sg556 smokegrenade ssg08 taser tec9 ump45 usp_silencer usp_silencer_off xm1014").Split(' '));
        static readonly Dictionary<string,string> WebsiteAliases=new Dictionary<string,string>{
            {"m4a4","m4a1"},{"m4a1s","m4a1_silencer"},{"usps","usp_silencer"},{"sg553","sg556"},
            {"galil","galilar"},{"cz75","cz75a"},{"cz75auto","cz75a"},{"r8revolver","revolver"},
            {"glock18","glock"},{"deserteagle","deagle"},{"dualberettas","elite"},{"zeus","taser"},{"zeusx27","taser"},
            {"incendiarygrenade","incgrenade"},{"heg","hegrenade"},{"knife_ct","knife"},
            {"molotovfire","inferno"},{"karambit","knife_karambit"},{"m9bayonet","knife_m9_bayonet"}
        };
        static string WeaponCode(string weapon) {
            string code=Regex.Replace(Regex.Replace(weapon.ToLowerInvariant(),@"^weapon_",""),@"[^a-z0-9_]","");
            if(WebsiteWeapons.Contains(code))return code;
            string alias;
            if(WebsiteAliases.TryGetValue(code,out alias))return alias;
            return code.Contains("knife")?"knife":"melee";
        }
        static string Camp(int team){return team==2?"T":team==3?"CT":"";}

        internal void Prepare() {
            if(!purple)return;
            var inputs=new List<Row>();
            var ordered=new List<Notice>();
            foreach(var clip in clips)foreach(var notice in clip){
                ordered.Add(notice);
                var prefix=new List<string>();
                var suffix=new List<string>();
                foreach(string icon in notice.Prefix)
                    prefix.Add(icon=="复仇"?"revenge":icon=="压制"?"domination":"blind_kill");
                foreach(string icon in notice.Suffix)
                    suffix.Add(icon=="盲狙"?"noscope":icon=="跳杀"?"jumpkill":icon=="穿烟"?"throughsmoke":
                        icon=="爆头"?"headshot":icon=="360°"?"kill360":"penetrate");
                inputs.Add(new Row{{"attacker",notice.Attacker},{"attackerCamp",Camp(notice.AttackerTeam)},
                    {"victim",notice.Victim},{"victimCamp",Camp(notice.VictimTeam)},{"weapon",WeaponCode(notice.Weapon)},
                    {"prefixIcons",prefix},{"suffixIcons",suffix},{"redBorder",border}});
            }
            if(inputs.Count==0)return;
            List<Bitmap> images;
            using(var renderer=new PurpleDeathNotice())images=renderer.RenderRows(inputs);
            for(int i=0;i<ordered.Count;i++)rendered.Add(ordered[i],images[i]);
        }
        public void Dispose() {
            foreach(var image in rendered.Values)image.Dispose();
            rendered.Clear();
        }

        static string Name(object value,string fallback) {
            var name=Regex.Replace(value as string??"", @"[\p{Cc}\p{Zl}\p{Zp}]", " ").Trim();
            if(name.Length==0)return fallback;
            var elements=StringInfo.ParseCombiningCharacters(name);
            return elements.Length>32?name.Substring(0,elements[31])+"…":name;
        }
        static Color Team(int team) {
            return team==2?Color.FromArgb(238,195,109):team==3?Color.FromArgb(149,200,241):Color.WhiteSmoke;
        }
        static void Rounded(GraphicsPath path,float x,float y,float w,float h,float r) {
            path.AddArc(x,y,r,r,180,90);
            path.AddArc(x+w-r,y,r,r,270,90);
            path.AddArc(x+w-r,y+h-r,r,r,0,90);
            path.AddArc(x,y+h-r,r,r,90,90);
            path.CloseFigure();
        }
        static bool IsWeapon(string weapon,string[] names) {
            return Array.IndexOf(names,weapon)>=0;
        }
        static void WeaponIcon(Graphics graphics,string weapon,float x,float center) {
            string name=Regex.Replace(weapon.ToLowerInvariant(),@"[^a-z0-9]","");
            using(var ink=new SolidBrush(Color.WhiteSmoke)){
                if(name.Contains("grenade")||name=="inferno"||name=="molotov"||name=="incendiary"){
                    graphics.FillEllipse(ink,x+17,center-8,15,16);
                    graphics.FillRectangle(ink,x+21,center-12,8,5);
                }else if(name.Contains("knife")||name.Contains("bayonet")||name=="zeus"||name=="taser"){
                    graphics.FillPolygon(ink,new[]{new PointF(x+4,center+3),new PointF(x+26,center-5),
                        new PointF(x+43,center-7),new PointF(x+37,center),new PointF(x+19,center+3),new PointF(x+7,center+7)});
                }else{
                    bool pistol=IsWeapon(name,new[]{"glock","glock18","usps","uspsilencer","p2000","hkp2000","p250",
                        "cz75","cz75auto","tec9","fiveseven","deagle","deserteagle","elite","dualberettas","r8revolver","revolver"});
                    bool scoped=IsWeapon(name,new[]{"awp","ssg08","scar20","g3sg1","aug","sg553","sg556"});
                    float end=pistol?36:47;
                    graphics.FillPolygon(ink,new[]{new PointF(x+(pistol?10:2),center-4),new PointF(x+32,center-4),
                        new PointF(x+32,center-2),new PointF(x+end,center-2),new PointF(x+end,center+1),
                        new PointF(x+25,center+1),new PointF(x+22,center+(pistol?9:7)),
                        new PointF(x+16,center+(pistol?9:7)),new PointF(x+18,center+1),new PointF(x+2,center+3)});
                    if(scoped)graphics.FillRectangle(ink,x+14,center-9,17,3);
                }
            }
        }

        void Draw(string path,List<Notice> notices,int count) {
            if(purple){
                using(var bitmap=new Bitmap(width,height,PixelFormat.Format32bppArgb))
                using(var g=Graphics.FromImage(bitmap)){
                    g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode=PixelOffsetMode.HighQuality;
                    g.Clear(Color.Transparent);
                    float scale=Math.Min(height/1080f,height*.89f/Math.Max(1,notices.Count*36f));
                    float right=width-20*scale,top=72*scale;
                    for(int i=0;i<count;i++){
                        var row=rendered[notices[i]];
                        float w=row.Width*scale/2, h=row.Height*scale/2;
                        float fit=Math.Min(1,right/w);
                        g.DrawImage(row,new RectangleF(right-w*fit,top,w*fit,h*fit));
                        top+=h*fit+4*scale;
                    }
                    bitmap.Save(path,ImageFormat.Png);
                }
                return;
            }
            using(var bitmap=new Bitmap(width,height,PixelFormat.Format32bppArgb))
            using(var g=Graphics.FromImage(bitmap))
            using(var font=new Font("Microsoft YaHei",20,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var tagFont=new Font("Microsoft YaHei",14,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var bg=new SolidBrush(Color.FromArgb(202,22,24,28)))
            using(var edge=new Pen(border?Color.FromArgb(230,196,56,48):Color.FromArgb(135,78,81,85),1.5f))
            using(var tagBackground=new SolidBrush(Color.FromArgb(100,81,85,91)))
            using(var format=new StringFormat(StringFormat.GenericTypographic)){
                g.SmoothingMode=SmoothingMode.AntiAlias;
                g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
                format.LineAlignment=StringAlignment.Center;
                g.Clear(Color.Transparent);
                float scale=Math.Min(height/1080f,height*.89f/Math.Max(1,notices.Count*37f));
                g.ScaleTransform(scale,scale);
                float right=width*.982f/scale,top=height*.032f/scale;
                for(int i=0;i<count;i++){
                    var e=notices[i];
                    var tokens=new List<Tuple<string,Font,Color,bool>>();
                    foreach(var tag in e.Prefix)tokens.Add(Tuple.Create(tag,tagFont,Color.WhiteSmoke,true));
                    tokens.Add(Tuple.Create(e.Attacker,font,Team(e.AttackerTeam),false));
                    tokens.Add(Tuple.Create(e.Weapon,tagFont,Color.WhiteSmoke,false));
                    foreach(var tag in e.Suffix)tokens.Add(Tuple.Create(tag,tagFont,Color.WhiteSmoke,true));
                    tokens.Add(Tuple.Create(e.Victim,font,Team(e.VictimTeam),false));
                    var lengths=new List<float>();
                    float total=14;
                    for(int j=0;j<tokens.Count;j++){
                        var token=tokens[j];
                        float size=(float)Math.Ceiling(g.MeasureString(token.Item1,token.Item2,Int32.MaxValue,format).Width);
                        if(j==e.Prefix.Count+1)size+=50;
                        if(token.Item4)size+=10;
                        lengths.Add(size);
                        total+=size+8;
                    }
                    float rowScale=Math.Min(1,(right-10)/total);
                    var state=g.Save();
                    g.TranslateTransform(right-total*rowScale,top+i*37);
                    g.ScaleTransform(rowScale,rowScale);
                    using(var outline=new GraphicsPath()){
                        Rounded(outline,0,0,total,32,7);
                        g.FillPath(bg,outline);
                        g.DrawPath(edge,outline);
                    }
                    float x=10;
                    for(int j=0;j<tokens.Count;j++){
                        var token=tokens[j];
                        if(token.Item4)g.FillRectangle(tagBackground,x,6,lengths[j],20);
                        bool weapon=j==e.Prefix.Count+1;
                        if(weapon)WeaponIcon(g,e.Weapon,x,16);
                        using(var ink=new SolidBrush(token.Item3)){
                            float left=x+(weapon?50:token.Item4?5:0);
                            g.DrawString(token.Item1,token.Item2,ink,new RectangleF(left,0,lengths[j]+10,32),format);
                        }
                        x+=lengths[j]+8;
                    }
                    g.Restore(state);
                }
                bitmap.Save(path,ImageFormat.Png);
            }
        }

        // Each PNG describes a feed state. The ffconcat timestamps expand those
        // states to the same frame clock as the trimmed camera footage.
        internal void Render(int index,int start,int end,long frames,Func<int,long> firstFrame,
            string dir,string output,Action<string,string,string> run) {
            WithStates(index,start,end,frames,firstFrame,dir,manifest=>
                run(dir,"-threads:v 1 -f concat -safe 0 -i "+manifest+" -vf fps="+fps+" -frames:v "+frames+
                    " -c:v qtrle -pix_fmt argb",output));
        }
        internal void WithStates(int index,int start,int end,long frames,Func<int,long> firstFrame,
            string dir,Action<string> use) {
            var notices=clips[index];
            int count=0;
            while(count<notices.Count&&notices[count].Tick<=start)count++;
            var manifest=new List<string>{"ffconcat version 1.0"};
            string work=Path.Combine(dir,"feed-"+Guid.NewGuid().ToString("N").Substring(0,12));
            Directory.CreateDirectory(work);
            try{
                long position=0;
                string last=null;
                int image=0;
                while(position<frames){
                    long change=frames;
                    if(count<notices.Count&&notices[count].Tick<end)
                        change=Math.Min(frames,firstFrame(notices[count].Tick-start));
                    if(change>position){
                        last="state-"+(++image)+".png";
                        Draw(Path.Combine(work,last),notices,count);
                        // The fps filter needs the next timestamp before emitting
                        // a repeated state. A long gap can queue thousands of
                        // decoded 4K frames on the other side of the overlay.
                        // Reuse the PNG and bound the gap in frame units.
                        while(position<change){
                            long step=Math.Min(12L,change-position);
                            manifest.Add("file "+last);
                            manifest.Add("option framerate "+fps);
                            manifest.Add("duration "+(step/(double)fps).ToString("0.000000000",CultureInfo.InvariantCulture));
                            position+=step;
                        }
                    }
                    while(count<notices.Count&&notices[count].Tick<end&&
                        firstFrame(notices[count].Tick-start)<=position)count++;
                }
                manifest.Add("file "+last);
                manifest.Add("option framerate "+fps);
                File.WriteAllLines(Path.Combine(work,"states.ffconcat"),manifest,new UTF8Encoding(false));
                use(Path.GetFileName(work)+"/states.ffconcat");
            }finally{
                foreach(var file in Directory.GetFiles(work))File.Delete(file);
                Directory.Delete(work);
            }
        }
    }
}
