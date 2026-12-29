/* 레코딩 룸 · 공동작업: 의뢰 하나에 프로젝트 하나. 의뢰를 올린 사람과 참여가 확정된 사람이 같은 타임라인을 함께 써요.
   트랙과 조각은 저장 창고(aoj_col_*)가 기준이고, 커서처럼 자주 바뀌는 것은 브라우저끼리 바로 주고받아요.
   원본 소리는 그대로 저장하고, 듣기에는 작게 줄인 것을 받아 써요. room.js 의 rpc, tell, esc, twice, OP, store 등을 같이 써요. */
'use strict';
const COL=(()=>{
const PAL=['#35d07f','#7aa2ff','#ff9a6b','#c9a7ff','#6fd6e0','#ff8fb3','#f2b46b','#a3e37a'],LH=76,RUL=26,SH=24,TOP=RUL+SH,SR=48000,MAXLEN=1800,PART=40*1048576;
const uid=()=>crypto.randomUUID(),cp=o=>JSON.parse(JSON.stringify(o)),clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),fmtT=t=>{t=Math.max(0,t);return Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0')};
let C=null,cx=null,master=null;
/* 나만의 설정 (다른 사람에게는 영향 없음) */
const ME=Object.assign({click:true,clickV:.8,gv:true,gvV:1,count:true,snap:'bar',mon:false,dev:'',inp:'0',lat:0,midi:false,kb:'',tone:0},mem.get('col',{})),keep=()=>mem.set('col',ME);

/* ---------- 고르는 화면과 목록 ---------- */
async function list(){
  $('#ttl').textContent='공동작업';$('#back').textContent='처음으로';let r;try{r=await rpc('aoj_col_list',{})}catch(e){$('#app').innerHTML=`<div class="page"><div class="card"><h2>${esc(e.message)}</h2></div></div>`;return}
  if(location.hash!='#together')return;
  const chip=t=>`<span class="who on" style="--c:${t.on?'var(--dir)':'var(--faint)'}"><i style="${t.on?'':'background:transparent'}"></i>${esc(t.nick)} <small class="dim">${t.author?'의뢰한 사람':esc(t.part||'')}</small></span>`;
  $('#app').innerHTML=`<div class="page"><div><h1>같은 프로젝트를 함께 만들어요</h1><p class="dim" style="margin-top:8px;max-width:62ch">의뢰마다 프로젝트가 하나씩 있어요. 의뢰를 올린 사람과 참여가 확정된 사람만 들어올 수 있고, 각자 트랙을 만들어 녹음하거나 소리 파일을 넣어요.</p></div>
   <div class="rooms">${r.posts.map(p=>`<div class="card rm"><b>${esc(p.title)}</b>${p.done?'<span class="dim">완료된 의뢰</span>':''}${p.team.map(chip).join('')}<span class="sp"></span><span class="dim">${p.tracks?`트랙 ${p.tracks}개`:'아직 비어 있어요'}</span><button class="pri" data-go="${p.id}">들어가기</button></div>`).join('')||'<div class="card dim">함께할 의뢰가 없어요. 세션콜에 의뢰를 올리거나, 신청한 의뢰에 참여가 확정되면 여기에 나와요.</div>'}</div></div>`;
  $('#app').onclick=e=>{const b=e.target.closest('[data-go]');if(b)location.hash='c-'+b.dataset.go}}

/* ---------- 들어가기 · 나가기 · 맞추기 ---------- */
async function enter(post){
  const c=C={post,rev:-1,msg:0,ep:0,busy:0,team:[],tracks:[],clips:[],srcs:new Map(),pend:new Map(),meta:{bpm:120,bpb:4,first:0,secs:[]},ph:0,pps:0,sel:null,trk:null,reg:null,loop:false,undo:[],redo:[],ms:{},peers:{},sid:uid().slice(0,8),bufs:new Map(),mv:{},recs:{}};
  try{await sync()}catch(e){if(C===c){C=null;tell(e.message);location.hash='together'}return}
  if(C!==c||!c.me)return;$('#ttl').textContent=c.title;$('#back').textContent='나가기';ui();c.timer=setInterval(()=>sync().catch(()=>{}),3000);c.tick=setInterval(tick,25);connect();KIT.loadVoices().catch(()=>{});raf()}
function leave(){const c=C;if(!c)return;if(c.rec)stopRec(true);stop();say({k:'bye'});C=null;KEYS.listen('',null);c.key?.end();clearInterval(c.timer);clearInterval(c.tick);c.strip?.close();c.stream?.getTracks().forEach(t=>t.stop());for(const p of Object.values(c.peers))p.pc?.close();c.ws?.close();
  rpc('aoj_col_sync',{p_post:c.post,p_rev:0,p_msg:0,p_leave:true},true).catch(()=>{});cx?.close().catch(()=>{});cx=null}
addEventListener('beforeunload',e=>{if(C&&(C.rec||C.pend.size||C.work||C.making)){e.preventDefault();e.returnValue=''}});
let run=null,again=false;
function sync(){if(run){again=true;return run}return run=(async()=>{try{do{again=false;await sync1()}while(again)}finally{run=null}})()}
async function sync1(){const c=C;if(!c)return;const ep=c.ep;let r;try{r=await rpc('aoj_col_sync',{p_post:c.post,p_rev:c.rev,p_msg:c.msg})}catch(e){if(C!==c)return;if(/확정된 사람|로그인/.test(e.message)&&c.me){tell(e.message);location.hash='together'}c.off=true;link();throw e}
  if(C!==c)return;c.off=false;const chan=c.chan;Object.assign(c,{me:r.me,title:r.title,author:r.author,done:r.done,chan:r.chan});if(chan&&chan!=r.chan)connect();
  if(JSON.stringify(c.team)!=JSON.stringify(r.team)){c.team=r.team;people();c.hk=''}
  if(r.msgs.length){c.msg=r.msgs[r.msgs.length-1].id;msgs(r.msgs)}
  if(r.tracks&&!c.busy&&!c.drag&&ep==c.ep){c.rev=r.rev;apply(r)}link()}
function apply(r){const c=C,old=JSON.stringify([c.clips,c.meta]);c.meta={...r.meta,bpm:+r.meta.bpm,first:+r.meta.first,secs:KIT.clean(r.meta.secs)};c.tracks=r.tracks.map(t=>({...t,vol:+t.vol,pan:+t.pan}));c.clips=r.clips;
  for(const s of r.srcs){const o=c.srcs.get(s.id);c.srcs.set(s.id,o?Object.assign(o,s):s)}for(const[id]of c.pend)if(r.clips.some(k=>k.id==id))c.pend.delete(id);c.mv={};
  if(c.sel&&!clip(c.sel))c.sel=null;if(c.trk&&!track(c.trk))c.trk=null;
  const need=r.srcs.filter(s=>!c.srcs.get(s.id).pk).map(s=>s.id);if(need.length)rpc('aoj_col_peaks',{p_post:c.post,p_ids:need}).then(m=>{for(const k in m){const s=c.srcs.get(k);if(s)s.pk=KIT.unpeaks(m[k])}dirty()}).catch(()=>{});
  load();refresh();if(old!=JSON.stringify([c.clips,c.meta]))replay()}
const clip=id=>C.clips.find(k=>k.id==id),track=id=>C.tracks.find(t=>t.id==id),color=n=>{const i=C.team.findIndex(t=>t.nick==n);return i<0?'#8f92ad':PAL[i%PAL.length]};
const mine=t=>!!t&&t.owner==C.me,can=t=>!C.done&&!!t&&(t.owner==C.me||C.author==C.me);
/* 저장 창고에 보내고, 다른 사람에게 바뀌었다고 알림 */
async function push(fn,a){const c=C;c.busy++;c.ep++;try{await rpc(fn,a);say({k:'up'});return true}catch(e){if(C===c){tell(e.message);c.rev=-1}return false}finally{c.busy--;if(C===c&&!c.busy)sync().catch(()=>{})}}

/* ---------- 고치기와 되돌리기 ---------- */
const flat=k=>({id:k.id,track:k.track,src:k.src,at:k.at,off:k.off,len:k.len,fi:k.fi||0,fo:k.fo||0,n:k.n||0}),topN=()=>Math.max(0,...C.clips.map(k=>k.n||0))+1;
function local(put,del){const D=new Set([...del,...put.map(k=>k.id)]);C.clips=C.clips.filter(k=>!D.has(k.id)).concat(put.map(flat)).sort((a,b)=>a.n-b.n||(a.id<b.id?-1:1));if(C.sel&&!clip(C.sel))C.sel=null;load();refresh();replay()}
function edit(put,del=[]){put=put.map(flat);const back={put:[],del:[]};for(const k of put){const o=clip(k.id);o?back.put.push(flat(o)):back.del.push(k.id)}for(const id of del){const o=clip(id);if(o)back.put.push(flat(o))}
  C.undo.push({back,go:{put,del}});if(C.undo.length>100)C.undo.shift();C.redo=[];local(put,del);return push('aoj_col_clips',{p_post:C.post,p_put:put,p_del:del}).then(ok=>{if(!ok&&C)C.undo=C.undo.filter(u=>u.back!==back);return ok})}
function step(back){if(C.rec||C.done)return;const a=back?C.undo:C.redo,b=back?C.redo:C.undo,u=a.pop();if(!u)return tell(back?'되돌릴 것이 없어요.':'다시 할 것이 없어요.');b.push(u);const g=back?u.back:u.go;local(g.put,g.del);push('aoj_col_clips',{p_post:C.post,p_put:g.put,p_del:g.del})}
const picked=()=>{const k=C.sel&&clip(C.sel);if(!k){tell('먼저 소리 조각을 눌러 골라 주세요.');return null}if(!can(track(k.track))){tell('이 트랙을 만든 사람과 의뢰를 올린 사람만 바꿀 수 있어요.');return null}return k};
function split(){if(C.rec)return;const t=pos(),k=picked();if(!k)return;const d=t-k.at;if(d<.02||k.len-d<.02)return tell('고른 조각 위에 재생 위치를 두고 잘라 주세요.');edit([{...k,len:d,fi:Math.min(k.fi,d),fo:0},{...k,id:uid(),at:t,off:k.off+d,len:k.len-d,fi:0,fo:Math.min(k.fo,k.len-d)}])}
function dup(){if(C.rec)return;const k=picked();if(!k)return;const n={...k,id:uid(),at:k.at+k.len,n:topN()};edit([n]);C.sel=n.id;refresh()}
function del(){if(C.rec)return;const k=picked();if(k){edit([],[k.id]);tell('지웠어요. 되돌리기로 다시 살릴 수 있어요.')}}
function setMeta(m){if(C.done)return;C.meta={...C.meta,...m};refresh();replay();push('aoj_col_meta',{p_post:C.post,p_meta:m})}
async function addTrack(name){const t={id:uid(),owner:C.me,name:(name||C.me).slice(0,60),vol:1,pan:0};C.tracks.push(t);C.trk=t.id;refresh();return await push('aoj_col_track_add',{p_post:C.post,p_id:t.id,p_name:t.name})?t:null}
function setTrack(t,o){Object.assign(t,o);mixNow();push('aoj_col_track_set',{p_id:t.id,p_set:o})}

/* ---------- 소리 받기 ---------- */
async function fn(body){let r;try{r=await fetch(SB.url+'/functions/v1/aoj-collab',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB.key},body:JSON.stringify({token:TOKEN,post:C?.post,...body})})}catch(e){throw new Error('저장 공간과 연결이 잘 안 돼요.')}
  const j=await r.json().catch(()=>null);if(!r.ok||!j||j.error)throw new Error(j?.error||'저장 공간과 연결이 잘 안 돼요.');return j}
const fulls=s=>Array.from({length:s.parts},(_,i)=>`${s.id}.f${i}`);
async function fetchAll(names){const{urls}=await fn({action:'down',names}),out=[];for(const u of urls){const r=await fetch(u);if(!r.ok)throw new Error('소리 파일을 받지 못했어요.');out.push(await r.arrayBuffer())}return out.length==1?out[0]:new Blob(out).arrayBuffer()}
const toBuf=chs=>{const b=new AudioBuffer({length:Math.max(1,chs[0].length),numberOfChannels:chs.length,sampleRate:SR});chs.forEach((c,i)=>b.copyToChannel(c,i));return b},decodeFull=b=>new OfflineAudioContext(2,1,SR).decodeAudioData(b);
/* 건반 연주는 원본이 음표라서 소리로 만들어 씀 */
const toMid=b=>JSON.parse(new TextDecoder().decode(b)),openFull=async(s,b)=>s.fmt=='midi'?toBuf(await KEYS.render(s.mid=toMid(b))):decodeFull(b),notesOf=async s=>s.mid??=toMid(await fetchAll(fulls(s)));
let loading=0;
/* 조각이 쓰는 소리를 세 개씩 받아 둠. 한 번 받은 것은 이 컴퓨터에 남겨서 다음에는 바로 열림 */
function load(){const c=C;if(!c)return;for(const id of new Set(c.clips.map(k=>k.src))){if(loading>=3)return;const s=c.srcs.get(id);if(!s||c.bufs.has(id)||s.wait||(s.bad&&Date.now()-s.bad<8000))continue;s.wait=true;loading++;
    (async()=>{let b=null;const lo=s.lo&&OP.ok(),key='col:'+id+(lo?'':'.f');try{b=await store(key)}catch(e){}if(!b){b=await fetchAll(lo?[id+'.o']:fulls(s));store(key,b).catch(()=>{})}const a=lo?toBuf(await OP.dec(b)):await openFull(s,b.slice(0));if(C!==c)return;c.bufs.set(id,a);s.bad=0;refresh();replay()})()
      .catch(e=>{console.warn(e);s.bad=Date.now();setTimeout(()=>C===c&&load(),8200)}).finally(()=>{s.wait=false;loading--;load();dirty()})}}

/* ---------- 재생 ---------- */
const SOFT=(()=>{const n=4097,a=new Float32Array(n);for(let i=0;i<n;i++){const x=(i/(n-1)*2-1)*4,v=Math.abs(x);a[i]=v<=.9?x:Math.sign(x)*(.9+.1*Math.tanh((v-.9)/.1))}return a})();
function ensure(){if(!cx){cx=new AudioContext({latencyHint:'interactive'});master=cx.createGain();const d=cx.createGain(),w=cx.createWaveShaper();d.gain.value=.25;w.curve=SOFT;master.connect(d);d.connect(w);w.connect(cx.destination);C.tg={};C.ck=cx.createGain();C.gv=cx.createGain();C.ck.connect(master);C.gv.connect(master)}if(cx.state=='suspended')cx.resume();return cx}
const pos=()=>{const p=C.pass;if(!p)return C.ph;const o=p.prev&&cx.currentTime<p.start?p.prev:p;return o.from+Math.max(0,cx.currentTime-o.start)};
/* 한 트랙에서 겹친 곳은 나중에 올린 조각만 들림 */
function segs(tid,L=C.clips){const K=L.filter(k=>k.track==tid),out=[];K.forEach((k,i)=>{let S=[[k.at,k.at+k.len]];for(const u of K.slice(i+1)){const a=u.at,b=u.at+u.len;S=S.flatMap(([x,y])=>b<=x||a>=y?[[x,y]]:[[x,a],[b,y]].filter(([p,q])=>q-p>1e-4))}for(const[a,b]of S)out.push({k,a,b})});return out}
/* 트랙의 조각들을 예약. bufs: 소리 번호 → AudioBuffer, at(t): 곡의 t초가 들리는 때 */
function lay(ac,out,tid,bufs,at,from,to){const S=segs(tid),L=[],F=.004;for(const{k,a:a0,b:b0}of S){const buf=bufs.get(k.src),a=Math.max(a0,from),b=Math.min(b0,to);if(!buf||b-a<.002)continue;
    const line=k.at-k.off,join=(t,e)=>S.some(o=>o.k!==k&&o.k.src==k.src&&Math.abs(o.k.at-o.k.off-line)<1e-4&&Math.abs(o[e]-t)<1e-4&&!(e=='a'?o.k.fi:o.k.fo)),end=k.at+k.len,env=t=>Math.min(1,k.fi?clamp((t-k.at)/k.fi,0,1):1)*Math.min(1,k.fo?clamp((end-t)/k.fo,0,1):1);
    const s=ac.createBufferSource(),g=ac.createGain(),P=g.gain;s.buffer=buf;s.connect(g);g.connect(out);const f=Math.min(F,(b-a)/3),jl=a==a0&&!k.fi&&join(a,'b'),jr=b==b0&&!k.fo&&join(b,'a');
    P.setValueAtTime(jl?1:0,at(a));if(!jl)P.linearRampToValueAtTime(env(a+f),at(a+f));for(const t of[k.at+k.fi,end-k.fo].sort((x,y)=>x-y))if(t>a+f&&t<b-f)P.linearRampToValueAtTime(env(t),at(t));if(!jr){P.linearRampToValueAtTime(env(b-f),at(b-f));P.linearRampToValueAtTime(0,at(b))}
    s.start(at(a),a-line,b-a);L.push(s)}return L}
function mixNow(){if(!cx||!C)return;const solo=C.tracks.some(t=>C.ms[t.id]?.s),set=(p,v)=>p.setTargetAtTime(v,cx.currentTime,.015);for(const t of C.tracks){let n=C.tg[t.id];if(!n){n=C.tg[t.id]={g:cx.createGain(),p:cx.createStereoPanner()};n.g.gain.value=0;n.g.connect(n.p);n.p.connect(master)}const m=C.ms[t.id]||{};set(n.g.gain,m.m||(solo&&!m.s)?0:t.vol*t.vol);set(n.p.pan,t.pan)}
  set(C.gv.gain,ME.gv?ME.gvV:0);if(C.kg){const t=track(C.trk),v=mine(t)?t.vol:1;set(C.kg.gain,v*v)}}
const loopOn=()=>C.loop&&C.reg&&!C.rec&&C.reg.b-C.reg.a>=.25;
/* 한 번 훑기를 예약. when: 이 때부터 from초가 들림 */
function pass(from,when,prev){const p={from,start:when,srcs:[],to:loopOn()&&from<C.reg.b-.01?C.reg.b:1e9,prev,next:from},at=t=>when+(t-from);mixNow();for(const t of C.tracks)if(!(C.rec&&C.rec.tr==t.id&&!C.rec.over))p.srcs.push(...lay(cx,C.tg[t.id].g,t.id,C.bufs,at,from,p.to));
  if(C.rec){const r=C.rec;p.srcs.push(...lay(cx,C.tg[r.tr].g,r.tr,C.bufs,at,from,r.a));if(r.b<1e8)p.srcs.push(...lay(cx,C.tg[r.tr].g,r.tr,C.bufs,at,Math.max(from,r.b),1e9))}
  p.srcs.push(...KIT.speak(cx,C.gv,C.meta.secs,C.meta,at,from,p.to));return p}
function halt(p,t){for(const s of p?.srcs||[])try{s.stop(t)}catch(e){}}
function play(from){ensure();halt(C.pass);if(C.loop&&C.reg&&!C.rec&&(from<C.reg.a||from>=C.reg.b))from=C.reg.a;C.pass=pass(from,cx.currentTime+.08);refresh()}
function stop(){if(!C?.pass)return;C.ph=Math.max(0,pos());halt(C.pass);halt(C.pass.prev);C.pass=null;refresh()}
/* 재생 중에 트랙이 바뀌면 지금 자리에서 이어서 다시 예약. 녹음 중에는 손대지 않음 */
function replay(){if(!C?.pass||C.rec)return;clearTimeout(C.rt);C.rt=setTimeout(()=>{if(C?.pass&&!C.rec)play(pos())},120)}
const endAt=()=>Math.max(0,...C.clips.map(k=>k.at+k.len));
function tick(){keyLv();const p=C?.pass;if(!p)return;const now=cx.currentTime,ahead=now+.15,m=C.meta;
  /* 클릭: 녹음 앞 카운트는 꺼 두어도 들림 */
  while(p.next<p.to&&p.start+(p.next-p.from)<ahead){const e=Math.min(p.to,p.next+.1);for(const[t,acc,lv]of KIT.clicks(m,p.next,e)){const pre=C.rec&&t<C.rec.pre-1e-6;if(pre?C.rec.count:ME.click)KIT.click(cx,Math.max(now,p.start+(t-p.from)),acc,C.ck,lv*(pre?1:ME.clickV))}p.next=e}
  if(p.to<1e8&&p.start+(p.to-p.from)<ahead){const t=p.start+(p.to-p.from);if(loopOn())C.pass=pass(C.reg.a,t,{from:p.from,start:p.start,srcs:p.srcs});else p.to=1e9,play(pos());return}
  if(C.rec&&C.rec.b<1e8&&pos()>=C.rec.b+.3)stopRec();else if(!C.rec&&!loopOn()&&pos()>Math.max(endAt(),(m.secs.length?KIT.barT(m,m.secs[m.secs.length-1].b):0),30)+1){stop();C.ph=0}}

/* ---------- 녹음 ---------- */
const WK=`class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.b=null;this.n=0;this.mx=[];this.port.onmessage=e=>{this.on=e.data;if(!this.on)this.flush()}}flush(){if(this.b&&this.n)this.port.postMessage({f:this.f0,ch:this.b.map(c=>c.slice(0,this.n))});this.b=null;this.n=0}
 process(I){const i=I[0];if(!i||!i.length)return true;for(let c=0;c<i.length;c++){const x=i[c];let m=this.mx[c]||0;for(let k=0;k<x.length;k++){const v=Math.abs(x[k]);if(v>m)m=v}this.mx[c]=m}if(currentFrame%2048<128){this.port.postMessage({lv:this.mx});this.mx=[]}
  if(this.on){if(!this.b||this.b.length!=i.length){this.flush();this.b=i.map(()=>new Float32Array(8192));this.f0=currentFrame}for(let c=0;c<i.length;c++)this.b[c].set(i[c],this.n);this.n+=i[0].length;if(this.n+128>8192)this.flush()}return true}}registerProcessor('col-rec',R)`;
async function openIn(){const c=C;ensure();c.stream?.getTracks().forEach(t=>t.stop());c.stream=null;let st;const want={echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:{ideal:32},latency:0};
  try{st=await navigator.mediaDevices.getUserMedia({audio:{...want,...(ME.dev?{deviceId:{exact:ME.dev}}:{})}})}catch(e){if(ME.dev&&e.name=='OverconstrainedError'){ME.dev='';keep();return openIn()}throw new Error(e.name=='NotAllowedError'?'마이크가 막혀 있어요. 주소창 왼쪽 단추를 눌러 마이크를 허용해 주세요.':'녹음 장치를 열 수 없어요. 다른 프로그램이 쓰고 있는지 확인해 주세요.')}
  if(C!==c){st.getTracks().forEach(t=>t.stop());return}c.stream=st;const tr=st.getAudioTracks()[0],S=tr.getSettings();c.nIn=clamp(S.channelCount||1,1,32);c.inLat=S.latency||0;tr.onended=()=>{if(C===c){c.stream=null;tell('녹음 장치가 빠졌어요.');dock()}};
  if(!cx.colMod){cx.colMod=cx.audioWorklet.addModule(URL.createObjectURL(new Blob([WK],{type:'text/javascript'})))}await cx.colMod;if(C!==c)return;try{c.src?.disconnect();c.node?.disconnect();c.mon?.disconnect()}catch(e){}
  c.src=cx.createMediaStreamSource(st);const n=c.node=new AudioWorkletNode(cx,'col-rec',{channelCount:Math.max(1,c.nIn),channelCountMode:'explicit',channelInterpretation:'discrete'}),z=cx.createGain();z.gain.value=0;c.src.connect(n);n.connect(z);z.connect(cx.destination);
  n.port.onmessage=e=>{const d=e.data;if(d.lv&&ME.midi)return;if(d.lv){const L=inCh().map(i=>d.lv[i]||0);c.lv=Math.max(0,...L);const r=c.rec;if(r&&c.pass){const t=pos()-r.lat;if(t>=r.a&&t<r.b)r.live.push([t,c.lv])}}else c.rec?.chunks.push(d)};
  c.sp=cx.createChannelSplitter(Math.max(1,c.nIn));c.src.connect(c.sp);c.mon=cx.createGain();c.mon.connect(master);monitor();
  c.devs=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind=='audioinput'&&d.label);dock()}
/* 고른 입력 번호들 (0부터) */
const inCh=()=>{const v=ME.inp,n=C?.nIn||1;if(v.startsWith('s')){const i=+v.slice(1);return i+1<n?[i,i+1]:[0]}return[+v<n?+v:0]};
function monitor(){const c=C;if(!c.sp)return;try{c.sp.disconnect()}catch(e){}if(!ME.mon)return;const ch=inCh();if(ch.length==1)c.sp.connect(c.mon,ch[0]);else{const m=cx.createChannelMerger(2);c.sp.connect(m,ch[0],0);c.sp.connect(m,ch[1],1);m.connect(c.mon)}}
/* ---------- 미디 건반 ---------- */
/* 건반을 누른 때(ts)에 들리고 있던 곡의 자리 */
function heard(p,ts){const o=cx.getOutputTimestamp?.(),t=o?.performanceTime?o.contextTime+(ts-o.performanceTime)/1000:cx.currentTime-(cx.outputLatency||0);return p.from+t-p.start}
async function openKeys(){const c=C;ensure();const L=await KEYS.open(()=>{if(C===c)keys()});if(C!==c)return;if(!c.key){c.kg=cx.createGain();c.kg.connect(master);c.held=new Map();c.key=await KEYS.live(cx,c.kg,(t,p)=>{if(C===c&&t==ME.tone){c.kp=p;dock()}});if(C!==c)return c.key.end();tone(ME.tone)}keys();if(!L.length)throw new Error('건반이 보이지 않아요. 건반을 컴퓨터에 꽂고 전원을 켜 주세요.')}
const tone=t=>{ME.tone=t;keep();C.held?.clear();C.key?.tone(t).catch(e=>tell(e.message));mixNow();dock()};
function keys(){const c=C;KEYS.listen('',null);if(!ME.midi||!c.key)return dock();KEYS.listen(ME.kb,(m,ts)=>{if(C!==c)return;if(cx.state=='suspended')cx.resume();c.key.ev(...m);if(m[0]==0x90&&m[2])c.held.set(m[1],[m[2]/127,performance.now()]);else if(m[0]==0x80||m[0]==0x90)c.held.delete(m[1]);const r=c.rec;if(r?.ev&&c.pass)r.ev.push([heard(c.pass,ts),...m])});dock()}
function keyLv(){const c=C;if(!c||!ME.midi||!c.held)return;let m=0;const now=performance.now();for(const[v,t]of c.held.values())m=Math.max(m,v*(.35+.65*Math.exp((t-now)/830)));c.lv=m*.5;const r=c.rec;if(r?.ev&&c.pass&&m){const t=pos();if(t>=r.a&&t<r.b)r.live.push([t,m*.8])}}
/* 친 것을 소리로 만들어 트랙에 넣음. 소리를 못 만들면 친 것을 잃지 않게 미디 파일로 남김 */
async function putKeys(c,r,t1){const a1=Math.max(0,r.a),b=Math.min(r.b,t1);if(!KEYS.count(KEYS.cut(r.ev,a1,b))){refresh();return tell('친 음이 없어요. 건반을 확인해 주세요.')}
  /* 앞 마디에 친 것도 담아 두고 조각은 녹음 위치부터 보임. 왼쪽 끝을 당기면 나옴. 살짝 먼저 친 첫 음은 살림 */
  const a0=Math.max(0,r.from),ev=KEYS.cut(r.ev,a0,b),a=Math.max(a0,Math.min(a1,...r.ev.filter(e=>(e[1]&0xf0)==0x90&&e[3]>0&&e[0]>=a1-.08&&e[0]<a1).map(e=>e[0]))),end=Math.max(...ev.filter(e=>e[1]==0x80).map(e=>e[0])),mid={tone:r.tone,ev,dur:Math.round((r.b<1e8?b-a0:Math.max(b-a0,end+2.5))*1e4)/1e4},name=`${track(r.tr)?.name||c.me} ${c.clips.filter(k=>k.track==r.tr).length+1}`;c.ph=a;c.making=(c.making||0)+1;refresh();
  try{const chs=await KEYS.render(mid);if(C===c)await addSound({name,chs,sr:SR,mid},{track:r.tr,at:a,off:a-a0,len:mid.dur-(a-a0)})}
  catch(e){console.warn(e);KIT.save(new Blob([KEYS.smf(name,ev,c.meta.bpm,c.meta.bpb)],{type:'audio/midi'}),eng(name,1)+'.mid');tell((e.message||'건반 소리를 만들지 못했어요.')+' 친 것은 미디 파일로 저장했어요.')}finally{c.making--;if(C===c)refresh()}}
const midClip=()=>{const k=C?.sel&&clip(C.sel),s=k&&C.srcs.get(k.src);return s?.fmt=='midi'&&can(track(k.track))?{k,s}:null};
/* 이미 친 연주의 소리 바꾸기: 같은 연주에서 나온 이 트랙의 조각이 모두 바뀌고, 되돌리기도 됨 */
async function retone(t){const c=C,m=midClip();if(!m||c.making||c.rec)return dock();c.making=1;refresh();try{const mid={...await notesOf(m.s),tone:t},chs=await KEYS.render(mid);if(C!==c)return;const id=uid(),P={id,k:{},s:{name:m.s.name,chs,sr:SR,mid},peaks:KIT.peaks(chs,SR),pct:0};c.srcs.set(id,{id,name:m.s.name,dur:mid.dur,pk:KIT.unpeaks(P.peaks)});await store1(c,P);if(C!==c)return;
    await edit(c.clips.filter(k=>k.src==m.s.id&&k.track==m.k.track).map(k=>({...k,src:id})));tell(`${KEYS.TONES[t]} 소리로 바꿨어요.`)}catch(e){console.warn(e);tell(e.message||'소리를 바꾸지 못했어요.')}finally{c.making=0;if(C===c)refresh()}}
async function record(){const c=C;if(c.rec)return stopRec();if(c.done)return tell('완료된 의뢰라서 녹음할 수 없어요.');if(c.arming)return;c.arming=true;
  const midi=ME.midi;try{if(midi)await openKeys();else if(!c.stream)await openIn();if(C!==c)return;let t=track(c.trk);if(!mine(t))t=c.tracks.filter(mine).pop();if(!t){t=await addTrack();if(!t||C!==c)return}c.trk=t.id;
    const g=c.reg&&!c.loop?c.reg:null,a=g?g.a:pos(),b=g?g.b:1e9,[from,pre]=g||ME.count?KIT.lead(c.meta,a):[a,a];stop();c.rec={tr:t.id,a,b,pre,from,count:ME.count||!!g,chunks:[],live:[],ev:midi?[]:null,tone:ME.tone,ch:midi?null:inCh(),lat:(cx.outputLatency||0)+(cx.baseLatency||0)+(c.inLat||0)+ME.lat/1000};
    c.pass=pass(from,cx.currentTime+.12);if(!midi)c.node.port.postMessage(true);say({k:'rec',tr:t.id,a,b:g?b:0,w:a-from});refresh()}
  catch(e){console.warn(e);tell(e.message||'녹음을 시작하지 못했어요.')}finally{c.arming=false}}
async function stopRec(quit){const c=C,r=c?.rec;if(!r||r.end)return;r.end=true;const p=c.pass,t1=pos();if(!r.ev)c.node.port.postMessage(false);say({k:'rec'});if(quit)return;await sleep(120);if(C!==c)return;stop();c.rec=null;if(r.ev)return putKeys(c,r,t1);
  const K=r.chunks;const n=K.reduce((s,k)=>s+k.ch[0].length,0);if(!n){refresh();return tell('녹음된 소리가 없어요. 입력 장치를 확인해 주세요.')}
  const sr=cx.sampleRate,chs=r.ch.map(i=>{const a=new Float32Array(n);let o=0;for(const k of K){a.set(k.ch[i]||k.ch[0],o);o+=k.ch[0].length}return a}),t0=p.from+(K[0].f/sr-p.start)-r.lat,a=Math.max(0,r.a,t0),b=Math.min(r.b,t1,t0+n/sr);
  if(b-a<.2){refresh();return tell('녹음이 너무 짧아요.')}c.ph=r.b<1e8?r.a:a;const num=c.clips.filter(k=>k.track==r.tr).length+1;
  addSound({name:`${track(r.tr)?.name||c.me} ${num}`,chs,sr},{track:r.tr,at:a,off:a-t0,len:b-a})}

/* ---------- 소리 넣기: 내 컴퓨터 → 원본 저장 + 듣기용 → 트랙의 조각 ---------- */
async function to48(chs,sr){if(sr==SR)return chs;const o=new OfflineAudioContext(chs.length,Math.ceil(chs[0].length*SR/sr),SR),b=o.createBuffer(chs.length,chs[0].length,sr);chs.forEach((c,i)=>b.copyToChannel(c,i));const s=o.createBufferSource();s.buffer=b;s.connect(o.destination);s.start();const y=await o.startRendering();return chs.map((_,i)=>y.getChannelData(i))}
const putFile=(url,blob,on)=>new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('PUT',url);x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('x-upsert','true');x.upload.onprogress=e=>on(e.loaded);x.onload=()=>x.status<300?res():rej(new Error('소리 파일을 올리지 못했어요.'));x.onerror=()=>rej(new Error('소리 파일을 올리지 못했어요. 인터넷 연결을 확인해 주세요.'));x.send(blob)});
/* s: {name, chs, sr, bytes(이미 줄여진 파일이면 원본)}. 내 화면에는 바로 보이고, 다 올라가면 모두에게 보임 */
function addSound(s,where){const c=C,id=uid(),k=flat({id:uid(),src:id,...where,n:topN()}),P={k,s,id,pct:0};c.srcs.set(id,{id,name:s.name,dur:s.chs[0].length/s.sr,pk:KIT.unpeaks(P.peaks=KIT.peaks(s.chs,s.sr))});c.pend.set(k.id,P);c.sel=null;refresh();return upload(c,P)}
/* 소리 파일을 저장 공간에 올리고 적어 둠 */
async function store1(c,P){const s=P.s,dur=s.chs[0].length/s.sr,fmt=s.mid?'midi':s.bytes?'raw':'flac';
    if(!P.files){const hi=await to48(s.chs,s.sr);if(C===c&&!c.bufs.has(P.id)){c.bufs.set(P.id,toBuf(hi));refresh()}const full=s.mid?new TextEncoder().encode(JSON.stringify(s.mid)):s.bytes?new Uint8Array(s.bytes):await KIT.flac(s.chs,s.sr);let lo=null;if((s.mid||!s.bytes&&full.length>1e6)&&OP.ok())try{await OP.cal();lo=await OP.enc(hi)}catch(e){console.warn(e)}
      const F=[];for(let o=0;o<full.length;o+=PART)F.push([`${P.id}.f${F.length}`,new Blob([full.subarray(o,o+PART)])]);P.parts=F.length;if(lo)F.push([P.id+'.o',new Blob([lo])]);P.lo=!!lo;P.files=F}
    const size=P.files.reduce((a,f)=>a+f[1].size,0);await rpc('aoj_col_src_add',{p_post:c.post,p_src:{id:P.id,name:s.name,dur,fmt,parts:P.parts,lo:P.lo,size,peaks:P.peaks}});
    const{urls}=await fn({post:c.post,action:'up',names:P.files.map(f=>f[0])});let done=0;for(let i=0;i<urls.length;i++){await putFile(urls[i],P.files[i][1],n=>{P.pct=(done+n)/size;dirty()});done+=P.files[i][1].size}
    Object.assign(c.srcs.get(P.id),{fmt,parts:P.parts,lo:P.lo,mid:s.mid})}
async function upload(c,P){P.err=null;P.pct=0;refresh();try{await store1(c,P);
    if(C!==c){await rpc('aoj_col_clips',{p_post:c.post,p_put:[P.k],p_del:[]});return true}
    const ok=await edit([P.k]);if(!ok)throw new Error('');c.pend.delete(P.k.id);P.s=P.files=null;refresh();return true}
  catch(e){console.warn(e);P.err=e.message||'넣지 못했어요.';if(C===c){if(e.message)tell(e.message);refresh()}return false}}
/* 끌어다 놓은 파일. tr: 놓은 트랙(내가 바꿀 수 있으면 첫 파일은 거기에), 나머지는 새 트랙으로 */
async function addFiles(fs,tr,at){const c=C;if(c.done)return tell('완료된 의뢰라서 넣을 수 없어요.');if(c.work)return tell('파일을 넣는 중이에요. 끝나면 다시 해 주세요.');c.work=true;fs=[...fs].filter(f=>okFile(f.name));
  try{if(!fs.length)throw new Error('소리 파일이 없어요. wav, mp3 파일이나 압축(zip) 파일을 넣어 주세요.');const L=await openFiles(await Promise.all(fs.map(async f=>({name:f.name,bytes:await f.arrayBuffer()}))));if(!L.length)throw new Error('압축 파일 안에 소리 파일이 없어요.');
    const ups=[],empty=!c.clips.length&&!c.pend.size&&!c.meta.set;let i=0;for(const f of L){if(C!==c)return;tell(`여는 중 ${++i}/${L.length} · ${f.name}`);const small=/\.(mp3|m4a|aac|ogg|opus|flac)$/i.test(f.name);let b;try{b=await decodeFull(f.bytes.slice(0))}catch(e){tell(`${f.name}: 소리로 열 수 없는 파일이에요.`);continue}
      if(b.duration>MAXLEN){tell(`${f.name}: 30분이 넘는 소리는 넣을 수 없어요.`);continue}if(b.duration<.02)continue;let chs=[b.getChannelData(0)];if(b.numberOfChannels>1){const r=b.getChannelData(1);let same=true;for(let k=0;k<r.length;k+=5)if(Math.abs(r[k]-chs[0][k])>1e-5){same=false;break}if(!same||small)chs.push(r)}
      const name=f.name.replace(/\.[^.]+$/,'');let t=i==1&&can(tr)?tr:null;if(!t)t=await addTrack(name);if(!t||C!==c)return;
      if(empty&&i==1&&at==0){tell('빠르기를 찾는 중이에요.');await sleep(30);const d=detectTempo(b,4,false);if(d.bpm>=20&&d.bpm<=400)setMeta({bpm:d.bpm,bpb:4,first:Math.round(d.firstDownbeat*1000)/1000})}
      ups.push(await addSound({name,chs,sr:SR,bytes:small?f.bytes:null},{track:t.id,at,off:0,len:b.duration}))}
    if(C===c&&ups.length&&ups.every(Boolean))tell(ups.length>1?`소리 ${ups.length}개를 넣었어요.`:'소리를 넣었어요.')}
  catch(e){console.warn(e);tell(e.message||'파일을 넣지 못했어요.')}finally{c.work=false}}

/* ---------- 받기 ---------- */
const eng=(n,i)=>{const x=n.replace(/[^\w .-]/g,'').replace(/\s+/g,' ').trim();return/[a-z]/i.test(x)?x:`Track ${i}${x?' '+x:''}`};
/* 원본 음질로, 모든 트랙을 같은 길이로. 1마디가 DAW의 마디 선에 오도록 앞에 예비 마디를 둠 (AOJ Studio 받기와 같은 규칙) */
async function download(mix){const c=C;if(c.work||c.making)return tell('다른 파일을 만드는 중이에요.');if(!c.clips.length)return tell('아직 받을 소리가 없어요.');if(c.pend.size)return tell('올리는 중인 소리가 있어요. 끝나면 다시 눌러 주세요.');c.work=true;const box=$('#cD');
  try{const m=cp(c.meta),B=KIT.bar(m),lead=mix?0:Math.max(1,Math.floor(m.first/B)+1)*B-m.first,end=Math.max(endAt(),...m.secs.map(s=>KIT.barT(m,s.b)))+.5,len=Math.ceil((end+lead)*SR),clips=cp(c.clips),solo=c.tracks.some(t=>c.ms[t.id]?.s),T=c.tracks.filter(t=>clips.some(k=>k.track==t.id)&&(!mix||!(c.ms[t.id]?.m||(solo&&!c.ms[t.id]?.s)))),files=[],mids=[],sum=mix&&new OfflineAudioContext(2,len,SR);let i=0;if(!T.length)throw new Error('들리는 트랙이 없어요.');
    const show=t=>{box.hidden=false;box.textContent=t};
    for(const t of T){i++;show(`원본 받는 중 ${i}/${T.length} · ${t.name}`);const ids=[...new Set(clips.filter(k=>k.track==t.id).map(k=>k.src))],bufs=new Map();for(const id of ids){const s=c.srcs.get(id);bufs.set(id,await openFull(s,await fetchAll(fulls(s))));if(C!==c)return}
      if(mix){const g=sum.createGain(),p=sum.createStereoPanner();g.gain.value=t.vol*t.vol;p.pan.value=t.pan;g.connect(p);p.connect(sum.destination);lay(sum,g,t.id,bufs,x=>x,0,1e9);continue}
      const C2=Math.max(...[...bufs.values()].map(b=>b.numberOfChannels)),o=new OfflineAudioContext(C2,len,SR);lay(o,o.destination,t.id,bufs,x=>x+lead,0,1e9);const y=await o.startRendering();files.push(KIT.entry(`${String(i).padStart(2,'0')} ${eng(t.name,i)}.wav`,KIT.wav24(Array.from({length:C2},(_,k)=>y.getChannelData(k)),SR)));
      const ev=[];for(const{k,a,b}of segs(t.id,clips)){const s=c.srcs.get(k.src);if(s.fmt!='midi')continue;const z=k.at-k.off;for(const e of KEYS.cut((await notesOf(s)).ev.map(e=>[e[0]+z,...e.slice(1)]),a,b,.0005))ev.push([e[0]+a+lead,...e.slice(1)])}
      if(KEYS.count(ev))mids.push([`${String(i).padStart(2,'0')} ${eng(t.name,i)}.mid`,KEYS.smf(eng(t.name,i),ev.sort((x,y)=>x[0]-y[0]||(x[1]==0x90)-(y[1]==0x90)),m.bpm,m.bpb)])}
    const base=eng(c.title,'').replace(/^Track\s*/,'').trim()||'AOJ';
    if(mix){show('한 곡으로 섞는 중');const y=await sum.startRendering(),ch=[y.getChannelData(0),y.getChannelData(1)];let pk=0;for(const d of ch)for(let k=0;k<d.length;k++)pk=Math.max(pk,Math.abs(d[k]));if(pk>.97)for(const d of ch)for(let k=0;k<d.length;k++)d[k]*=.97/pk;KIT.save(new Blob([KIT.wav24(ch,SR)],{type:'audio/wav'}),`${base} ${m.bpm}BPM Mix 24bit 48kHz.wav`);tell('지금 들리는 크기 그대로 한 곡으로 받았어요.')}
    else{show('클릭과 가이드 보이스 만드는 중');const add=(n,b)=>files.push(KIT.entry(`${String(files.length+1).padStart(2,'0')} ${n}.wav`,KIT.wav24([b.getChannelData(0)],SR)));add('Click',await KIT.renderClick(m,end,SR,lead));if(m.secs.length)add('Guide Voice',await KIT.renderVoice(m.secs,m,end,SR,lead));
      show('zip 파일로 묶는 중');KIT.save(KIT.zip([...files,...mids.map(x=>KIT.entry(...x))]),`${base} ${m.bpm}BPM Tracks 24bit 48kHz.zip`);tell(`트랙 ${files.length}개를 zip 하나로 받았어요. DAW 빠르기를 ${m.bpm} BPM으로 맞추고 1마디 맨 앞에 올리세요.`)}}
  catch(e){console.warn(e);tell(e.message||'파일을 만들지 못했어요.')}finally{c.work=false;box.hidden=true}}

/* ---------- 서로 잇기: 커서, 녹음 중 표시, "바뀌었어요" ----------
   처음 인사와 연결은 수퍼베이스 줄로, 그다음부터는 브라우저끼리 바로. 바로 이어지지 않는 사람에게는 줄로 천천히 보냄 */
function connect(){const c=C;c.ws?.close();const w=c.ws=new WebSocket(SB.url.replace('http','ws')+'/realtime/v1/websocket?apikey='+SB.key+'&vsn=1.0.0'),topic=c.topic='realtime:col-'+c.chan;c.wsOk=false;
  w.onopen=()=>w.send(JSON.stringify({topic,event:'phx_join',ref:'1',join_ref:'1',payload:{config:{broadcast:{self:false,ack:false},presence:{key:''},private:false}}}));
  w.onmessage=e=>{if(C!==c||c.ws!==w)return;let m;try{m=JSON.parse(e.data)}catch(x){return}if(m.event=='phx_reply'&&m.ref=='1'){if(m.payload.status=='ok'){c.wsOk=true;cast({k:'hi'})}else w.close()}else if(m.event=='broadcast')try{hear(m.payload.payload||{},true)}catch(x){console.warn(x)}};
  w.onclose=()=>{if(C!==c||c.ws!==w)return;c.wsOk=false;setTimeout(()=>{if(C===c&&c.ws===w)connect()},2000)};
  clearInterval(c.hb);c.hb=setInterval(()=>{if(C!==c)return clearInterval(c.hb);if(c.wsOk){w.readyState==1&&w.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:'h'}));cast({k:'hi'})}const t=Date.now();for(const s in c.peers)if(t-c.peers[s].seen>25000)drop(s)},9000)}
let ref=1;
function cast(o){const c=C;if(c?.wsOk&&c.ws.readyState==1)c.ws.send(JSON.stringify({topic:c.topic,event:'broadcast',ref:String(++ref),join_ref:'1',payload:{type:'broadcast',event:'m',payload:{...o,s:c.sid,n:c.me}}}))}
/* 이어진 사람에게는 바로, 하나라도 안 이어졌으면 줄로도 */
function say(o,fast){const c=C;if(!c)return;let left=false;const s=JSON.stringify({...o,s:c.sid,n:c.me});for(const p of Object.values(c.peers)){const d=fast?p.f:p.d;if(d?.readyState=='open'){if(!fast||d.bufferedAmount<20000)d.send(s)}else left=true}
  if(!left)return;if(!fast)return cast(o);const now=performance.now();if(now-(c.slow||0)>600||o.x===null){c.slow=now;cast(o)}}
function hear(m,wire){const c=C;if(!m||m.s==c.sid||typeof m.s!='string'||(m.to&&m.to!=c.sid))return;if(!c.team.some(t=>t.nick==m.n)){if(wire)sync().catch(()=>{});return}
  let p=c.peers[m.s];if(m.k=='bye'){drop(m.s);return}if(!p){p=c.peers[m.s]={n:m.n,s:m.s};if(wire)cast({k:'hi',to:m.s});if(c.rec)say({k:'rec',tr:c.rec.tr,a:c.rec.a,b:0,w:0});people()}p.seen=Date.now();
  if(m.k=='hi'){if(!p.pc&&c.sid<m.s&&!(p.fail>2))offer(p).catch(()=>{})}
  else if(m.k=='offer')answer(p,m).catch(e=>console.warn(e));else if(m.k=='answer'){if(p.g==m.g&&p.pc?.signalingState=='have-local-offer')p.pc.setRemoteDescription({type:'answer',sdp:m.sdp}).then(()=>ices(p))}
  else if(m.k=='ice'){if(p.g==m.g){p.q.push(m.c);ices(p)}}
  else if(m.k=='up'){clearTimeout(c.ut);c.ut=setTimeout(()=>sync().catch(()=>{}),60)}
  else if(m.k=='cur')cursor(p,m);
  else if(m.k=='mv'){if(m.at==null)delete c.mv[m.id];else c.mv[m.id]={at:+m.at||0,track:m.tr};dirty()}
  else if(m.k=='vol'){const t=track(m.id);if(t&&isFinite(m.v)){t.vol=clamp(+m.v,0,1.4);mixNow();heads()}}
  else if(m.k=='rec'){if(m.tr)c.recs[m.s]={tr:m.tr,a:+m.a||0,b:+m.b||1e9,t:performance.now()+(+m.w||0)*1000,n:m.n};else delete c.recs[m.s];heads();dirty()}}
const ices=p=>{if(p.pc?.remoteDescription)while(p.q.length)p.pc.addIceCandidate(p.q.shift()).catch(()=>{})};
function mk(p,g){p.pc?.close();const pc=p.pc=new RTCPeerConnection(ICE);p.g=g;p.q=[];p.f=pc.createDataChannel('f',{negotiated:true,id:0,ordered:false,maxRetransmits:0});p.d=pc.createDataChannel('d',{negotiated:true,id:1});p.f.onmessage=p.d.onmessage=e=>{if(C?.peers[p.s]===p)try{hear({...JSON.parse(e.data),s:p.s,n:p.n})}catch(x){}};
  pc.onicecandidate=e=>{if(e.candidate)cast({k:'ice',to:p.s,g,c:e.candidate.toJSON()})};pc.onconnectionstatechange=()=>{if(pc.connectionState=='failed'&&p.pc===pc){p.pc=null;p.fail=(p.fail||0)+1;pc.close()}};return pc}
async function offer(p){const pc=mk(p,uid().slice(0,8));await pc.setLocalDescription(await pc.createOffer());cast({k:'offer',to:p.s,g:p.g,sdp:pc.localDescription.sdp})}
async function answer(p,m){const pc=mk(p,m.g);await pc.setRemoteDescription({type:'offer',sdp:m.sdp});await pc.setLocalDescription(await pc.createAnswer());ices(p);cast({k:'answer',to:p.s,g:p.g,sdp:pc.localDescription.sdp})}
function drop(s){const p=C.peers[s];if(!p)return;delete C.peers[s];delete C.recs[s];p.pc?.close();p.el?.remove();people();heads();dirty()}
function cursor(p,m){if(m.x==null){p.x=null;p.el?.remove();p.el=null;return}if(!isFinite(m.x)||!isFinite(m.y))return;p.x=+m.x;p.y=+m.y;if(!p.el?.isConnected){const e=p.el=document.createElement('div');e.className='cur';e.style.setProperty('--c',color(p.n));e.innerHTML=`<svg width="22" height="24"><path d="M2 1l16 13-8 .8L6 22z" fill="currentColor" stroke="#000"/></svg><span>${esc(p.n)}</span>`;$('#inner')?.append(e)}place(p)}
const place=p=>{if(p.el&&p.x!=null)p.el.style.transform=`translate(${p.x*C.pps}px,${p.y}px)`};

/* ---------- 화면 ---------- */
const dirty=()=>{if(C)C.dirty=true};
function people(){const on=new Set(Object.values(C.peers).map(p=>p.n));on.add(C.me);$('#ppl').innerHTML=C.team.map(t=>`<span class="who ${on.has(t.nick)?'on':''}" style="--c:${color(t.nick)}"><i></i>${esc(t.nick)}</span>`).join('')}
function msgs(L){const b=$('#msgs');if(!b){(C.early??=[]).push(...L);return}const end=b.scrollHeight-b.scrollTop-b.clientHeight<60;for(const m of L){const d=document.createElement('div');d.className='m';if(m.from)d.style.setProperty('--c',color(m.from));d.innerHTML=(m.from?`<b>${esc(m.from)}</b>`:'')+`<p class="${m.from?'':'dim'}">${esc(m.text)}</p>`;b.append(d)}if(end)b.scrollTop=b.scrollHeight}
function link(){const e=$('#link');if(!e)return;const t=C.off?'인터넷 연결이 끊겼어요. 다시 이어지면 저절로 맞춰져요.':C.done?'완료된 의뢰예요. 듣기와 받기만 할 수 있어요.':'';e.hidden=!t;e.textContent=t;e.classList.toggle('bad',!!C.off)}
function ui(){const c=C,D=c.done?'disabled':'',svg={home:I.home,play:I.play};document.body.classList.remove('rec');
  $('#app').onclick=null;$('#app').innerHTML=`<div id="room" class="col"><div id="main"><div id="link" hidden></div>
   <div class="bar"><button class="ib" id="bH" aria-label="처음으로" title="처음으로">${svg.home}</button><button class="ib" id="bP" aria-label="재생" title="재생 (스페이스)">${svg.play}</button><button class="rec big" id="bR" title="녹음 (R)" ${D}>녹음</button><div id="time">0:00.0<small></small></div><span id="phase"></span><span class="sp"></span>
    <button id="cL" title="고른 구간을 되풀이 (L)">구간 반복</button><button id="cC" title="나에게만 들려요">클릭</button><input type="range" id="cCv" min="0" max="1.4" step=".05" aria-label="클릭 크기" class="sm"><button id="cG" title="파트가 바뀌기 한 마디 앞에서 이름을 말해요. 나에게만 들려요">가이드 보이스</button><input type="range" id="cGv" min="0" max="1.4" step=".05" aria-label="가이드 보이스 크기" class="sm"><span style="display:inline-flex;gap:8px"><button id="zO" aria-label="작게 보기">−</button><button id="zI" aria-label="크게 보기">+</button></span></div>
   <div class="bar"><label>빠르기 <input type="number" id="tB" min="20" max="400" step="0.01" style="width:88px" ${D}></label><label>박자 <select id="tP" ${D}>${[2,3,4,5,6,7,12].map(n=>`<option>${n}</option>`).join('')}</select></label><label>첫 박(초) <input type="number" id="tF" min="0" max="60" step="0.01" style="width:84px" ${D}></label><button id="cS" ${D} title="고른 구간이나 재생 위치에 파트를 넣어요">파트 넣기</button><span class="sp"></span>
    <label>맞추기 <select id="cN"><option value="bar">마디</option><option value="beat">박</option><option value="no">끄기</option></select></label><button id="cU" ${D} title="되돌리기 (Ctrl 또는 ⌘ + Z)">되돌리기</button><button id="cY" ${D} title="다시 하기 (Shift를 함께)">다시 하기</button><button id="cX" ${D} title="재생 위치에서 자르기 (S)">자르기</button><button id="cP" ${D} title="바로 뒤에 하나 더 (Ctrl 또는 ⌘ + D)">복제</button><button id="cR" ${D} title="지우기 (Delete)">지우기</button></div>
   <div id="tw"><div id="hd"><div id="hi"></div></div><div id="tl" tabindex="0"><div id="inner"><canvas id="cv"></canvas></div></div></div>
   <div class="bar"><button class="pri" id="cT" ${D}>트랙 추가</button><button id="cF" ${D}>소리 파일 넣기</button><input type="file" id="cI" multiple accept="audio/*,.wav,.mp3,.m4a,.flac,.aif,.aiff,.ogg,.zip" hidden><span class="sp"></span><button id="cZ">트랙 받기 (zip)</button><button id="cM">한 곡으로 받기</button></div><div id="cD" class="dim" hidden></div></div>
   <aside id="side"><div class="pane"><div class="seg" role="group" aria-label="녹음할 것"><button id="iA" ${D}>마이크, 악기</button><button id="iM" ${D}>미디 건반</button></div><button id="cA" ${D}>녹음 장치 켜기</button><div id="dk" hidden><label class="f">녹음 장치<select id="kD"></select></label><label class="f">입력<select id="kI"></select></label><div class="mt"><i id="kM"></i></div><label><input type="checkbox" id="kO">내 소리 듣기</label></div>
     <button id="cK" ${D}>건반 연결하기</button><div id="dm" hidden><label class="f">건반<select id="mK"></select></label><label class="f">소리<select id="mT">${KEYS.TONES.map((t,i)=>`<option value="${i}">${t}</option>`).join('')}</select></label><div class="mt"><i id="mM"></i></div><span class="dim" id="mS" hidden></span><span class="by">피아노: Salamander Grand Piano, Alexander Holm (<a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>), 짧게 다듬어 씀 · 스트링: VSCO 2 CE</span></div>
     <label class="f" id="dt" hidden>고른 연주의 소리<select id="mC">${KEYS.TONES.map((t,i)=>`<option value="${i}">${t}</option>`).join('')}</select></label><label><input type="checkbox" id="kC">앞 마디부터 들으며 녹음</label><label class="lat" id="lt">녹음이 밀리면 (ms) <input type="number" id="kL" step="1" min="-500" max="500" style="width:80px"></label></div>
    <div id="msgs" aria-live="polite"></div><form id="say"><input type="text" id="sayT" maxlength="500" placeholder="팀 채팅에 쓰기" aria-label="팀 채팅에 쓰기" autocomplete="off"><button>보내기</button></form></aside></div>`;
  people();if(c.early){msgs(c.early);c.early=null}const on=(q,f)=>{$(q).onclick=f};
  $('#say').onsubmit=async e=>{e.preventDefault();const i=$('#sayT'),t=i.value.trim();if(!t)return;i.value='';try{await rpc('aoj_team_send',{p_pid:c.post,p_text:t});say({k:'up'});sync().catch(()=>{})}catch(x){i.value=t;tell(x.message)}};
  on('#bH',()=>{if(!c.rec)seek(0)});on('#bP',toggle);on('#bR',record);on('#cL',()=>{c.loop=!c.loop;if(c.loop&&!c.reg)tell('마디 숫자 줄을 끌어서 되풀이할 구간을 골라 주세요.');replay();refresh()});
  on('#cC',()=>{ME.click=!ME.click;keep();refresh()});on('#cG',()=>{ME.gv=!ME.gv;keep();mixNow();refresh();if(ME.gv&&!c.meta.secs.length)tell('파트를 넣으면 바뀌기 한 마디 앞에서 이름을 말해 줘요.')});for(const[q,k]of[['#cCv','clickV'],['#cGv','gvV']]){const i=$(q),f=()=>{ME[k]=+i.value;i.style.setProperty('--v',i.value/1.4*100+'%');mixNow()};i.value=ME[k];f();i.oninput=f;i.onchange=keep}
  on('#zI',()=>zoom(1.6));on('#zO',()=>zoom(1/1.6));on('#cU',()=>step(true));on('#cY',()=>step(false));on('#cX',split);on('#cP',dup);on('#cR',del);on('#cT',()=>addTrack().then(t=>t&&tell('내 트랙을 만들었어요. 녹음하거나 소리 파일을 끌어다 넣으세요.')));
  $('#cN').value=ME.snap;$('#cN').onchange=e=>{ME.snap=e.target.value;keep();e.target.blur()};for(const[q,k]of[['#tB','bpm'],['#tP','bpb'],['#tF','first']])$(q).onchange=e=>{const v=+e.target.value,ok=k=='bpm'?v>=20&&v<=400:k=='bpb'?v>=1:v>=0&&v<=60;e.target.blur();if(ok&&!c.rec)setMeta({[k]:v});else refresh()};
  on('#cS',e=>c.strip.add(e,pos(),c.reg));on('#cF',()=>$('#cI').click());$('#cI').onchange=e=>{const L=[...e.target.files];e.target.value='';if(L.length)addFiles(L,track(c.trk)&&!c.clips.some(k=>k.track==c.trk)?track(c.trk):null,c.ph<.05?0:snap(pos()))};on('#cZ',()=>download(false));on('#cM',()=>download(true));
  const way=v=>{if(c.rec)return;ME.midi=v;keep();c.held?.clear();c.key?.off();c.lv=0;c.key?keys():dock()};on('#iA',()=>way(false));on('#iM',()=>way(true));on('#cK',()=>openKeys().catch(e=>tell(e.message)));$('#mK').onchange=e=>{ME.kb=e.target.value;keep();c.key?.off();c.held.clear();keys();e.target.blur()};$('#mT').onchange=e=>{tone(+e.target.value);e.target.blur()};$('#mC').onchange=e=>{retone(+e.target.value);e.target.blur()};
  on('#cA',()=>openIn().catch(e=>tell(e.message)));$('#kD').onchange=e=>{ME.dev=e.target.value;keep();openIn().catch(x=>tell(x.message))};$('#kI').onchange=e=>{ME.inp=e.target.value;keep();monitor()};$('#kO').checked=ME.mon=false;$('#kO').onchange=e=>{ME.mon=e.target.checked;monitor();if(ME.mon)tell('스피커로 들으면 울릴 수 있어요. 헤드폰을 써 주세요.')};$('#kC').checked=ME.count;$('#kC').onchange=e=>{ME.count=e.target.checked;keep()};$('#kL').value=ME.lat;$('#kL').onchange=e=>{ME.lat=clamp(+e.target.value||0,-500,500);keep()};
  const m=$('#room'),has=e=>e.dataTransfer?.types?.includes('Files');m.ondragover=e=>{if(!has(e))return;e.preventDefault();m.classList.add('drop');const r=rowAt(e),t=e.clientX>=tl().getBoundingClientRect().left?snapNear(T(e)):0;c.dropAt={y:r,t};dirty()};m.ondragleave=e=>{if(!m.contains(e.relatedTarget)){m.classList.remove('drop');c.dropAt=null;dirty()}};
  m.ondrop=e=>{if(!has(e))return;e.preventDefault();m.classList.remove('drop');const d=c.dropAt;c.dropAt=null;dirty();const t=e.clientY>tl().getBoundingClientRect().top+TOP?c.tracks[d?.y]:null;addFiles(e.dataTransfer.files,t,d&&d.t*c.pps>14?d.t:0)};
  c.strip=KIT.strip({el:$('#tl'),y0:RUL,h:SH,t:T,x:t=>t*c.pps-tl().scrollLeft,secs:()=>c.meta.secs,tempo:()=>c.meta,can:()=>!c.done&&!c.rec,set:L=>setMeta({secs:KIT.clean(L)}),draw:dirty});
  timeline();fit();refresh();dock()}
const tl=()=>$('#tl'),T=e=>Math.max(0,(e.clientX-tl().getBoundingClientRect().left+tl().scrollLeft)/C.pps),Yc=e=>e.clientY-tl().getBoundingClientRect().top+tl().scrollTop,rowAt=e=>Math.floor((Yc(e)-TOP)/LH);
function seek(t){t=Math.max(0,t);if(C.pass)play(t);else{C.ph=t;dirty()}}
function toggle(){if(C.rec)return stopRec();C.pass?stop():play(C.ph)}
/* 고른 칸(마디나 박)에 맞춤. near: 가까울 때만 붙음 */
function snap(t){if(ME.snap=='no')return Math.max(0,t);const m=C.meta,g=ME.snap=='bar'?KIT.bar(m):60/m.bpm;return Math.max(0,m.first+Math.round((t-m.first)/g)*g)}
function snapNear(t,...more){if(ME.snap=='no')return Math.max(0,t);let b=t,d=9/C.pps;for(const s of[snap(t),0,...more])if(Math.abs(s-t)<d){d=Math.abs(s-t);b=s}return Math.max(0,b)}
function hit(e){const y=Yc(e)-TOP,i=Math.floor(y/LH),t=C.tracks[i];if(y<0||!t)return null;const x=T(e),px=1/C.pps,yy=y-i*LH;const L=C.clips.filter(k=>k.track==t.id).reverse();
  for(const k of L){const a=k.at,b=k.at+k.len;if(x<a-5*px||x>b+5*px)continue;if(!can(t)||C.rec)return{k,t,m:'pick'};if(yy<18&&b-a>30*px){if(Math.abs(x-(a+k.fi))<9*px)return{k,t,m:'fi'};if(Math.abs(x-(b-k.fo))<9*px)return{k,t,m:'fo'}}/* 짧게 보이는 조각도 바깥쪽에서 잡으면 끝을 당길 수 있음 */if(x<a||x-a<7*px&&b-a>20*px)return{k,t,m:'a'};if(x>b||b-x<7*px&&b-a>20*px)return{k,t,m:'b'};return{k,t,m:'m'}}return{t}}
/* 끌고 있는 조각의 새 모습 */
function dragged(d,e){const o=d.o,dt=T(e)-d.t0,k={...o},dur=C.srcs.get(o.src)?.dur??o.off+o.len,sn=(t,...m)=>e.altKey?Math.max(0,t):snapNear(t,pos(),...m);
  if(d.m=='m'){k.at=sn(o.at+dt,o.at);const u=C.tracks[rowAt(e)];if(u&&can(u))k.track=u.id;if(k.at!=o.at||k.track!=o.track)k.n=d.n}
  else if(d.m=='a'){const a=clamp(sn(o.at+dt,o.at),Math.max(0,o.at-o.off),o.at+o.len-.03),x=a-o.at;k.at=a;k.off=Math.max(0,o.off+x);k.len=o.len-x}
  else if(d.m=='b')k.len=clamp(sn(o.at+o.len+dt,o.at+o.len)-o.at,.03,dur-o.off);
  else if(d.m=='fi')k.fi=clamp(o.fi+dt,0,o.len-o.fo);else if(d.m=='fo')k.fo=clamp(o.fo-dt,0,o.len-o.fi);
  k.fi=Math.min(k.fi,k.len);k.fo=Math.min(k.fo,k.len-k.fi);return k}
function timeline(){const e=tl(),c=C;let dn=null,last=0;e.onscroll=()=>{dirty();$('#hi').style.transform=`translateY(${-e.scrollTop}px)`};e.onwheel=v=>{if(v.ctrlKey||v.metaKey){v.preventDefault();zoom(v.deltaY<0?1.2:1/1.2,v.clientX)}};new ResizeObserver(()=>{if(C===c)c.set?size():fit()}).observe(e);
  const cur=v=>{const now=performance.now();if(now-last<40)return;last=now;say({k:'cur',x:Math.round(T(v)*1000)/1000,y:Math.round(Yc(v))},true)};
  e.onpointerdown=v=>{if(v.button||v.clientY>e.getBoundingClientRect().top+e.clientHeight)return;e.focus({preventScroll:true});const y=v.clientY-e.getBoundingClientRect().top;if(y>=RUL&&c.strip.down(v))return;e.setPointerCapture(v.pointerId);
    if(y<RUL){dn={m:'reg',t0:T(v),x:v.clientX};return}const h=hit(v),P=!h?.k&&pendAt(v);if(P){if(P.err)upload(c,P);return}if(h?.t)c.trk=h.t.id;c.sel=h?.k?.id||null;refresh();if(h?.k&&h.m!='pick'){dn={m:h.m,t0:T(v),x:v.clientX,o:flat(h.k),n:topN()};c.drag=dn}else dn={m:h?.k?'seek':'reg',t0:T(v),x:v.clientX}};
  e.onpointermove=v=>{cur(v);if(!dn){const y=v.clientY-e.getBoundingClientRect().top,h=y>=TOP&&hit(v);e.style.cursor=y<RUL?'text':y<TOP?c.strip.cursor(v):{a:'ew-resize',b:'ew-resize',fi:'col-resize',fo:'col-resize',m:'grab'}[h?.m]||'default';return}
    if(!dn.go&&Math.abs(v.clientX-dn.x)<4&&!(dn.m=='m'&&C.tracks[rowAt(v)]?.id!=dn.o.track))return;dn.go=true;if(dn.o){dn.k=dragged(dn,v);const now=performance.now();if(dn.m=='m'&&now-(dn.l||0)>50){dn.l=now;say({k:'mv',id:dn.o.id,at:dn.k.at,tr:dn.k.track},true)}}else if(dn.m=='reg'){const a=v.altKey?dn.t0:snapNear(dn.t0),b=v.altKey?T(v):snapNear(T(v));if(Math.abs(a-b)>.05)c.reg={a:Math.min(a,b),b:Math.max(a,b)}}dirty()};
  const up=v=>{const d=dn;dn=null;c.drag=null;if(!d)return;if(d.o){if(d.go&&d.k&&v.type=='pointerup'){say({k:'mv',id:d.o.id,at:null});if(JSON.stringify(d.k)!=JSON.stringify(d.o)){edit([d.k]);c.trk=d.k.track}}else if(!d.go&&!c.rec)seek(d.t0)}else if(!d.go){if(d.m=='reg')c.reg=null;if(!c.rec)seek(snapNear(d.t0))}else replay();refresh();sync().catch(()=>{})};
  e.onpointerup=e.onpointercancel=up;e.onpointerleave=()=>say({k:'cur',x:null},true)}
const pendAt=v=>{const t=T(v),r=C.tracks[rowAt(v)];return r&&[...C.pend.values()].find(P=>P.k.track==r.id&&t>=P.k.at&&t<=P.k.at+P.k.len)};
addEventListener('keydown',e=>{if(!C||!$('#room.col')||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))return;const cm=e.ctrlKey||e.metaKey,k=e.code;if(document.querySelector('.secM'))return;
  if(cm&&k=='KeyZ'){e.preventDefault();step(!e.shiftKey)}else if(cm&&k=='KeyY'){e.preventDefault();step(false)}else if(cm&&k=='KeyD'){e.preventDefault();dup()}else if(cm||e.altKey)return;
  else if(k=='Space'){e.preventDefault();document.activeElement?.tagName=='BUTTON'&&document.activeElement.blur();toggle()}else if(k=='KeyR'&&!e.repeat){e.preventDefault();record()}else if(k=='KeyS')split();else if(k=='KeyL')$('#cL').click();else if(k=='Delete'||k=='Backspace'){e.preventDefault();del()}else if(k=='Escape'){C.reg=null;C.sel=null;refresh()}else if(k=='Home')$('#bH').click()});
function dock(){const c=C,on=!!c.stream,M=ME.midi,K=!!c.key&&KEYS.inputs().length>0;if(!$('#iA'))return;for(const[q,v]of[['#iA',!M],['#iM',M]]){$(q).classList.toggle('on',v);$(q).setAttribute('aria-pressed',v);$(q).disabled=c.done||!!c.rec}
  $('#cK').hidden=!M||K;$('#dm').hidden=!M||!K;$('#lt').hidden=M;$('#cA').hidden=M||on;$('#dk').hidden=M||!on;const mc=midClip();$('#dt').hidden=!mc;if(mc){const s=$('#mC');s.disabled=!!c.making||!!c.rec;if(mc.s.mid)s.value=mc.s.mid.tone;else notesOf(mc.s).then(()=>C===c&&dock()).catch(()=>{})}
  if(M){if(K){const L=KEYS.inputs(),N=[...new Set(L.map(i=>i.name))];if(ME.kb&&!N.includes(ME.kb))N.push(ME.kb);$('#mK').innerHTML=`<option value="">${N.length>1?'모든 건반':'연결된 건반'}</option>`+N.map(n=>`<option value="${esc(n)}" ${n==ME.kb?'selected':''}>${esc(n)}</option>`).join('');$('#mT').value=ME.tone;$('#mT').disabled=!!c.rec;const p=c.kp??1;$('#mS').hidden=p>=1;$('#mS').textContent=p?`소리 받는 중 ${Math.round(p*100)}%`:'소리 받는 중'}return}
  if(!on)return;const id=c.stream.getAudioTracks()[0].getSettings().deviceId;$('#kD').innerHTML=(c.devs||[]).filter(d=>d.deviceId!='communications').map(d=>`<option value="${esc(d.deviceId=='default'?'':d.deviceId)}" ${d.deviceId==(ME.dev||id)?'selected':''}>${esc(MIC.name(d))}</option>`).join('');
  const n=c.nIn,o=[];for(let i=0;i<n;i++)o.push([String(i),`입력 ${i+1}`]);for(let i=0;i+1<n;i+=2)o.push(['s'+i,`입력 ${i+1}+${i+2} (스테레오)`]);if(!o.some(x=>x[0]==ME.inp))ME.inp='0';$('#kI').innerHTML=o.map(([v,t])=>`<option value="${v}" ${v==ME.inp?'selected':''}>${t}</option>`).join('')}
/* 왼쪽 이름표: 음소거와 솔로는 나에게만, 크기와 좌우는 모두에게 */
function heads(){const h=$('#hi');if(!h||!C)return;const rec=new Set(Object.values(C.recs).map(r=>r.tr));if(C.rec)rec.add(C.rec.tr);const key=JSON.stringify([C.done,!!C.rec,C.trk,[...rec],C.tracks.map(t=>[t.id,t.name,t.owner]),C.team.map(t=>t.nick)]);
  if(C.hk!=key&&!h.contains(document.activeElement?.matches('input[type=text]')?document.activeElement:null)){C.hk=key;h.innerHTML=`<div class="chd" style="height:${TOP}px"><span class="dim" style="top:${RUL}px;height:${SH}px">파트</span></div>`+C.tracks.map(t=>`<div class="hr ch ${t.id==C.trk?'sel':''}" data-t="${t.id}" style="height:${LH}px;--c:${color(t.owner)}"><div class="hn">${can(t)?`<input type="text" value="${esc(t.name)}" maxlength="60" aria-label="트랙 이름">`:`<b title="${esc(t.name)}">${esc(t.name)}</b>`}<button data-k="m" title="음소거 (나에게만)" aria-label="${esc(t.name)} 음소거">M</button><button data-k="s" title="솔로 (나에게만)" aria-label="${esc(t.name)} 솔로">S</button></div>
      <div class="hn ow"><span title="${esc(t.owner||'')}">${rec.has(t.id)?'<em>녹음 중</em> ':''}${esc(t.owner||'나간 회원')}</span>${mine(t)&&!C.done?`<button data-r ${C.rec?'disabled':''}>녹음</button>`:''}${can(t)?`<button data-x ${C.rec?'disabled':''}>빼기</button>`:''}</div><div class="hn"><input type="range" data-v min="0" max="1.4" step="0.02" aria-label="${esc(t.name)} 크기" title="크기 (더블클릭하면 처음으로)" ${C.done?'disabled':''}><input type="range" data-p min="-1" max="1" step="0.05" aria-label="${esc(t.name)} 좌우" title="좌우 (더블클릭하면 가운데)" ${C.done?'disabled':''}></div></div>`).join('');
    h.querySelectorAll('[data-t]').forEach(el=>{const id=el.dataset.t,q=s=>el.querySelector(s),t=()=>track(id);el.onpointerdown=e=>{if(e.target.closest('button,input'))return;C.trk=id;refresh()};el.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const m=C.ms[id]??={};m[b.dataset.k]=!m[b.dataset.k];mixNow();heads();dirty()});
      const n=q('input[type=text]');if(n){n.onfocus=()=>{C.trk=id};n.onkeydown=e=>{if(e.key=='Enter')n.blur()};n.onchange=()=>{const v=n.value.trim();if(v&&t())setTrack(t(),{name:v})};n.onblur=()=>setTimeout(heads)}
      const v=q('[data-v]'),p=q('[data-p]');v.oninput=()=>{const x=t();if(!x)return;x.vol=+v.value;v.style.setProperty('--v',v.value/1.4*100+'%');mixNow();say({k:'vol',id,v:x.vol},true)};v.onchange=()=>t()&&setTrack(t(),{vol:+v.value});v.ondblclick=()=>{v.value=1;v.oninput();v.onchange()};p.oninput=()=>{const x=t();if(x){x.pan=+p.value;mixNow()}};p.onchange=()=>t()&&setTrack(t(),{pan:+p.value});p.ondblclick=()=>{p.value=0;p.onchange()};
      if(q('[data-r]'))q('[data-r]').onclick=()=>{C.trk=id;record()};if(q('[data-x]'))twice(q('[data-x]'),'정말?',()=>{stop();C.tracks=C.tracks.filter(x=>x.id!=id);C.clips=C.clips.filter(k=>k.track!=id);C.undo=[];C.redo=[];refresh();push('aoj_col_track_del',{p_id:id}).then(()=>fn({action:'prune'}).catch(()=>{}))})})}
  const solo=C.tracks.some(t=>C.ms[t.id]?.s);h.querySelectorAll('[data-t]').forEach(el=>{const t=track(el.dataset.t),m=C.ms[el.dataset.t]||{};if(!t)return;el.classList.toggle('off',!!m.m||(solo&&!m.s));el.querySelectorAll('[data-k]').forEach(b=>{b.classList.toggle('on',!!m[b.dataset.k]);b.setAttribute('aria-pressed',!!m[b.dataset.k])});const v=el.querySelector('[data-v]'),p=el.querySelector('[data-p]');if(!v.matches(':active')){v.value=t.vol;v.style.setProperty('--v',t.vol/1.4*100+'%')}if(!p.matches(':active'))p.value=t.pan})}
function refresh(){if(!C||!$('#room.col'))return;const c=C,rec=!!c.rec,s=c.sel&&clip(c.sel);document.body.classList.toggle('rec',rec);$('#bR').textContent=rec?'정지':c.reg&&!c.loop?'구간 녹음':'녹음';$('#bP').innerHTML=c.pass?I.stop:I.play;$('#bP').classList.toggle('on',!!c.pass);$('#bP').setAttribute('aria-label',c.pass?'정지':'재생');
  for(const[q,v]of[['#cL',c.loop],['#cC',ME.click],['#cG',ME.gv]]){$(q).classList.toggle('on',v);$(q).setAttribute('aria-pressed',v)}for(const[q,k]of[['#tB','bpm'],['#tP','bpb'],['#tF','first']]){const e=$(q);if(document.activeElement!=e)e.value=k=='first'?Math.round(c.meta[k]*1000)/1000:c.meta[k];if(!c.done)e.disabled=rec}
  const wait=new Set(c.clips.filter(k=>!c.bufs.has(k.src)).map(k=>k.src)).size;$('#phase').textContent=rec?(c.rec.b<1e8?'구간 녹음 중':'녹음 중'):c.making?'건반 소리 만드는 중':wait?`소리 ${wait}개 받는 중`:c.reg?`고른 구간 ${fmtT(c.reg.a)} ~ ${fmtT(c.reg.b)}`:s?c.srcs.get(s.src)?.name||'':'';dock();heads();size()}
const dur=()=>Math.max(60,endAt()+20,...[...C.pend.values()].map(P=>P.k.at+P.k.len+20),...C.meta.secs.map(s=>KIT.barT(C.meta,s.b)+8),C.pass?pos()+15:0);
function fit(){const e=tl();if(!e?.clientWidth)return;C.set=false;C.pps=e.clientWidth/dur();size()}
function zoom(k,x){const e=tl(),off=x?x-e.getBoundingClientRect().left:e.clientWidth/2,t=(e.scrollLeft+off)/C.pps,min=e.clientWidth/dur();C.pps=clamp(C.pps*k,min,600);C.set=C.pps>min;size();e.scrollLeft=t*C.pps-off}
function size(){const e=tl();if(!e)return;if(!C.set&&e.clientWidth)C.pps=e.clientWidth/dur();$('#inner').style.width=C.set?dur()*C.pps+'px':'100%';$('#inner').style.height=TOP+C.tracks.length*LH+48+'px';for(const p of Object.values(C.peers))place(p);dirty()}
function raf(){const c=C;if(!c||!$('#cv'))return;requestAnimationFrame(()=>C===c&&raf());const p=pos(),m=c.meta;const lv=$(ME.midi?'#mM':'#kM');if(lv)lv.style.transform=`scaleX(${bar(c.stream||ME.midi?c.lv||0:0)})`;
  if(c.pass||c.lp!==p||Object.keys(c.recs).length){c.lp=p;c.dirty=true;const b=(p-m.first)/KIT.bar(m),k=Math.floor(b+1e-6);$('#time').innerHTML=`${p<0?'시작 전':fmtT(p)}<small>${k+1}마디 ${Math.floor((b-k+1e-6)*m.bpb)+1}박</small>`;const e=tl(),x=p*c.pps-e.scrollLeft;if(c.pass&&!c.drag&&(x>e.clientWidth*.94||x<0))e.scrollLeft=Math.max(0,p*c.pps-e.clientWidth*.12);if(c.pass&&p>dur()-14.9)size()}
  if(c.dirty){c.dirty=false;paint(p)}}
function paint(p){const e=tl(),cv=$('#cv'),w=e.clientWidth,h=e.clientHeight,q=devicePixelRatio||1,c=C;if(!w)return;if(cv.width!=Math.round(w*q)||cv.height!=Math.round(h*q)){cv.width=Math.round(w*q);cv.height=Math.round(h*q);cv.style.width=w+'px';cv.style.height=h+'px'}
  const g=cv.getContext('2d'),s=e.scrollLeft,sy=e.scrollTop,X=t=>t*c.pps-s,m=c.meta,B=KIT.bar(m),bw=B*c.pps,every=Math.max(1,2**Math.ceil(Math.log2(44/bw)));g.setTransform(q,0,0,q,0,0);g.clearRect(0,0,w,h);g.font='11.5px "Pretendard Variable",sans-serif';g.textBaseline='middle';
  const k0=Math.floor((s/c.pps-m.first)/B);for(let k=k0;;k++){const x=X(m.first+k*B);if(x>w)break;if(((k%every)+every)%every==0&&x>=-1){g.fillStyle='rgba(226,230,255,.10)';g.fillRect(x,0,1,h)}if(bw>90)for(let i=1;i<m.bpb;i++){g.fillStyle='rgba(226,230,255,.04)';g.fillRect(X(m.first+k*B+i*B/m.bpb),TOP,1,h)}}
  g.save();g.beginPath();g.rect(0,TOP,w,h-TOP);g.clip();
  const drag=c.drag?.k,L=c.clips.map(k=>drag?.id==k.id?drag:c.mv[k.id]?{...k,...c.mv[k.id],track:c.mv[k.id].track||k.track}:k),solo=c.tracks.some(t=>c.ms[t.id]?.s);if(drag)L.sort((a,b)=>a.n-b.n);
  c.tracks.forEach((t,i)=>{const y=TOP+i*LH-sy;if(y>h||y+LH<TOP)return;if(t.id==c.trk){g.fillStyle='rgba(226,230,255,.035)';g.fillRect(0,y,w,LH)}g.fillStyle='rgba(226,230,255,.07)';g.fillRect(0,y+LH-1,w,1);const col=color(t.owner),ms=c.ms[t.id]||{},off=ms.m||(solo&&!ms.s);
    const S=segs(t.id,L);for(const{k,a,b}of S)box(g,k,X,y,off?'#6a6d85':col,a,b,w,c.sel==k.id);
    for(const k of L)if(k.track==t.id&&c.sel==k.id&&can(t)&&!c.rec)grips(g,k,X,y);
    for(const P of c.pend.values())if(P.k.track==t.id)box(g,P.k,X,y,col,P.k.at,P.k.at+P.k.len,w,false,P.err?'넣지 못했어요. 눌러서 다시 하기':`올리는 중 ${Math.round(P.pct*100)}%`,P.err);
    const R=[...Object.values(c.recs).map(r=>({...r,p:r.a+(performance.now()-r.t)/1000})),...(c.rec?[{...c.rec,p}]:[])];for(const r of R)if(r.tr==t.id){const b=Math.min(r.p,r.b);if(b>r.a){g.fillStyle='rgba(255,79,69,.22)';g.fillRect(X(r.a),y+4,(b-r.a)*c.pps,LH-9);g.fillStyle='#ff4f45';for(const[tt,v]of r.live||[]){const z=Math.max(1,v*(LH-16));g.fillRect(X(tt),y+LH/2-z/2,Math.max(1,.043*c.pps),z)}g.fillText(r.n?`${r.n} 녹음 중`:'녹음 중',X(r.a)+7,y+14)}}});
  if(!c.tracks.length){g.fillStyle='#8f92ad';g.font='14px "Pretendard Variable",sans-serif';g.textAlign='center';g.fillText(c.done?'트랙이 없어요.':'소리 파일을 여기로 끌어다 놓거나, "트랙 추가"를 눌러 시작하세요.',w/2,Math.max(TOP+40,h/2));g.textAlign='left';g.font='11.5px "Pretendard Variable",sans-serif'}
  if(c.dropAt){const i=c.dropAt.y,t=c.tracks[i],ok=can(t),y=ok?TOP+i*LH-sy:TOP+c.tracks.length*LH-sy;g.fillStyle='rgba(122,162,255,.18)';g.fillRect(X(c.dropAt.t),y+3,w,(ok?LH:44)-7);g.fillStyle='#c3d2ff';g.fillText(ok?'이 트랙에 넣기':'새 트랙으로 넣기',X(c.dropAt.t)+8,y+18)}g.restore();
  /* 위쪽 두 줄은 세로로 스크롤해도 그대로 */
  g.fillStyle='#10111c';g.fillRect(0,0,w,TOP);g.fillStyle='#8f92ad';for(let k=k0;;k++){const x=X(m.first+k*B);if(x>w)break;if(((k%every)+every)%every==0&&x>=-30){g.fillStyle='rgba(226,230,255,.14)';g.fillRect(x,0,1,RUL);if(k>=0){g.fillStyle='#8f92ad';g.fillText(k+1,x+5,RUL/2)}}}g.fillStyle='rgba(226,230,255,.08)';g.fillRect(0,RUL,w,1);g.fillRect(0,TOP-1,w,1);c.strip.paint(g,w);
  if(c.reg){const a=X(c.reg.a),W=(c.reg.b-c.reg.a)*c.pps;g.fillStyle=c.loop?'rgba(180,140,255,.4)':'rgba(122,162,255,.35)';g.fillRect(a,0,W,RUL);g.fillStyle='rgba(122,162,255,.09)';g.fillRect(a,TOP,W,h);g.fillStyle='#7aa2ff';g.fillRect(a,0,1.5,h);g.fillRect(a+W-1.5,0,1.5,h)}
  g.fillStyle='#fff';g.fillRect(X(Math.max(0,p)),0,1.5,h)}
function box(g,k,X,y,col,a,b,w,sel,note,bad){const x0=X(a),x1=X(b);if(x1<0||x0>w)return;const c=C,s=c.srcs.get(k.src),H=LH-9,Y=y+4,l=Math.max(0,x0),r=Math.min(w,x1),ready=c.bufs.has(k.src);g.save();g.beginPath();g.roundRect(x0,Y,Math.max(2,x1-x0),H,5);g.clip();g.globalAlpha=note?.12:sel?.34:.2;g.fillStyle=bad?'#ff4f45':col;g.fillRect(l,Y,r-l,H);g.globalAlpha=ready?1:.45;
  if(s?.pk){const P=s.pk,mid=Y+H/2+6,A=H-20;for(let x=Math.floor(l);x<r;x++){const t=(x+tl().scrollLeft)/c.pps-k.at+k.off,i=Math.max(0,Math.floor(t/.05)),j=Math.max(i+1,Math.floor((t+1/c.pps)/.05));let m=0;for(let q=i;q<j&&q<P.length;q++)if(P[q]>m)m=P[q];const u=t-k.off;if(k.fi&&u<k.fi)m*=Math.max(0,u/k.fi);if(k.fo&&k.len-u<k.fo)m*=Math.max(0,(k.len-u)/k.fo);const z=Math.max(1,m*A);g.fillRect(x,mid-z/2,1,z)}}
  g.globalAlpha=1;g.fillStyle='#e6e8f7';g.fillText(note||(ready?'':'받는 중 · ')+(s?.name||''),Math.max(x0,0)+8,Y+9);g.strokeStyle=col;g.lineWidth=1.2;g.globalAlpha=.8;g.beginPath();if(k.fi&&a==k.at){g.moveTo(X(k.at),Y+H);g.lineTo(X(k.at+k.fi),Y+1)}if(k.fo&&b==k.at+k.len){g.moveTo(X(b-k.fo),Y+1);g.lineTo(X(b),Y+H)}g.stroke();g.restore();if(sel){g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.roundRect(x0+.75,Y+.75,Math.max(2,x1-x0-1.5),H-1.5,5);g.stroke()}}
function grips(g,k,X,y){g.fillStyle='#fff';g.fillRect(X(k.at+k.fi)-(k.fi?4:0),y+5,8,8);g.fillRect(X(k.at+k.len-k.fo)-(k.fo?4:8),y+5,8,8)}
return{list,enter,leave,get C(){return C},pos:()=>C&&pos()}})();
route();
