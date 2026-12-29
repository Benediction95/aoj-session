/* 레코딩 룸: 디렉터 · 연주자 · 관전 2명
   연주자의 화면이 가운데 역할을 해요. 연주자 컴퓨터의 AOJ Recorder 와 주고받고, 나머지 사람과는 브라우저끼리 바로 연결돼요. */
'use strict';
const SB={url:'https://xjteuuudirzoweqchjwb.supabase.co',key:'sb_publishable_jdWYGxzr0wYhAh6rHbAXcg_EdU_EFrV'};
const ICE={iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]};
const MAC=/^Mac/.test(navigator.platform)&&!(navigator.maxTouchPoints>1),APP_URL='https://github.com/Benediction95/aoj-session/releases/latest/download/'+(MAC?'AOJ-Recorder-Mac.dmg':'AOJ-Recorder.exe');
const ROLE={director:'디렉터',player:'연주자',viewer:'관전'},$=q=>document.querySelector(q),sleep=t=>new Promise(r=>setTimeout(r,t));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mem={get(k,d){try{return JSON.parse(localStorage.getItem('aoj-room-'+k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem('aoj-room-'+k,JSON.stringify(v))}catch(e){}}};
let TOKEN=null;try{TOKEN=localStorage.getItem('aoj-token')}catch(e){}
function tell(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(tell.t);tell.t=setTimeout(()=>{t.hidden=true},4500)}
async function rpc(fn,a,keep){let r;try{r=await fetch(SB.url+'/rest/v1/rpc/'+fn,{method:'POST',keepalive:!!keep,headers:{'Content-Type':'application/json',apikey:SB.key},body:JSON.stringify({p_token:TOKEN,...a})})}catch(e){throw new Error('인터넷 연결을 확인해 주세요.')}
  const t=await r.text();let j=null;try{j=t?JSON.parse(t):null}catch(e){}if(!r.ok)throw new Error(j?.message||'잠시 뒤 다시 해 주세요.');return j}
const who=s=>`<span class="who r-${s.role} ${s.on?'on':''}"><i></i>${esc(s.nick)} <small class="dim">${ROLE[s.role]}</small></span>`;

/* 내 세팅은 계정에 저장해서 어느 컴퓨터에서 들어와도 그대로 나와요 */
const PR={d:null,dirty:false,
  async load(){let d=null;try{d=await rpc('aoj_rec_prefs_get',{});this.net=true}catch(e){this.net=false;d=mem.get('prefs')}
    if(!d){d=mem.get('prefs')||{};d.set??={};try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i),m=/^aoj-room-set-(.*)-(\w+)$/.exec(k||'');if(m)d.set[m[1]+'|'+m[2]]??=JSON.parse(localStorage.getItem(k))}}catch(e){}d.inst??=mem.get('inst');if(this.net&&Object.keys(d.set).length)this.save(d)}
    d.set??={};this.d=d},
  save(d){if(d)this.d=d;mem.set('prefs',this.d);this.dirty=true;clearTimeout(this.t);this.t=setTimeout(()=>this.flush(),900)},
  flush(keep){if(!this.dirty||!this.d)return;this.dirty=false;clearTimeout(this.t);const k=Object.keys(this.d.set);while(k.length>30)delete this.d.set[k.shift()];rpc('aoj_rec_prefs_set',{p_data:this.d},keep).catch(e=>{this.dirty=true;if(!keep&&!this.told){this.told=1;tell('세팅을 계정에 저장하지 못했어요. 이 컴퓨터에는 남아 있어요.')}})}};

/* ---------- 말하기용 마이크: 없음 · 인터페이스 입력 · USB나 C타입 마이크 ---------- */
const MIC={list:[],blocked:false,an:null,
  async scan(ask){if(!navigator.mediaDevices)return;try{let L=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput');
      if(ask&&(!L.length||!L[0].label)){try{(await navigator.mediaDevices.getUserMedia({audio:true})).getTracks().forEach(t=>t.stop());this.blocked=false}catch(e){this.blocked=e.name=='NotAllowedError'}L=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput')}
      this.list=L.filter(d=>d.label&&d.deviceId!='default'&&d.deviceId!='communications').map(d=>({id:d.deviceId,label:d.label}))}catch(e){}},
  /* 컴퓨터마다 번호가 달라서 이름으로도 찾음 */
  find(t){return this.list.find(d=>d.id==t.id)||this.list.find(d=>d.label==t.label)},
  val(t){return !t||t=='no'?'no':t.in?'in:'+t.in:t.label?'pc:'+(this.find(t)?.id??'?'):'pc:'},
  read(v){if(v=='no')return'no';if(v.startsWith('in:'))return{in:+v.slice(3)};const d=this.list.find(d=>d.id==v.slice(3));return d?{id:d.id,label:d.label}:{id:'',label:''}},
  name(d){return d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i,'')},
  html(t,ins,tracks){const v=this.val(t),o=(x,n)=>`<option value="${esc(x)}" ${x==v?'selected':''}>${esc(n)}</option>`;
    return o('no','없음')+(ins?`<optgroup label="인터페이스 입력">${Array.from({length:ins},(_,i)=>{const k=tracks?.find(k=>k.ch.includes(i+1));return o('in:'+(i+1),`입력 ${i+1}`+(k?` (${k.name} 녹음 마이크)`:''))}).join('')}</optgroup>`:'')
      +`<optgroup label="USB, C타입, 컴퓨터 마이크">${o('pc:','컴퓨터 기본 마이크')}${this.list.map(d=>o('pc:'+d.id,this.name(d))).join('')}${v=='pc:?'?o('pc:?',this.name(t)+' (지금 연결되지 않음)'):''}</optgroup>`},
  stop(){R?.mic?.getTracks().forEach(t=>{t.onended=null;t.stop()});if(R)R.mic=null;try{this.cx?.close()}catch(e){}this.cx=null;this.an=null},
  async open(t){if(!R)return false;this.stop();if(!t||t=='no'||t.in)return true;const d=t.label?this.find(t):null;if(t.label&&!d){tell(`"${this.name(t)}" 마이크를 찾지 못했어요. 꽂으면 저절로 다시 켜져요.`);this.lost=true;return false}
    try{const r=R,m=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,...(d?{deviceId:{exact:d.id}}:{})}});if(R!==r){m.getTracks().forEach(t=>t.stop());return false}
      R.mic=m;this.lost=false;this.blocked=false;m.getAudioTracks()[0].enabled=!R.mute;m.getAudioTracks()[0].onended=()=>{if(!R)return;this.lost=true;tell('말하기용 마이크가 빠졌어요. 다시 꽂으면 저절로 켜져요.');micUi()};
      this.cx=new AudioContext();const a=this.an=this.cx.createAnalyser();a.fftSize=1024;this.cx.createMediaStreamSource(m).connect(a);return true}
    catch(e){this.blocked=e.name=='NotAllowedError';tell(this.blocked?'마이크가 막혀 있어요. 주소창 왼쪽 단추를 눌러 마이크를 허용해 주세요.':'마이크를 열 수 없어요. 다른 프로그램이 쓰고 있는지 확인해 주세요.');return false}},
  level(){if(!this.an)return 0;const x=this.x??=new Float32Array(1024);this.an.getFloatTimeDomainData(x);let m=0;for(const v of x)m=Math.max(m,Math.abs(v));return m},
  get(){return R.role=='player'?W.s?.talk:PR.d.talk??{id:'',label:''}},
  /* 고른 마이크로 바로 바꿈 (방 안에서도) */
  async use(t,keep){if(!keep){if(R.role=='player'){W.s.talk=t;W.save()}else{PR.d.talk=t;PR.save()}}R.mute=false;await this.open(t);if(!R)return;
    if(R.role=='player'){HUB.setMic();HUB.send({t:'set',cfg:{talk_in:t?.in?t.in-1:255}})}else R.peers[pl()?.nick]?.mic?.replaceTrack(R.mic?.getAudioTracks()[0]||null);micUi()}};
navigator.mediaDevices?.addEventListener?.('devicechange',()=>{clearTimeout(MIC.t);MIC.t=setTimeout(async()=>{if(!R||R.role=='viewer')return;const was=MIC.list.length;await MIC.scan();if(!R)return;if(MIC.list.length>was)tell('새 마이크를 찾았어요. 목록에서 고를 수 있어요.');
  if(MIC.lost&&MIC.find(MIC.get()))await MIC.use(MIC.get(),true);if(R.role=='player'&&!HUB.in&&HUB.raw){HUB.send({t:'scan'});W.draw(true)}else tkUi()},600)});
setInterval(()=>{const e=$('#tkM');if(e&&R)e.style.transform=`scaleX(${bar(R.mute?0:Math.max(MIC.level(),A.tlv||0))})`},70);
function tkUi(){const e=$('#tk');if(!e||!R)return;e.innerHTML=MIC.html(MIC.get(),R.role=='player'?HUB.raw?.in_ch:0,W.s?.tracks);const w=$('#tkW');if(w){w.hidden=!MIC.blocked;w.textContent='마이크가 막혀 있어요. 주소창 왼쪽 단추에서 허용한 다음 다시 골라 주세요.'}}

/* ---------- 로비 ---------- */
let L=null,editId=null;
async function lobby(){
  document.body.className='';$('#ttl').textContent='온라인 디렉팅';$('#ppl').innerHTML='';$('#back').textContent=TOKEN?'처음으로':'홈으로';
  if(!TOKEN){$('#app').innerHTML='<div class="page"><div class="card"><h2>로그인이 필요해요</h2><p class="dim" style="margin:8px 0 14px">홈페이지에서 로그인한 뒤 다시 들어와 주세요.</p><a href="./">로그인하러 가기</a></div></div>';return}
  let x;try{x=await rpc('aoj_rec_list',{})}catch(e){$('#app').innerHTML=`<div class="page"><div class="card"><h2>${esc(e.message)}</h2><p style="margin-top:12px"><a href="./">홈으로 가기</a></p></div></div>`;return}
  if(location.hash.slice(1)!='direct')return;L=x;
  $('#app').innerHTML=`<div class="page"><div><h1>온라인으로 함께 녹음해요</h1><p class="dim" style="margin-top:8px;max-width:62ch">디렉터와 연주자는 말하고 채팅하면서 녹음을 함께 다뤄요. 관전하는 사람은 두 명까지, 듣고 채팅할 수 있어요. 녹음은 연주자 컴퓨터에 원래 음질 그대로 저장돼요.</p></div>
   <div class="rooms">${L.rooms.map(r=>`<div class="card rm"><b>${esc(r.title)}</b>${r.seats.map(who).join('')}<span class="sp"></span>${r.owner==L.me?`<button data-ed="${r.id}">고치기</button>`:''}<button class="pri" data-in="${r.id}">${ROLE[r.role]}로 들어가기</button></div>`).join('')||'<div class="card dim">아직 초대받은 방이 없어요. 아래에서 첫 방을 만들어 보세요.</div>'}</div>
   <form class="card" id="mk"></form></div>`;
  form();$('#app').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.in)location.hash=b.dataset.in;if(b.dataset.ed){editId=b.dataset.ed;form();$('#mk').scrollIntoView({behavior:'smooth'})}}}
function form(){const r=L.rooms.find(x=>x.id==editId),q=new URLSearchParams(location.search).get('post'),post=r?r.post:q,seat=(k,i=0)=>(r?r.seats.filter(s=>s.role==k)[i]?.nick:k=='director'?L.me:'')||'';
  const opt=v=>`<option value="">정하지 않음</option>`+L.members.map(m=>`<option ${m.nick==v?'selected':''} value="${esc(m.nick)}">${esc(m.nick)}${m.nick==L.me?' (나)':''}</option>`).join('');
  $('#mk').innerHTML=`<h2 style="margin-bottom:14px">${r?'방 고치기':'새 레코딩 룸 만들기'}</h2><div class="form">
   <label class="f">방 이름<input type="text" id="fT" maxlength="60" required value="${esc(r?r.title:L.posts.find(p=>p.id==q)?.title||'')}" placeholder="곡 이름이나 녹음할 파트"></label>
   <label class="f">연결할 의뢰<select id="fP"><option value="">연결하지 않음</option>${L.posts.map(p=>`<option value="${p.id}" ${p.id==post?'selected':''}>${esc(p.title)}</option>`).join('')}</select></label>
   <label class="f">디렉터 (말하기, 채팅, 녹음 제어)<select data-r="director">${opt(seat('director'))}</select></label>
   <label class="f">연주자 또는 보컬 (말하기, 채팅, 녹음 제어)<select data-r="player">${opt(seat('player'))}</select></label>
   <label class="f">관전 1 (듣기, 채팅)<select data-r="viewer">${opt(seat('viewer'))}</select></label>
   <label class="f">관전 2 (듣기, 채팅)<select data-r="viewer">${opt(seat('viewer',1))}</select></label></div>
   <div class="row" style="margin-top:16px"><button class="pri big">${r?'저장하기':'방 만들기'}</button>${r?'<button type="button" id="fC">취소</button><span class="sp"></span><button type="button" id="fD">방 지우기</button>':''}</div>`;
  $('#mk').onsubmit=async e=>{e.preventDefault();const seats=[...$('#mk').querySelectorAll('[data-r]')].filter(s=>s.value).map(s=>({nick:s.value,role:s.dataset.r}));
    try{await rpc('aoj_rec_save',{p_room:editId,p_title:$('#fT').value,p_post:$('#fP').value||null,p_seats:seats});tell(editId?'방을 저장했어요.':'방을 만들었어요. 초대한 사람에게도 이 화면에 방이 보여요.');editId=null;lobby()}catch(x){tell(x.message)}};
  if(r){$('#fC').onclick=()=>{editId=null;form()};twice($('#fD'),'정말 지울까요?',async()=>{try{await rpc('aoj_rec_delete',{p_room:r.id});editId=null;lobby()}catch(x){tell(x.message)}})}}
/* 되돌릴 수 없는 버튼은 두 번 눌러야 함 */
function twice(b,ask,fn){let t=null;const old=b.textContent;b.onclick=()=>{if(t){clearTimeout(t);t=null;b.textContent=old;fn()}else{b.textContent=ask;t=setTimeout(()=>{t=null;b.textContent=old},3000)}}}

/* ---------- 방 ---------- */
let R=null;           // 지금 방
const A={st:null,room:null,guide:null,fx:null,sel:null,lvs:[],pos:0,at:0};   // 모두가 함께 보는 것
const moving=()=>A.st&&(A.st.phase=='play'||A.st.phase=='rec'||A.st.phase=='tail'),ctl=()=>R&&R.role!='viewer';
async function enter(id){
  if(!TOKEN)return lobby();let b;try{b=await rpc('aoj_rec_beat',{p_room:id,p_after:0})}catch(e){tell(e.message);location.hash='direct';return lobby()}
  R={id,sig:'r:'+id,...b,last:0,peers:{},vol:mem.get('vol',{prog:1,dir:1,ply:1}),mic:null,mute:false};await PR.load();if(!R||R.id!=id)return;if(PR.d.vol)Object.assign(R.vol,PR.d.vol);$('#ttl').textContent=b.title;$('#back').textContent='나가기';
  closeFx();Object.assign(A,{st:null,room:null,guide:null,fx:null,secs:[],clk:false,mix:null,sel:null,lvs:[]});V.hk='';
  if(b.role=='player')return wizard();
  $('#app').innerHTML=`<div class="page set"><div class="card"><h2>${esc(b.title)}</h2><p class="dim">${b.role=='director'?'디렉터로 들어가요. 헤드폰을 쓰면 목소리가 되돌아 울리지 않아요.':'관전으로 들어가요. 녹음 소리와 대화를 듣고 채팅할 수 있어요.'}</p>${b.role=='director'?`<label class="f">말하기용 마이크<select id="tk"></select></label><div class="mt"><i id="tkM"></i></div><p class="warn" id="tkW" hidden></p><p class="dim">말해 보고 막대가 움직이는지 확인하세요. USB나 C타입 마이크는 꽂으면 목록에 나와요.</p>`:''}<div><button class="pri big" id="go">들어가기</button></div></div></div>`;
  if(b.role=='director'){tkUi();$('#tk').onchange=e=>MIC.use(MIC.read(e.target.value));MIC.scan(true).then(async()=>{if(!R)return;await MIC.use(MIC.get(),true);tkUi()})}
  $('#go').onclick=()=>{ui();beat();sigLoop();linkLoop()}}
function leave(){closeFx();if(!R)return;const r=R;MIC.stop();MIC.lost=false;PR.flush(true);W.s=null;R=null;clearTimeout(beat.t);clearTimeout(sigLoop.t);clearTimeout(linkLoop.t);
  for(const n in r.peers){rpc('aoj_sig_send',{p_room:r.sig,p_to:n,p_kind:'bye',p_body:{}},true).catch(()=>{});try{r.peers[n].pc.close()}catch(e){}}
  rpc('aoj_rec_beat',{p_room:r.id,p_after:0,p_leave:true},true).catch(()=>{});r.mic?.getTracks().forEach(t=>t.stop());HUB.close()}
addEventListener('pagehide',()=>{leave();COL.leave()});addEventListener('hashchange',()=>route());
addEventListener('beforeunload',e=>{if(A.st?.phase=='rec'||busyFiles){e.preventDefault();e.returnValue=''}});
const PHONE=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||(/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1);
function route(){if(PHONE){$('#app').innerHTML='<div class="page"><div class="card"><h2>레코딩 룸은 컴퓨터에서 열어 주세요</h2><p class="dim" style="margin:8px 0 14px">휴대폰과 태블릿에서는 온라인 녹음을 쓸 수 없어요. 컴퓨터의 크롬에서 aojmusic.com에 로그인한 뒤 들어와 주세요.</p><a href="./">홈으로 가기</a></div></div>';return}
 leave();COL.leave();$('#app').onclick=null;const id=location.hash.slice(1),U=/^[0-9a-f-]{36}$/;document.body.className='';$('#ppl').innerHTML='';
 if(U.test(id))enter(id);else if(!TOKEN||id=='direct')lobby();else if(id=='together')COL.list();else if(id.startsWith('c-')&&U.test(id.slice(2)))COL.enter(id.slice(2));else gate()}
/* 들어오면 먼저 무엇을 할지 고름. 의뢰의 팀 채팅에서 왔으면(?post=) 그 의뢰로 바로 이어짐 */
function gate(){const q=new URLSearchParams(location.search).get('post');$('#ttl').textContent='레코딩 룸';$('#back').textContent='홈으로';
  $('#app').innerHTML=`<div class="page"><h1>어떻게 작업할까요?</h1><div class="gate"><button data-to="direct"><b>온라인 디렉팅</b><span>디렉터가 연주자의 녹음을 실시간으로 듣고, 말하면서 함께 녹음해요.</span></button><button data-to="${q&&/^[0-9a-f-]{36}$/.test(q)?'c-'+esc(q):'together'}"><b>공동작업</b><span>의뢰에 참여한 사람들이 한 프로젝트에 모여, 각자 트랙에 녹음하고 함께 편집해요.</span></button></div></div>`;
  $('#app').onclick=e=>{const b=e.target.closest('[data-to]');if(b)location.hash=b.dataset.to}}
$('#back').onclick=e=>{const h=location.hash.slice(1);if(!h)return;e.preventDefault();location.hash=R?'direct':h.startsWith('c-')?'together':''};

async function beat(){clearTimeout(beat.t);const r=R;if(!r)return;try{const b=await rpc('aoj_rec_beat',{p_room:r.id,p_after:r.last});if(R!==r)return;
    if(b.role!=r.role){tell('방을 만든 사람이 역할을 바꿨어요. 다시 들어가 주세요.');location.hash='direct';return}
    const ms=b.msgs||[];Object.assign(r,b);r.lost=0;if(ms.length){r.last=ms[ms.length-1].id;addMsgs(ms)}people()}
  catch(e){if(R!==r)return;if(/초대된|로그인/.test(e.message)){tell(e.message);location.hash='direct';return}r.lost=(r.lost||0)+1}
  if(R===r)beat.t=setTimeout(beat,2000)}
function people(){$('#ppl').innerHTML=R.seats.map(who).join('')}
function addMsgs(ms){const box=$('#msgs');if(!box)return;const end=box.scrollHeight-box.scrollTop-box.clientHeight<60;
  for(const m of ms){const d=document.createElement('div'),s=R.seats.find(x=>x.nick==m.from);d.className='m '+(s?'r-'+s.role:'');d.innerHTML=`<b>${esc(m.from)}</b><p>${esc(m.text)}</p>`;box.append(d)}if(end)box.scrollTop=box.scrollHeight}

/* ---------- 브라우저끼리 연결 (연주자가 가운데) ---------- */
const hub=()=>R.role=='player',sig=(to,k,b)=>rpc('aoj_sig_send',{p_room:R.sig,p_to:to,p_kind:k,p_body:b||{}});
let sigLast=null;
async function sigLoop(){clearTimeout(sigLoop.t);const r=R;if(!r)return;try{const first=sigLast==null,x=await rpc('aoj_sig_poll',{p_after:sigLast??-1});if(R!==r)return;if(!first)for(const m of x.msgs||[])if(m.room==r.sig)await onSig(m).catch(e=>console.warn('sig',e));sigLast=Math.max(sigLast||0,x.last||0)}catch(e){}
  if(R===r)sigLoop.t=setTimeout(sigLoop,hub()?900:up()?3000:700)}
const pl=()=>R.seats.find(s=>s.role=='player'),up=()=>{const p=pl(),x=p&&R.peers[p.nick];return !!(x&&x.c&&x.c.readyState=='open')};
/* 스테레오 고음질로 받겠다고 적어 보냄 */
function hifi(sdp,k){const parts=sdp.split(/(?=^m=)/m);const i=1+k;if(parts[i]){const pt=(parts[i].match(/a=rtpmap:(\d+) opus/)||[])[1];if(pt)parts[i]=parts[i].replace(new RegExp(`a=fmtp:${pt} .*`),`a=fmtp:${pt} minptime=10;useinbandfec=1;stereo=1;sprop-stereo=1;maxaveragebitrate=256000`)}return parts.join('')}
async function gathered(pc){if(pc.iceGatheringState=='complete')return;await new Promise(res=>{const t=setTimeout(res,2500);pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState=='complete'){clearTimeout(t);res()}})})}
function drop(n){const p=R?.peers[n];if(!p)return;delete R.peers[n];try{p.pc.close()}catch(e){}p.close?.()}
async function linkLoop(){clearTimeout(linkLoop.t);const r=R;if(!r||hub())return;const p=pl();
  if(p){const x=r.peers[p.nick],now=Date.now(),dead=x&&(['failed','closed'].includes(x.pc.connectionState)||(x.was&&x.c.readyState!='open')||(!x.was&&now-x.t>14000));
    if(!p.on&&!up()){if(x)drop(p.nick)}else if(!x||dead){drop(p.nick);await offer(p.nick).catch(e=>{console.warn(e);drop(p.nick)})}}
  linkUi();if(R===r)linkLoop.t=setTimeout(linkLoop,1000)}
async function offer(n){const pc=new RTCPeerConnection(ICE),x=R.peers[n]={pc,t:Date.now(),was:false},me=R.role=='director';
  const t0=pc.addTransceiver('audio',{direction:'recvonly'}),t1=pc.addTransceiver('audio',{direction:me?'sendrecv':'recvonly'});if(me&&R.mic)await t1.sender.replaceTrack(R.mic.getAudioTracks()[0]);x.mic=t1.sender;
  pc.ontrack=e=>{const k=e.transceiver===t0?'prog':'ply';try{e.receiver.jitterBufferTarget=k=='prog'?90:40}catch(_){}const a=R.au[k];a.srcObject=new MediaStream([e.track]);a.play().catch(()=>{linkUi('소리를 켜려면 화면을 한 번 눌러 주세요.');addEventListener('pointerdown',()=>a.play(),{once:true})})};
  x.c=pc.createDataChannel('c');x.f=pc.createDataChannel('f',{ordered:false,maxRetransmits:0});x.d=pc.createDataChannel('d');x.d.binaryType=x.c.binaryType='arraybuffer';
  x.c.onopen=()=>{x.was=true;linkUi()};x.c.onmessage=e=>fromHub(join(x,e.data));x.f.onmessage=e=>fromHub(JSON.parse(e.data));x.d.onmessage=e=>gotFile(e.data);
  await pc.setLocalDescription(await pc.createOffer());await gathered(pc);if(R?.peers[n]===x)await sig(n,'offer',{sdp:hifi(pc.localDescription.sdp,0)})}
async function onSig(m){const x=R.peers[m.from];
  if(m.kind=='offer'&&hub()){const s=R.seats.find(s=>s.nick==m.from);if(s&&s.role!='player')await HUB.answer(m.from,s.role,m.body.sdp)}
  else if(m.kind=='answer'&&x&&x.pc.signalingState=='have-local-offer')await x.pc.setRemoteDescription({type:'answer',sdp:hifi(m.body.sdp,0)});
  else if(m.kind=='bye')drop(m.from),linkUi()}
/* 긴 글은 나눠서 */
let mid=0;
function post(c,o){if(!c||c.readyState!='open')return;const s=JSON.stringify(o);if(s.length<60000)return c.send(s);const id=++mid,n=Math.ceil(s.length/50000);for(let i=0;i<n;i++)c.send(JSON.stringify({p:id,i,n,s:s.slice(i*50000,(i+1)*50000)}))}
function join(x,s){const o=JSON.parse(s);if(o.p===undefined)return o;if(x.jp!==o.p){x.jp=o.p;x.js=''}x.js+=o.s;return o.i==o.n-1?JSON.parse(x.js):null}

/* ---------- 함께 보는 것 받기 ---------- */
function fromHub(m){if(!m||!R)return;
  if(m.t=='tick'){A.pos=m.pos;A.at=performance.now();A.lvs=m.lvs||[];A.snd=m.snd;levels();return}
  if(m.t=='cur')return cursor(m);
  if(m.t=='nudge')return beat();
  if(m.t=='st'){A.st=m.st;if(!moving()){A.pos=m.st.cursor;A.at=performance.now()}}
  else if(m.t=='room')A.room=m.room;else if(m.t=='mix'){A.mix=m.mix;return heads()}else if(m.t=='fx'){A.fx=m.fx;return heads()}else if(m.t=='secs'){A.secs=KIT.clean(m.secs);A.clk=!!m.clk}else if(m.t=='guide'){A.guide=m.guide;A.secs=KIT.clean(m.guide?.secs);A.clk=!!m.guide?.clk;if(m.fresh)fit()}else if(m.t=='sel')A.sel=m.sel;
  else if(m.t=='toast')return tell(m.msg);else if(m.t=='up')return upUi(m);else if(m.t=='files')return filesUi(m);
  refresh()}
/* 디렉터와 연주자가 함께 쓰는 제어 */
function act(c,v){if(!ctl())return;if(hub())return HUB.cmd({c,...v},R.me,'player');const p=pl();if(!up())return tell('연주자와 연결되면 쓸 수 있어요.');post(R.peers[p.nick].c,{c,...v})}

/* ---------- 연주자 쪽 가운데 역할 ---------- */
const WORK=`class A extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1<<17);this.w=0;this.r=0;this.on=false;this.port.onmessage=e=>{const x=new Float32Array(e.data),m=this.b.length-1;for(let i=0;i<x.length;i++)this.b[(this.w+i)&m]=x[i];this.w+=x.length}}
 process(_,o){const[l,r]=o[0],m=this.b.length-1,T=sampleRate*.07*2;let h=this.w-this.r*2;if(h>sampleRate*.35*2){this.r=(this.w-T)/2;h=T}if(!this.on&&h>=T)this.on=true;if(!this.on)return true;const st=1+Math.max(-.004,Math.min(.004,(h-T)/T*.004));
  for(let i=0;i<l.length;i++){if(this.w-this.r*2<4){this.on=false;break}const k=Math.floor(this.r),f=this.r-k,a=(k*2)&m,b=(k*2+2)&m;l[i]=this.b[a]*(1-f)+this.b[b]*f;r[i]=this.b[a+1]*(1-f)+this.b[b+1]*f;this.r+=st}return true}}
 class T extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(512);this.n=0}process(i){const x=i[0][0];if(!x)return true;for(let k=0;k<x.length;k++){this.b[this.n++]=x[k];if(this.n==512){this.port.postMessage(this.b.slice().buffer);this.n=0}}return true}}
 registerProcessor('air',A);registerProcessor('tap',T)`;
const HUB={ws:null,ctx:null,ready:false,files:[],want:null,upl:null,wait:[],
  send(o){if(this.ws?.readyState==1)this.ws.send(JSON.stringify(o))},
  connect(){return new Promise((res,rej)=>{if(this.ws?.readyState==1&&this.raw)return res();let w;try{w=new WebSocket('ws://127.0.0.1:47800')}catch(e){return rej(e)}this.ws=w;w.binaryType='arraybuffer';this.raw=null;const t=setTimeout(()=>rej(new Error('old')),4000);this.first=()=>{clearTimeout(t);res()};
    w.onopen=()=>this.send({t:'hello',role:'room'});w.onclose=()=>{clearTimeout(t);rej(new Error('no'));if(this.ws===w){this.ws=null;this.raw=null;if(R&&this.in){A.st&&(A.st={...A.st,ready:false,phase:'idle',err:'gone'});this.push();linkUi();this.again()}}};
    w.onmessage=e=>typeof e.data=='string'?this.msg(JSON.parse(e.data)):this.bin(e.data)})},
  /* 프로그램이 꺼졌다 켜지면 저절로 다시 이음 */
  again(){clearTimeout(this.rt);this.rt=setTimeout(async()=>{if(!R||!this.in||this.ws)return;try{await this.connect();this.open();this.send({t:'air',on:true});await restoreGuide();linkUi()}catch(e){this.ws=null;this.again()}},2000)},
  open(){const s=W.s;this.send({t:'room_open',title:folder(),tracks:s.tracks.map(t=>({name:t.name,ch:t.ch.map(c=>c-1),midi:!!t.midi}))})},
  close(){this.in=false;clearTimeout(this.rt);const w=this.ws;this.ws=null;this.raw=null;if(w){try{w.send(JSON.stringify({t:'stop'}));w.send(JSON.stringify({t:'room_close'}))}catch(e){}w.close()}try{this.ctx?.close()}catch(e){}this.ctx=null},
  msg(m){
    if(m.t=='state'){this.raw=m;this.first?.();this.first=null;if(this.in){const{sr,ready,err,phase,cursor,guide,cfg,ver}=m;A.st={sr,ready,err,phase,cursor,guide,ver,count:cfg.count_in,tone:W.s.inst=='keys'?cfg.tone:undefined};if(!moving()){A.pos=cursor;A.at=performance.now()}this.push();refresh();W.sync()}else{W.sync();W.draw()}
      if(m.guide.title&&this.gw&&m.guide.title==this.gw.tag){this.gw.res();this.gw=null}
      if(this.idle&&m.phase=='idle'){this.idle();this.idle=null}}
    else if(m.t=='tick'){A.lvs=m.lvs||[];A.midi=m.midi;A.snd=m.snd;A.tlv=m.tlv;if(!this.in){const e=$('#snd');if(e)e.textContent=m.snd===false?'소리를 준비하는 중이에요':'';return W.lv()}A.pos=m.pos;A.at=performance.now();levels();this.all({t:'tick',pos:m.pos,lvs:m.lvs,snd:m.snd},'f')}
    else if(m.t=='room'){A.room=m;if(this.in){this.all({t:'room',room:m});refresh()}}
    else if(m.t=='toast'){tell(m.msg);if(this.in)this.all({t:'toast',msg:m.msg})}
    else if(m.t=='exported')this.exp?.res(m.files);
    else if(m.t=='file_err')this.fw?.rej(new Error('파일을 읽지 못했어요.'));
    else if(m.t=='replaced'){tell('다른 창이 AOJ Recorder를 쓰기 시작해서 나왔어요.');this.ws=null;location.hash='direct'}},
  bin(b){const t=new Uint8Array(b,0,1)[0];if(t==6)this.air?.port.postMessage(b.slice(4));else if(t==7){this.fw?.res(b.slice(4))}},
  peers(){return Object.entries(R?.peers||{})},
  all(o,ch='c',not){for(const[n,x]of this.peers())if(n!=not){if(ch=='f'){if(x.f?.readyState=='open'&&x.f.bufferedAmount<20000)x.f.send(JSON.stringify(o))}else post(x.c,o)}},
  push(){this.all({t:'st',st:A.st})},
  async audio(){const c=this.ctx=new AudioContext({sampleRate:this.raw.sr,latencyHint:'interactive'});await c.resume();await c.audioWorklet.addModule(URL.createObjectURL(new Blob([WORK],{type:'text/javascript'})));
    this.air=new AudioWorkletNode(c,'air',{numberOfInputs:0,outputChannelCount:[2]});this.prog=c.createMediaStreamDestination();this.air.connect(this.prog);
    this.toDir=c.createMediaStreamDestination();this.toView=c.createMediaStreamDestination();this.mg=c.createGain();this.mg.connect(this.toDir);this.mg.connect(this.toView);
    this.dirG=c.createGain();this.tap=new AudioWorkletNode(c,'tap',{numberOfOutputs:1});this.dirG.connect(this.tap);this.tap.connect(c.destination);this.dirG.connect(this.toView);
    this.tap.port.onmessage=e=>{if(this.ws?.readyState!=1||!this.dirOn)return;const m=new Uint8Array(4+e.data.byteLength);m[0]=2;m.set(new Uint8Array(e.data),4);this.ws.send(m)};this.setMic()},
  setMic(){try{this.ms?.disconnect()}catch(e){}this.ms=null;if(R.mic&&this.ctx){this.ms=this.ctx.createMediaStreamSource(R.mic);this.ms.connect(this.mg)}},
  async answer(n,role,sdp){drop(n);const pc=new RTCPeerConnection(ICE),x=R.peers[n]={pc,role,t:Date.now()};
    pc.ontrack=e=>{if(role!='director')return;const st=new MediaStream([e.track]),a=new Audio();a.muted=true;a.srcObject=st;a.play().catch(()=>{});const s=this.ctx.createMediaStreamSource(st);s.connect(this.dirG);this.dirOn=true;x.close=()=>{s.disconnect();a.srcObject=null;this.dirOn=false}};
    pc.ondatachannel=e=>{const c=e.channel;c.binaryType='arraybuffer';x[c.label]=c;if(c.label=='c'){c.onmessage=e=>typeof e.data=='string'?this.cmd(join(x,e.data),n,role):this.part(e.data,role);const hi=()=>{this.hello(x);linkUi()};c.readyState=='open'?hi():c.onopen=hi;c.onclose=()=>{if(R?.peers[n]===x){drop(n);cursor({n,x:null});linkUi()}}}
      if(c.label=='f')c.onmessage=e=>{const m=JSON.parse(e.data);if(m.t=='cur'&&role=='director'){m.n=n;m.r=role;cursor(m);this.all(m,'f',n)}}};
    pc.onconnectionstatechange=()=>{if(pc.connectionState=='failed'&&R?.peers[n]===x){drop(n);linkUi()}};
    await pc.setRemoteDescription({type:'offer',sdp});const[a,b]=pc.getTransceivers();a.direction='sendonly';await a.sender.replaceTrack(this.prog.stream.getAudioTracks()[0]);b.direction=role=='director'?'sendrecv':'sendonly';await b.sender.replaceTrack((role=='director'?this.toDir:this.toView).stream.getAudioTracks()[0]);
    await pc.setLocalDescription(await pc.createAnswer());await gathered(pc);await sig(n,'answer',{sdp:hifi(pc.localDescription.sdp,0)})},
  hello(x){post(x.c,{t:'guide',guide:A.guide,fresh:true});post(x.c,{t:'mix',mix:A.mix});post(x.c,{t:'fx',fx:A.fx});post(x.c,{t:'room',room:A.room});post(x.c,{t:'sel',sel:A.sel});post(x.c,{t:'st',st:A.st})},
  async stopFirst(){if(A.st.phase=='play'){const p=new Promise(r=>{this.idle=r;setTimeout(r,1500)});this.send({t:'stop'});await p}},
  /* 제어는 디렉터와 연주자만. 관전자의 것은 버림 */
  async cmd(m,from,role){if(!m||role=='viewer')return;const st=A.st,num=x=>typeof x=='number'&&isFinite(x);
    if(m.c=='nudge')return this.all({t:'nudge'},'c',from);
    if(m.c=='mix'){const t=G.tracks.find(t=>t.id==m.id);if(!t)return;if(m.k=='v'&&num(m.x))t.v=Math.min(1.4,Math.max(0,m.x));else if(m.k=='m'||m.k=='s')t[m.k]=!!m.x;else return;sendMix();return keepGuide()}
    if(m.c=='fx'){const f=G.fx,x=m.x;if(!num(x))return;if(m.k=='rv'||m.k=='dl')f.me={...f.me,[m.k]:Math.min(1,Math.max(0,x))};else if(m.k=='kind'&&RVK[x])f.kind=x;else if(m.k=='note'&&DLN.some(n=>n[0]==x))f.note=x;else if(m.k=='fb')f.fb=Math.min(.8,Math.max(0,x));else return;sendFx();return keepGuide()}
    if(m.c=='gfile'){const n=Math.min(MAXT,+m.n||1);if(!m.i)this.batch=[];this.inc={name:String(m.name||'트랙').slice(0,80),fmt:m.fmt=='opus'?'opus':'',size:Math.min(+m.size||0,1e9),i:+m.i||0,n,parts:[],got:0};return}
    if(!st)return;const busy=st.phase=='rec'||st.phase=='tail';
    if(m.c=='stop')return this.send({t:'stop'});
    if(busy)return;
    if(m.c=='play')this.send(st.phase=='play'?{t:'stop'}:{t:'play',from:num(m.from)?m.from:st.cursor});
    else if(m.c=='seek'&&num(m.to))this.send({t:'seek',to:Math.max(0,m.to)});
    else if(m.c=='sel'){A.sel=m.sel&&num(m.sel.a)&&num(m.sel.b)&&m.sel.b>m.sel.a?{a:Math.max(0,m.sel.a),b:m.sel.b}:null;this.all({t:'sel',sel:A.sel});refresh()}
    else if(m.c=='rec'){if(this.loading)return tell('가이드를 여는 중이에요.');await this.stopFirst();const s=A.sel;this.send(s?{t:'record',a:s.a,b:s.b,punch:true}:{t:'record',a:A.st.cursor,b:null})}
    else if(m.c=='count')this.send({t:'set',cfg:{count_in:!!m.on}});
    else if(m.c=='tone'&&[0,1,2,3].includes(m.i)){this.send({t:'set',cfg:{tone:m.i}})}
    else if(m.c=='take_trim'&&num(m.a)&&num(m.b)){await this.stopFirst();this.send({t:m.c,id:m.id,a:m.a,b:m.b})}
    else if(m.c=='take_on'||m.c=='take_del'){await this.stopFirst();this.send({t:m.c,id:m.id,on:!!m.on})}
    else if(m.c=='tempo'&&num(m.bpm)&&num(m.first)&&num(m.bpb)){const v={bpm:Math.min(400,Math.max(20,m.bpm)),first:m.first,bpb:Math.min(12,Math.max(1,Math.round(m.bpb)))};G.meta&&Object.assign(G.meta,v);if(G.meta?.click)await metronome(v);else{this.send({t:'tempo',...v});sendFx();keepGuide();if(G.meta?.clk||G.meta?.secs?.length)resys()}}
    else if(m.c=='secs'&&G.meta){G.meta.secs=KIT.clean(m.secs);sendSecs();resys()}
    else if(m.c=='clk'&&G.meta){G.meta.clk=!!m.on;sendSecs();resys()}
    else if(m.c=='click')await metronome({bpm:st.guide.bpm||120,bpb:st.guide.bpb||4,first:0});
    else if(m.c=='trdel')await delTrack(m.id);
    else if(m.c=='export')makeFiles(role=='director')},
  part(b,role){const g=this.inc;if(role!='director'||!g)return;g.parts.push(b);g.got+=b.byteLength;if(g.got<g.size){if(g.parts.length%40==0)upUi({name:g.name,i:g.i,n:g.n,pct:g.got/g.size*100,to:'디렉터가 보낸 트랙 받는 중'});return}
    this.inc=null;const B=this.batch??=[];B.push({name:g.name,fmt:g.fmt,parts:g.parts});if(B.length<g.n)return;this.batch=null;upUi(null);
    (async()=>{for(const t of B){t.bytes=await new Blob(t.parts).arrayBuffer();t.parts=null}await addTracks(B)})()}};
function note(m){tell(m);if(hub())HUB.all({t:'toast',msg:m})}

/* ---------- 가이드와 멀티트랙 ----------
   트랙은 연주자 컴퓨터의 AOJ Recorder 가 들고 있고, 크기 · 음소거 · 솔로는 거기서 바로 바뀌어요. */
/* meta.secs: 파트, meta.clk: 클릭 트랙을 켰는지. 클릭과 가이드 보이스는 sys 가 붙은 트랙으로 넣어서 모두에게 들리고 크기 · 음소거도 그대로 됨 */
/* 리버브와 딜레이는 연주자의 녹음에만 걸림 (대표 요청). 가이드, 메트로놈, 클릭, 가이드 보이스는 원래 소리 그대로 */
const RVK=['룸','홀','플레이트','챔버','앰비언스'],DLN=[[2,'2분음표'],[1,'4분음표'],[.75,'점8분음표'],[.5,'8분음표'],[.25,'16분음표']],fx0=f=>({kind:2,note:.75,fb:.35,...f,me:{rv:0,dl:0,...f?.me}});
const G={meta:null,tracks:[],fx:fx0()},AUD=/\.(wav|wave|aif|aiff|mp3|m4a|aac|flac|ogg|opus)$/i,MAXT=24;
const idb=()=>new Promise((s,j)=>{const r=indexedDB.open('aoj-room',1);r.onupgradeneeded=()=>r.result.createObjectStore('g');r.onsuccess=()=>s(r.result);r.onerror=()=>j(r.error)});
async function store(k,v){const d=await idb();return new Promise((s,j)=>{const t=d.transaction('g',v===undefined?'readonly':'readwrite').objectStore('g'),q=v===undefined?t.get(k):t.put(v,k);q.onsuccess=()=>s(q.result);q.onerror=()=>j(q.error)})}
const keepGuide=()=>{clearTimeout(keepGuide.t);keepGuide.t=setTimeout(()=>{if(R&&G.meta)store(R.id,{meta:{...G.meta,sys:Object.fromEntries(G.tracks.filter(t=>t.sys).map(t=>[t.sys,{v:t.v,m:t.m}]))},tracks:G.meta.click?[]:G.tracks.filter(t=>!t.sys).map(({name,bytes,fmt,v,m,s})=>({name,bytes,fmt,v,m,s})),fx:G.fx}).catch(()=>{})},700)};
async function restoreGuide(){let g=null;try{g=await store(R.id)}catch(e){}const L=g?.tracks||(g?.bytes?[{name:g.meta.title,bytes:g.bytes}]:[]);G.tracks=[];G.meta=null;G.fx=fx0(g?.fx);if(L.length&&await addTracks(L,g.meta,true))return;await metronome(g?.meta||{bpm:120,bpb:4,first:0})}
async function unzip(u8){const v=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);let e=-1;
 for(let i=u8.length-22;i>=Math.max(0,u8.length-66000);i--)if(v.getUint32(i,true)===0x06054b50){e=i;break}
 if(e<0)throw new Error('압축 파일을 열 수 없어요.');const n=v.getUint16(e+10,true);let p=v.getUint32(e+16,true);const out=[],td=new TextDecoder();
 for(let k=0;k<n;k++){if(v.getUint32(p,true)!==0x02014b50)break;const meth=v.getUint16(p+10,true),cs=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),off=v.getUint32(p+42,true);
  const name=td.decode(u8.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
  if(name.endsWith('/')||/(^|\/)(__MACOSX|\._)/.test(name)||!AUD.test(name))continue;
  const ds=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true),raw=u8.subarray(ds,ds+cs);
  let data;if(meth===0)data=raw;else if(meth===8){const st=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));data=new Uint8Array(await new Response(st).arrayBuffer())}else continue;
  out.push({name,data})}
 return out}
/* 압축 파일은 풀어서, 소리 파일만 골라 이름 순서로 */
async function openFiles(L){const out=[];for(const f of L){if(/\.zip$/i.test(f.name))for(const x of await unzip(new Uint8Array(f.bytes)))out.push({name:x.name.split('/').pop(),bytes:x.data.slice().buffer});else if(AUD.test(f.name))out.push(f)}return out.sort((a,b)=>a.name.localeCompare(b.name,'ko',{numeric:true}))}
/* 디렉터가 보낼 때는 작게 줄여서 보냄 (듣기용이라 충분하고, 전송이 열 배쯤 빨라짐) */
const OP={ok:()=>typeof AudioEncoder!='undefined'&&typeof AudioDecoder!='undefined',skip:null,
  async enc(chs){const n=chs[0].length,ch=chs.length,parts=[];let err=null;const e=new AudioEncoder({output:c=>{const b=new Uint8Array(2+c.byteLength);b[0]=c.byteLength&255;b[1]=c.byteLength>>8;c.copyTo(b.subarray(2));parts.push(b)},error:x=>{err=x}});e.configure({codec:'opus',sampleRate:48000,numberOfChannels:ch,bitrate:ch*96000});
    for(let o=0;o<n+4800;o+=4800){const d=new Float32Array(4800*ch);chs.forEach((c,k)=>d.set(c.subarray(Math.min(o,n),Math.min(o+4800,n)),k*4800));const a=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:4800,numberOfChannels:ch,timestamp:Math.round(o/.048),data:d});e.encode(a);a.close();if(err)throw err;while(e.encodeQueueSize>40)await sleep(4)}
    await e.flush();e.close();if(err)throw err;const h=new Uint8Array(new Uint32Array([n,ch,this.skip||0]).buffer);return new Blob([h,...parts]).arrayBuffer()},
  async dec(b){const[n,ch,sk]=new Uint32Array(b,0,3),u=new Uint8Array(b),out=Array.from({length:ch},()=>new Float32Array(n));let w=-sk,err=null;const d=new AudioDecoder({output:a=>{const k=a.numberOfFrames,t=new Float32Array(k);for(let c=0;c<ch;c++){a.copyTo(t,{planeIndex:c,format:'f32-planar'});const from=Math.max(0,-w),to=Math.min(k,n-w);if(to>from)out[c].set(t.subarray(from,to),w+from)}w+=k;a.close()},error:x=>{err=x}});d.configure({codec:'opus',sampleRate:48000,numberOfChannels:ch});
    for(let p=12,i=0;p<u.length;i++){const l=u[p]|u[p+1]<<8;d.decode(new EncodedAudioChunk({type:'key',timestamp:i*20000,data:u.subarray(p+2,p+2+l)}));p+=2+l;if(err)throw err;while(d.decodeQueueSize>60)await sleep(2)}
    await d.flush();d.close();if(err)throw err;return out},
  /* 줄였다 풀 때 생기는 밀림을 이 브라우저에서 직접 재서 바로잡음 */
  async cal(){if(this.skip!=null)return;this.skip=0;const x=new Float32Array(48000);let q=7;for(let i=12000;i<14400;i++){q=(q*16807)%2147483647;x[i]=(q/2147483647-.5)*Math.sin((i-12000)/2400*Math.PI)}const y=(await this.dec(await this.enc([x])))[0];let b=-1,k=0;for(let d=0;d<4000;d++){let s=0;for(let i=12000;i<14400;i++)s+=x[i]*(y[i+d]||0);if(s>b){b=s;k=d}}this.skip=k}};
async function decode(t){const sr=HUB.ctx.sampleRate;if(t.fmt=='opus'){const c=await OP.dec(t.bytes);if(sr==48000)return c;const o=new OfflineAudioContext(c.length,Math.ceil(c[0].length*sr/48000),sr),b=o.createBuffer(c.length,c[0].length,48000);c.forEach((x,i)=>b.copyToChannel(x,i));const s=o.createBufferSource();s.buffer=b;s.connect(o.destination);s.start();const y=await o.startRendering();return c.map((_,i)=>y.getChannelData(i))}
  const b=await HUB.ctx.decodeAudioData(t.bytes.slice(0)),c=[b.getChannelData(0)];if(b.numberOfChannels>1)c.push(b.getChannelData(1));return c}
const extra=m=>({secs:m?.secs||[],clk:!!m?.clk,sys:m?.sys});
/* 클릭과 가이드 보이스 트랙을 새로 만듦. 크기와 음소거는 쓰던 그대로 */
async function sysTracks(m,dur){const out=[],sr=HUB.raw.sr,add=(sys,name,b)=>{const o=G.tracks.find(t=>t.sys==sys)||m.sys?.[sys];out.push(Object.assign(pack(name,[b.getChannelData(0)]),{sys,v:o?.v??1,m:!!o?.m,s:!!o?.s}))};
  if(m.clk&&!m.click)add('click','Click',await KIT.renderClick(m,dur,sr));if(m.secs?.length)try{add('gv','Guide Voice',await KIT.renderVoice(m.secs,m,dur,sr))}catch(e){note(e.message)}return out}
const real=()=>G.tracks.filter(t=>!t.sys),lenOf=T=>Math.max(0,...T.map(t=>t.n))/HUB.raw.sr;
/* 파트나 클릭, 빠르기가 바뀌면 그 두 트랙만 다시 보냄 */
function resys(){clearTimeout(resys.t);resys.t=setTimeout(async()=>{if(!R||!HUB.in||!G.meta)return;if(['rec','tail'].includes(A.st?.phase))return resys();if(!await lock())return;try{await HUB.stopFirst().catch(()=>{});const T=real(),m=G.meta;await putTracks([...T,...await sysTracks(m,lenOf(T))],m);keepGuide();if(G.meta.secs!==m.secs)resys()}catch(e){console.warn(e);note(e.message)}finally{HUB.loading=false}},500)}
function sendSecs(){A.secs=G.meta?.secs||[];A.clk=!!G.meta?.clk;HUB.all({t:'secs',secs:A.secs,clk:A.clk});refresh()}
const lock=async()=>{for(let i=0;HUB.loading&&i<600;i++)await sleep(100);if(!R||HUB.loading)return false;HUB.loading=true;return true};
let sid=1+Math.floor(Math.random()*1e6);
function pack(name,chs){const[L,r]=chs,n=L.length;let same=true;if(r)for(let i=0;i<n;i+=7)if(Math.abs(L[i]-r[i])>2e-4){same=false;break}const ch=same?1:2,d=new Int16Array(n*ch),q=x=>Math.max(-32768,Math.min(32767,Math.round(x*32767)));if(same)for(let i=0;i<n;i++)d[i]=q(L[i]);else for(let i=0;i<n;i++){d[2*i]=q(L[i]);d[2*i+1]=q(r[i])}
  const h=Math.round(HUB.raw.sr*.05),peaks=[];for(let i=0;i<n;i+=h){let m=0;for(let j=i;j<Math.min(n,i+h);j+=3)m=Math.max(m,Math.abs(L[j]),same?0:Math.abs(r[j]));peaks.push(Math.round(m*100)/100)}
  return{id:++sid,name:name.replace(/\.[^.]+$/,'').slice(0,60),ch,n,d,peaks,v:1,m:false,s:false}}
/* 트랙을 더함. 빠르기를 모르면 모두 섞은 소리에서 찾음 */
async function addTracks(list,meta,quiet){if(!await lock())return false;const keep=G.meta&&!G.meta.click?real():[],ex=extra(meta||G.meta),add=[],bad=[];try{await HUB.stopFirst().catch(()=>{});if(!meta&&keep.length)meta=G.meta;
    if(keep.length+list.length>MAXT)throw new Error(`트랙은 모두 ${MAXT}개까지 넣을 수 있어요.`);let sum=null;
    for(let i=0;i<list.length;i++){const t=list[i];if(!quiet||list.length>1)note(`트랙 여는 중 ${i+1}/${list.length} · ${t.name}`);await sleep(20);let c;try{c=await decode(t)}catch(e){console.warn(e);bad.push(t.name);continue}
      if(c[0].length>HUB.raw.sr*1500)throw new Error('25분이 넘는 곡은 넣을 수 없어요.');if(!meta){if(!sum||sum.length<c[0].length){const x=new Float32Array(c[0].length);sum&&x.set(sum);sum=x}for(const x of c)for(let k=0;k<x.length;k++)sum[k]+=x[k]/c.length}
      const p=pack(t.name,c);Object.assign(p,{bytes:t.bytes,fmt:t.fmt,v:t.v??1,m:!!t.m,s:!!t.s});add.push(p)}
    if(!add.length)throw new Error(bad.length?'소리로 열 수 없는 파일이에요. wav나 mp3로 바꿔 주세요.':'소리 파일이 없어요.');
    if(!meta){note('빠르기를 찾는 중이에요.');await sleep(30);const S=sum,d=detectTempo({sampleRate:HUB.raw.sr,length:S.length,numberOfChannels:1,getChannelData:()=>S},4,false);meta={bpm:d.bpm,bpb:4,first:d.firstDownbeat}}
    const M={bpm:meta.bpm,bpb:meta.bpb,first:meta.first,...ex,click:false},all=[...keep,...add];await putTracks([...all,...await sysTracks(M,lenOf(all))],M,!keep.length);keepGuide();if(!quiet)note(`트랙 ${add.length}개를 넣었어요.`+(bad.length?` 열지 못한 파일: ${bad.join(', ')}`:' 빠르기가 다르면 아래에서 고쳐 주세요.'));return true}
  catch(e){console.warn(e);note(e.message||'트랙을 열지 못했어요.');return false}finally{HUB.loading=false}}
async function delTrack(id){const x=G.tracks.find(t=>t.id==id);if(!x)return;if(x.sys)return HUB.cmd(x.sys=='click'?{c:'clk',on:false}:{c:'secs',secs:[]},R.me,'player');if(G.meta?.click)return;if(real().length==1)return metronome({...G.meta});if(!await lock())return;try{await HUB.stopFirst().catch(()=>{});const T=real().filter(t=>t.id!=id);await putTracks([...T,...await sysTracks(G.meta,lenOf(T))],G.meta);keepGuide()}catch(e){note(e.message)}finally{HUB.loading=false}}
async function metronome(v){if(!await lock())return;try{await HUB.stopFirst().catch(()=>{});const sr=HUB.ctx.sampleRate,x=new Float32Array(sr*300),b=60/v.bpm;for(let k=0,t=v.first%b;t<300;t+=b,k++){const hi=Math.round((t-v.first)/b)%v.bpb==0,s=Math.round(t*sr);for(let i=0;i<sr*.03&&s+i<x.length;i++)x[s+i]=Math.sin(i/sr*6.283*(hi?1600:1100))*Math.exp(-i/sr*160)*(hi?.5:.3)}
    const M={bpm:v.bpm,bpb:v.bpb,first:v.first,...extra(v.secs?v:G.meta),click:true},T=[pack('메트로놈',[x])];await putTracks([...T,...await sysTracks(M,300)],M,true);keepGuide()}catch(e){console.warn(e)}finally{HUB.loading=false}}
async function putTracks(T,m,fresh){const w=HUB.ws;if(!w)throw new Error('AOJ Recorder와 연결이 끊겼어요.');const n=Math.max(...T.map(t=>t.n)),tag='g'+(++sid);
  const done=new Promise((res,rej)=>{HUB.gw={res,tag};setTimeout(()=>rej(new Error('트랙을 프로그램으로 보내지 못했어요.')),60000)});done.catch(()=>{});
  HUB.send({t:'guide_begin',frames:n,bpm:m.bpm,first:m.first,bpb:m.bpb,title:tag,stems:T.map(t=>t.d?{id:t.id,ch:t.ch}:{id:t.id})});
  for(let i=0;i<T.length;i++){const d=T[i].d;if(!d)continue;for(let o=0;o<d.length;o+=1<<18){const k=Math.min(1<<18,d.length-o),b=new ArrayBuffer(4+k*2),u=new Uint8Array(b);u[0]=8;u[1]=i;new Int16Array(b,4).set(d.subarray(o,o+k));while(w.bufferedAmount>8e6)await sleep(10);if(w.readyState!=1)throw new Error('AOJ Recorder와 연결이 끊겼어요.');w.send(b)}T[i].d=null}
  HUB.send({t:'guide_end',title:tag});await done;G.tracks=T;G.meta=m;const N=T.filter(t=>!t.sys);A.guide={name:N.length==1?N[0].name:`트랙 ${N.length}개`,dur:n/HUB.raw.sr,click:m.click,tracks:T.map(({id,name,peaks,sys})=>({id,name,peaks,sys})),secs:m.secs||[],clk:!!m.clk};A.secs=A.guide.secs;A.clk=A.guide.clk;
  if(fresh){A.sel=null;HUB.all({t:'sel',sel:null})}HUB.all({t:'guide',guide:A.guide,fresh:!!fresh});sendMix();if(fresh)fit();refresh()}
/* 모두 켰을 때 소리가 넘치지 않게 전체를 조금 줄임 */
function sendMix(){const T=G.tracks,solo=T.some(t=>t.s);let pk=0;for(let i=0;i<Math.max(0,...T.map(t=>t.peaks.length));i++){let a=0;for(const t of T)a+=t.peaks[i]||0;pk=Math.max(pk,a)}pk*=T.length>1?.75:1;const n=pk>.97?.97/pk:1;
  HUB.send({t:'mix',g:T.map(t=>t.m||(solo&&!t.s)?0:t.v*t.v*n)});A.mix=T.map(t=>({v:t.v,m:t.m,s:t.s}));HUB.all({t:'mix',mix:A.mix});sendFx()}
function sendFx(){const f=G.fx;HUB.send({t:'fx',me:[f.me.rv,f.me.dl],kind:f.kind,time:f.note*60/(G.meta?.bpm||120),fb:f.fb});A.fx=f;HUB.all({t:'fx',fx:f});heads()}
/* 의뢰의 파일은 고른 사람의 계정으로 받음 (멀티는 연주자 계정으로는 받을 수 없음) */
async function driveGet(f,on){const r=await fetch(SB.url+'/functions/v1/aoj-drive-get',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB.key},body:JSON.stringify({token:TOKEN,post_id:f.post,fid:f.fid})});if(!r.ok){const j=await r.json().catch(()=>null);throw new Error(`${f.name}: ${j?.error||'파일을 받지 못했어요.'}`)}
  const n=+r.headers.get('content-length')||f.size||0,rd=r.body.getReader(),parts=[];let got=0,t=0;for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;const w=performance.now();if(n&&w-t>150){t=w;on(Math.min(100,got/n*100))}}return new Blob(parts).arrayBuffer()}
/* 고른 파일은 연주자가 준비될 때까지 들고 있다가 저절로 보냄 */
const canPut=()=>!!A.st?.ready&&!['rec','tail'].includes(A.st.phase)&&(hub()?HUB.in&&!!HUB.ws:up());
function bring(L){L=L.filter(f=>f&&okFile(f.name));if(!L.length)return tell('소리 파일이 없어요. wav, mp3 파일이나 압축(zip) 파일을 골라 주세요.');R.hold=[...(R.hold||[]),...L];feed();if(R.hold.length&&!sending)tell(['rec','tail'].includes(A.st?.phase)?'녹음이 끝나면 저절로 넣을게요.':hub()?'소리 장치가 열리면 저절로 넣을게요.':'연주자가 준비되면 저절로 보낼게요.');holdUi()}
function feed(){if(!R?.hold?.length||sending||!canPut())return;const H=R.hold;R.hold=[];holdUi();pickGuide(H)}
setInterval(feed,700);
function holdUi(){const e=$('#gW');if(!e||!R)return;const n=R.hold?.length||0;e.hidden=!n;if(n)e.firstElementChild.textContent=`${hub()?'넣을':'연주자에게 보낼'} 파일 ${n}개 기다리는 중`}
let sending=false;
async function pickGuide(fs){fs=[...fs];if(!fs.length||sending)return;sending=true;const r=R;
  try{const F=[];for(let i=0;i<fs.length;i++){const f=fs[i],show=p=>R===r&&upUi({name:f.name,i,n:fs.length,pct:p,to:'의뢰에서 받는 중'});if(f.fid)show(0);F.push({name:f.name,bytes:f.fid?await driveGet(f,show):await f.arrayBuffer()});if(R!==r)return}
    const L=await openFiles(F);if(R!==r)return;if(!L.length)throw new Error('소리 파일이 없어요. wav, mp3 파일이나 압축(zip) 파일을 골라 주세요.');if(L.length>MAXT)throw new Error(`한 번에 ${MAXT}개까지 넣을 수 있어요.`);
    if(hub()){upUi(null);await addTracks(L);return}
    const dc=new OfflineAudioContext(2,1,48000);if(OP.ok())await OP.cal().catch(()=>{OP.bad=1});
    for(let i=0;i<L.length;i++){const f=L[i],show=(t,p)=>upUi({name:f.name,i,n:L.length,pct:p,to:t});show('보낼 준비하는 중',0);let b=f.bytes,fmt='';
      if(OP.ok()&&!OP.bad&&b.byteLength>3e6)try{const a=await dc.decodeAudioData(b.slice(0)),c=[a.getChannelData(0)];if(a.numberOfChannels>1)c.push(a.getChannelData(1));b=await OP.enc(c);fmt='opus'}catch(e){console.warn(e)}
      if(R!==r)return;const c=R.peers[pl()?.nick]?.c;if(c?.readyState!='open')throw new Error('연주자와 연결이 끊겼어요. 다시 넣어 주세요.');act('gfile',{name:f.name,size:b.byteLength,fmt,i,n:L.length});
      for(let o=0;o<b.byteLength;o+=16384){while(c.bufferedAmount>1e6)await sleep(12);if(c.readyState!='open')throw new Error('연결이 끊겨서 트랙을 다 보내지 못했어요.');c.send(b.slice(o,o+16384));if(!(o&0x3ffff))show('연주자에게 보내는 중',o/b.byteLength*100)}f.bytes=null}}
  catch(e){console.warn(e);if(R===r)tell(e.message||'파일을 열지 못했어요.')}finally{sending=false;if(R===r)upUi(null)}}

/* ---------- 가져오기 창: 의뢰에 올라온 파일이나 내 컴퓨터의 파일 ---------- */
const okFile=n=>AUD.test(n)||/\.zip$/i.test(n),mbs=s=>!s?'':s>1e5?(s/1048576).toFixed(1)+'MB':Math.ceil(s/1024)+'KB';
const GP={posts:[],id:null,
  /* 방에 연결한 의뢰가 맨 앞, 그 뒤로 내가 참여한 다른 의뢰 */
  all(){const L=R.post?[{id:R.post,title:R.post_title||'이 방의 의뢰',files:R.files}]:[];return L.concat(this.posts.filter(p=>p.id!=R.post)).map(p=>({...p,files:(p.files||[]).filter(f=>f.fid&&okFile(f.name))}))},
  async open(){const d=$('#gP'),r=R;this.posts=[];this.id=null;this.load=true;$('#gL').innerHTML='';this.draw();d.showModal();try{const x=await rpc('aoj_rec_list',{});if(R===r)this.posts=x.posts}catch(e){if(R===r)tell(e.message)}this.load=false;if(R===r&&d.open)this.draw()},
  draw(){const P=this.all().filter(p=>p.id==R.post||p.files.length),keep=new Set([...$('#gL').querySelectorAll('input:checked')].map(i=>i.value));this.id=P.some(p=>p.id==this.id)?this.id:P[0]?.id;const p=this.cur=P.find(p=>p.id==this.id),s=$('#gS');
    s.parentElement.hidden=P.length<2;s.innerHTML=P.map(x=>`<option value="${esc(x.id)}" ${x.id==this.id?'selected':''}>${esc(x.title)}${x.id==R.post?' (이 방의 의뢰)':''}</option>`).join('');
    const g=!p?[]:[['가이드 음원',f=>f.kind=='guide'],['멀티·스템 파일',f=>f.kind=='multi'],['그 밖의 파일',f=>f.kind!='guide'&&f.kind!='multi']].map(([n,q])=>[n,p.files.filter(q)]).filter(x=>x[1].length);
    $('#gL').innerHTML=g.map(([n,F])=>`<fieldset><legend>${n}${F.length>1?'<button type="button" data-all>모두 고르기</button>':''}</legend>${F.map(f=>`<label><input type="checkbox" value="${esc(f.fid)}" ${keep.has(f.fid)?'checked':''}><span>${esc(f.name)}</span><small class="dim">${mbs(f.size)}</small></label>`).join('')}</fieldset>`).join('')||`<p class="dim">${this.load?'의뢰를 불러오는 중이에요.':p?'이 의뢰에는 아직 소리 파일이 없어요.':'소리 파일이 올라온 의뢰가 없어요. 내 컴퓨터에서 골라 주세요.'}</p>`;this.count()},
  count(){const all=[...$('#gL').querySelectorAll('input')],n=all.filter(i=>i.checked).length,b=$('#gO');b.disabled=!n;b.textContent=n?`${n}개 가져오기`:'가져오기';$('#gL').querySelectorAll('[data-all]').forEach(x=>{x.textContent=[...x.closest('fieldset').querySelectorAll('input')].every(i=>i.checked)?'모두 빼기':'모두 고르기'})},
  bind(){const d=$('#gP');$('#gF').onclick=()=>this.open();$('#gX').onclick=()=>d.close();$('#gS').onchange=e=>{this.id=e.target.value;this.draw()};$('#gL').onchange=()=>this.count();
    $('#gL').onclick=e=>{const b=e.target.closest('[data-all]');if(!b)return;const I=[...b.closest('fieldset').querySelectorAll('input')],v=!I.every(i=>i.checked);I.forEach(i=>i.checked=v);this.count()};
    $('#gO').onclick=()=>{const on=new Set([...$('#gL').querySelectorAll('input:checked')].map(i=>i.value)),p=this.cur;d.close();bring(p.files.filter(f=>on.has(f.fid)).map(f=>({post:p.id,fid:f.fid,name:f.name,size:f.size})))};
    $('#gB').onclick=()=>$('#gI').click();$('#gI').onchange=e=>{const L=[...e.target.files];e.target.value='';if(L.length){d.close();bring(L)}};$('#gW button').onclick=()=>{R.hold=[];holdUi()};
    const m=$('#room'),has=e=>e.dataTransfer?.types?.includes('Files');m.ondragover=e=>{if(has(e)){e.preventDefault();m.classList.add('drop')}};m.ondragleave=e=>{if(!m.contains(e.relatedTarget))m.classList.remove('drop')};m.ondrop=e=>{if(!has(e))return;e.preventDefault();m.classList.remove('drop');const L=[...e.dataTransfer.files];d.close();bring(L)};holdUi()}};

/* ---------- 완성 파일 ---------- */
let busyFiles=false;const got={list:[],cur:null};
const TYPE=n=>/\.mid$/i.test(n)?'audio/midi':'audio/wav';
async function pull(i,size,on){let off=0;const parts=[];while(off<size){const b=await new Promise((res,rej)=>{const t=setTimeout(()=>rej(new Error('파일을 읽지 못했어요.')),15000);HUB.fw={res:x=>{clearTimeout(t);res(x)},rej};HUB.send({t:'file',i,off})});if(!b.byteLength)throw new Error('파일을 읽지 못했어요.');parts.push(b);off+=b.byteLength;await on?.(b,off)}return parts}
async function makeFiles(toDir){if(busyFiles)return note('파일을 옮기는 중이에요. 끝나면 다시 눌러 주세요.');busyFiles=true;try{await HUB.stopFirst();HUB.files=await new Promise((res,rej)=>{HUB.exp={res,rej};HUB.send({t:'export'});setTimeout(()=>rej(new Error('')),20000)});
    filesUi({made:HUB.files});if(toDir)await sendDir()}catch(e){if(e.message)note(e.message)}finally{busyFiles=false;HUB.exp=null}}
async function sendDir(){const x=HUB.peers().find(([,x])=>x.role=='director')?.[1];if(!x||x.d?.readyState!='open')throw new Error('디렉터가 방에 없어서 보내지 못했어요.');const d=x.d;
  for(let i=0;i<HUB.files.length;i++){const f=HUB.files[i];d.send(JSON.stringify({name:f.name,size:f.size,i,n:HUB.files.length}));
    await pull(i,f.size,async(b,off)=>{for(let o=0;o<b.byteLength;o+=16384){while(d.bufferedAmount>1e6)await sleep(12);if(d.readyState!='open')throw new Error('디렉터와 연결이 끊겨서 멈췄어요.');d.send(b.slice(o,o+16384))}upUi({name:f.name,i,n:HUB.files.length,pct:off/f.size*100,to:'디렉터에게 보내는 중'})})}
  upUi(null);tell('디렉터에게 모두 보냈어요.')}
function gotFile(b){if(typeof b=='string'){const m=JSON.parse(b);if(m.i==0){got.list.forEach(f=>URL.revokeObjectURL(f.url));got.list=[]}got.cur={...m,parts:[],got:0};return}const c=got.cur;if(!c)return;c.parts.push(b);c.got+=b.byteLength;
  if(c.parts.length%64==0)upUi({...c,parts:null,pct:c.got/c.size*100,to:'완성 트랙 받는 중'});if(c.got>=c.size){got.list.push({name:c.name,size:c.size,url:URL.createObjectURL(new Blob(c.parts,{type:TYPE(c.name)}))});got.cur=null;filesUi({});if(c.i==c.n-1){upUi(null);tell('완성 트랙을 모두 받았어요. 오른쪽에서 저장하세요.')}}}
function upUi(m){const b=$('#upl');if(!b)return;b.hidden=!m;if(m)b.innerHTML=`${esc(m.to)} ${m.i+1}/${m.n}<br><span class="dim">${esc(m.name)}</span><progress max="100" value="${m.pct}"></progress>`}
function filesUi(m){const b=$('#files');if(!b)return;const mb=s=>s>1e5?(s/1048576).toFixed(1)+'MB':Math.ceil(s/1024)+'KB';
  if(hub()){b.innerHTML=HUB.files.map(f=>`<span>${esc(f.name)} <span class="dim">${mb(f.size)}</span></span>`).join('');$('#fRow').hidden=!HUB.files.length;return}
  b.innerHTML=got.list.map(f=>`<a href="${f.url}" download="${esc(f.name)}">${esc(f.name)} <span class="dim">${mb(f.size)}</span></a>`).join('');$('#fAll').hidden=got.list.length<2}
async function toPost(){if(busyFiles)return;busyFiles=true;const drive=async b=>{const r=await fetch(SB.url+'/functions/v1/aoj-drive',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB.key},body:JSON.stringify({token:TOKEN,post_id:R.post,idx:R.author?null:R.part,...b})}),j=await r.json().catch(()=>null);if(!r.ok||!j||j.error)throw new Error(j?.error||'올리지 못했어요.');return j};
  try{for(let i=0;i<HUB.files.length;i++){const f=HUB.files[i],show=p=>upUi({name:f.name,i,n:HUB.files.length,pct:p,to:'의뢰에 올리는 중'});show(0);const F=new File(await pull(i,f.size),f.name,{type:TYPE(f.name)}),s=await drive({action:'start',name:F.name,size:F.size,mime:F.type});let id;
      try{id=await new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('PUT',s.uploadUrl);x.upload.onprogress=e=>e.lengthComputable&&show(e.loaded/e.total*100);x.onload=()=>{try{res(JSON.parse(x.responseText).id)}catch(e){rej(e)}};x.onerror=rej;x.send(F)})}catch(e){id=await relay(s,F,show)}
      await drive({action:'done',file_id:id,kind:'multi'})}note('완성 트랙을 의뢰에 모두 올렸어요.')}catch(e){tell(e.message||'올리지 못했어요.')}finally{busyFiles=false;upUi(null)}}
async function relay(s,f,on){const go=async b=>{const r=await fetch(s.relay,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'chunk',uploadUrl:s.uploadUrl,...b})}),j=await r.json();if(j.error)throw new Error(j.error);return j},b64=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=rej;r.readAsDataURL(b)});
  let st=await go({status:1,total:f.size});if(st.file)return st.file.id;let off=st.next||0;while(off<f.size){const b=f.slice(off,off+8388608),j=await go({start:off,total:f.size,data:await b64(b)});if(j.file)return j.file.id;off=j.next??off+b.size;on(off/f.size*100)}st=await go({status:1,total:f.size});if(st.file)return st.file.id;throw new Error('파일을 끝까지 올리지 못했어요.')}

/* ---------- 연주자 입력 세팅 (들어가기 전) ---------- */
const DR8=['Kick','Snare Top','Snare Bottom','Hi-Hat','Tom 1','Floor Tom'],DR10=['Kick In','Kick Out','Snare Top','Snare Bottom','Hi-Hat','Tom 1','Tom 2','Floor Tom'];
const INST={vocal:['보컬','모노 1트랙'],bass:['베이스','모노 1트랙'],drum:['드럼','8~12채널'],guitar:['기타','스테레오'],keys:['건반','미디 파일']};
function preset(k,n){const mono=(L,s=1)=>L.map((name,i)=>({name,ch:[i+s]}));
  if(k=='vocal')return mono(['Vocal']);if(k=='bass')return mono(['Bass']);if(k=='guitar')return[{name:'Guitar',ch:[1,2]}];if(k=='keys')return[{name:'Keys',ch:[],midi:true}];
  const L=n==8?DR8:DR10,t=mono(L);t.push({name:'Overhead',ch:[L.length+1,L.length+2]});if(n==12)t.push({name:'Room',ch:[11,12]});return t}
/* 새 프로그램이 받는 곳에 올라온 뒤에만 바꾸라고 안내함 */
const NEWV={ok:false,async ask(){if(this.asked)return;this.asked=1;try{const j=await(await fetch('https://api.github.com/repos/Benediction95/aoj-session/releases/latest')).json();this.ok=ver8(String(j.tag_name).replace('recorder-v',''));if(this.ok&&!HUB.in)W.draw(true)}catch(e){}}};
const verOk=(v,n)=>{const[x,y]=String(v||'0.0').split('.').map(Number);return x>0||y>=n},ver6=v=>verOk(v,6),ver8=v=>verOk(v,8);
const TONES=['피아노','오르간','패드','스트링'];
const folder=()=>{let f=mem.get('dir-'+R.id);if(!f){f=R.title+' '+R.id.slice(0,4);mem.set('dir-'+R.id,f)}return f};
const W={s:null,
  key(){return (HUB.raw?.cfg.input||'')+'|'+this.s.inst},
  save(){const c=HUB.raw?.cfg;delete PR.d.set[this.key()];PR.d.set[this.key()]=JSON.parse(JSON.stringify(this.s));PR.d.inst=this.s.inst;if(c)PR.d.dev={host:c.host,input:c.input,output:c.output,midi:c.midi,tone:c.tone};PR.save()},
  pick(k){this.s={inst:k};const S=PR.d.set,like=Object.keys(S).reverse().find(x=>x.endsWith('|'+k)),old=S[this.key()]||(like&&S[like]);
    const s=this.s=old?.inst==k&&old.tracks?JSON.parse(JSON.stringify(old)):{inst:k,n:8,tracks:preset(k,8),talk:k=='vocal'?{in:1}:{id:'',label:''}};if(k=='keys')s.tracks=[{...preset('keys')[0],name:s.tracks.find(t=>t.midi)?.name||'Keys'}];
    if(s.talk=='rec')s.talk=s.tracks[0]?.ch[0]?{in:s.tracks[0].ch[0]}:'no';else if(s.talk=='pc')s.talk={id:s.dev||'',label:''};s.mon??=k=='vocal'?1:0;HUB.send({t:'set',cfg:{monitor:s.mon,in_mask:this.mask()}});this.apply();MIC.use(s.talk,true)},
  /* 장치나 건반 소리를 바꾸면 그것도 계정에 */
  sync(){const c=HUB.raw.cfg,d=PR.d.dev;if(this.s&&R&&(!d||d.host!=c.host||d.input!=c.input||d.output!=c.output||d.midi!=c.midi||d.tone!=c.tone))this.save()},
  mask(){let m=0;this.s.tracks.forEach(t=>t.ch.forEach(c=>{if(c<=50)m+=2**(c-1)*(Math.floor(m/2**(c-1))%2?0:1)}));return m||1},
  bad(){const n=HUB.raw?.in_ch||0,all=this.s.tracks.flatMap(t=>t.ch),over=all.filter(c=>c>n);if(over.length)return`지금 인터페이스에는 입력이 ${n}개뿐이에요. ${over.join(', ')}번을 다른 번호로 바꾸거나 트랙을 빼 주세요.`;const dup=all.filter((c,i)=>all.indexOf(c)!=i);if(dup.length)return`${[...new Set(dup)].join(', ')}번 입력이 두 트랙에 들어가 있어요.`;if(!this.s.tracks.length)return'트랙을 하나 이상 만들어 주세요.';if(all.length>32)return'한 번에 32채널까지 녹음할 수 있어요.';return''},
  apply(){this.save();clearTimeout(this.t);this.t=setTimeout(()=>{if(R&&!this.bad()){HUB.send({t:'set',cfg:{in_mask:this.mask()}});HUB.open()}},150);this.draw(true)},
  lv(){let k=0;if(!this.s)return;document.querySelectorAll('.trk').forEach((el,i)=>{const t=this.s.tracks[i];if(!t)return;const m=el.querySelectorAll('.mt i');if(t.midi){if(A.midi!==this.mc&&this.mc!==undefined)this.hit=performance.now();this.mc=A.midi;if(m[0])m[0].style.transform=`scaleX(${performance.now()-(this.hit||-9e9)<250?1:0})`;return}t.ch.forEach((_,j)=>{if(m[j])m[j].style.transform=`scaleX(${bar(A.lvs[k])})`;k++})})},
  draw(force){const st=HUB.raw,box=$('#wz');if(!box||!st)return;const a=document.activeElement;if(!force&&a&&box.contains(a)&&/INPUT|SELECT/.test(a.tagName)&&a.id!='wH')return;
    if(!ver8(st.ver))NEWV.ask();const c=st.cfg,h=st.hosts.find(x=>x.name==c.host)||st.hosts[0]||{inputs:[],outputs:[]},o=(L,v)=>L.map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join(''),s=this.s,bad=s&&this.bad(),num=(v,i,j)=>`<select data-ch="${i},${j}" aria-label="입력 번호">${Array.from({length:Math.max(st.in_ch,v)},(_,k)=>`<option value="${k+1}" ${k+1==v?'selected':''}>입력 ${k+1}</option>`).join('')}</select>`;
    box.innerHTML=`${ver8(st.ver)||!NEWV.ok?'':`<div class="card"><h2>새 AOJ Recorder가 나왔어요</h2><p class="dim">녹음 앞 예비 카운트가 늘 첫 박부터 딱 한 마디 나오고, 테이크의 왼쪽 끝을 당기면 녹음에 들어가기 앞 마디에 친 소리도 나와요. 지금 켜 둔 프로그램을 끄고 새로 받아 실행해 주세요.</p><div class="row"><a href="${APP_URL}">새 버전 받기 (${MAC?'맥':'윈도우'})</a></div></div>`}<div class="card"><h2>1. 소리 장치</h2><div class="form">
      <label class="f">연결 방식<select id="wH">${st.hosts.map(x=>`<option value="${esc(x.name)}" ${x.name==c.host?'selected':''}>${esc(x.name=='ASIO'?'ASIO (지연이 가장 짧아요)':x.name=='WASAPI'?'윈도우 기본':x.name=='COREAUDIO'?'맥 기본 (Core Audio)':x.name)}</option>`).join('')}</select></label>
      <label class="f">인터페이스 입력<select id="wI">${o(h.inputs.map(x=>x.name),c.input)}</select></label>
      <label class="f">듣는 곳<select id="wO">${o(h.outputs.map(x=>x.name),c.output)}</select></label>
      <label class="f">내 연주 소리<select id="wM"><option value="0">인터페이스에서 바로 듣기</option><option value="1" ${c.monitor==1?'selected':''}>울림만 더해서 듣기</option><option value="2" ${c.monitor==2?'selected':''}>프로그램으로 듣기</option></select></label></div>
      ${st.ready?`<p class="dim">입력 ${st.in_ch}개를 찾았어요.${st.corr==null?' 녹음 위치를 정확히 맞추려면 AOJ Recorder 창에서 지연 재기를 한 번 해 주세요.':''}</p>`:`<p class="warn">소리 장치가 열리지 않았어요. ${esc(st.err||'다른 장치를 골라 주세요.')}</p>`}</div>
     <div class="card"><h2>2. 악기와 입력 번호</h2><div class="inst">${Object.entries(INST).map(([k,v])=>`<button data-inst="${k}" class="${s?.inst==k?'on':''}">${v[0]}<small>${v[1]}</small></button>`).join('')}</div>
      ${s?`${s.inst=='drum'?`<div class="row"><span class="dim">마이크 수</span>${[8,10,12].map(n=>`<button data-n="${n}" class="${s.n==n?'on':''}">${n}채널</button>`).join('')}</div>`:''}
      ${s.inst=='keys'?`<label class="f">미디 건반<select id="wK">${st.midis.length?o(st.midis,c.midi):'<option>연결된 건반이 없어요</option>'}</select></label>
       ${c.tone===undefined?`<p class="warn">피아노, 오르간, 패드, 스트링 소리를 쓰려면 새 AOJ Recorder가 필요해요. <a href="${APP_URL}">새 버전 받기</a></p>`:`<div class="row"><span class="dim">들리는 소리</span>${TONES.map((t,i)=>`<button data-tone="${i}" class="${c.tone==i?'on':''}">${t}</button>`).join('')}<span class="dim" id="snd"></span></div>`}`:''}
      <div>${s.tracks.map((t,i)=>`<div class="trk"><span class="n">${i+1}</span><input type="text" data-nm="${i}" maxlength="40" value="${esc(t.name)}" aria-label="트랙 이름"><div class="chs">${t.midi?'<span class="dim">미디 (.mid)</span>':t.ch.map((v,j)=>num(v,i,j)).join('')}</div><div class="mts">${(t.midi?[0]:t.ch).map(()=>'<div class="mt"><i></i></div>').join('')}</div>${t.midi?'':`<button class="x" data-x="${i}">빼기</button>`}</div>`).join('')}</div>
      ${s.inst=='keys'?'<p class="dim">건반을 눌러서 막대가 켜지는지 확인하세요. 연주는 미디 파일로만 저장돼서, 소리는 언제든 바꿔도 돼요.</p><p class="dim" style="font-size:12px">피아노: Salamander Grand Piano, Alexander Holm (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>), 짧게 다듬어 씀 · 스트링: VSCO 2 Community Edition, Versilian Studios</p>':'<div class="row"><button data-add="1">모노 트랙 더하기</button><button data-add="2">스테레오 트랙 더하기</button><span class="dim">소리를 내서 막대가 움직이는지 확인하세요.</span></div>'}`:'<p class="dim">악기를 고르면 트랙이 저절로 만들어져요.</p>'}
      ${bad?`<p class="warn">${bad}</p>`:''}</div>
     <div class="card"><h2>3. 말하기용 마이크</h2>${s?`<label class="f">디렉터와 말할 때 쓸 마이크<select id="tk">${MIC.html(s.talk,st.in_ch,s.tracks)}</select></label>${s.talk=='no'?'':'<div class="mt"><i id="tkM"></i></div>'}<p class="warn" id="tkW" ${MIC.blocked?'':'hidden'}>마이크가 막혀 있어요. 주소창 왼쪽 단추에서 허용한 다음 다시 골라 주세요.</p><p class="dim">말하기용 마이크는 디렉터와 관전자에게만 들리고 녹음되지 않아요. USB나 C타입 마이크는 꽂으면 목록에 나와요.${s.inst=='keys'?'':' 녹음하는 마이크 소리는 "없음"을 골라도 함께 들려요.'}</p>`:'<p class="dim">악기를 먼저 골라 주세요.</p>'}
      <p class="dim">디렉터 목소리는 내 헤드폰으로만 들리고 녹음 파일에는 들어가지 않아요. 꼭 헤드폰을 써 주세요.</p></div>
     <div class="row"><button class="pri big" id="wGo" ${!s||bad||!st.ready?'disabled':''}>레코딩 룸 들어가기</button></div>`},
  ev(e){const d=e.target.dataset,s=this.s,v=e.target.value;
    if(e.type=='change'){const set=c=>HUB.send({t:'set',cfg:c}),id=e.target.id;
      if(id=='wH'){const h=HUB.raw.hosts.find(x=>x.name==v);set({host:v,input:h?.inputs[0]?.name||'',output:h?.outputs[0]?.name||''});e.target.blur()}else if(id=='wI')set({input:v}),e.target.blur();else if(id=='wO')set({output:v}),e.target.blur();else if(id=='wM'){set({monitor:+v});if(s){s.mon=+v;this.save()}e.target.blur()}else if(id=='wK')set({midi:v}),e.target.blur();else if(id=='tk'){MIC.use(MIC.read(v)).then(()=>this.draw(true))}
      else if(d.ch){const[i,j]=d.ch.split(',');s.tracks[i].ch[j]=+v;this.apply()}else if(d.nm){s.tracks[d.nm].name=v.trim()||'트랙 '+(+d.nm+1);this.apply()}return}
    const b=e.target.closest('button');if(!b)return;const q=b.dataset;
    if(q.tone)return HUB.send({t:'set',cfg:{tone:+q.tone}});
    if(q.inst)this.pick(q.inst);else if(q.n){s.n=+q.n;s.tracks=preset('drum',s.n);this.apply()}else if(q.x){s.tracks.splice(q.x,1);this.apply()}
    else if(q.add){let c=Math.max(0,...s.tracks.flatMap(t=>t.ch));s.tracks.push({name:'트랙 '+(s.tracks.length+1),ch:q.add==1?[c+1]:[c+1,c+2]});this.apply()}
    else if(b.id=='wGo')this.go(b)},
  async go(b){b.disabled=true;b.textContent='준비하는 중';try{this.save();await HUB.audio();HUB.in=true;ui();HUB.msg(HUB.raw);HUB.send({t:'air',on:true});beat();sigLoop();HUB.send({t:'state'});await restoreGuide()}catch(e){console.warn(e);HUB.in=false;tell('들어가지 못했어요. '+(e.message||''));wizard()}}};
async function wizard(){/* 세팅하는 동안에는 아직 방에 없는 것으로 보이게 */rpc('aoj_rec_beat',{p_room:R.id,p_after:R.last,p_leave:true}).catch(()=>{});$('#app').innerHTML=`<div class="page set"><div><h1>연주자 입력 세팅</h1><p class="dim" style="margin-top:6px">세팅은 내 계정에 저장돼요. 다른 컴퓨터에서 로그인해도 그대로 나와요.</p></div><div id="wz" style="display:grid;gap:16px"><div class="card"><h2>AOJ Recorder 연결</h2><p class="dim">녹음은 이 컴퓨터의 AOJ Recorder가 해요. 프로그램을 켠 다음 연결하세요. 크롬이 이 기기의 앱에 연결해도 되는지 물으면 허용을 눌러 주세요.</p><div class="row"><button class="pri big" id="wC">연결하기</button><a href="${APP_URL}">AOJ Recorder 받기 (${MAC?'맥':'윈도우'})</a></div>${MAC?'<p class="dim">맥에서 처음 열 때는 AOJ Recorder를 응용 프로그램 폴더로 옮겨 한 번 연 다음, 시스템 설정의 개인정보 보호 및 보안 맨 아래쪽에서 "그래도 열기"를 누르세요. 마이크 사용을 물으면 허용을 눌러 주세요. 연결은 크롬에서 해 주세요.</p>':''}</div></div></div>`;
  const box=$('#wz');box.onclick=box.onchange=e=>{if(e.target.id=='wC')return e.type=='click'&&join1();if(HUB.raw)W.ev(e)};
  const join1=async()=>{const b=$('#wC');b.disabled=true;b.textContent='연결하는 중';try{await HUB.connect();if(!R)return;const[x,y]=HUB.raw.ver.split('.').map(Number);if(x==0&&y<4){HUB.close();throw new Error('ver')}const v=PR.d.dev,c=HUB.raw.cfg,h=v&&HUB.raw.hosts.find(x=>x.name==v.host),has=(L,n)=>L.some(x=>x.name==n);
      if(h&&has(h.inputs,v.input)&&has(h.outputs,v.output)&&(c.host!=v.host||c.input!=v.input||c.output!=v.output))HUB.send({t:'set',cfg:{host:v.host,input:v.input,output:v.output}});if(v)HUB.send({t:'set',cfg:{...(v.tone!=null?{tone:v.tone}:{}),...(v.midi&&HUB.raw.midis.includes(v.midi)?{midi:v.midi}:{})}});
      HUB.first=null;await sleep(500);if(!R)return;await MIC.scan(true);if(!R)return;const k=PR.d.inst;INST[k]?W.pick(k):W.draw(true)}
    catch(e){if(!R)return;b.disabled=false;b.textContent='다시 연결하기';tell(e.message=='ver'?'AOJ Recorder가 옛 버전이에요. 새로 받아서 실행해 주세요.':'AOJ Recorder를 찾지 못했어요. 프로그램이 켜져 있는지 확인해 주세요.')}};
  if(HUB.raw)W.draw(true)}

/* ---------- 룸 화면 ---------- */
const bar=v=>v>0?Math.max(0,Math.min(1,1+20*Math.log10(v)/54)):0;
const I={home:'<svg viewBox="0 0 24 24"><path d="M5 5h3v14H5zM20 5v14L9 12z"/></svg>',play:'<svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg>',stop:'<svg viewBox="0 0 24 24"><path d="M5 5h14v14H5z"/></svg>'};
const V={pps:0,sx:0};
/* 스냅: 구간과 재생 위치를 박자 칸에 맞춤. 고른 칸은 내 계정에 저장 */
const SNAP=[['bar','마디'],['beat','박'],['8','반 박'],['16','1/4박'],['no','끄기']];
const snapG=()=>PR.d?.snap||'beat',tempo=()=>{const g=A.st?.guide;return{bpm:g?.bpm||120,bpb:g?.bpb||4,first:g?.first||0}};
function gridSec(){const m=tempo(),b=60/m.bpm;return{bar:b*m.bpb,beat:b,8:b/2,16:b/4}[snapG()]||0}
function snapT(t,free){const g=free?0:gridSec(),f=tempo().first;if(!g)return Math.max(0,t);const v=f+Math.round((t-f)/g)*g;return v<-1e-6?v+g:Math.max(0,v)}
/* 끌어서 고른 구간. 한 칸보다 짧게 끌어도 한 칸은 고름 */
function snapR(t0,t1,free){const a=snapT(Math.min(t0,t1),free);let b=snapT(Math.max(t0,t1),free);if(b-a<1e-6&&!free)b=a+gridSec();return{a,b}}
function setSnap(v){if(v!='no')PR.d.snapOn=v;PR.d.snap=v;PR.save();const e=$('#sN');if(e)e.value=v;dirty()}
function ui(){const c=ctl(),h=hub();document.body.classList.toggle('rec',false);
  $('#app').innerHTML=`<div id="room"><div id="main"><div id="link"></div>
   <div class="bar">${c?`<button class="ib" id="bH" aria-label="처음으로" title="처음으로">${I.home}</button><button class="ib" id="bP" aria-label="재생" title="재생 (스페이스)">${I.play}</button><button class="rec big" id="bR">녹음</button>`:''}<div id="time">0:00.0<small></small></div><span id="phase"></span><span class="sp"></span>
    ${c?`<label id="tnL" hidden><span id="tnW">소리</span> <select id="tn">${TONES.map((t,i)=>`<option value="${i}">${t}</option>`).join('')}</select></label><label><input type="checkbox" id="cnt">카운트</label><label title="구간과 재생 위치가 박자 칸에 맞춰져요. G로 켜고 끄고, Alt를 누르고 있으면 잠깐 풀려요">스냅 <select id="sN">${SNAP.map(([k,n])=>`<option value="${k}">${n}</option>`).join('')}</select></label><button id="bS" hidden>구간 해제</button>`:''}<button id="zO" aria-label="작게 보기">−</button><button id="zI" aria-label="크게 보기">+</button></div>
   <div id="tw"><div id="hd"><div id="hi"></div></div><div id="tl" class="${R.role}" tabindex="0"><div id="inner"><canvas id="cv"></canvas></div></div></div>
   ${c?`<div class="bar"><b id="gN"></b><button id="gF">가이드·멀티 가져오기</button><button id="gC">메트로놈만</button><button id="gK" title="가이드와 함께 들리는 클릭 트랙">클릭</button><button id="gS2" title="고른 구간이나 재생 위치에 파트를 넣어요. 파트를 넣으면 가이드 보이스 트랙이 생겨요">파트 넣기</button><span class="sp"></span>
     <label>빠르기 <input type="number" id="tB" min="20" max="400" step="0.01" style="width:88px"></label><label>박자 <select id="tP">${[2,3,4,5,6,7,12].map(n=>`<option>${n}</option>`).join('')}</select></label><label>첫 박(초) <input type="number" id="tF" step="0.01" style="width:84px"></label></div><div class="row" id="gW" hidden><span class="dim"></span><button>취소</button></div>`:'<b id="gN"></b>'}
   <div class="lv" id="lv"></div></div>
   <aside id="side"><div class="pane">
     ${h?`<label class="f">말하기용 마이크<select id="tk"></select></label><div class="mt"><i id="tkM"></i></div><p class="warn" id="tkW" hidden></p><div class="row"><button id="mic"></button><button id="inS">입력 세팅</button></div><label class="vol">디렉터 목소리<input type="range" id="vT" min="0" max="2" step="0.05"></label>`
      :`${c?`<label class="f">말하기용 마이크<select id="tk"></select></label><div class="mt"><i id="tkM"></i></div><p class="warn" id="tkW" hidden></p><div class="row"><button id="mic"></button></div>`:''}<label class="vol">녹음 소리<input type="range" data-v="prog" min="0" max="1" step="0.02"></label><label class="vol">${c?'연주자 목소리':'대화 소리'}<input type="range" data-v="ply" min="0" max="1" step="0.02"></label>`}</div>
    ${c?`<div class="pane"><button id="mkF">${h?'완성 트랙 만들기':'완성 트랙 받기'}</button><div id="upl" hidden style="font-size:13px"></div><div id="files" class="files"></div>${h?`<div class="row" id="fRow" hidden><button id="fO">폴더 열기</button><button id="fS">디렉터에게 보내기</button><button id="fU" hidden>의뢰에 올리기</button></div>`:'<button id="fAll" hidden>모두 저장하기</button>'}</div>`:''}
    <div id="msgs" aria-live="polite"></div><form id="say"><input type="text" id="sayT" maxlength="500" placeholder="메시지 쓰기" aria-label="메시지 쓰기" autocomplete="off"><button>보내기</button></form></aside>
   ${c?`<dialog id="gP" aria-labelledby="gPt"><h2 id="gPt">가이드·멀티 가져오기</h2><label class="f">의뢰<select id="gS"></select></label><div id="gL"></div>
    <div class="dz"><button id="gB">내 컴퓨터에서 고르기</button><span class="dim">여기로 끌어다 놓아도 돼요. 압축(zip) 파일은 풀어서 넣어요.</span><input type="file" id="gI" multiple accept="audio/*,.wav,.mp3,.m4a,.flac,.aif,.aiff,.ogg,.zip" hidden></div>
    <div class="row"><span class="sp"></span><button id="gX">닫기</button><button class="pri" id="gO" disabled>가져오기</button></div></dialog>`:''}</div>`;
  R.last=0;people();const on=(q,f)=>{const e=$(q);if(e)e.onclick=f};
  $('#say').onsubmit=async e=>{e.preventDefault();const i=$('#sayT'),t=i.value.trim();if(!t)return;i.value='';try{await rpc('aoj_rec_say',{p_room:R.id,p_body:t});beat();if(hub())HUB.all({t:'nudge'});else if(ctl()&&up())act('nudge')}catch(x){i.value=t;tell(x.message)}};
  R.au??={};if(!h)for(const k of['prog','ply'])R.au[k]??=new Audio();
  document.querySelectorAll('[data-v]').forEach(i=>{const k=i.dataset.v,f=()=>{R.vol[k]=+i.value;R.au[k].volume=+i.value;i.style.setProperty('--v',i.value*100+'%')};i.value=R.vol[k]??1;f();i.oninput=()=>{f();PR.d.vol=R.vol;PR.save()}});
  if(c){tkUi();$('#tk').onchange=e=>MIC.use(MIC.read(e.target.value))}micUi();on('#mic',()=>{const t=MIC.get();R.mute=!R.mute;R.mic?.getAudioTracks().forEach(x=>x.enabled=!R.mute);if(h&&t?.in)HUB.send({t:'set',cfg:{talk_in:R.mute?255:t.in-1}});micUi()});
  if(h){const v=$('#vT');v.value=HUB.raw.cfg.talk_gain;const f=()=>v.style.setProperty('--v',v.value*50+'%');f();v.oninput=()=>{f();clearTimeout(v.t);v.t=setTimeout(()=>HUB.send({t:'set',cfg:{talk_gain:+v.value}}),120)};
    on('#inS',()=>{if(moving())return tell('멈춘 다음에 바꿀 수 있어요.');HUB.in=false;HUB.send({t:'air',on:false});clearTimeout(beat.t);clearTimeout(sigLoop.t);for(const n in R.peers){sig(n,'bye').catch(()=>{});drop(n)}try{HUB.ctx.close()}catch(e){}HUB.ctx=null;A.st=null;wizard();HUB.send({t:'state'})});
    on('#fO',()=>HUB.send({t:'folder'}));on('#fS',async()=>{if(busyFiles)return;busyFiles=true;try{await sendDir()}catch(e){tell(e.message)}finally{busyFiles=false}});on('#fU',toPost);const u=$('#fU');u.hidden=!(R.post&&(R.author||R.part!=null))}
  on('#mkF',()=>act('export'));on('#fAll',async()=>{for(const f of got.list){const a=document.createElement('a');a.href=f.url;a.download=f.name;a.click();await sleep(400)}});
  on('#bH',()=>act('seek',{to:0}));on('#bP',()=>act('play',{}));on('#bR',()=>act(A.st&&(A.st.phase=='rec'||A.st.phase=='tail')?'stop':'rec'));on('#bS',()=>act('sel',{sel:null}));
  if(c){$('#tn').onchange=e=>{act('tone',{i:+e.target.value});e.target.blur()};$('#cnt').onchange=e=>act('count',{on:e.target.checked});$('#sN').value=snapG();$('#sN').onchange=e=>{setSnap(e.target.value);e.target.blur()};GP.bind();on('#gC',()=>act('click'));on('#gK',()=>act('clk',{on:!A.clk}));on('#gS2',()=>{const b=$('#gS2').getBoundingClientRect();V.strip.add({clientX:b.left+20,clientY:b.bottom-10},A.pos,A.sel)});
    const t=()=>act('tempo',{bpm:+$('#tB').value,bpb:+$('#tP').value,first:+$('#tF').value||0});$('#tB').onchange=$('#tP').onchange=$('#tF').onchange=e=>{t();e.target.blur()}}
  on('#zI',()=>zoom(1.6));on('#zO',()=>zoom(1/1.6));
  const tl=$('#tl');V.strip?.close();V.strip=KIT.strip({el:tl,get y0(){return RU-tl.scrollTop},h:SH,t:e=>Math.max(0,(e.clientX-tl.getBoundingClientRect().left+tl.scrollLeft)/V.pps),x:t=>t*V.pps-tl.scrollLeft,secs:()=>A.secs||[],tempo,can:()=>ctl()&&!!A.st?.ready&&!['rec','tail'].includes(A.st.phase),set:L=>{A.secs=L;act('secs',{secs:L});dirty()},draw:()=>dirty()});
  tl.onscroll=()=>{dirty();$('#hi').style.transform=`translateY(${-tl.scrollTop}px)`};tl.onwheel=e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();zoom(e.deltaY<0?1.2:1/1.2,e.clientX)}};
  new ResizeObserver(()=>{if(!V.set)fit();else size()}).observe(tl);let dn=null;const at=e=>Math.max(0,(e.clientX-tl.getBoundingClientRect().left+tl.scrollLeft)/V.pps);let last=0;
  /* 테이크 양 끝을 잡아 당기기. 녹음된 데까지만 늘어남 */
  const edge=e=>{const L=A.room?.takes||[],y=e.clientY-tl.getBoundingClientRect().top+tl.scrollTop-RH-nT()*LH,k=L[Math.floor(y/LH)];if(!c||y<0||!k||['rec','tail'].includes(A.st?.phase))return null;const x=at(e),a=Math.abs(x-k.a)*V.pps,b=Math.abs(x-k.b)*V.pps;return Math.min(a,b)>7?null:{k,s:a<=b?'a':'b'}};
  const pull=(g,e)=>{const k=g.k,t=snapT(at(e),e.altKey),lo=Math.max(0,k.t0),hi=Math.max(k.b,k.t0+k.peaks.length*.05);return g.s=='a'?{id:k.id,a:Math.min(k.b-.05,Math.max(lo,t)),b:k.b}:{id:k.id,a:k.a,b:Math.max(k.a+.05,Math.min(hi,t))}};
  tl.onpointerdown=e=>{if(e.button||!c||e.offsetY<0||V.strip.down(e))return;if(e.clientY>tl.getBoundingClientRect().top+tl.clientHeight)return;const g=edge(e);if(g&&!ver8(A.st?.ver))tell(hub()?'테이크 끝을 당기려면 새 AOJ Recorder가 필요해요. 입력 세팅에서 새 버전을 받아 주세요.':'테이크 끝을 당기려면 연주자가 새 AOJ Recorder를 받아야 해요.');dn={t:at(e),x:e.clientX,g:g&&ver8(A.st?.ver)?g:null};if(dn.g||e.pointerType=='mouse')tl.setPointerCapture(e.pointerId)};
  tl.onpointermove=e=>{const now=performance.now();if(c&&now-last>40){last=now;moveCur({x:at(e),y:e.clientY-tl.getBoundingClientRect().top+tl.scrollTop})}if(!dn)tl.style.cursor=edge(e)?'ew-resize':'';if(dn?.g){if(Math.abs(e.clientX-dn.x)>3||V.trim){V.trim=pull(dn.g,e);dirty()}return}if(dn&&e.pointerType=='mouse'&&Math.abs(e.clientX-dn.x)>4){V.drag=snapR(dn.t,at(e),e.altKey);dirty()}};
  tl.onpointerup=e=>{if(!dn)return;const d=dn;dn=null;if(V.trim){const t=V.trim,k=A.room?.takes.find(k=>k.id==t.id);V.trim=null;if(k&&(k.a!=t.a||k.b!=t.b)){Object.assign(k,{a:t.a,b:t.b});act('take_trim',t)}dirty();return}if(V.drag){const g=V.drag;V.drag=null;if(g.b-g.a>.1)act('sel',{sel:g});dirty()}else if(Math.abs(e.clientX-d.x)<8)act('seek',{to:snapT(d.t,e.altKey)})};tl.onpointercancel=()=>{dn=null;V.drag=null;V.trim=null;dirty()};
  tl.onpointerleave=()=>{if(c)moveCur({x:null})};V.set=false;fit();refresh();if(!raf.on){raf.on=true;raf()}}
function micUi(){const b=$('#mic');if(!b)return;const t=MIC.get(),rec=R.role=='player'&&t?.in&&W.s.tracks.some(k=>k.ch.includes(t.in)),have=t&&t!='no'&&(t.in||R.mic),on=have&&!R.mute;b.hidden=t=='no';b.disabled=!have||rec;b.textContent=rec?'녹음 마이크로 말하는 중':!have?'마이크를 찾지 못했어요':on?'마이크 켜짐':'마이크 꺼짐';b.classList.toggle('on',!!on);b.setAttribute('aria-pressed',!!on)}
function moveCur(m){const o={t:'cur',n:R.me,r:R.role,...m};if(hub())HUB.all(o,'f');else{const f=R.peers[pl()?.nick]?.f;if(f?.readyState=='open')f.send(JSON.stringify(o))}}
const curs={};
function cursor(m){let c=curs[m.n];if(m.x==null){if(c){c.el.remove();delete curs[m.n]}return}if(!$('#inner'))return;if(!c||!c.el.isConnected){const el=document.createElement('div');el.className='cur r-'+(m.r=='player'?'player':'director');el.innerHTML=`<svg width="22" height="24"><path d="M2 1l16 13-8 .8L6 22z" fill="currentColor" stroke="#000"/></svg><span>${esc(m.n)}</span>`;$('#inner').append(el);c=curs[m.n]={el}}Object.assign(c,m);c.el.style.transform=`translate(${m.x*V.pps}px,${m.y}px)`}
addEventListener('keydown',e=>{if(!R||!$('#tl')||!ctl()||$('#gP')?.open||/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement?.tagName))return;const rec=A.st&&(A.st.phase=='rec'||A.st.phase=='tail');if(e.code=='Space'){e.preventDefault();act(rec?'stop':'play',{})}else if(e.code=='KeyG'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();setSnap(snapG()=='no'?PR.d.snapOn||'beat':'no')}else if(e.code=='KeyR'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();act(rec?'stop':'rec')}});
function linkUi(m){const el=$('#link');if(!el||!R)return;let t='',bad=false;
  if(m)t=m;else if(hub()){if(!HUB.ws)t='AOJ Recorder와 연결이 끊겼어요. 프로그램이 켜지면 저절로 다시 이어져요.',bad=true;else if(!A.st?.ready)t='소리 장치가 열리지 않았어요. 입력 세팅에서 확인해 주세요.',bad=true;else{const d=R.seats.find(s=>s.role=='director');if(d&&R.peers[d.nick]?.c?.readyState!='open')t=d.on?'디렉터와 연결하는 중이에요.':'디렉터를 기다리고 있어요. 혼자서도 녹음할 수 있어요.'}}
  else{const p=pl();if(!p)t='이 방에는 아직 연주자가 정해지지 않았어요.';else if(!up()){R.tries=(R.tries||0)+1;t=p.on?(R.tries>25?'연결이 오래 걸려요. 회사나 학교 인터넷은 막혀 있을 수 있어요. 휴대폰 핫스팟 같은 다른 인터넷으로 바꿔 보세요.':'연주자와 연결하는 중이에요.'):'연주자가 들어오기를 기다리고 있어요. 채팅은 지금도 할 수 있어요.';bad=R.tries>25&&p.on}else{R.tries=0;if(A.st&&!A.st.ready)t='연주자의 AOJ Recorder가 꺼져 있어요.',bad=true}}
  el.hidden=!t;el.textContent=t;el.classList.toggle('bad',bad)}
const fmt=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0')};
function dur(){return Math.max(10,A.guide?.dur||60,...(A.room?.takes||[]).map(t=>t.b))}
const view=()=>Math.min(dur(),A.guide?.click?40:1e9);
function fit(){const tl=$('#tl');if(!tl||!tl.clientWidth)return;V.pps=tl.clientWidth/view();tl.scrollLeft=0;size()}
function zoom(k,cx){const tl=$('#tl'),r=tl.getBoundingClientRect(),off=cx?cx-r.left:tl.clientWidth/2,t=(tl.scrollLeft+off)/V.pps;const min=tl.clientWidth/dur();V.pps=Math.max(min,Math.min(400,V.pps*k));V.set=V.pps>min||view()<dur();if(V.set){size();tl.scrollLeft=t*V.pps-off}else fit();for(const n in curs)curs[n].x!=null&&cursor(curs[n])}
const LH=54,RU=26,SH=24,RH=RU+SH,nT=()=>A.guide?.tracks?.length||0;
/* 안쪽 크기는 보이는 칸의 픽셀 크기로 정하지 않음. 그러면 스크롤바가 생겼다 사라지기를 되풀이해 화면이 떨림 */
function size(){const tl=$('#tl');if(!tl)return;if(!V.set&&tl.clientWidth)V.pps=tl.clientWidth/view();$('#inner').style.width=V.set?dur()*V.pps+'px':dur()/view()*100+'%';$('#inner').style.height=RH+(nT()+(A.room?.takes.length||0)+1)*LH+'px';dirty()}
/* 왼쪽 트랙 이름표: 크기, 음소거, 솔로. 테이크는 들림과 지우기 */
function heads(){const h=$('#hi');if(!h||!R)return;const c=ctl(),T=A.guide?.tracks||[],K=A.room?.takes||[],st=A.st,rec=st&&(st.phase=='rec'||st.phase=='tail'),key=[c,rec,A.guide?.click,T.map(t=>t.id+t.name),K.map(t=>t.id+(t.on?'+':'-')+t.a+'~'+t.b)].join();
  if(V.hk!==key||!h.children.length){V.hk=key;h.innerHTML=`<div class="chd" style="height:${RH}px"><span class="dim" style="top:${RU}px;height:${SH}px">파트</span></div>`+T.map(t=>`<div class="hr" data-t="${t.id}"><div class="hn"><b title="${esc(t.name)}">${esc(t.name)}</b>${c?`<button data-k="m" aria-label="${esc(t.name)} 음소거" title="음소거">M</button><button data-k="s" aria-label="${esc(t.name)} 솔로" title="솔로">S</button>${A.guide.click&&!t.sys?'':`<button data-rm="${t.id}" title="트랙 빼기" ${rec?'disabled':''}>빼기</button>`}`:''}</div>${c?`<input type="range" min="0" max="1.4" step="0.02" aria-label="${esc(t.name)} 크기">`:''}</div>`).join('')
      +K.map(t=>`<div class="hr tkr ${t.on?'':'off'}"><div class="hn"><b>테이크 ${t.id}</b>${c?`<button data-on="${t.id}" class="${t.on?'on':''}" aria-pressed="${t.on}" ${rec?'disabled':''}>${t.on?'들림':'꺼짐'}</button><button data-del="${t.id}" ${rec?'disabled':''}>지우기</button>`:''}</div><small class="dim">${fmt(t.a)} ~ ${fmt(t.b)}</small></div>`).join('')+(c?`<div class="hr"><div class="hn"><b>연주자 녹음</b><button data-fx aria-label="연주자 녹음 이펙트" title="리버브와 딜레이. 모든 테이크에 함께 걸려요">FX</button></div><small class="dim" id="fxS"></small></div>`:'');
    h.querySelectorAll('[data-t]').forEach(e=>{const id=+e.dataset.t;e.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>act('mix',{id,k:b.dataset.k,x:!b.classList.contains('on')}));const v=e.querySelector('input');if(v){v.oninput=()=>{v.style.setProperty('--v',v.value/1.4*100+'%');const n=performance.now(),go=()=>act('mix',{id,k:'v',x:+v.value});clearTimeout(v.t);if(n-(v.l||0)>70){v.l=n;go()}else v.t=setTimeout(go,80)};v.ondblclick=()=>{v.value=1;v.oninput()}}});
    h.querySelectorAll('[data-fx]').forEach(b=>b.onclick=()=>openFx(b));h.querySelectorAll('[data-rm]').forEach(b=>twice(b,'뺄까요?',()=>act('trdel',{id:+b.dataset.rm})));h.querySelectorAll('[data-on]').forEach(b=>b.onclick=()=>act('take_on',{id:+b.dataset.on,on:!b.classList.contains('on')}));h.querySelectorAll('[data-del]').forEach(b=>twice(b,'파일까지?',()=>act('take_del',{id:+b.dataset.del})))}
  const M=A.mix||[],solo=M.some(m=>m.s);h.querySelectorAll('[data-t]').forEach((e,i)=>{const m=M[i];if(!m)return;e.classList.toggle('off',m.m||(solo&&!m.s));e.querySelectorAll('[data-k]').forEach(b=>{const on=!!m[b.dataset.k];b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});const v=e.querySelector('input');if(v&&!v.matches(':active')){v.value=m.v;v.style.setProperty('--v',m.v/1.4*100+'%')}});
  h.querySelectorAll('[data-fx]').forEach(b=>{const f=fxOf();b.classList.toggle('on',!!(f.rv||f.dl))});const e=$('#fxS');if(e){const f=fxOf();e.textContent=[f.rv&&`리버브 ${pct(f.rv)}`,f.dl&&`딜레이 ${pct(f.dl)}`].filter(Boolean).join(', ')||'이펙트 없음'}fxUi();dirty()}
/* ---------- 연주자 녹음의 이펙트 창 ---------- */
const FXM={el:null},pct=v=>Math.round(v*100)+'%',fxOf=()=>A.fx?.me||{};
function closeFx(back){if(!FXM.el)return;FXM.el.remove();FXM.el=null;removeEventListener('pointerdown',fxAway,true);removeEventListener('keydown',fxEsc,true);if(back)$('#hi [data-fx]')?.focus()}
const fxAway=e=>{if(!FXM.el?.contains(e.target)&&!e.target.closest?.('[data-fx]'))closeFx()},fxEsc=e=>{if(e.key=='Escape'){e.stopPropagation();closeFx(true)}};
function openFx(b){const was=FXM.el;closeFx();if(was)return;if(!ver6(A.st?.ver))return tell(hub()?'리버브와 딜레이를 쓰려면 새 AOJ Recorder가 필요해요. 입력 세팅에서 새 버전을 받아 주세요.':'리버브와 딜레이를 쓰려면 연주자가 AOJ Recorder를 새 버전으로 바꿔야 해요.');
  const m=FXM.el=document.createElement('div'),sl=(k,n,hi)=>`<label class="vol">${n} <span data-o="${k}"></span><input type="range" data-f="${k}" min="0" max="${hi}" step="0.01"></label>`,o=(L)=>L.map(([v,n])=>`<option value="${v}">${n}</option>`).join('');m.className='fxM';m.setAttribute('role','dialog');m.setAttribute('aria-label','연주자 녹음 이펙트');
  m.innerHTML=`<b>연주자 녹음</b>${sl('rv','리버브',1)}${sl('dl','딜레이',1)}<hr><label class="vol">리버브 종류<select data-g="kind">${o(RVK.map((n,i)=>[i,n]))}</select></label><label class="vol">딜레이 간격<select data-g="note">${o(DLN)}</select></label>${sl('fb','되풀이',.8)}<p class="dim">듣는 소리에만 걸려요. 완성 트랙은 원본 그대로 저장돼요.</p>`;
  document.body.append(m);const r=b.getBoundingClientRect();m.style.left=Math.max(8,Math.min(innerWidth-m.offsetWidth-8,r.right+8))+'px';m.style.top=Math.max(8,Math.min(innerHeight-m.offsetHeight-8,r.top-10))+'px';
  const set=(k,x)=>act('fx',{k,x});
  m.querySelectorAll('[data-f]').forEach(v=>{v.oninput=()=>{fxShow(v,+v.value);const n=performance.now(),go=()=>{v.l=performance.now();set(v.dataset.f,+v.value)};clearTimeout(v.t);if(n-(v.l||0)>70)go();else v.t=setTimeout(go,80)}});m.querySelectorAll('[data-g]').forEach(v=>v.onchange=()=>set(v.dataset.g,+v.value));
  addEventListener('pointerdown',fxAway,true);addEventListener('keydown',fxEsc,true);fxUi();m.querySelector('input').focus()}
function fxShow(v,x){v.style.setProperty('--v',x/v.max*100+'%');FXM.el.querySelector(`[data-o="${v.dataset.f}"]`).textContent=pct(x)}
function fxUi(){const m=FXM.el;if(!m)return;if(!$('#hi'))return closeFx();const f=fxOf(),a=A.fx||fx0();
  m.querySelectorAll('[data-f]').forEach(v=>{if(v.matches(':active')||performance.now()-(v.l||0)<500)return;const x=(v.dataset.f=='fb'?a.fb:f[v.dataset.f])||0;v.value=x;fxShow(v,x)});m.querySelectorAll('[data-g]').forEach(v=>{v.value=a[v.dataset.g]})}
const dirty=()=>{V.dirty=true};
function refresh(){if(!$('#tl')||!R)return;const st=A.st,rec=st&&(st.phase=='rec'||st.phase=='tail');document.body.classList.toggle('rec',!!rec);
  $('#phase').textContent=!st?'':rec?(A.sel?'구간 녹음 중':'녹음 중'):st.phase=='play'?'재생 중':A.sel?`고른 구간 ${fmt(A.sel.a)} ~ ${fmt(A.sel.b)}`:'';
  $('#gN').textContent=A.guide?A.guide.name:'';
  if(ctl()){const off=!st||!st.ready;$('#bR').textContent=rec?'정지':A.sel?'구간 녹음':'녹음';$('#bR').disabled=off;const p=$('#bP');p.disabled=off||rec;p.innerHTML=st?.phase=='play'?I.stop:I.play;p.classList.toggle('on',st?.phase=='play');p.setAttribute('aria-label',st?.phase=='play'?'정지':'재생');$('#bH').disabled=off||rec;$('#bS').hidden=!A.sel;$('#cnt').checked=!!st?.count;$('#tnL').hidden=st?.tone===undefined;if(st?.tone!==undefined)$('#tn').value=st.tone;$('#tn').disabled=off||rec;$('#mkF').disabled=off||rec||!A.room?.takes.length;
    for(const[q,k]of[['#tB','bpm'],['#tF','first'],['#tP','bpb']]){const e=$(q);if(st&&document.activeElement!==e)e.value=k=='first'?Math.round(st.guide[k]*1000)/1000:st.guide[k];e.disabled=off||rec}$('#gC').disabled=$('#gK').disabled=$('#gS2').disabled=off||rec;$('#gK').hidden=!!A.guide?.click;$('#gK').classList.toggle('on',!!A.clk);$('#gK').setAttribute('aria-pressed',!!A.clk)}
  const T=A.room?.tracks||[];const lh=T.map(t=>`<div title="${esc(t.name)}">${esc(t.name)}${(t.midi?[]:t.ch).map(()=>'<div class="mt"><i></i></div>').join('')}</div>`).join('');if(V.lh!==lh||!$('#lv').children.length){V.lh=lh;$('#lv').innerHTML=lh}
  heads();
  linkUi();size()}
function levels(){const w=$('#tnW');if(w)w.textContent=A.snd===false?'준비 중':'소리';document.querySelectorAll('#lv .mt i').forEach((e,k)=>{e.style.transform=`scaleX(${bar(A.lvs[k])})`})}
function raf(){if(!R||!$('#cv')){raf.on=false;return}requestAnimationFrame(raf);const p=now();if(moving()||V.lp!==p){V.dirty=true;V.lp=p;const g=A.st?.guide,b=g&&g.bpm?(p-g.first)/(60/g.bpm*g.bpb):0,k=Math.floor(b+1e-6);$('#time').innerHTML=`${p<0?'시작 전':fmt(p)}<small>${g?`${k+1}마디 ${Math.floor((b-k+1e-6)*g.bpb)+1}박`:''}</small>`;
    if(moving()){const tl=$('#tl'),x=p*V.pps-tl.scrollLeft;if((x>tl.clientWidth*.92||x<0)&&!V.drag)tl.scrollLeft=Math.max(0,p*V.pps-tl.clientWidth*.15)}}
  if(V.dirty){V.dirty=false;paint(p)}}
const now=()=>A.pos+(moving()?Math.min(.5,(performance.now()-A.at)/1000):0);
function paint(p){const tl=$('#tl'),cv=$('#cv'),w=tl.clientWidth,h=$('#inner').offsetHeight,q=devicePixelRatio||1;if(!w)return;if(cv.width!=Math.round(w*q)||cv.height!=Math.round(h*q)){cv.width=Math.round(w*q);cv.height=Math.round(h*q);cv.style.width=w+'px';cv.style.height=h+'px'}
  const g=cv.getContext('2d'),s=tl.scrollLeft,X=t=>t*V.pps-s;g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,w,h);g.font='11px "Pretendard Variable",sans-serif';g.textBaseline='middle';
  const st=A.st?.guide,bs=st?.bpm?60/st.bpm:.5,bpb=st?.bpb||4,f=(st?.first||0)%(bs*bpb),bw=bs*bpb*V.pps,every=Math.max(1,2**Math.ceil(Math.log2(44/bw)));
  for(let k=Math.floor((s/V.pps-f)/bs/bpb);;k++){const t=f+k*bs*bpb,x=X(t);if(x>w)break;if(k%every==0&&t>=-1e-6){g.fillStyle='rgba(226,230,255,.10)';g.fillRect(x,0,1,h);g.fillStyle='#8f92ad';g.fillText(k+1+Math.round(((st?.first||0)-f)/-(bs*bpb)),x+5,RU/2)}if(bw>90&&every==1)for(let i=1;i<bpb;i++){g.fillStyle='rgba(226,230,255,.035)';g.fillRect(X(t+i*bs),RH,1,h)}{const u=ctl()&&gridSec();if(u&&u<bs-1e-9&&u*V.pps>9)for(let i=1;i<Math.round(bs*bpb/u);i++)if(Math.abs(i*u/bs-Math.round(i*u/bs))>.01){g.fillStyle='rgba(226,230,255,.022)';g.fillRect(X(t+i*u),RH,1,h)}}}
  g.fillStyle='rgba(226,230,255,.07)';g.fillRect(0,RU,w,1);g.fillRect(0,RH,w,1);{const y=tl.scrollTop;g.save();g.translate(0,y);V.strip?.paint(g,w);g.restore()}
  const wave=(P,t0,y,H,col,a=0,b=1e9)=>{g.fillStyle=col;for(let x=Math.max(0,Math.floor(X(Math.max(t0,a))));x<w;x++){const t=(x+s)/V.pps;if(t>=b)break;const i=Math.floor((t-t0)/.05),j=Math.max(i+1,Math.floor((t+1/V.pps-t0)/.05));if(i>=P.length)break;let m=0;for(let k=Math.max(0,i);k<j&&k<P.length;k++)m=Math.max(m,P[k]);const z=Math.max(1,m*(H-10));g.fillRect(x,y+(H-z)/2,1,z)}};
  let y=RH;const M=A.mix||[],solo=M.some(m=>m.s);(A.guide?.tracks||[]).forEach((t,i)=>{const m=M[i],off=m&&(m.m||(solo&&!m.s));wave(t.peaks,0,y,LH,off?'#3a3d52':'#5b74d6');y+=LH;g.fillStyle='rgba(226,230,255,.05)';g.fillRect(0,y,w,1)});
  for(const t0 of A.room?.takes||[]){const t=V.trim?.id==t0.id?{...t0,...V.trim}:t0,x=X(t.a),x2=X(t.b);g.fillStyle=t.on?'rgba(180,140,255,.13)':'rgba(226,230,255,.04)';g.fillRect(x,y+2,x2-x,LH-4);wave(t.peaks,t.t0,y,LH,t.on?'#b48cff':'#575a72',t.a,t.b);if(ctl()){g.fillStyle=t.on?'#b48cff':'#575a72';g.fillRect(x,y+2,2,LH-4);g.fillRect(x2-2,y+2,2,LH-4)}y+=LH}
  const e=V.drag||A.sel;if(e){g.fillStyle='rgba(122,162,255,.16)';g.fillRect(X(e.a),0,(e.b-e.a)*V.pps,h);g.fillStyle='#7aa2ff';g.fillRect(X(e.a),0,1.5,h);g.fillRect(X(e.b)-1.5,0,1.5,h)}
  if(A.st?.phase=='rec'){const a=A.sel?A.sel.a:A.st.cursor,b=Math.min(p,A.sel?A.sel.b:1e9);if(b>a){g.fillStyle='rgba(255,79,69,.24)';g.fillRect(X(a),y+2,(b-a)*V.pps,LH-4)}}
  g.fillStyle='#fff';g.fillRect(X(Math.max(0,p)),0,1.5,h)}
