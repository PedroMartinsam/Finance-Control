// Simulador LOCAL DE TESTES: arquivos estáticos + subconjunto das APIs Auth e REST do Supabase,
// executando cada requisição num PostgreSQL real com SET ROLE e claims JWT (RLS de verdade).
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{Pool,types}=require('pg');
const PORT=+process.env.PORT||8787, DB=process.env.DB||'app', ROOT=process.env.ROOT||'/home/claude/finance-control', CONFIRM=!!process.env.CONFIRM;
const SECRET='segredo-local', ANON='sb_publishable_local';
const pool=new Pool({host:'127.0.0.1',port:55432,user:'postgres',database:DB,max:8});
const b64=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
const EXP=+process.env.JWT_EXP||3600;
const sign=c=>{const h=b64({alg:'HS256',typ:'JWT'})+'.'+b64(c);return h+'.'+crypto.createHmac('sha256',SECRET).update(h).digest('base64url')};
const verify=t=>{const[a,b,s]=t.split('.');if(crypto.createHmac('sha256',SECRET).update(a+'.'+b).digest('base64url')!==s)throw{status:401,body:{code:'PGRST301',message:'JWT invalid'}};const c=JSON.parse(Buffer.from(b,'base64url'));if(c.exp<Date.now()/1000)throw{status:401,body:{code:'PGRST303',message:'JWT expired'}};return c};
const q=(s,p)=>pool.query(s,p);
const userJson=u=>({id:u.id,aud:'authenticated',role:'authenticated',email:u.email,email_confirmed_at:u.email_confirmed_at,user_metadata:u.raw_user_meta_data,app_metadata:{provider:'email'},identities:[],created_at:u.created_at});
async function session(u){const exp=Math.floor(Date.now()/1000)+EXP,rt=crypto.randomBytes(16).toString('hex');await q('insert into auth.refresh values($1,$2)',[rt,u.id]);return{access_token:sign({sub:u.id,email:u.email,role:'authenticated',aud:'authenticated',exp}),token_type:'bearer',expires_in:EXP,expires_at:exp,refresh_token:rt,user:userJson(u)}}
const err=(status,code,msg)=>({status,body:{code:status,error_code:code,msg}});
const mails=[];
async function auth(p,url,req,body){
 if(p==='/signup'){ if(process.env.NOSIGNUP)throw err(422,'signup_disabled','Signups not allowed for this instance');
  if((body.password||'').length<6)throw err(422,'weak_password','Password should be at least 6 characters.');
  const ex=await q('select 1 from auth.users where email=$1',[body.email]);if(ex.rowCount)throw err(422,'user_already_exists','User already registered');
  let r;try{r=await q("insert into auth.users(email,encrypted_password,raw_user_meta_data,email_confirmed_at) values(lower($1),extensions.crypt($2,extensions.gen_salt('bf',4)),$3,$4) returning *",[body.email,body.password,body.data||{},CONFIRM?null:new Date()]);}catch(e){console.error(e);throw err(500,'unexpected_failure','Database error saving new user')}
  return CONFIRM?userJson(r.rows[0]):session(r.rows[0])}
 if(p==='/token'){const g=url.searchParams.get('grant_type');
  if(g==='password'){const r=await q('select * from auth.users where email=lower($1) and encrypted_password=extensions.crypt($2,encrypted_password)',[body.email,body.password]);if(!r.rowCount)throw err(400,'invalid_credentials','Invalid login credentials');if(!r.rows[0].email_confirmed_at)throw err(400,'email_not_confirmed','Email not confirmed');return session(r.rows[0])}
  const r=await q('update auth.refresh set revoked=true where token=$1 and not revoked returning user_id',[body.refresh_token]);if(!r.rowCount)throw err(400,'refresh_token_not_found','Invalid Refresh Token');
  return session((await q('select * from auth.users where id=$1',[r.rows[0].user_id])).rows[0])}
 if(p==='/recover'){const r=await q('select * from auth.users where email=lower($1)',[body.email]);if(r.rowCount){const s=await session(r.rows[0]);mails.push({to:body.email,link:(url.searchParams.get('redirect_to')||'')+`#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&expires_at=${s.expires_at}&token_type=bearer&type=recovery`})}return{}}
 const c=verify((req.headers.authorization||'').replace('Bearer ',''));
 if(p==='/logout'){await q('update auth.refresh set revoked=true where user_id=$1',[c.sub]);return null}
 if(p==='/user'){if(req.method==='PUT'){if(body.password){if(body.password.length<6)throw err(422,'weak_password','Password should be at least 6 characters.');await q("update auth.users set encrypted_password=extensions.crypt($2,extensions.gen_salt('bf',4)) where id=$1",[c.sub,body.password])}if(body.data)await q('update auth.users set raw_user_meta_data=raw_user_meta_data||$2 where id=$1',[c.sub,body.data])}
  const r=await q('select * from auth.users where id=$1',[c.sub]);if(!r.rowCount)throw err(403,'user_not_found','User not found');return userJson(r.rows[0])}
 throw err(404,'not_found','rota não simulada '+p)}
const id=s=>{if(!/^[a-z_][a-z0-9_]*$/i.test(s))throw{status:400,body:{code:'PGRST100',message:'identificador inválido: '+s}};return'"'+s+'"'};
function cond(col,expr,ps){let neg='';if(expr.startsWith('not.')){neg='not ';expr=expr.slice(4)}const i=expr.indexOf('.'),op=expr.slice(0,i),v=expr.slice(i+1),c=id(col);const P=x=>{ps.push(x);return'$'+ps.length};
 const m={eq:'=',neq:'<>',gt:'>',gte:'>=',lt:'<',lte:'<='};
 if(m[op])return`${neg}(${c} ${m[op]} ${P(v)})`;
 if(op==='is')return`${neg}(${c} is ${({null:'null',true:'true',false:'false'})[v]})`;
 if(op==='in')return`${neg}(${c}::text = any(${P(split(v.slice(1,-1)).map(unq))}))`;
 if(op==='ilike'||op==='like')return`${neg}(${c} ${op} ${P(v.replace(/\*/g,'%'))})`;
 throw{status:400,body:{code:'PGRST100',message:'operador não simulado: '+op}}}
const unq=s=>/^".*"$/.test(s)?s.slice(1,-1).replace(/\\(.)/g,'$1'):s;
function split(s){const o=[];let d=0,k='',qd=false;for(let i=0;i<s.length;i++){const c=s[i];if(c==='\\'&&qd){k+=c+s[++i];continue}if(c==='"')qd=!qd;if(!qd){if(c==='(')d++;if(c===')')d--;if(c===','&&!d){o.push(k);k='';continue}}k+=c}if(k)o.push(k);return o}
function logic(s,op,ps){return'('+split(s.slice(1,-1)).map(t=>{const m=t.match(/^(and|or)(\(.*\))$/s);if(m)return logic(m[2],m[1],ps);const i=t.indexOf('.');let e=t.slice(i+1);const j=e.indexOf('.');e=e.slice(0,j+1)+(e.slice(j+1).startsWith('"')?unq(e.slice(j+1)):e.slice(j+1));return cond(t.slice(0,i),e,ps)}).join(` ${op} `)+')'}
async function rest(p,url,req,body){
 let claims={role:'anon'};const a=(req.headers.authorization||'').replace(/^Bearer /,'');if(a&&a!==ANON)claims=verify(a);
 const cl=await pool.connect(),pref=req.headers.prefer||'',single=/vnd\.pgrst\.object/.test(req.headers.accept||'');
 try{await cl.query('begin');await cl.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(claims)]);await cl.query(`set local role ${claims.role==='authenticated'?'authenticated':'anon'}`);await cl.query("set local statement_timeout='8s'");
  let status=200,out,headers={};
  const sp=[...url.searchParams],ps=[],wh=[];let sel='*',order='',limit=null,offset=0,conf;
  for(const[k,v]of sp){if(k==='select')sel=v.split(',').map(x=>x.trim()==='*'?'*':id(x.trim())).join(',');else if(k==='order')order=' order by '+v.split(',').map(x=>{const[c,...r]=x.split('.');return id(c)+(r.includes('desc')?' desc':' asc')+(r.includes('nullslast')?' nulls last':r.includes('nullsfirst')?' nulls first':'')}).join(',');else if(k==='limit')limit=+v;else if(k==='offset')offset=+v;else if(k==='columns');else if(k==='on_conflict')conf=v;else if(!p.startsWith('/rpc/')){if(k==='or'||k==='and')wh.push(logic(v,k,ps));else wh.push(cond(k,v,ps))}}
  const W=wh.length?' where '+wh.join(' and '):'';const MAX=1000;
  if(p.startsWith('/rpc/')){const fn=p.slice(5);const r=await cl.query("select p.oid,p.proretset,p.prorettype::regtype::text rt,t.typtype,p.proargnames n,p.proargmodes m,(select array_agg(format_type(x,null) order by o) from unnest(coalesce(p.proallargtypes,p.proargtypes::oid[])) with ordinality u(x,o)) t from pg_proc p join pg_type t on t.oid=p.prorettype join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname=$1",[fn]);
   const b=body||{},keys=Object.keys(b);const f=r.rows.find(f=>keys.every(k=>(f.n||[]).includes(k)));if(!f)throw{status:404,body:{code:'PGRST202',message:`Could not find the function public.${fn}(${keys}) in the schema cache`}};
   const args=keys.map(k=>{const t=f.t[f.n.indexOf(k)];let v=b[k];if(v!==null&&typeof v==='object'&&!/\[\]$/.test(t))v=JSON.stringify(v);ps.push(v);return`${id(k)} => $${ps.length}::${t}`}).join(',');
   const call=`public.${id(fn)}(${args})`;
   if(f.proretset||f.typtype==='c'||f.rt==='record'){const x=await cl.query(`select row_to_json(t)::text j from (select ${sel} from ${call}${order} limit ${Math.min(limit??MAX,MAX)} offset ${offset}) t`,ps);out='['+x.rows.map(r=>r.j).join(',')+']';if(!f.proretset&&f.rt!=='record')out=x.rows[0]?.j??'null'}
   else{const x=await cl.query(`select to_json(${call})::text j`,ps);if(f.rt==='void'){status=204;out=''}else out=x.rows[0].j??'null'}
  }else{const T='public.'+id(p.slice(1));const ret=pref.includes('return=representation');const wrap=async s=>{const x=await cl.query(s,ps);return x.rows};
   if(req.method==='GET'||req.method==='HEAD'){const rs=await wrap(`select row_to_json(t)::text j from (select ${sel} from ${T}${W}${order} limit ${Math.min(limit??MAX,MAX)} offset ${offset}) t`);if(pref.includes('count=exact')){const c=(await cl.query(`select count(*)::int c from ${T}${W}`,ps)).rows[0].c;if(offset>0&&offset>=c)throw{status:416,body:{code:'PGRST103',message:'Requested range not satisfiable'}};headers['content-range']=(rs.length?`${offset}-${offset+rs.length-1}`:'*')+'/'+c}out=rs}
   else if(req.method==='POST'){const arr=Array.isArray(body)?body:[body];const cols=[...new Set(arr.flatMap(Object.keys))].map(id).join(',');ps.push(JSON.stringify(arr));
    let oc='';if(pref.includes('resolution=merge')){const k=conf?conf.split(',').map(id).join(','):'id';oc=` on conflict(${k}) do update set ${cols.split(',').map(c=>c+'=excluded.'+c)}`}
    out=await wrap(cols?`with x as (insert into ${T}(${cols}) select ${cols} from json_populate_recordset(null::${T},$1)${oc} ${ret?'returning *':'returning 1 as um'}) select row_to_json(t)::text j from (select ${ret?sel:'*'} from x) t`:`insert into ${T} default values returning 1`);status=201}
   else if(req.method==='PATCH'){const cols=Object.keys(body).map(id);ps.push(JSON.stringify(body));const n=ps.length;out=await wrap(`with x as (update ${T} set ${cols.map(c=>`${c}=(select ${c} from json_populate_record(null::${T},$${n}))`)}${W} ${ret?'returning *':'returning 1 as um'}) select row_to_json(t)::text j from (select ${ret?sel:'*'} from x) t`);if(!ret)status=204}
   else if(req.method==='DELETE'){out=await wrap(`with x as (delete from ${T}${W} ${ret?'returning *':'returning 1 as um'}) select row_to_json(t)::text j from (select ${ret?sel:'*'} from x) t`);if(!ret)status=204}
   if(req.method!=='GET'&&req.method!=='HEAD'&&!ret)out='';else if(single){if(out.length!==1)throw{status:406,body:{code:'PGRST116',message:'Cannot coerce the result to a single JSON object',details:`The result contains ${out.length} rows`,hint:null}};out=out[0].j}else out='['+out.map(r=>r.j).join(',')+']'}
  await cl.query('commit');return{status,out,headers}
 }catch(e){await cl.query('rollback').catch(()=>{});if(e.status)throw e;const m={'42501':claims.role==='anon'?401:403,'23505':409,'23503':409,'42P01':404,P0001:400};throw{status:m[e.code]||400,body:{code:e.code,message:e.message,details:e.detail||null,hint:e.hint||null}}}
 finally{cl.release()}}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json','.png':'image/png','.json':'application/json'};
http.createServer(async(req,res)=>{const url=new URL(req.url,'http://x');const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*, authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version, accept-profile, content-profile, range, x-retry-count','access-control-allow-methods':'*','access-control-expose-headers':'*'};
 const send=(s,b,h={})=>{res.writeHead(s,{...cors,'content-type':'application/json',...h});res.end(b)};
 try{if(req.method==='OPTIONS')return send(200,'');
  if(url.pathname==='/__mails')return send(200,JSON.stringify(mails));
  const api=url.pathname.match(/^\/(auth|rest)\/v1(\/.*)$/);
  if(api){if(!req.headers.apikey)return send(401,'{"message":"No API key found in request"}');
   let raw='';for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{};
   if(api[1]==='auth'){const r=await auth(api[2],url,req,body);return send(r===null?204:200,r===null?'':JSON.stringify(r))}
   const r=await rest(api[2],url,req,raw?body:null);return send(r.status,r.out,r.headers)}
  let p=path.normalize(decodeURIComponent(url.pathname)).replace(/^\/finance-control/,'');if(p===''||p.endsWith('/'))p+='/index.html';
  if(p==='/js/config/supabase.js'||p==='/js/config/credentials.js'){}
  if(p==='/js/config/config.js')return send(200,`export const SUPABASE_URL='http://localhost:${PORT}';\nexport const SUPABASE_KEY='${ANON}';\n`,{'content-type':MIME['.js']});
  const f=path.join(ROOT,p);if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(404,'404',{'content-type':'text/plain'});
  let data=fs.readFileSync(f);if(p.endsWith('.html'))data=data.toString().replaceAll("https://SEU-PROJETO.supabase.co",`http://localhost:${PORT}`);
  send(200,data,{'content-type':MIME[path.extname(f)]||'application/octet-stream','cache-control':'no-store'})
 }catch(e){if(e.status)return send(e.status,JSON.stringify(e.body));console.error(e);send(500,JSON.stringify({message:String(e.message||e)}))}
}).listen(PORT,()=>console.log('simulador em',PORT));
