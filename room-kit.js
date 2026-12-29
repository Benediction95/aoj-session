/* 레코딩 룸의 온라인 디렉팅(room.js)과 공동작업(collab.js)이 함께 쓰는 것: 파트, 가이드 보이스, 클릭, 소리 파일 만들기.
   파트 이름 · 색 · 가이드 보이스가 말하는 규칙은 AOJ Studio(studio.html)와 같아요. */
'use strict';
const KIT=(()=>{
const SEC_NAMES=['Intro','Verse','Pre Chorus','Chorus','Bridge','Interlude','Instrumental','Solo','Tag','Ending','Outro','Hits','Build','Break','Drums In','All In'];
const SEC_COL={'Intro':'#8fa3b8','Verse':'#7fd8a6','Pre Chorus':'#d9c26a','Chorus':'#ff9a6b','Bridge':'#c9a7ff','Interlude':'#b48cff','Instrumental':'#b48cff','Solo':'#7aa2ff','Tag':'#ff8fb3','Ending':'#9a9cb8','Outro':'#9a9cb8','Hits':'#ff6f91','Build':'#f2b46b','Break':'#6fd6e0','Drums In':'#ff9a6b','All In':'#a3e37a'};
const MAXBAR=2000,key=n=>n.replace(/ /g,'_');
/* m: {bpm,bpb,first}. 마디는 1부터, 파트는 a마디부터 b마디 앞까지 */
const bar=m=>60/m.bpm*m.bpb,barT=(m,n)=>m.first+(n-1)*bar(m),barAt=(m,t)=>Math.max(1,Math.floor((t-m.first)/bar(m)+1e-6)+1);
const label=(S,i)=>{const same=S.filter(x=>x.name===S[i].name);return same.length>1?S[i].name+' '+(same.indexOf(S[i])+1):S[i].name};
/* 남이 보낸 파트도 여기서 걸러서 씀 */
function clean(L){if(!Array.isArray(L))return[];const out=[];for(const s of L.slice(0,100)){const a=Math.round(+s?.a),b=Math.round(+s?.b);if(SEC_NAMES.includes(s?.name)&&a>=1&&b>a&&b<=MAXBAR)out.push({a,b,name:s.name})}out.sort((p,q)=>p.a-q.a);return out.filter((s,i)=>!i||s.a>=out[i-1].b)}
/* 새 파트를 넣고, 겹치는 옛 파트는 그만큼 잘라냄 */
function put(L,n){const out=[];for(const s of L){if(s.b<=n.a||s.a>=n.b){out.push(s);continue}if(s.a<n.a)out.push({...s,b:n.a});if(s.b>n.b)out.push({...s,a:n.b})}out.push(n);return clean(out)}

/* ---------- 가이드 보이스 ---------- */
let voices=null;const cache={};
const loadVoices=()=>voices??=new Promise((res,rej)=>{const s=document.createElement('script');s.src='assets/guide-voices.js';s.onload=()=>res();s.onerror=()=>{voices=null;rej(new Error('가이드 보이스를 불러오지 못했어요.'))};document.head.append(s)});
function voice(kind,k){const V=window.AOJ_VOICES,id=kind+k;if(!V)return null;if(cache[id])return cache[id];const o=kind=='n'?V.names[k]:V.count[k];if(!o)return null;
  const bin=atob(o.d),n=bin.length>>1,d=new Float32Array(n);for(let i=0;i<n;i++){let v=bin.charCodeAt(2*i)|(bin.charCodeAt(2*i+1)<<8);if(v>=32768)v-=65536;d[i]=v/32768}
  const buf=new AudioBuffer({length:n,sampleRate:o.sr,numberOfChannels:1});buf.copyToChannel(d,0);return cache[id]={buf,pre:o.pre||0}}
/* 파트 한 마디 앞에서 이름을 말하고 이어서 투, 쓰리, 포 */
function plan(S,m){const ev=[],bs=60/m.bpm,n=Math.min(m.bpb,4);S.forEach((s,i)=>{const p=S[i-1],cont=p&&p.b===s.a&&p.name===s.name;
    if(s.a<=1){const nx=S[i+1];if(!cont&&!(nx&&nx.a===2&&s.b===2))ev.push({t:barT(m,1),v:key(s.name)});return}
    const base=barT(m,s.a-1);if(cont){for(let j=0;j<n;j++)ev.push({t:base+j*bs,n:j});return}
    ev.push({t:base,v:key(s.name),fit:true});for(let j=1;j<n;j++)ev.push({t:base+j*bs,n:j})});return ev.sort((a,b)=>a.t-b.t)}
/* 가이드 보이스를 예약. at(t): 곡의 t초가 들리는 때. 돌려주는 것은 멈출 때 쓸 소리들 */
function speak(cx,out,S,m,at,from=-1e9,to=1e9){const L=[];for(const e of plan(S,m)){if(e.t<from-.02||e.t>=to)continue;const v=e.v?voice('n',e.v):voice('c',e.n);if(!v)continue;const s=cx.createBufferSource(),r=e.fit?Math.max(1,Math.min(1.15,v.buf.duration/(60/m.bpm*.92))):1;s.buffer=v.buf;s.playbackRate.value=r;s.connect(out);s.start(Math.max(cx.currentTime,0,at(e.t)-v.pre/r));L.push(s)}return L}

/* ---------- 클릭 ---------- */
function click(cx,t,accent,out,lv=1){const o=cx.createOscillator(),g=cx.createGain();o.frequency.value=accent?1760:lv<1?900:1100;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime((accent?.5:.3)*lv,t+.001);g.gain.exponentialRampToValueAtTime(.0001,t+.05);o.connect(g);g.connect(out);o.start(t);o.stop(t+.06)}
/* from부터 to 앞까지의 클릭 [곡의 때, 마디 첫 박인지, 크기]. sub: 한 박을 몇으로 나눌지 */
function clicks(m,from,to,sub=1){const L=[],st=60/m.bpm/sub,N=m.bpb*sub;for(let k=Math.ceil((from-m.first)/st-1e-6);;k++){const t=m.first+k*st;if(t>=to-1e-9)break;const i=((k%N)+N)%N;L.push([t,i==0,i%sub?.45:1])}return L}
/* 녹음 앞 예비 카운트 [시작, 끝]. 늘 마디 첫 박에서 시작해 딱 한 마디를 셈 (AOJ Recorder의 lead_in 과 같은 규칙).
   a가 마디 중간이면 그 마디 앞에서 세고, a까지는 곡이 이어서 나옴. 곡 맨 앞(1마디 전)이면 1마디 바로 앞을 셈 */
function lead(m,a){const B=bar(m),near=.03;let to=a<m.first-near&&m.first<=B+near?m.first:m.first+Math.floor((a-m.first+near)/B)*B;if(to<-near)to+=B;return[Math.min(to-B,a),to]}
/* 트랙 하나로 그려 두기. lead: 곡의 0초를 이만큼 뒤에 둠 */
async function renderClick(m,dur,sr,lead=0,sub=1){const cx=new OfflineAudioContext(1,Math.ceil((dur+lead)*sr),sr);for(const[t,a,lv]of clicks(m,-lead,dur,sub))click(cx,Math.max(0,t+lead),a,cx.destination,lv);return cx.startRendering()}
async function renderVoice(S,m,dur,sr,lead=0){await loadVoices();const cx=new OfflineAudioContext(1,Math.ceil((dur+lead)*sr),sr);speak(cx,cx.destination,S,m,t=>t+lead);return cx.startRendering()}

/* ---------- 파트 줄: 누르면 이름 고르기, 끝을 끌면 길이 바꾸기 ----------
   o: {el, y0, h, t(e) 초, x(t) 화면 px, secs(), tempo(), set(목록), can(), draw()} */
function strip(o){let drag=null,menu=null;const secs=()=>drag?.L||o.secs(),Y=e=>e.clientY-o.el.getBoundingClientRect().top,X=e=>e.clientX-o.el.getBoundingClientRect().left;
  const edge=e=>{const S=o.secs(),m=o.tempo(),x=X(e);for(let i=0;i<S.length;i++){if(Math.abs(o.x(barT(m,S[i].b))-x)<6)return{i,k:'b'};if(Math.abs(o.x(barT(m,S[i].a))-x)<6)return{i,k:'a'}}return null};
  const close=()=>{menu?.remove();menu=null;removeEventListener('pointerdown',away,true);removeEventListener('keydown',esc1,true)},away=e=>{if(!menu?.contains(e.target))close()},esc1=e=>{if(e.key=='Escape'){e.stopPropagation();close()}};
  function open(e,i,fresh){close();const S=o.secs(),s=i>=0?S[i]:fresh;menu=document.createElement('div');menu.className='secM';menu.setAttribute('role','menu');
    menu.innerHTML=`<p>${i>=0?`${label(S,i)} 바꾸기`:'새 파트'} · ${s.a}~${s.b-1}마디</p>`+SEC_NAMES.map(n=>`<button role="menuitem" data-n="${n}" style="--c:${SEC_COL[n]}">${n}</button>`).join('')+(i>=0?'<button class="del" data-del>이 파트 지우기</button>':'');
    document.body.append(menu);menu.style.left=Math.max(8,Math.min(innerWidth-menu.offsetWidth-8,e.clientX-20))+'px';menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-8,e.clientY+14))+'px';
    menu.onclick=x=>{const b=x.target.closest('button');if(!b)return;close();loadVoices().catch(()=>{});if('del'in b.dataset)return o.set(S.filter((_,k)=>k!=i));o.set(put(i>=0?S.filter((_,k)=>k!=i):S,{a:s.a,b:s.b,name:b.dataset.n}))};
    setTimeout(()=>{addEventListener('pointerdown',away,true);addEventListener('keydown',esc1,true);menu?.querySelector('button')?.focus()})}
  /* 구간을 골라 두었으면 그 구간을, 아니면 누른 마디부터 여덟 마디를 */
  function add(e,t,sel){const m=o.tempo(),S=o.secs();let a,b;if(sel){a=barAt(m,sel.a+.01);b=Math.max(a+1,Math.round((sel.b-m.first)/bar(m))+1)}else{a=barAt(m,t);const nx=S.find(s=>s.a>a);b=Math.min(a+8,nx?nx.a:a+8)}open(e,-1,{a,b})}
  return{add,close,secs,
    over:e=>{const y=Y(e);return y>=o.y0&&y<o.y0+o.h},
    cursor(e){return!o.can()?'':edge(e)?'ew-resize':'pointer'},
    down(e){if(!this.over(e))return false;if(e.button||!o.can())return true;const h=edge(e),t0=o.t(e),S=o.secs(),m=o.tempo();if(!h){const n=barAt(m,t0),i=S.findIndex(s=>n>=s.a&&n<s.b);if(i>=0)open(e,i);else add(e,t0);return true}
      const s=S[h.i],mv=e=>{const n=Math.max(1,Math.min(MAXBAR,Math.round((o.t(e)-m.first)/bar(m))+1)),v={...s};if(h.k=='a')v.a=Math.min(n,s.b-1);else v.b=Math.max(n,s.a+1);drag={L:put(S.filter((_,k)=>k!=h.i),v)};o.draw()},up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);const d=drag;drag=null;if(d&&JSON.stringify(d.L)!=JSON.stringify(S))o.set(d.L);o.draw()};
      addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up);return true},
    paint(g,w){const S=secs(),m=o.tempo();g.save();g.textBaseline='middle';if(!S.length&&o.can()){g.fillStyle='#8f92ad';g.fillText('여기를 눌러 파트를 넣으세요',8,o.y0+o.h/2)}
      S.forEach((s,i)=>{const a=o.x(barT(m,s.a)),b=o.x(barT(m,s.b));if(b<0||a>w)return;const c=SEC_COL[s.name];g.globalAlpha=.28;g.fillStyle=c;g.fillRect(a+1,o.y0+1,b-a-2,o.h-2);g.globalAlpha=1;g.fillRect(a+1,o.y0+1,2,o.h-2);const x=Math.max(a,0)+8;g.save();g.beginPath();g.rect(a,o.y0,b-a-3,o.h);g.clip();g.fillStyle='#e6e8f7';g.fillText(label(S,i),x,o.y0+o.h/2+.5);g.restore()});g.restore()}}}

/* ---------- 소리 파일 ---------- */
const CRCT=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRCT[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
/* 묶을 파일 하나. 바로 Blob으로 넘겨서 긴 곡도 메모리를 덜 씀 */
const entry=(name,u)=>({name,crc:crc32(u),sz:u.length,blob:new Blob([u])});
/* 압축하지 않고 묶기만 */
function zip(files){const enc=new TextEncoder(),parts=[],cen=[];let off=0;const d=new Date(),dt=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),dd=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  for(const f of files){const nm=enc.encode(f.name),h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46));h.setUint32(0,0x04034b50,true);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);
    for(const[v,o]of[[h,4],[c,6]]){v.setUint16(o,20,true);v.setUint16(o+2,0x0800,true);v.setUint16(o+6,dt,true);v.setUint16(o+8,dd,true);v.setUint32(o+10,f.crc,true);v.setUint32(o+14,f.sz,true);v.setUint32(o+18,f.sz,true);v.setUint16(o+22,nm.length,true)}
    c.setUint32(42,off,true);parts.push(h.buffer,nm,f.blob);cen.push(c.buffer,nm);off+=30+nm.length+f.sz}
  if(off>4e9)throw new Error('파일이 너무 커서 하나로 묶을 수 없어요. 트랙을 나눠서 받아 주세요.');
  const cs=cen.reduce((a,b)=>a+b.byteLength,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cs,true);e.setUint32(16,off,true);return new Blob([...parts,...cen,e.buffer],{type:'application/zip'})}
const q24=x=>Math.round(Math.max(-1,Math.min(1,x))*8388607);
function wav24(chs,sr){const C=chs.length,n=chs[0].length,bytes=n*C*3,u=new Uint8Array(44+bytes),v=new DataView(u.buffer),ws=(o,t)=>{for(let i=0;i<t.length;i++)u[o+i]=t.charCodeAt(i)};
  ws(0,'RIFF');v.setUint32(4,36+bytes,true);ws(8,'WAVE');ws(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,C,true);v.setUint32(24,sr,true);v.setUint32(28,sr*C*3,true);v.setUint16(32,C*3,true);v.setUint16(34,24,true);ws(36,'data');v.setUint32(40,bytes,true);
  let o=44;for(let i=0;i<n;i++)for(let c=0;c<C;c++){const x=q24(chs[c][i]);u[o++]=x;u[o++]=x>>8;u[o++]=x>>16}return u}
/* 24비트 FLAC. 소리는 그대로인데 크기는 절반쯤이라 원본을 저장하고 올릴 때 씀 */
const C8=(()=>{const t=new Uint8Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&128?(c<<1)^7:c<<1;t[i]=c}return t})(),C16=(()=>{const t=new Uint16Array(256);for(let i=0;i<256;i++){let c=i<<8;for(let k=0;k<8;k++)c=c&32768?(c<<1)^0x8005:c<<1;t[i]=c}return t})();
async function flac(chs,sr){const C=chs.length,n=chs[0].length,B=4096;let u=new Uint8Array(Math.max(65536,Math.ceil(n*C*2))),p=0,acc=0,nb=0;
  const need=k=>{if(p+k>u.length){const x=new Uint8Array(Math.ceil((p+k)*1.5));x.set(u);u=x}};
  const w=(v,b)=>{while(b>0){const k=Math.min(8-nb,b);acc=(acc<<k)|((v>>>(b-k))&((1<<k)-1));nb+=k;b-=k;if(nb==8){u[p++]=acc;acc=0;nb=0}}};
  for(const c of'fLaC')w(c.charCodeAt(0),8);w(0x80,8);w(34,24);w(B,16);w(B,16);w(0,24);w(0,24);w(sr,20);w(C-1,3);w(23,5);w(Math.floor(n/2**32),4);w(n>>>0,32);for(let i=0;i<16;i++)w(0,8);
  const x=new Int32Array(B),R=[0,1,2,3].map(()=>new Int32Array(B));
  for(let f=0,s=0;s<n;f++,s+=B){if(f%64==63)await new Promise(r=>setTimeout(r));const N=Math.min(B,n-s),last=N<B;need(N*C*5+64);const p0=p;
    w(0xFFF8,16);w(last?7:12,4);w(0,4);w(C-1,4);w(6,3);w(0,1);
    if(f<128)w(f,8);else if(f<2048){w(0xC0|f>>6,8);w(0x80|f&63,8)}else if(f<65536){w(0xE0|f>>12,8);w(0x80|f>>6&63,8);w(0x80|f&63,8)}else{w(0xF0|f>>18,8);w(0x80|f>>12&63,8);w(0x80|f>>6&63,8);w(0x80|f&63,8)}
    if(last)w(N-1,16);let c=0;for(let i=p0;i<p;i++)c=C8[c^u[i]];w(c,8);
    for(let ch=0;ch<C;ch++){const d=chs[ch];let same=true;for(let i=0;i<N;i++){x[i]=q24(d[s+i]);if(x[i]!=x[0])same=false}if(same){w(0,8);w(x[0],24);continue}
      let best=0,bs=Infinity;for(let o=0;o<4&&o<N;o++){const r=R[o],q=o?R[o-1]:x;let sum=0;for(let i=o;i<N;i++){r[i]=o?q[i]-q[i-1]:x[i];sum+=Math.abs(r[i])}if(sum<bs){bs=sum;best=o}}
      const r=R[best],po=last?0:4,P=N>>po;w(8|best,7);w(0,1);for(let i=0;i<best;i++)w(x[i],24);w(1,2);w(po,4);
      for(let j=0;j<1<<po;j++){const a=j?j*P:best,b=(j+1)*P;let sum=0;for(let i=a;i<b;i++)sum+=Math.abs(r[i]);const k=Math.max(0,Math.min(30,Math.floor(Math.log2(Math.max(1,sum/Math.max(1,b-a)*1.4)))));w(k,5);
        for(let i=a;i<b;i++){const v=r[i],z=v>=0?v*2:-v*2-1;let q=Math.floor(z/2**k);if(q>4096){need(q/8+N*C*5+64)}while(q>=24){w(0,24);q-=24}w(1,q+1);if(k)w(z,k)}}}
    if(nb)w(0,8-nb);let h=0;for(let i=p0;i<p;i++)h=((h<<8)^C16[(h>>8)^u[i]])&65535;w(h,16)}
  return u.slice(0,p)}
/* 파형: 0.05초마다 한 글자 (작은 소리도 보이게 제곱근으로) */
function peaks(chs,sr){let s='';const h=sr*.05,n=chs[0].length;for(let i=0;i<n;i+=h){let m=0;const a=Math.floor(i),b=Math.min(n,Math.floor(i+h));for(const c of chs)for(let j=a;j<b;j+=2){const v=Math.abs(c[j]);if(v>m)m=v}s+=String.fromCharCode(48+Math.round(Math.sqrt(Math.min(1,m))*63))}return s}
const unpeaks=s=>{const a=new Float32Array(s.length);for(let i=0;i<a.length;i++)a[i]=((s.charCodeAt(i)-48)/63)**2;return a};
const save=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)};
return{SEC_NAMES,SEC_COL,bar,barT,barAt,label,clean,put,loadVoices,plan,speak,click,clicks,lead,renderClick,renderVoice,strip,entry,zip,wav24,flac,peaks,unpeaks,save}})();
