'use strict';
/* ---------- 방, 연결, 음성 ---------- */
const NET=(()=>{
const URL0='https://xjteuuudirzoweqchjwb.supabase.co',KEY='sb_publishable_jdWYGxzr0wYhAh6rHbAXcg_EdU_EFrV',ICE={iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]};
let token=null;try{token=localStorage.getItem('aoj-token')}catch(e){}
async function rpc(fn,a,o={}){let r;try{r=await fetch(URL0+'/rest/v1/rpc/'+fn,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({p_token:token,...a}),...o})}catch(e){const x=new Error('인터넷 연결이 잠시 끊겼어요. 다시 해주세요.');x.net=1;throw x}
  const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}if(!r.ok){const x=new Error(j?.message||'잠시 뒤 다시 해주세요.');x.net=r.status>=500;throw x}return j}
let room=null,sid=null,ws=null,wsOk=false,ref=1,beatAt=0,hbAt=0,chkAt=0,fbAt=0,needAt=0,busy=false,cur=null;
const peers={},vol={};let turn=0,mic=null,raw=null,micOnNow=false,an=null,gn=null,buf=null,ac=null,dev='';try{dev=localStorage.getItem('magam-mic')||''}catch(e){}
const isHost=()=>!!room&&room.owner==room.me,seat=s=>room?.seats.find(x=>x.sid==s),hostSid=()=>room?.seats.find(x=>x.n==room.owner)?.sid;
const people=()=>room.seats.map(s=>({id:s.sid,n:s.n,ch:safe(s.ch)}));
/* 줄 */
function connect(){const id=room.id,w=ws=new WebSocket(URL0.replace('http','ws')+'/realtime/v1/websocket?apikey='+KEY+'&vsn=1.0.0');wsOk=false;
  w.onopen=()=>w.send(JSON.stringify({topic:'realtime:tag-'+room?.chan,event:'phx_join',ref:'1',join_ref:'1',payload:{config:{broadcast:{self:false,ack:false},presence:{key:''},private:false}}}));
  w.onmessage=e=>{if(ws!=w)return;let m;try{m=JSON.parse(e.data)}catch(x){return}if(m.event=='phx_reply'&&m.ref=='1'){if(m.payload.status=='ok'){wsOk=true;say({k:'hi'})}else w.close()}else if(m.event=='broadcast'){try{hear(m.payload.payload||{})}catch(x){console.warn(x)}}};
  w.onclose=()=>{if(ws!=w)return;wsOk=false;setTimeout(()=>{if(ws==w&&room&&room.id==id)connect()},1500)}}
function say(o){if(wsOk&&ws.readyState==1)ws.send(JSON.stringify({topic:'realtime:tag-'+room.chan,event:'broadcast',ref:String(++ref),join_ref:'1',payload:{type:'broadcast',event:'m',payload:{...o,from:sid}}}))}
function hear(m){if(!room||m.from==sid||(m.to&&m.to!=sid))return;const f=m.from;if(!seat(f)){beatAt=0;if(m.k!='offer')return}
  if(m.k=='hi'||m.k=='up')beatAt=Math.min(beatAt,now()+Math.random()*.3-3);
  else if(m.k=='bye'){drop(f);gone(f);beatAt=now()-3}
  else if(m.k=='offer')answer(f,m).catch(()=>{});
  else if(m.k=='answer'){const P=peers[f];if(P&&P.g==m.g&&P.pc.signalingState=='have-local-offer')P.pc.setRemoteDescription({type:'answer',sdp:m.sdp}).then(()=>flush(P)).catch(()=>{})}
  else if(m.k=='ice'){const P=peers[f];if(P&&P.g==m.g){P.q.push(m.c);flush(P)}}
  else if(m.k=='start'){if(f==hostSid()||!hostSid())startAs(m)}
  else if(m.k=='over'){if(cur&&f==cur.host&&m.gid==cur.gid)overAs(m)}
  else if(m.k=='need'){if(isHost()&&G.on&&!G.over&&G.mode=='host')say(pack(f))}
  else if(m.k=='c')CHAT.hear(f,m.t);
  else if(m.k=='f')data(f,m.d)}
/* 사람끼리 바로 잇기: 소리와 위치 */
function mk(s,g){drop(s);const pc=new RTCPeerConnection(ICE),P=peers[s]={s,pc,g,t:now(),q:[],el:null,lv:0};P.dc=pc.createDataChannel('g',{negotiated:true,id:0,ordered:false,maxRetransmits:0});P.dc.onmessage=e=>{try{data(s,JSON.parse(e.data))}catch(x){}};
  pc.onicecandidate=e=>{if(e.candidate)say({k:'ice',to:s,g,c:e.candidate.toJSON()})};
  pc.ontrack=e=>{const el=P.el=new Audio();el.autoplay=true;el.srcObject=new MediaStream([e.track]);P.rc=e.receiver;loud(P);el.play().catch(()=>{})};
  pc.onconnectionstatechange=()=>{if(pc.connectionState=='failed'&&peers[s]==P)P.t=-99};return P}
const flush=P=>{if(P.pc.remoteDescription)while(P.q.length)P.pc.addIceCandidate(P.q.shift()).catch(()=>{})};
async function offer(s){const P=mk(s,Math.random().toString(36).slice(2,8)),tr=P.pc.addTransceiver('audio',{direction:'sendrecv'});P.tx=tr.sender;if(mic)P.tx.replaceTrack(mic);await P.pc.setLocalDescription(await P.pc.createOffer());say({k:'offer',to:s,g:P.g,sdp:P.pc.localDescription.sdp})}
async function answer(s,m){const P=mk(s,m.g);await P.pc.setRemoteDescription({type:'offer',sdp:m.sdp});const tr=P.pc.getTransceivers()[0];if(tr){tr.direction='sendrecv';P.tx=tr.sender;if(mic)await P.tx.replaceTrack(mic)}await P.pc.setLocalDescription(await P.pc.createAnswer());flush(P);say({k:'answer',to:s,g:P.g,sdp:P.pc.localDescription.sdp})}
function drop(s){const P=peers[s];if(!P)return;delete peers[s];try{P.pc.close()}catch(e){}if(P.el){P.el.srcObject=null}}
const linked=s=>peers[s]?.dc?.readyState=='open';
/* 잡힌 사람 목소리는 아직 뛰는 사람에게 안 들림 */
const hush=s=>{if(!G.on||G.over||!G.me||!G.me.alive||G.mode=='solo')return false;const p=G.ps.find(p=>p.id==s);return !p||!p.alive};
function loud(P){if(!P.el)return;const m=SET.vo.m||hush(P.s),v=(vol[seat(P.s)?.n]??1)*SET.vo.v;if(P.el.muted!=m)P.el.muted=m;if(P.el.volume!=v)P.el.volume=v}
async function setMic(on,id){if(id!=null){dev=id;try{localStorage.setItem('magam-mic',id)}catch(e){}}const my=++turn;
  /* 끌 때는 마이크를 완전히 놓아 줌: 붙잡고 있으면 이어폰이 통화 모드로 남아 게임 소리가 안 돌아옴 */
  if(!on){freeMic();for(const P of Object.values(peers))P.tx?.replaceTrack(null).catch(()=>{});wake();return}
  if(!mic||id!=null||raw?.readyState=='ended'){const h=!SET.mic.hp,c={echoCancellation:h,noiseSuppression:h,autoGainControl:h};if(raw){raw.onended=null;raw.stop()}let st;try{st=await navigator.mediaDevices.getUserMedia({audio:dev?{...c,deviceId:{exact:dev}}:c})}catch(e){if(dev&&e.name!='NotAllowedError')st=await navigator.mediaDevices.getUserMedia({audio:c});else throw e}
    if(!room||my!=turn){st.getTracks().forEach(t=>t.stop());return}mic?.stop();raw=st.getAudioTracks()[0];ac=ac||new AudioContext();ac.resume();an=ac.createAnalyser();an.fftSize=512;buf=new Float32Array(512);gn=ac.createGain();gn.gain.value=SET.mic.v/.6;const ds=ac.createMediaStreamDestination();ac.createMediaStreamSource(st).connect(gn);gn.connect(an);gn.connect(ds);mic=ds.stream.getAudioTracks()[0];for(const P of Object.values(peers))P.tx?.replaceTrack(mic)}
  micOnNow=true;wake()}
function freeMic(){micOnNow=false;mic?.stop();raw?.stop();mic=raw=an=gn=null}
function level(){if(!micOnNow||!an)return 0;an.getFloatTimeDomainData(buf);let s=0;for(const v of buf)s+=v*v;return Math.sqrt(s/buf.length)}
/* 판 주고받기 */
const r2=v=>Math.round(v*100)/100;
function pack(to){return{k:'start',to,gid:G.gid,host:sid,map:MAPK,fp:G.fp?1:0,secs:LIMIT,head:r2(G.head),t:r2(G.t),ps:G.ps.map(p=>[p.id,p.n,p.ch,r2(p.x),r2(p.y),p.tag?1:0,p.bot?1:0,p.alive?-1:r2(p.at)])}}
function start(){if(!isHost()||G.on)return;const l=people(),total=room.bots?Math.max(l.length,room.max):l.length;if(total<2)throw new Error('혼자서는 시작할 수 없어요. 친구가 들어오길 기다리거나, 방 설정에서 빈자리를 컴퓨터로 채워 주세요.');
  const k=(room.map||1+Math.floor(Math.random()*MAPS.length))-1;loadMap(k);/* 마감요정은 모두 같은 확률로 무작위 */const ps=makePlayers(l,total,null);begin({mode:'host',fp:room.fp,map:k,secs:room.secs,ps,me:sid,gid:Date.now()});cur={gid:G.gid,host:sid};say(pack());beat(true)}
function startAs(m){if(G.on&&G.gid==m.gid||!MAPS[m.map])return;cur={gid:m.gid,host:m.from};const ps=m.ps.slice(0,10).map(a=>({id:String(a[0]),n:String(a[1]).slice(0,20),ch:safe(a[2]),x:+a[3],y:+a[4],tag:!!a[5],bot:!!a[6],alive:a[7]<0,at:Math.max(0,+a[7])}));if(!ps.some(p=>p.tag))return;
  begin({mode:'client',fp:!!m.fp,map:m.map|0,secs:+m.secs,head:+m.head,t:+m.t,ps,me:sid,gid:m.gid});if(G.me&&!G.me.alive)G.watch=alive()[0]||G.T;if(G.head<=0)G.morph=-9}
function over(w,why){say({k:'over',gid:G.gid,w,why,t:r2(G.t),al:G.ps.map(p=>p.alive?-1:r2(p.at))});beat(false)}
function overAs(m){if(!G.on||G.over)return;G.t=+m.t;m.al.forEach((a,i)=>{const p=G.ps[i];if(!p)return;if(a>=0)kill(p,a);else p.alive=true});finish(m.w=='tag'?'tag':'run',m.why)}
function gone(s){G.left?.add(s);if(!G.on||G.over)return;if(G.mode=='client'){if(cur&&s==cur.host)finish('run','host');return}if(G.mode!='host')return;const p=G.ps.find(p=>p.id==s);if(!p||!p.alive)return;if(p.tag)finish('run','left');else kill(p)}
function push(){if(!room)return;let d;if(G.mode=='host')d={s:[G.gid,r2(G.head),r2(G.t),G.ps.map(p=>[r2(rx(p)),r2(ry(p)),r2(p.vx),r2(p.vy),r2(p.fx),r2(p.fy),p.alive?-1:r2(p.at)])]};else{const p=G.me;if(!p||!p.alive)return;d={p:[G.gid,r2(p.x),r2(p.y),r2(p.vx),r2(p.vy),r2(p.fx),r2(p.fy)]}}
  const t=JSON.stringify(d);let miss=false;for(const s of room.seats){if(s.sid==sid)continue;if(linked(s.sid)){const c=peers[s.sid].dc;if(c.bufferedAmount<20000)c.send(t)}else if(G.mode=='host'||s.sid==cur?.host)miss=true}
  if(miss&&now()-fbAt>.2){fbAt=now();say({k:'f',d})}}
function put(p,a){const n=a.map(Number);if(n.some(v=>!isFinite(v))||n[0]<0||n[1]<0||n[0]>=W||n[1]>=H||solid[I(Math.floor(n[0]),Math.floor(n[1]))])return;[p.tx,p.ty,p.vx,p.vy,p.fx,p.fy]=n;p.nt=now()}
function data(f,d){if(!G.on||G.mode=='solo')return;
  if(d.p){if(d.p[0]!=G.gid)return;const p=G.ps.find(p=>p.id==f);if(p&&p.remote&&!p.bot&&p.alive){put(p,d.p.slice(1,7));p.own=now()}}
  if(d.s&&G.mode=='client'&&f==cur?.host&&d.s[0]==G.gid&&!G.over){const[,h,t,l]=d.s;if(h<=0&&G.head>0)morph();else if(h>0&&Math.abs(h-G.head)>.15)G.head=h;if(Math.abs(t-G.t)>.15)G.t=t;l.forEach((a,i)=>{const p=G.ps[i];if(!p)return;if(a[6]>=0)return kill(p,a[6]);if(p.remote&&!(p.own&&now()-p.own<.3))put(p,a.slice(0,6))})}}
/* 방 */
async function beat(playing){if(!room||busy&&playing==null)return;busy=true;beatAt=now();const id=room.id;try{const r=await rpc('aoj_tag_beat',{p_room:id,p_sid:sid,p_playing:playing??null});if(room&&room.id==id)sync(r)}catch(e){if(!e.net&&room&&room.id==id)close(e.message)}finally{busy=false}}
function sync(r){const old=room;room=r;for(const s of r.seats)if(!old.seats.some(x=>x.n==s.n))CHAT.sys(s.n+' 님이 들어왔어요');for(const s of old.seats)if(!r.seats.some(x=>x.n==s.n))CHAT.sys(s.n+' 님이 나갔어요');for(const s of old.seats)if(!r.seats.some(x=>x.sid==s.sid)){drop(s.sid);gone(s.sid)}if(cur&&G.on&&!G.over&&G.mode=='client'&&hostSid()!=cur.host)finish('run','host');if(JSON.stringify(old)!=JSON.stringify(r))UI.room()}
function enter(r){room=r;sid=r.seats.find(s=>s.n==r.me).sid;beatAt=now();cur=null;CHAT.clear();CHAT.sys('방에 들어왔어요. 여기 채팅은 이 방 사람들만 볼 수 있어요.');connect();UI.go('room')}
function close(msg){const r=room;if(!r)return;if(G.on){G.on=false;G.over=null;G.gid=0}room=null;const w=ws;ws=null;try{w?.close()}catch(e){}Object.keys(peers).forEach(drop);turn++;freeMic();wake();cur=null;ui(true);UI.go('home',msg)}
function leave(quiet){if(!room)return;const a={p_room:room.id,p_sid:sid};say({k:'bye'});rpc('aoj_tag_leave',a,{keepalive:true}).catch(()=>{});if(!quiet)setTimeout(()=>close(),60)}
addEventListener('pagehide',()=>leave(true));addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
TICK=()=>{if(document.hidden)advance(.4);if(!room)return;const t=now();
  if(t-hbAt>25){hbAt=t;if(wsOk&&ws.readyState==1)ws.send(JSON.stringify({topic:'phoenix',event:'heartbeat',ref:String(++ref),payload:{}}))}
  if(t-beatAt>4&&!busy)beat();
  if(t-chkAt>.12){chkAt=t;for(const P of Object.values(peers)){loud(P);const q=P.rc?.getSynchronizationSources?.()[0];P.lv=q?.audioLevel||0}
    if(wsOk)for(const s of room.seats){if(s.sid==sid)continue;const P=peers[s.sid];if(sid<s.sid&&(!P||(P.pc.connectionState!='connected'&&t-P.t>9))){offer(s.sid).catch(()=>{})}}
    if(room.playing&&!isHost()&&!G.on&&wsOk&&t-needAt>1.5){needAt=t;say({k:'need'})}UI.talk()}};
return{rpc,hush,seat,push,over,start,leave,setMic,enter,get room(){return room},get sid(){return sid},isHost,linked,vol,peers,say,beat,
  get mic(){return micOnNow},get dev(){return dev},get label(){return raw?.label||''},again(){return micOnNow?setMic(true,dev):Promise.resolve()},gain(v){if(gn)gn.gain.value=v/.6},get token(){return token},set token(v){token=v},
  talking:id=>!!room&&(id==sid?level()>.012:!!peers[id]&&peers[id].lv>.015&&!peers[id].el?.muted)}})();

/* ---------- 방 채팅: 저장하지 않고 지금 방에 있는 사람에게만 보냄 ---------- */
const CHAT=(()=>{const box=$('#chat'),log=$('#cLog'),inp=$('#cIn');let L=[],sent=0;const rate={};
const line=(h,c)=>{const d=document.createElement('div');d.className=c||'';d.innerHTML=h;const end=log.scrollHeight-log.scrollTop-log.clientHeight<40;log.append(d);while(log.children.length>80)log.firstChild.remove();if(end||c=='mine')log.scrollTop=1e6;setTimeout(()=>d.classList.add('old'),9000)};
const text=t=>String(t??'').replace(/\s+/g,' ').trim().slice(0,120),dead=id=>{if(!G.on||G.over||G.mode=='solo')return false;const p=G.ps.find(p=>p.id==id);return!p||!p.alive};
function hear(f,t){t=text(t);const s=NET.seat(f);if(!t||!s||NET.hush(f))return;const n=now(),r=rate[f]=(rate[f]||[]).filter(x=>n-x<5);if(r.length>=8)return;r.push(n);line(`<b>${esc(s.n)}${dead(f)?' (관전)':''}</b>${esc(t)}`)}
function send(){const t=text(inp.value);if(!t||now()-sent<.35||!NET.room)return false;sent=now();inp.value='';NET.say({k:'c',t});line(`<b>${esc(NET.room.me)}${dead(NET.sid)?' (관전)':''}</b>${esc(t)}`,'mine');return true}
const open=v=>{box.classList.toggle('open',v);if(v){for(const k in keys)keys[k]=false;inp.placeholder=dead(NET.sid)?'관전하는 사람끼리 말하기':'방 사람들에게 말하기';inp.focus();log.scrollTop=1e6}else inp.blur()};
$('#cForm').onsubmit=e=>{e.preventDefault();const ok=send();if(box.classList.contains('play'))open(false);else if(ok)inp.focus()};
addEventListener('keydown',e=>{if(e.isComposing||e.keyCode==229)return;if(!box.classList.contains('play')||box.hidden)return;if(e.code=='Escape'&&box.classList.contains('open')){open(false);return}if((e.code=='Enter'||e.code=='NumpadEnter')&&!e.target.matches('input,button')){e.preventDefault();open(true)}});
inp.onblur=()=>{if(box.classList.contains('play'))setTimeout(()=>{if(document.activeElement!=inp)box.classList.remove('open')},120)};
/* 방 화면에서는 안쪽에, 게임 중에는 왼쪽 아래에 */
function place(slot){const f=document.activeElement==inp;if(slot){box.className='';slot.append(box)}else{box.className='play';document.body.insertBefore(box,$('#ui'))}box.hidden=!NET.room;log.scrollTop=1e6;if(f&&slot)inp.focus()}
return{hear,sys:t=>line(esc(t),'sys'),clear:()=>{log.innerHTML='';inp.value=''},place}})();

/* ---------- 화면 ---------- */
const TIMES=[60,120,180,300,420,600],mapName=k=>k?MAPS[k-1]?.name||'새로운 맵 (새로고침해 주세요)':'아무 맵이나';
let page='home';
function ui(v){$('#ui').hidden=!v;$('#hud').hidden=v;if(v){$('#msg').textContent=lastMsg='';$('#hint').hidden=true;$('#hint').dataset.h='';UI.show()}else{document.activeElement?.blur();CHAT.place(null);UI.hudBtns();if(NET.room)CHAT.sys('엔터 키를 누르면 채팅할 수 있어요')}}
const UI=(()=>{
const P=$('#panel');let note='',rooms=null,me=null,timer=0,solo={role:'any',map:0,fp:0},form={title:'',max:8,secs:180,map:0,bots:false,fp:0},copied=0;
const av=(id,ch,fy,k)=>{const c=$(id);if(!c)return;const a=avatar(safe(ch),'down',0,fy),q=c.getContext('2d');c.width=a.w;c.height=a.h;q.drawImage(a.c,0,0)};
const seg=(name,l,cur)=>`<div class="seg" data-seg="${name}">${l.map(([v,t])=>`<button type="button" data-v="${v}" aria-pressed="${v==cur}">${t}</button>`).join('')}</div>`;
const maps=cur=>`<div class="maps" data-seg="map">${Array.from({length:MAPS.length+1},(_,k)=>k).map(k=>`<button type="button" data-v="${k}" aria-pressed="${k==cur}"><canvas width="150" height="98" data-map="${k}"></canvas><span>${mapName(k)}</span></button>`).join('')}</div>`;
const FPS=[[0,'위에서 보기'],[1,'1인칭']];
const thumbs=()=>P.querySelectorAll('[data-map]').forEach(c=>mapThumb(c,+c.dataset.map));
const wire=o=>P.querySelectorAll('[data-seg]').forEach(s=>s.onclick=e=>{const b=e.target.closest('button');if(!b)return;const v=b.dataset.v;o[s.dataset.seg]=isNaN(v)?v:+v;s.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x==b))});
const on=(id,f)=>{const b=$(id);if(b)b.onclick=async()=>{b.disabled=true;try{await f()}catch(e){say(e.message)}finally{b.disabled=false}}};
const say=t=>{note=t||'';const n=$('#note');if(n){n.textContent=note;n.hidden=!note}};
const noteH=()=>`<p id="note" role="alert" ${note?'':'hidden'}>${esc(note)}</p>`;
const result=()=>{const r=G.result;if(!r)return'';return`<div class="res"><b>${esc(r.t)}</b><span>${esc(r.s)}</span></div>`};
function home(){P.className='';P.innerHTML=`<div class="top"><div class="who2"><canvas id="fa"></canvas><canvas id="fb"></canvas></div><div><h1>마감을 피하라</h1><p>한 명이 마감요정으로 변신해서 쫓아와요. 방향키로 달리고, 문 앞에서 F를 눌러 집 안으로 숨으세요.</p></div></div>${noteH()}${matchMedia('(hover:none) and (pointer:coarse)').matches?'<p>방향키와 F 키가 필요해서 휴대폰에서는 구경만 할 수 있어요. 컴퓨터로 들어와 주세요.</p>':''}
  <div class="acts"><button type="button" class="pri" id="bMake" ${me?'':'disabled'}>방 만들기</button><button type="button" id="bSolo">혼자 연습하기</button><button type="button" id="bSnd">설정</button><a class="btn" href="index.html">홈페이지로</a></div>
  <h2>열린 방</h2><div id="rooms"></div>`;
  av('#fa',MINE.ch,false);av('#fb',MINE.ch,true);on('#bMake',()=>{note='';form={title:me.n+' 님의 방',max:8,secs:180,map:0,bots:false,fp:0};go('make')});on('#bSnd',()=>openSet(true));on('#bSolo',()=>{note='';go('solo')});list();refresh()}
function list(){const el=$('#rooms');if(!el)return;if(!me){el.innerHTML=`<p class="empty">${NET.token&&rooms==null?'방을 찾고 있어요.':'홈페이지에서 로그인하면 방을 만들고 친구들과 같이 할 수 있어요. 혼자 연습은 지금 바로 돼요.'}</p>`;return}
  el.innerHTML=rooms.length?rooms.map(r=>`<div class="rm"><canvas width="96" height="62" data-map="${r.map|0}"></canvas><div><b>${esc(r.title)}</b><span>${esc(r.owner)} 님 · ${mapName(r.map|0)} · ${r.secs/60}분${r.fp?' · 1인칭':''}${r.playing?' · 게임 중':''}</span></div><em>${r.n}/${r.max}</em><button type="button" data-join="${esc(r.id)}" ${r.n>=r.max?'disabled':''}>${r.n>=r.max?'가득 참':r.playing?'구경하기':'들어가기'}</button></div>`).join(''):'<p class="empty">아직 열린 방이 없어요. 첫 번째 방을 만들어 보세요.</p>';
  thumbs();el.querySelectorAll('[data-join]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await join(b.dataset.join)}catch(e){say(e.message);refresh()}})}
async function join(id){NET.enter(await NET.rpc('aoj_tag_join',{p_room:id}))}
async function refresh(){if(!NET.token){return list()}try{const r=await NET.rpc('aoj_tag_list',{}),first=!me;me={n:r.me,ch:safe(r.ch)};MINE={n:r.me,ch:me.ch};rooms=r.rooms;if(page=='home'){if(first){const b=$('#bMake');if(b)b.disabled=false;av('#fa',MINE.ch,false);av('#fb',MINE.ch,true)}list()}}catch(e){if(!e.net){NET.token=null;me=null}rooms=rooms||[];if(page=='home')list()}}
setInterval(()=>{if(page=='home'&&!$('#ui').hidden&&!document.hidden&&NET.token)refresh()},4000);
function make(edit){P.className='';P.innerHTML=`<h1>${edit?'방 설정':'방 만들기'}</h1>${noteH()}<label class="fl">방 제목<input id="fT" maxlength="30" autocomplete="off" value="${esc(form.title)}"></label>
  <div class="two"><fieldset><legend>인원수</legend><div class="step"><button type="button" id="nM" aria-label="한 명 줄이기">−</button><output id="nN">${form.max}명</output><button type="button" id="nP" aria-label="한 명 늘리기">+</button></div></fieldset><fieldset><legend>게임 시간</legend>${seg('secs',TIMES.map(s=>[s,s/60+'분']),form.secs)}</fieldset></div>
  <fieldset><legend>보기</legend>${seg('fp',FPS,form.fp)}<p class="fpn">1인칭을 고르면 이 방은 모두 1인칭으로 해요. WASD로 움직이고 마우스로 둘러봐요.</p></fieldset>
  <fieldset><legend>맵</legend>${maps(form.map)}</fieldset><label class="ck"><input type="checkbox" id="fB" ${form.bots?'checked':''}>빈자리를 컴퓨터로 채우기</label>
  <div class="acts"><button type="button" class="pri" id="bOk">${edit?'저장하기':'만들기'}</button><button type="button" id="bBack">취소</button></div>`;thumbs();wire(form);
  const n=d=>{form.max=Math.min(10,Math.max(edit?Math.max(2,NET.room.seats.length):2,form.max+d));$('#nN').textContent=form.max+'명'};$('#nM').onclick=()=>n(-1);$('#nP').onclick=()=>n(1);$('#fT').oninput=e=>form.title=e.target.value;$('#fB').onchange=e=>form.bots=e.target.checked;
  on('#bOk',async()=>{let r=await NET.rpc('aoj_tag_make',{p_room:edit?NET.room.id:null,p_title:form.title,p_max:form.max,p_secs:form.secs,p_map:form.map,p_bots:form.bots});if(!!r.fp!=!!form.fp)r=await NET.rpc('aoj_tag_fp',{p_room:r.id,p_fp:!!form.fp});note='';if(edit){NET.say({k:'up'});go('room');NET.beat()}else{G.result=null;NET.enter(r)}});on('#bBack',()=>{note='';go(edit?'room':'home')})}
function soloP(){P.className='';P.innerHTML=`<h1>혼자 연습하기</h1>${G.mode=='solo'?result():''}<fieldset><legend>내 역할</legend>${seg('role',[['any','무작위'],['run','도망치기'],['tag','마감요정 되기']],solo.role)}</fieldset><fieldset><legend>보기</legend>${seg('fp',FPS,solo.fp)}<p class="fpn">1인칭은 WASD로 움직이고 마우스로 둘러봐요. 문은 F키예요.${V3?'':' 지금 이 기기에서는 입체 화면이 안 켜져서 위에서 보기만 할 수 있어요.'}</p></fieldset><fieldset><legend>맵</legend>${maps(solo.map)}</fieldset><div class="acts"><button type="button" class="pri" id="bGo">시작하기</button><button type="button" id="bBack">뒤로</button></div>`;thumbs();wire(solo);
  $('#bGo').onclick=()=>{const k=(solo.map||1+Math.floor(Math.random()*MAPS.length))-1;loadMap(k);begin({mode:'solo',fp:solo.fp,map:k,secs:180,ps:makePlayers([{id:'me',...MINE}],8,solo.role=='tag'?'me':solo.role=='run'?'bot':null),me:'me',gid:Date.now()})};on('#bBack',()=>{G.result=null;go('home')})}
function room(){const r=NET.room;if(!r||page!='room'||$('#ui').hidden)return;const h=NET.isHost(),need=!r.bots&&r.seats.length<2;P.className='wide';const keep=document.activeElement==$('#cIn');CHAT.place(null);
  P.innerHTML=`<div class="rt"><div><h1>${esc(r.title)}</h1><p>${mapName(r.map)} · ${r.secs/60}분 · ${r.seats.length}/${r.max}명${r.fp?' · 1인칭':''}${r.bots?' · 빈자리는 컴퓨터':''}</p>${r.fp?`<p class="fpn">WASD로 움직이고 마우스로 둘러봐요. 문은 F키예요.${h?'':' 게임이 시작되면 화면을 한 번 눌러 주세요.'}${V3?'':' 지금 이 기기에서는 입체 화면이 안 켜져서 위에서 보는 화면으로 나와요.'}</p>`:''}</div><button type="button" id="bInv">초대 주소 복사</button></div>${noteH()}${G.mode!='solo'?result():''}
  <div class="rb"><div class="seats">${r.seats.map((s,i)=>`<div class="st" data-sid="${esc(s.sid)}"><canvas data-i="${i}"></canvas><div class="nm"><b>${esc(s.n)}</b>${s.n==r.owner?'<i>방장</i>':''}${s.sid==NET.sid?'<i>나</i>':''}<span class="wave"></span></div>${s.sid==NET.sid?'':`<input type="range" min="0" max="1" step="0.05" value="${NET.vol[s.n]??1}" data-vol="${esc(s.n)}" aria-label="${esc(s.n)} 님 소리 크기">${h?`<button type="button" class="mini" data-kick="${esc(s.n)}">내보내기</button>`:''}`}</div>`).join('')}<div class="cbox" id="cSlot"></div></div>
  <div class="side"><canvas width="300" height="196" data-map="${r.map}"></canvas><div class="vo"><b>음성채팅</b><button type="button" id="bMic" class="${NET.mic?'on':''}">${NET.mic?'마이크 끄기':'마이크 켜기'}</button><button type="button" id="bSnd">소리 설정</button><select id="sMic" aria-label="마이크 고르기" hidden></select><small>게임 중에 잡힌 사람의 목소리와 채팅은 아직 뛰는 사람에게 전해지지 않아요.</small></div></div></div>
  <div class="acts">${h?`<button type="button" class="pri" id="bGo" ${need?'disabled':''}>${need?'한 명 더 들어오면 시작할 수 있어요':'게임 시작'}</button><button type="button" id="bSet">방 설정</button>`:`<div class="wait">${r.playing?'게임에 들어가는 중이에요':'방장이 시작하길 기다리고 있어요'}</div>`}<button type="button" id="bOut">나가기</button></div>`;
  thumbs();P.querySelectorAll('[data-i]').forEach(c=>{const a=avatar(safe(r.seats[c.dataset.i].ch),'down',0,false);c.width=a.w;c.height=a.h;c.getContext('2d').drawImage(a.c,0,0)});
  P.querySelectorAll('[data-vol]').forEach(x=>x.oninput=()=>{NET.vol[x.dataset.vol]=+x.value});P.querySelectorAll('[data-kick]').forEach(b=>b.onclick=async()=>{if(b.dataset.sure){try{await NET.rpc('aoj_tag_kick',{p_room:r.id,p_nick:b.dataset.kick});NET.say({k:'up'});NET.beat()}catch(e){say(e.message)}}else{b.dataset.sure=1;b.textContent='정말 내보내기'}});
  on('#bGo',()=>{note='';NET.start()});on('#bSet',()=>{note='';form={title:r.title,max:r.max,secs:r.secs,map:r.map,bots:r.bots,fp:r.fp?1:0};go('edit')});on('#bOut',()=>NET.leave());on('#bMic',micBtn);on('#bSnd',()=>openSet(true));
  on('#bInv',async()=>{const u=location.origin+location.pathname+'?room='+r.id;try{await navigator.clipboard.writeText(u);$('#bInv').textContent='복사했어요'}catch(e){say('이 주소를 보내 주세요: '+u)}});CHAT.place($('#cSlot'));if(keep)$('#cIn').focus();mics()}
async function mics(){const s=$('#sMic');if(!s||!NET.mic)return;const l=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput'&&d.label&&d.deviceId!='communications');if(l.length<2)return;s.innerHTML=l.map(d=>`<option value="${esc(d.deviceId)}" ${d.deviceId==NET.dev?'selected':''}>${esc(d.label)}</option>`).join('');s.hidden=false;s.onchange=()=>NET.setMic(true,s.value).catch(()=>say('이 마이크를 쓸 수 없어요.'))}
async function micBtn(){if(!navigator.mediaDevices?.getUserMedia)throw new Error('이 브라우저에서는 마이크를 쓸 수 없어요.');try{await NET.setMic(!NET.mic)}catch(e){throw new Error(e.name=='NotAllowedError'?'마이크 사용을 허용해 주세요. 주소창 왼쪽 단추에서 바꿀 수 있어요.':'마이크를 찾지 못했어요.')}finally{hudBtns()}const b=$('#bMic');if(b){b.textContent=NET.mic?'마이크 끄기':'마이크 켜기';b.classList.toggle('on',NET.mic)}mics()}
function hudBtns(){const n=!!NET.room;$('#chat').hidden=!n;applySet();$('#hOut').textContent='나가기';delete $('#hOut').dataset.sure}
VOICE.room=()=>!!NET.room;VOICE.mic=()=>!!NET.mic;VOICE.toggle=micBtn;VOICE.gain=NET.gain;VOICE.again=()=>NET.again();VOICE.label=()=>NET.label;
$('#hOut').onclick=e=>{const b=e.target;b.blur();if(!b.dataset.sure){b.dataset.sure=1;b.textContent='정말 나가기';setTimeout(()=>{delete b.dataset.sure;b.textContent='나가기'},2500);return}if(NET.room)NET.leave();else{G.on=false;G.gid=0;G.result=null;ui(true)}};
function talk(){if(page!='room'||$('#ui').hidden)return;P.querySelectorAll('.st').forEach(e=>{e.classList.toggle('talk',NET.talking(e.dataset.sid))})}
function show(){if(page!='room')CHAT.place(null),$('#chat').hidden=true;({home,make:()=>make(false),edit:()=>make(true),solo:soloP,room})[page]()}
function go(p,m){page=p;if(m!=null)note=m;if(!$('#ui').hidden)show()}
async function boot(){const q=new URLSearchParams(location.search).get('room');await refresh();if(q){history.replaceState(null,'',location.pathname);if(me)try{await join(q)}catch(e){say(e.message)}else say('홈페이지에서 로그인한 다음 초대 주소를 다시 눌러 주세요.')}}
return{go,show,room,talk,hudBtns,boot}})();
loadMap(0);size();ui(true);UI.boot();requestAnimationFrame(()=>{last=performance.now();loop()});
import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js').then(initV).catch(e=>console.warn(e)).finally(ready);
