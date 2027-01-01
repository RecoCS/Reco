using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Row=System.Collections.Generic.Dictionary<string,object>;

partial class Host {
    // Use the PostgreSQL client shipped by CS:DM or an installed PostgreSQL.
    sealed class CsdmDatabase : IDisposable {
        readonly IntPtr connection;
        static byte[] Utf8(string value){return Encoding.UTF8.GetBytes(value+"\0");}
        static string Quote(string value){return "'"+value.Replace(@"\",@"\\").Replace("'","\\'")+"'";}
        public CsdmDatabase(string manager,Row settings){
            if(settings==null)throw new IOException("请先在 CS Demo Manager 中配置数据库");
            string host,user,password,database,port;
            if("embedded".Equals(Value(settings,"mode"))){
                var data=Path.Combine(Csdm,"postgres");
                var pid=Path.Combine(data,@"data\postmaster.pid");
                var secret=Path.Combine(data,"password");
                if(!File.Exists(pid)||!File.Exists(secret))
                    throw new IOException("请启动 CS Demo Manager 的内置数据库，再点击刷新");
                host="127.0.0.1";
                port=File.ReadLines(pid).Skip(3).FirstOrDefault();
                user=database="csdm";
                password=File.ReadAllText(secret).Trim();
            }else{
                host=Convert.ToString(Value(settings,"hostname"));
                port=Convert.ToString(Value(settings,"port"));
                user=Convert.ToString(Value(settings,"username"));
                password=Convert.ToString(Value(settings,"password"));
                database=Convert.ToString(Value(settings,"database"));
            }
            int portNumber;
            if(String.IsNullOrEmpty(host)||String.IsNullOrEmpty(user)||String.IsNullOrEmpty(database)||
                !Int32.TryParse(port,out portNumber)||portNumber<1||portNumber>65535)
                throw new IOException("CS:DM 数据库配置不完整");
            LoadClient(manager);
            connection=PQconnectdb(Utf8("connect_timeout=5 application_name=RecoCS client_encoding=UTF8 "+
                "host="+Quote(host)+" port="+portNumber+" user="+Quote(user)+" password="+Quote(password)+" dbname="+Quote(database)));
            if(connection==IntPtr.Zero||PQstatus(connection)!=0){
                Dispose();
                throw new IOException("无法连接 CS:DM 数据库，请确认数据库已启动并刷新");
            }
        }
        static void LoadClient(string manager){
            var candidates=new List<string>();
            if(manager!=null)
                candidates.Add(Path.Combine(Path.GetDirectoryName(manager),@"resources\static\postgres\bin\libpq.dll"));
            var programFiles=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            foreach(var dir in Subfolders(Path.Combine(programFiles,"PostgreSQL"),"*").OrderByDescending(p=>p))
                candidates.Add(Path.Combine(dir,@"bin\libpq.dll"));
            foreach(string path in candidates)
                if(File.Exists(path)&&LoadLibraryEx(path,IntPtr.Zero,0x1100)!=IntPtr.Zero)return;
            throw new IOException("未找到 PostgreSQL 客户端（libpq.dll），请检查 CS:DM 或 PostgreSQL 安装");
        }
        public void Dispose(){if(connection!=IntPtr.Zero)PQfinish(connection);}
        IEnumerable<string> Query(string sql,params string[] parameters){
            int sent;
            if(parameters.Length==0)sent=PQsendQuery(connection,Utf8(sql));
            else{
                var values=new IntPtr[parameters.Length];
                try{
                    for(int i=0;i<values.Length;i++){
                        var bytes=Utf8(parameters[i]);
                        values[i]=Marshal.AllocHGlobal(bytes.Length);
                        Marshal.Copy(bytes,0,values[i],bytes.Length);
                    }
                    sent=PQsendQueryParams(connection,Utf8(sql),values.Length,IntPtr.Zero,values,IntPtr.Zero,IntPtr.Zero,0);
                }finally{
                    foreach(var value in values)if(value!=IntPtr.Zero)Marshal.FreeHGlobal(value);
                }
            }
            if(sent!=1||PQsetSingleRowMode(connection)!=1)
                throw new IOException("无法读取 CS:DM 数据库");
            IntPtr result;
            while((result=PQgetResult(connection))!=IntPtr.Zero){
                string value=null;
                try{
                    int status=PQresultStatus(result);
                    if(status==9){
                        int length=PQgetlength(result,0,0);
                        var bytes=new byte[length];
                        Marshal.Copy(PQgetvalue(result,0,0),bytes,0,length);
                        value=Encoding.UTF8.GetString(bytes);
                    }else if(status!=1&&status!=2){
                        throw new IOException("读取 CS:DM 数据失败，请检查数据库权限和版本");
                    }
                }finally{PQclear(result);}
                if(value!=null)yield return value;
            }
        }
        void BeginRead(){
            foreach(var unused in Query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")){}
        }
        public IEnumerable<Row> Matches(){
            bool separateDemos=Query("SELECT (to_regclass('public.demos') IS NOT NULL)::text").Single()=="true";
            string matchJoin=separateDemos?"public.demos d LEFT JOIN public.matches m ON m.checksum=d.checksum":
                "public.matches d JOIN public.matches m ON m.checksum=d.checksum";
            bool separatePaths=Query("SELECT (to_regclass('public.demo_paths') IS NOT NULL)::text").Single()=="true";
            string paths=separatePaths?"SELECT p.file_path FROM public.demo_paths p WHERE p.checksum=d.checksum UNION " :"";
            var sql=@"SELECT json_build_object('checksum',d.checksum,'name',d.name,'map',d.map_name,'date',d.date,'game',d.game,
                'analyzed',m.checksum IS NOT NULL,'kills',m.kill_count,
                'duration',COALESCE(NULLIF(to_jsonb(m)->'duration','0'::jsonb),to_jsonb(d)->'duration'),'paths',ARRAY("+paths+
                "SELECT to_jsonb(m)->>'demo_path')) FROM "+matchJoin+" ORDER BY d.date DESC";
            foreach(string row in Query(sql))yield return json.Deserialize<Row>(row);
        }
        public void SendPlayerNames(string[] ids){
            SendRows("csdmPlayerNames",Query(@"SELECT json_build_object('id',p.steam_id::text,'name',p.name,
                'demos',COUNT(DISTINCT p.match_checksum)) FROM public.players p
                WHERE p.steam_id IN (SELECT value FROM json_array_elements_text($1::json))
                AND NULLIF(BTRIM(p.name),'') IS NOT NULL GROUP BY p.steam_id,p.name
                ORDER BY p.steam_id,COUNT(DISTINCT p.match_checksum) DESC,p.name",json.Serialize(ids)));
        }
        public void MarkRecorded(string[] keys){
            if(keys.Length==0)return;
            foreach(var unused in Query("BEGIN")){}
            foreach(var unused in Query(@"INSERT INTO public.tags(name,color) VALUES ('已录制','#7ea387')
                ON CONFLICT (name) DO NOTHING")){}
            foreach(var unused in Query(@"INSERT INTO public.checksum_tags(checksum,tag_id)
                SELECT k.value,t.id FROM json_array_elements_text($1::json) k CROSS JOIN public.tags t
                WHERE t.name='已录制' ON CONFLICT (checksum,tag_id) DO NOTHING",json.Serialize(keys))){}
            foreach(var unused in Query("COMMIT")){}
        }
        public void SendTags(){
            BeginRead();
            SendRows("csdmTags",Query(@"SELECT json_build_object('id',id::text,'name',name,'color',color)
                FROM public.tags ORDER BY name,id"));
            SendRows("csdmTagLinks",Query(@"SELECT json_build_object('checksum',link.checksum,'tagId',link.tag_id::text)
                FROM public.checksum_tags link JOIN public.tags t ON t.id=link.tag_id
                ORDER BY link.checksum,link.tag_id"));
            foreach(var unused in Query("COMMIT")){}
        }
        public void SendDetails(string[] checksums){
            BeginRead();
            string keys=json.Serialize(checksums);
            const string Selected=" IN (SELECT json_array_elements_text($1::json))";
            bool separateDemos=Query("SELECT (to_regclass('public.demos') IS NOT NULL)::text").Single()=="true";
            string demo=separateDemos?"to_jsonb(d)":"to_jsonb(m)";
            string matches=separateDemos?"public.matches m LEFT JOIN public.demos d ON d.checksum=m.checksum":"public.matches m";
            SendRows("csdmDetailMatches",Query("SELECT json_build_object('checksum',m.checksum,'match',to_jsonb(m),"+
                "'demo',"+demo+") FROM "+matches+" WHERE m.checksum"+Selected,keys));
            SendRows("csdmDetailPlayers",Query(@"SELECT to_jsonb(p) ||
                jsonb_build_object('id',p.id::text,'steam_id',p.steam_id::text)
                FROM public.players p WHERE p.match_checksum"+Selected+" ORDER BY p.match_checksum,p.id",keys));
            SendRows("csdmDetailRounds",Query(@"SELECT to_jsonb(r) || jsonb_build_object('id',r.id::text)
                FROM public.rounds r WHERE r.match_checksum"+Selected+" ORDER BY r.match_checksum,r.number,r.id",keys));
            SendRows("csdmDetailKills",Query(@"SELECT to_jsonb(k) || jsonb_build_object('id',k.id::text,
                'killer_steam_id',k.killer_steam_id::text,'victim_steam_id',k.victim_steam_id::text,
                'assister_steam_id',k.assister_steam_id::text)
                FROM public.kills k WHERE k.match_checksum"+Selected+" ORDER BY k.match_checksum,k.tick,k.id",keys));
            foreach(var unused in Query("COMMIT")){}
        }
        static void SendRows(string state,IEnumerable<string> rows){
            var batch=new List<Row>();
            foreach(string row in rows){
                batch.Add(json.Deserialize<Row>(row));
                if(batch.Count==100){Send(new {state=state,rows=batch});batch.Clear();}
            }
            if(batch.Count>0)Send(new {state=state,rows=batch});
        }
        public string CreateTag(string name,string color){
            var ids=Query(@"INSERT INTO public.tags(name,color) VALUES ($1,$2)
                ON CONFLICT (name) DO NOTHING RETURNING id::text",name,color).ToArray();
            if(ids.Length==0)throw new IOException("同名标签已存在，请刷新后选择该标签");
            return ids[0];
        }
        public void ChangeTag(string[] checksums,string tagId,bool add){
            if(add){
                var found=Query(@"WITH tag AS (SELECT id FROM public.tags WHERE id=$2::bigint FOR KEY SHARE),
                    applied AS (INSERT INTO public.checksum_tags(checksum,tag_id)
                        SELECT item.checksum,tag.id FROM json_array_elements_text($1::json) item(checksum)
                        CROSS JOIN tag ON CONFLICT (checksum,tag_id) DO NOTHING)
                    SELECT id::text FROM tag",json.Serialize(checksums),tagId).SingleOrDefault()!=null;
                if(!found)throw new IOException("该标签已删除，请刷新后重新选择");
            }else{
                foreach(var unused in Query(@"DELETE FROM public.checksum_tags
                    WHERE checksum IN (SELECT json_array_elements_text($1::json)) AND tag_id=$2::bigint",
                    json.Serialize(checksums),tagId)){}
            }
        }
        public void Export(TextWriter writer){
            BeginRead();
            // Match tables use one of these foreign-key columns. Include the
            // tag definitions so match and round tag relationships can be read.
            var tables=Query(@"SELECT quote_ident(t.table_name) FROM information_schema.tables t
                WHERE t.table_schema='public' AND t.table_type='BASE TABLE' AND
                (t.table_name='tags' OR EXISTS (SELECT 1 FROM information_schema.columns c
                    WHERE c.table_schema=t.table_schema AND c.table_name=t.table_name
                    AND c.column_name IN ('checksum','match_checksum')))
                ORDER BY t.table_name").ToArray();
            if(!tables.Contains("matches"))throw new IOException("未找到 CS:DM 比赛数据表");
            foreach(string table in tables){
                // quote_ident above supplies the identifier. to_regclass resolves
                // that identifier back to the original name for the export label.
                string literal=table.Replace("'","''");
                foreach(string row in Query("SELECT json_build_object('table',c.relname,'data',to_jsonb(t)) "+
                    "FROM public."+table+" t JOIN pg_catalog.pg_class c ON c.oid='public."+literal+"'::regclass"))
                    writer.WriteLine(row);
            }
        }

        const string Client="libpq.dll";
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string file,IntPtr reserved,uint flags);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern IntPtr PQconnectdb(byte[] options);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQstatus(IntPtr connection);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern void PQfinish(IntPtr connection);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQsendQuery(IntPtr connection,byte[] sql);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQsendQueryParams(
            IntPtr connection,byte[] sql,int count,IntPtr types,IntPtr[] values,IntPtr lengths,IntPtr formats,int resultFormat);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQsetSingleRowMode(IntPtr connection);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern IntPtr PQgetResult(IntPtr connection);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQresultStatus(IntPtr result);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern int PQgetlength(IntPtr result,int row,int col);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern IntPtr PQgetvalue(IntPtr result,int row,int col);
        [DllImport(Client,CallingConvention=CallingConvention.Cdecl)] static extern void PQclear(IntPtr result);
    }
}
