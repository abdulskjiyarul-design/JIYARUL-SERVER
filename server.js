const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const PORT=process.env.PORT||3000,DIR=process.env.DATA_DIR||path.join(__dirname,'data'),MAXMB=+process.env.MAX_MB||200;
const PUB=path.join(__dirname,'public'),FILES=path.join(DIR,'files'),DBF=path.join(DIR,'db.json');
fs.mkdirSync(FILES,{recursive:true});
let db={users:{},msgs:[]};try{db=JSON.parse(fs.readFileSync(DBF,'utf8'))}catch(e){}
let tm=null;const save=()=>{clearTimeout(tm);tm=setTimeout(()=>fs.writeFile(DBF+'.tmp',JSON.stringify(db),e=>{if(!e)fs.rename(DBF+'.tmp',DBF,()=>{})}),300)};
const rnd=n=>crypto.randomBytes(n).toString('hex'),hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const userByToken=t=>{if(!t)return;for(const id in db.users)if(db.users[id].tokens.includes(t))return id};
const ICE=(()=>{try{return JSON.parse(process.env.ICE_JSON)}catch(e){return[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]}})();
const MT={'.html':'text/html;charset=utf-8','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json','.json':'application/json'};
const json=(res,c,o)=>{if(res.headersSent)return;res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(o))};
const socks={},ups={},fails={};
const online=id=>!!(socks[id]&&socks[id].size);
const to=(id,o)=>{(socks[id]||[]).forEach(w=>w.readyState===1&&w.send(JSON.stringify(o)))};
const pub=m=>{const x={...m};delete x.del;return x};
const visible=id=>db.msgs.filter(m=>(m.from===id||m.to===id)&&!m.del.includes(id)).map(pub);
function readBody(req,res,cb){let b='';req.on('data',c=>{b+=c;if(b.length>1e5)req.destroy()});req.on('end',()=>{try{cb(JSON.parse(b))}catch(e){json(res,400,{e:'Bad request'})}})}
function login(req,res){readBody(req,res,({name,id,pw})=>{
  id=String(id||'');pw=String(pw||'');name=String(name||'').trim().slice(0,30);
  if(!/^\d{6}$/.test(id))return json(res,400,{e:'Number 6 digit hote hobe'});
  if(pw.length<4||pw.length>64)return json(res,400,{e:'Password 4+ character'});
  const f=fails[id]||{n:0,t:0};if(f.n>=10&&Date.now()-f.t<6e5)return json(res,429,{e:'Onek bar bhul. 10 minute pore chesta korun'});
  let u=db.users[id];
  if(!u){if(!name)return json(res,400,{e:'Nam din'});const salt=rnd(8);u=db.users[id]={name,salt,pw:hash(pw,salt),tokens:[],contacts:[]}}
  else if(!crypto.timingSafeEqual(Buffer.from(hash(pw,u.salt)),Buffer.from(u.pw))){fails[id]={n:f.n+1,t:Date.now()};return json(res,401,{e:'Ei number onno kauke deya, ba password bhul'})}
  fails[id]=null;const token=rnd(24);u.tokens.push(token);u.tokens=u.tokens.slice(-10);save();
  json(res,200,{token,id,name:u.name})})}
function upload(req,res,u){
  const fid=rnd(12),fp=path.join(FILES,fid),w=fs.createWriteStream(fp);let n=0,bad=false;
  req.on('data',c=>{n+=c.length;if(n>MAXMB*1048576&&!bad){bad=true;w.destroy();fs.unlink(fp,()=>{});json(res,413,{e:'File boro (max '+MAXMB+' MB)'});req.destroy()}});
  req.pipe(w);w.on('finish',()=>{if(!bad){ups[fid]={u,n};json(res,200,{fid,size:n})}});w.on('error',()=>{})}
function serveFile(req,res,u,fid,dl){
  const m=db.msgs.find(m=>m.file&&m.file.fid===fid&&!m.deleted&&(m.from===u||m.to===u));if(!m)return json(res,404,{e:'nai'});
  const fp=path.join(FILES,fid);fs.stat(fp,(e,st)=>{if(e)return json(res,404,{e:'nai'});
    let s=0,en=st.size-1;const r=/bytes=(\d*)-(\d*)/.exec(req.headers.range||'');
    if(r){if(r[1]!=='')s=+r[1];if(r[2]!=='')en=Math.min(+r[2],en);if(r[1]===''&&r[2]!==''){s=Math.max(0,st.size-+r[2])}}
    if(s>en||s>=st.size){res.writeHead(416);return res.end()}
    const safe=/^(image\/(png|jpe?g|gif|webp)|video\/|audio\/)/.test(m.file.mime||'');
    const h={'content-type':safe?m.file.mime:'application/octet-stream','accept-ranges':'bytes','content-length':en-s+1,'cache-control':'private,max-age=86400','x-content-type-options':'nosniff'};
    if(dl||!safe)h['content-disposition']="attachment; filename*=UTF-8''"+encodeURIComponent(m.file.name);
    if(r){h['content-range']=`bytes ${s}-${en}/${st.size}`;res.writeHead(206,h)}else res.writeHead(200,h);
    fs.createReadStream(fp,{start:s,end:en}).pipe(res)})}
const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x'),p=u.pathname;
  if(req.method==='POST'&&p==='/api/login')return login(req,res);
  if(p.startsWith('/api/')){
    const me=userByToken(req.headers['x-token']||u.searchParams.get('token'));if(!me)return json(res,401,{e:'login lagbe'});
    if(p==='/api/ice')return json(res,200,ICE);
    if(req.method==='POST'&&p==='/api/upload')return upload(req,res,me);
    if(p.startsWith('/api/file/'))return serveFile(req,res,me,p.slice(10).replace(/[^a-f0-9]/g,''),u.searchParams.get('dl'));
    return json(res,404,{e:'nai'})}
  let f=path.join(PUB,p==='/'?'index.html':p);if(!f.startsWith(PUB))return json(res,403,{});
  fs.readFile(f,(e,d)=>{if(e){res.writeHead(404);return res.end('Not found')}res.writeHead(200,{'content-type':MT[path.extname(f)]||'application/octet-stream','cache-control':'no-cache'});res.end(d)})});
const wss=new WebSocketServer({noServer:true,maxPayload:1e6});
srv.on('upgrade',(req,sock,head)=>{const u=new URL(req.url,'http://x'),id=u.pathname==='/ws'&&userByToken(u.searchParams.get('token'));if(!id){sock.destroy();return}wss.handleUpgrade(req,sock,head,w=>conn(w,id))});
function conn(w,me){
  (socks[me]=socks[me]||new Set()).add(w);w.alive=true;w.on('pong',()=>w.alive=true);
  const U=db.users[me];w.send(JSON.stringify({t:'hello',me:{id:me,name:U.name},contacts:U.contacts||[],msgs:visible(me)}));
  const got={};db.msgs.forEach(m=>{if(m.to===me&&!m.dlv){m.dlv=1;(got[m.from]=got[m.from]||[]).push(m.id)}});
  Object.keys(got).forEach(f=>to(f,{t:'dlv',ids:got[f]}));if(Object.keys(got).length)save();
  w.on('message',raw=>{let o;try{o=JSON.parse(raw)}catch(e){return}
    if(o.t==='msg'){
      const dst=String(o.to||'');if(!db.users[dst]||dst===me)return w.send(JSON.stringify({t:'err',e:'Ei number e kono account nei'}));
      const m={id:rnd(6),from:me,to:dst,ts:Date.now(),text:String(o.text||'').slice(0,5000),dlv:online(dst)?1:0,del:[]};
      if(o.file){const up=ups[o.file.fid];if(!up||up.u!==me)return;m.file={fid:o.file.fid,name:String(o.file.name||'file').slice(0,200),size:up.n,mime:String(o.file.mime||'').slice(0,100)};delete ups[o.file.fid]}
      else if(!m.text.trim())return;
      db.msgs.push(m);save();to(me,{t:'msg',m:pub(m)});to(dst,{t:'msg',m:pub(m)})}
    else if(o.t==='del'){const m=db.msgs.find(x=>x.id===o.id&&(x.from===me||x.to===me));if(!m)return;
      if(o.all&&m.from===me){m.deleted=1;m.text='';if(m.file){fs.unlink(path.join(FILES,m.file.fid),()=>{});m.file=null}save();to(m.from,{t:'del',id:m.id});to(m.to,{t:'del',id:m.id})}
      else{if(!m.del.includes(me))m.del.push(me);save();to(me,{t:'gone',id:m.id})}}
    else if(o.t==='delchat'){const w2=String(o.with);db.msgs.forEach(m=>{if(((m.from===me&&m.to===w2)||(m.to===me&&m.from===w2))&&!m.del.includes(me))m.del.push(me)});save();to(me,{t:'chatgone',with:w2})}
    else if(o.t==='contacts'&&Array.isArray(o.list)){U.contacts=o.list.slice(0,500).map(c=>({id:String(c.id).slice(0,6),name:String(c.name||'').slice(0,40)}));save()}
    else if(o.t==='who'&&Array.isArray(o.ids))w.send(JSON.stringify({t:'online',ids:o.ids.filter(online)}));
    else if(o.t==='sig'){const dst=String(o.to);if(online(dst))to(dst,{t:'sig',from:me,data:o.data});else w.send(JSON.stringify({t:'err',e:'Oi person ekhon online na'}))}});
  w.on('close',()=>{socks[me].delete(w)})}
setInterval(()=>wss.clients.forEach(w=>{if(!w.alive)return w.terminate();w.alive=false;w.ping()}),30000);
srv.listen(PORT,()=>console.log('Jiyarul Sharing running on '+PORT));
