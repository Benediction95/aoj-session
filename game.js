'use strict';
const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';'),$=q=>document.querySelector(q),now=()=>performance.now()/1000;
/* 달리는 빠르기: 마감요정이 늘 조금 더 빠름 */
const RUN=6.8,TS=7.7,R=.34,CATCH=.82,HEAD=10,DOORCD=.8,SHK=2.5;
/* 변신 직전 부들부들 떠는 중 (움직일 수는 있음) */
const frozen=p=>p.tag&&G.head>0&&G.head<SHK;
let TER=new Uint8Array(W*H),VW=46,VH=30,LIMIT=180,MT=null,SP=[23,12],MAPK=-1;
const solid=new Uint8Array(W*H).fill(1),I=(x,y)=>y*W+x,REG=[],props=[],houses=[],doors=[],doorAt=new Map();
const set=(a,b)=>{a.length=0;a.push(...b)};
function loadMap(k){if(MAPK==k)return;const m=genMap(k);MAPK=k;MT=m.M;VW=MT.w;VH=MT.h;SP=m.sp;solid.set(m.s);TER=m.ter;set(REG,m.reg);set(props,m.props);set(houses,m.houses);set(doors,m.doors);doorAt.clear();doors.forEach(d=>doorAt.set(d.i,d));lay=[];cam.x=null;if(V3)V3.reset()}
const regOf=(x,y)=>REG.find(r=>x>=r.x&&x<r.x+r.w&&y>=r.y&&y<r.y+r.h)||REG[0];
/* ---------- 길 찾기 ---------- */
const N8=[[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.42],[1,-1,1.42],[-1,1,1.42],[-1,-1,1.42]];
const Q=new Int32Array(W*H*4),inQ=new Uint8Array(W*H);
function field(s,out,block,sp){out.fill(1e9);const par=block||sp?new Int32Array(W*H).fill(-1):null;let a=0,b=0;const M=Q.length;out[s]=0;Q[b++]=s;inQ.fill(0);
  const rel=(c,n,d)=>{if(d<out[n]-1e-6&&!(block&&block(n,d))){out[n]=d;if(par)par[n]=c;if(!inQ[n]){inQ[n]=1;Q[b]=n;b=(b+1)%M}}};
  while(a!=b){const c=Q[a];a=(a+1)%M;inQ[c]=0;const x=c%W,y=c/W|0,d=out[c];
    for(const[dx,dy,w]of N8){const n=c+dy*W+dx;if(solid[n]||(w>1&&(solid[c+dx]||solid[c+dy*W])))continue;rel(c,n,d+w)}
    const t=doorAt.get(c);if(t)rel(c,t.to.i,d+1.2)}
  return par}
const path=(par,s,t)=>{const p=[];while(t!=s&&t>=0&&p.length<400){p.push(t);t=par[t]}return p.reverse()};
function clear(ax,ay,bx,by,r=.38){const d=Math.hypot(bx-ax,by-ay),n=Math.ceil(d*4);for(let i=0;i<=n;i++){const x=ax+(bx-ax)*i/n,y=ay+(by-ay)*i/n;for(const[u,v]of[[-r,-r],[r,-r],[-r,r],[r,r]])if(solid[I(Math.floor(x+u),Math.floor(y+v))])return false}return true}
/* ---------- 홈페이지 마이룸과 같은 도트 캐릭터 ---------- */
const O='#2a2440',DK='#33333c',GLD='#e8c33a';
const rgbC={},rgb=h=>rgbC[h]||(rgbC[h]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)));
const B=(x,y,z,w,d,h,c)=>['b',x,y,z,w,d,h,c],C=(cx,cy,z,r,h,c)=>['c',cx,cy,z,r,h,c],Sp=(cx,cy,cz,r,c)=>['s',cx,cy,cz,r,c],HY=(cx,cz,r,y0,y1,c)=>['hy',cx,cz,r,y0,y1,c];
const tint=(h,k)=>'#'+rgb(h).map(v=>Math.max(0,Math.min(255,Math.round(v*k))).toString(16).padStart(2,'0')).join('');
function at(P,x,y,z){for(let i=P.length-1;i>=0;i--){const p=P[i];switch(p[0]){
  case'b':if(x>=p[1]&&x<p[1]+p[4]&&y>=p[2]&&y<p[2]+p[5]&&z>=p[3]&&z<p[3]+p[6])return p[7];break;
  case'c':if(z>=p[3]&&z<p[3]+p[5]&&(x-p[1])**2+(y-p[2])**2<p[4]*p[4])return p[6];break;
  case's':if((x-p[1])**2+(y-p[2])**2+(z-p[3])**2<p[4]*p[4])return p[5];break;
  case'hy':if(y>=p[4]&&y<p[5]&&(x-p[1])**2+(z-p[2])**2<p[3]*p[3])return p[6];break;
  case'hx':if(x>=p[4]&&x<p[5]&&(y-p[1])**2+(z-p[2])**2<p[3]*p[3])return p[6];break}}return null}
/* 생김새는 char.js를 마이룸과 함께 씀 */
const{pose,avatar,motion}=AOJC,safe=AOJC.norm,randChar=AOJC.rand;
/* ---------- 한 판 ---------- */
/* G.mode: solo 혼자, host 방장(판정을 맡음), client 손님 */
const G={on:false,mode:'solo',t:0,head:0,ps:[],me:null,watch:null,over:null,fx:[],papers:[],fade:0,morph:0,gid:0};
const cellOf=p=>I(Math.floor(p.x),Math.floor(p.y));
const SAMPLE=['드럼 친구','베이스 친구','기타 친구','건반 친구','보컬 친구','작곡 친구','편곡 친구','믹싱 친구','영상 친구'];
let MINE={n:'나',ch:randChar()};
const mkP=o=>({alive:true,vx:0,vy:0,fx:0,fy:1,cd:0,r:o.tag?.4:R,think:Math.random()*.3,wp:null,df:new Float32Array(W*H),walk:0,react:.14+Math.random()*.18,goal:-1,chase:0,alt:0,at:0,tx:o.x,ty:o.y,nt:0,c:o.ch.shirt,...o});
/* people: [{id,n,ch}] 사람들, total: 전체 인원, tagId: 술래 */
function makePlayers(people,total,tagId){const l=people.map(p=>({...p,bot:false})),nm=[...SAMPLE].sort(()=>Math.random()-.5);for(let i=0;l.length<total;i++)l.push({id:'b'+i,n:nm[i%nm.length],ch:randChar(),bot:true});
  const tid=tagId==null?l[Math.random()*l.length|0].id:tagId=='bot'?l.find(p=>p.bot).id:tagId,df=new Float32Array(W*H);/* 다 같이 맵 가운데에 모여서 시작 */field(I(SP[0]|0,SP[1]|0),df,null,false);const free=[];for(let y=1;y<VH-1;y++)for(let x=1;x<VW-1;x++){const c=I(x,y);if(!solid[c]&&df[c]<14&&!doorAt.has(c))free.push([x,y,df[c]])}free.sort((a,b)=>a[2]-b[2]);free.length=Math.min(free.length,l.length+3);
  return l.map(p=>{const tag=p.id==tid,q=free.splice(Math.random()*free.length|0,1)[0];return{...p,tag,x:q[0]+.5,y:q[1]+.5}})}
function begin(o){loadMap(o.map);if(V3)V3.clear();LIMIT=o.secs;const ps=o.ps.map(mkP);$('#feed').innerHTML='';Object.assign(G,{left:new Set(),on:true,mode:o.mode,ps,T:ps.find(p=>p.tag),me:ps.find(p=>p.id===o.me)||null,t:o.t??o.secs,head:o.head??HEAD,over:null,fp:!!o.fp,fx:[],papers:[],morph:0,fade:0,gid:o.gid||0,dead:0});
  for(const p of ps)p.remote=o.mode=='client'?p!==G.me:o.mode=='host'?!p.bot&&p!==G.me:false;G.watch=G.me||ps.find(p=>!p.tag)||G.T;cam.x=null;for(const k in keys)keys[k]=false;audio();if(V3)V3.warm();ui(false);if(G.me){look.yaw=Math.atan2(G.me.fx,G.me.fy);look.pit=0}mvT=-9;curN=0;if(G.fp)lock()}
function kill(p,at){if(!p.alive)return;p.alive=false;p.at=at??LIMIT-G.t;/* 쾅! 마감요정 반대쪽으로 날아감 */let dx=p.x-G.T.x,dy=p.y-G.T.y,d=Math.hypot(dx,dy);if(d<.05||d>4){dx=G.T.fx||1;dy=G.T.fy;d=Math.hypot(dx,dy)||1}p.fly={t:0,x:p.x,y:p.y,dx:dx/d,dy:dy/d,s:Math.random()<.5?1:-1};p.diedAt=now();news(p.n+(G.left?.has(p.id)?'님이 나갔습니다':'님이 마감당했습니다'));G.fx.push({x:p.x,y:p.y,c:p.c,t:0});sfx('boom',p);const w=G.watch;if(w&&regOf(w.x,w.y)==regOf(p.x,p.y))G.shake=Math.max(G.shake||0,1-Math.min(1,Math.hypot(w.x-p.x,w.y-p.y)/14));if(p==G.me)G.dead=now()}
/* 위쪽 가운데 알림: 최근 것 세 개까지, 스르륵 나와서 2초 머물고 스르륵 사라짐 */
function news(t){const f=$('#feed'),d=document.createElement('div');d.textContent=t;f.append(d);while(f.children.length>3)f.firstChild.remove();setTimeout(()=>d.remove(),3000)}
/* 날아가는 몸: 두 번 튀고 사라짐 */
const FLY=1.9;function flyAt(f){const t=f.t,k=Math.min(t,1.7)*4.6,h=t<1.15?1+10.6*t-10*t*t:t<1.65?Math.max(0,5*(t-1.15)*(1.65-t)*4):Math.max(0,(t-1.65)*(1.9-t)*20);return[f.x+f.dx*k,Math.max(0,h),f.y+f.dy*k,t*11*f.s]}
const keys={},humanDir=()=>FPV()?fpDir():[(keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0),(keys.ArrowDown?1:0)-(keys.ArrowUp?1:0)];
/* 1인칭: WASD는 보는 쪽 기준. 방향키로도 되고, 좌우 화살표는 몸 돌리기 */
function fpDir(){const a=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0),b=(keys.KeyD?1:0)-(keys.KeyA?1:0),s=Math.sin(look.yaw),c=Math.cos(look.yaw);return a||b?[s*a-c*b,c*a+s*b]:[0,0]}
function nearDoor(p){let best=null,bd=.95;for(const d of doors){const q=Math.hypot(d.x+.5-p.x,d.y+.5-p.y);if(q<bd){bd=q;best=d}}return best}
function useDoor(p){if(p.cd>0||!p.alive||false)return false;const d=nearDoor(p);if(!d)return false;sfx('door',p);p.x=d.to.x+.5;p.y=d.to.y+.5;p.vx=p.vy=0;p.cd=DOORCD;p.wp=null;p.think=Math.min(p.think,.12);const o={u:[0,1],d:[0,-1],l:[1,0],r:[-1,0]}[d.to.d];p.fx=o[0];p.fy=o[1];if(p==G.me){look.yaw=Math.atan2(o[0],o[1]);look.pit=0}if(p==G.watch){G.fade=1;cam.x=null}sfx('door',p);return true}
function move(p,dx,dy,dt){const m=Math.hypot(dx,dy)||1,fy=p.tag&&G.head<=0,sp=fy?TS:RUN,ac=fy?MT.tac||40:120;let tx=dx/m*sp,ty=dy/m*sp,ex=tx-p.vx,ey=ty-p.vy,e=Math.hypot(ex,ey),k=e>ac*dt?ac*dt/e:1;p.vx+=ex*k;p.vy+=ey*k;
  const ox=p.x,oy=p.y;p.x+=p.vx*dt;p.y+=p.vy*dt;const cx=Math.floor(p.x),cy=Math.floor(p.y);
  for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++){if(!solid[I(x,y)])continue;const nx=Math.max(x,Math.min(p.x,x+1)),ny=Math.max(y,Math.min(p.y,y+1)),a=p.x-nx,b=p.y-ny,d=Math.hypot(a,b);if(d<p.r&&d>0){p.x=nx+a/d*p.r;p.y=ny+b/d*p.r}}
  const v=Math.hypot(p.x-ox,p.y-oy);p.walk+=v;if(dx||dy){p.fx=dx/m;p.fy=dy/m}}
function follow(p,pts){/* 보이는 가장 먼 지점까지 곧장 */let best=null;for(let i=0;i<Math.min(pts.length,9);i++){const c=pts[i],x=c%W+.5,y=(c/W|0)+.5;if(i&&Math.abs(c%W-pts[i-1]%W)+Math.abs((c/W|0)-(pts[i-1]/W|0))>2)break;if(clear(p.x,p.y,x,y))best=[x,y,i];else if(best)break}return best||(pts.length?[pts[0]%W+.5,(pts[0]/W|0)+.5,0]:null)}
const tf=new Float32Array(W*H);
function botRun(p,dt){p.think-=dt;const T=G.T,me=cellOf(p);
  if(p.think<=0||!p.wp){p.think=p.react+Math.random()*.12;const td=tf[me];
    const par=field(me,p.df,(n,d)=>!p.tag&&(G.head<=0||G.head<SHK)&&td<16&&d/RUN>tf[n]/TS-.12,true);let best=-1,bs=-1e9;const far=td>13||G.head>0;
    if(far&&p.goal>=0&&p.goal!=me&&p.df[p.goal]<1e8&&(G.head>0||tf[p.goal]>9))best=p.goal;
    else for(let c=0;c<W*H;c++){const d=p.df[c];if(d>26||c==me)continue;const s=far?Math.random()*20+(tf[c]>12?8:0):Math.min(tf[c],34)-d*.42+Math.random()*3+(c==p.goal?3:0);if(s>bs){bs=s;best=c}}
    p.goal=best;if(best>=0){p.wp=path(par,me,best)}else{/* 몰렸을 때 */let b=-1,q=-1;for(const[dx,dy]of N8){const n=me+dy*W+dx;if(!solid[n]&&tf[n]>q){q=tf[n];b=n}}p.wp=b>=0?[b]:[]}}
  return steer(p)}
function steer(p){const w=p.wp;if(!w||!w.length)return[0,0];
  while(w.length&&Math.hypot(w[0]%W+.5-p.x,(w[0]/W|0)+.5-p.y)<.3)w.shift();if(!w.length)return[0,0];
  const d=doorAt.get(cellOf(p)),jump=c=>Math.hypot(c%W+.5-p.x,(c/W|0)+.5-p.y)>2.2;
  if(d&&w.includes(d.to.i)&&jump(d.to.i)&&w.indexOf(d.to.i)<3){if(p.cd<=0){const rest=w.slice(w.indexOf(d.to.i)+1);if(useDoor(p)){p.wp=rest;return[0,0]}}return[0,0]}
  const f=follow(p,w);if(!f)return[0,0];if(f[2]>0)w.splice(0,f[2]);return[f[0]-p.x,f[1]-p.y]}
function botTag(p,dt){p.think-=dt;const me=cellOf(p);let near=null;
  for(const q of G.ps)if(!q.tag&&q.alive){const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<7&&clear(p.x,p.y,q.x,q.y,.3)&&(!near||d<near[1]))near=[q,d]}
  if(near&&near[0]==p.tgt||near&&near[1]<3){const q=near[0];p.tgt=q;p.wp=null;p.think=0;const l=Math.min(.3,near[1]*.07);return[q.x+q.vx*l-p.x,q.y+q.vy*l-p.y]}
  if(p.think<=0||!p.wp){p.think=.22;const par=field(me,p.df,null,true);let b=null,bs=1e9;for(const q of G.ps)if(!q.tag&&q.alive){const s=p.df[cellOf(q)]-(q==p.tgt&&p.chase<9?3:0)+(q==p.tgt&&p.chase>14?8:0);if(s<bs){bs=s;b=q}}
    if(b!=p.tgt){p.tgt=b;p.chase=0}if(!b)return[0,0];p.wp=path(par,me,cellOf(b));
    /* 가끔 반대로 돌아 앞을 막음 */
    if(p.chase>3&&p.alt<=0&&Math.random()<.12)p.alt=1.1;if(p.alt>0&&p.wp.length>4){const no=new Set(p.wp.slice(0,2)),p2=field(me,p.df,n=>no.has(n),true),w2=path(p2,me,cellOf(b));if(w2.length&&w2.length<p.wp.length+12)p.wp=w2}}
  p.chase+=dt;p.alt-=dt;return steer(p)}
const tfT={v:0};
/* 다른 사람은 마지막으로 받은 위치에서 가던 쪽으로 이어 그림 */
function netMove(p,dt){const age=now()-p.nt;if(age<.25){const x=p.tx+p.vx*dt,y=p.ty+p.vy*dt;if(!solid[I(Math.floor(x),Math.floor(y))]){p.tx=x;p.ty=y}}else p.vx=p.vy=0;
  const d=Math.hypot(p.tx-p.x,p.ty-p.y);if(d>2.6){sfx('door',p);p.x=p.tx;p.y=p.ty;sfx('door',p);if(p==G.watch){G.fade=1;cam.x=null}}else{const k=1-Math.exp(-dt*22);p.x+=(p.tx-p.x)*k;p.y+=(p.ty-p.y)*k}p.walk+=Math.hypot(p.vx,p.vy)*dt}
const rx=p=>p.remote?p.tx:p.x,ry=p=>p.remote?p.ty:p.y;
function step(dt){if(!G.on||G.over)return;const boss=G.mode!='client';
  if(G.head>0){const h0=G.head;G.head-=dt;if(h0>=SHK&&G.head<SHK)G.T.wp=null;if(G.head<=0){if(!boss)G.head=.001;else morph()}}else G.t=Math.max(boss?-1:0,G.t-dt);
  if(boss&&(tfT.v-=dt)<=0){tfT.v=.1;field(cellOf(G.T),tf)}
  for(const p of G.ps){if(!p.alive)continue;p.cd-=dt;if(p.remote){netMove(p,dt);continue}const[dx,dy]=p.bot?(p.tag&&G.head<=0?botTag(p,dt):botRun(p,dt)):humanDir();move(p,dx,dy,dt);if(p==G.me&&FPV()){const t=(keys.ArrowLeft?1:0)-(keys.ArrowRight?1:0);if(t)look.yaw+=t*2.7*dt;p.fx=Math.sin(look.yaw);p.fy=Math.cos(look.yaw)}}
  if(!boss)return;
  if(G.head<=0)for(const p of G.ps)if(!p.tag&&p.alive&&Math.hypot(rx(p)-rx(G.T),ry(p)-ry(G.T))<CATCH)kill(p);
  if(!alive().length)finish('tag');else if(G.t<=0)finish('run')}
function morph(){G.head=0;G.morph=now();sfx('alarm')}
const alive=()=>G.ps.filter(p=>!p.tag&&p.alive);
function nextWatch(d){const l=[...alive(),G.T],i=l.indexOf(G.watch);G.watch=l[((i<0?(d>0?-1:0):i)+d+l.length)%l.length];cam.x=null}
const fmt=s=>{s=Math.max(0,Math.ceil(s));return`${s/60|0}:${String(s%60).padStart(2,'0')}`};
/* why: 'left' 술래가 나감, 'host' 방장이 나감 */
function finish(w,why){if(G.over||!G.on)return;G.over=w;const me=G.me,mine=!me?true:me.tag?w=='tag':me.alive;sfx(mine?'win':'lose');const n=alive().length;
  G.result={t:why=='left'?'마감요정이 나갔어요':why=='host'?'방장이 나가서 판이 멈췄어요':w=='tag'?'모두 마감당했어요':'마감을 피했어요',
    s:why?'다시 모여서 새로 시작해 주세요.':w=='tag'?`${G.T.n} 님이 ${fmt(LIMIT-G.t)} 만에 모두 잡았어요.`:`끝까지 남은 사람: ${alive().map(p=>p.n).join(', ')||'없음'}`,rank:G.ps.filter(p=>!p.tag).sort((a,b)=>(b.alive-a.alive)||b.at-a.at).map(p=>({n:p.n,a:p.alive,at:p.at}))};
  if(G.mode=='host')NET.over(w,why);const g0=G.gid;setTimeout(()=>{if(G.gid==g0){G.on=false;ui(true)}},why?1200:3200)}
let OUT=null,AC=null,mute=false,tickT=0;
function audio(){if(AC){AC.resume();return}try{AC=new(window.AudioContext||webkitAudioContext)();const lim=AC.createDynamicsCompressor();lim.threshold.value=-6;lim.ratio.value=12;OUT=AC.createGain();OUT.gain.value=SET.fx.v/.6;OUT.connect(lim).connect(AC.destination);}catch(e){}}
function tone(f0,f1,d,type='sine',v=.15,at=0){const t=AC.currentTime+at,o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(TO||OUT);o.start(t);o.stop(t+d)}
function sfx(k,p){if(!AC||mute)return;if(p&&G.watch){if(regOf(p.x,p.y)!=regOf(G.watch.x,G.watch.y)||Math.hypot(p.x-G.watch.x,p.y-G.watch.y)>11)return}
  if(k=='door'){tone(190,90,.12,'square',.05);tone(420,240,.08,'triangle',.08,.03)}if(k=='boom'){boom()}if(k=='gulp'){tone(500,90,.25,'sine',.25);tone(130,60,.2,'sine',.25,.2)}if(k=='alarm')for(let i=0;i<10;i++)tone(i%2?1500:1900,i%2?1490:1890,.07,'square',.06,i*.08);if(k=='tick')tone(p?1300:950,500,.035,'square',.09);
  if(k=='win')[523,659,784,1047].forEach((f,i)=>tone(f,f,.25,'triangle',.13,i*.12));if(k=='lose')[392,330,262].forEach((f,i)=>tone(f,f*.97,.3,'triangle',.13,i*.18))}

function boom(){const t=AC.currentTime,b=AC.createBuffer(1,AC.sampleRate*.9|0,AC.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/AC.sampleRate*6);const s=AC.createBufferSource(),f=AC.createBiquadFilter(),v=AC.createGain();s.buffer=b;f.type='lowpass';f.frequency.setValueAtTime(3200,t);f.frequency.exponentialRampToValueAtTime(140,t+.7);v.gain.value=.5;s.connect(f).connect(v).connect(OUT);s.start(t);tone(150,34,.5,'sine',.4);tone(420,1500,.55,'sine',.1,.12);tone(1500,380,.6,'sine',.09,.67);tone(180,90,.12,'triangle',.16,1.2);tone(150,80,.1,'triangle',.09,1.68)}
/* ---------- 그리기 ---------- */
const cv=$('#c'),g=cv.getContext('2d'),cam={x:null,y:0};let S=40,DPR=1,lay=[];
function size(){DPR=Math.min(2,devicePixelRatio||1);cv.width=innerWidth*DPR;cv.height=innerHeight*DPR;S=Math.round(Math.max(26,Math.min(60,Math.max(innerWidth/24,innerHeight/14)))*DPR);lay=[]}
addEventListener('resize',size);
const rnd=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5;return s-Math.floor(s)};
const rr=(c,x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r)};
function layer(k){if(lay[k])return lay[k];const r=REG[k],c=document.createElement('canvas');c.width=r.w*S;c.height=r.h*S;const q=c.getContext('2d');q.scale(S,S);q.translate(-r.x,-r.y);
  if(!r.in){q.fillStyle=MT.g[0];q.fillRect(r.x,r.y,r.w,r.h);for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++){const v=rnd(x,y);q.fillStyle=v>.5?'rgba(255,255,255,.045)':'rgba(30,30,60,.05)';q.fillRect(x,y,1,1);if(v>.72){q.fillStyle=MT.patch[0]+'66';q.beginPath();q.ellipse(x+.5,y+.5,.45*v,.22*v,v*6,0,7);q.fill()}else if(v<.16){q.fillStyle='rgba(60,55,60,.35)';q.beginPath();q.arc(x+v*5,y+.5,.07,0,7);q.fill()}}
    for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++){const t=TER[I(x,y)],pc=!t&&MT.path&&MT.path(x,y);if(!t&&!pc)continue;q.fillStyle=t==1?EDGE[MT.edge](MT,y):t==2?MT.water[0]:t==3?MT.eg[1]:t==4?MT.plank[(x+y)%2]:pc;q.fillRect(x,y,1.02,1.02)}}
  else{q.fillStyle='#3a2b28';q.fillRect(r.x,r.y,r.w,r.h);q.fillStyle=MT.inn.floor[0];q.fillRect(r.x+1,r.y+1,r.w-2,r.h-2);q.strokeStyle='rgba(110,65,25,.28)';q.lineWidth=.04;for(let y=r.y+1;y<r.y+r.h-1;y+=2)for(let x=r.x+1;x<r.x+r.w-1;x+=2){q.fillStyle=(x+y)%4?'rgba(255,225,160,.12)':'rgba(120,70,20,.07)';const w=Math.min(2,r.x+r.w-1-x),h=Math.min(2,r.y+r.h-1-y);q.fillRect(x,y,w,h);q.strokeRect(x,y,w,h)}
    q.fillStyle=MT.inn.wall;q.fillRect(r.x+1,r.y+.35,r.w-2,.65);q.fillStyle=MT.inn.beam;for(let x=r.x+1;x<r.x+r.w-1;x++)q.fillRect(x,r.y+.35,.07,.65);q.fillRect(r.x+1,r.y+.64,r.w-2,.06);q.strokeStyle=MT.inn.beam;q.lineWidth=.14;q.strokeRect(r.x+.93,r.y+.93,r.w-1.86,r.h-1.86)}
  for(const p of props)if(regOf(p.x,p.y)==r)prop(q,p);
  if(!r.in)houses.forEach(h=>house(q,h));
  for(const d of doors)if(regOf(d.x,d.y)==r)door(q,d,r);
  return lay[k]=c}
function shade(q,p){q.fillStyle='rgba(20,18,40,.28)';rr(q,p.x+.1,p.y+.16,p.w,p.h,.2);q.fill()}
function prop(q,p){const{x,y,w,h}=p;if(p.t=='etree')return;if(p.t=='ob'){shade(q,p);q.fillStyle=MT.leaf[(x+y)%2];rr(q,x+.06,y+.06,.88,.88,.2);q.fill();q.strokeStyle='#1c1626';q.lineWidth=.07;q.stroke();return}if(p.t=='notch'||p.t=='cell'){q.fillStyle=MT.inn.beam;q.fillRect(x,y,w,h);return}if(p.t=='pillar'){q.fillStyle=MT.wallTop;q.beginPath();q.arc(x+.5,y+.5,.45,0,7);q.fill();return}if(p.t!='tree')shade(q,p);
  if(p.t=='wall'){q.fillStyle=MT.wall[1];rr(q,x+.02,y+.02,w-.04,h-.04,.14);q.fill();for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)for(let k=0;k<4;k++){const v=rnd(i*4+k,j);q.fillStyle=MT.wall[v*3|0];q.beginPath();q.ellipse(i+.27+(k%2)*.46,j+.3+(k>>1)*.42,.2,.16,0,0,7);q.fill()}q.fillStyle=MT.wallTop;if(w>=h){rr(q,x+.04,y,w-.08,.24,.1)}else rr(q,x+.3,y+.05,.4,h-.1,.18);q.fill()}
  if(p.t=='tree'){q.fillStyle='rgba(20,18,40,.3)';q.beginPath();q.arc(x+.62,y+.7,.62,0,7);q.fill();for(const[a,b,r,c]of[[.5,.5,.64,MT.leaf[0]],[.38,.42,.42,MT.leaf[1]],[.36,.32,.26,MT.leafTop],[.68,.52,.16,MT.leafTop]]){q.fillStyle=c;q.beginPath();q.arc(x+a,y+b,r,0,7);q.fill()}}
  if(p.t=='jar')for(let j=0;j<h;j++)for(let i=0;i<w;i++){q.fillStyle='#57341f';q.beginPath();q.arc(x+i+.5,y+j+.5,.45,0,7);q.fill();q.fillStyle='#7d4c2c';q.beginPath();q.arc(x+i+.46,y+j+.45,.31,0,7);q.fill();q.fillStyle='rgba(255,220,180,.4)';q.beginPath();q.arc(x+i+.36,y+j+.34,.08,0,7);q.fill()}
  const box=(c,l,r=.12)=>{q.fillStyle=c;rr(q,x+.05,y+.05,w-.1,h-.1,r);q.fill();q.strokeStyle=l;q.lineWidth=.07;q.stroke()};
  if(p.t=='chest'){box('#6d3626','#3c1b13');q.strokeStyle='#d8ae57';q.lineWidth=.05;for(let i=1;i<w;i++){q.beginPath();q.moveTo(x+i,y+.12);q.lineTo(x+i,y+h-.12);q.stroke()}q.fillStyle='#e2ba63';for(let i=0;i<w;i++){q.beginPath();q.arc(x+i+.5,y+h/2,.1,0,7);q.fill()}}
  if(p.t=='table'){box('#8d4f2b','#54290f',.3);q.fillStyle='#a8653a';rr(q,x+.2,y+.2,w-.4,h-.4,.2);q.fill();q.fillStyle='#f3efe4';q.beginPath();q.arc(x+.55,y+h/2,.2,0,7);q.fill();if(w>1){q.fillStyle='#9fc3b4';q.beginPath();q.arc(x+w-.6,y+h/2,.16,0,7);q.fill()}}
  const EX={drum:'#c8302c',amp:'#33333c',piano:'#1d1d26',couch:'#5d7fd0',shelf:'#8a5a2b',crate:'#b98a52',plant:'#3f9a57',rack:'#5c6488'};if(EX[p.t])box(EX[p.t],'#1c1626');
  if(p.t=='desk'){box('#7a4d2c','#4a2a14',.08);q.fillStyle='#f6f1e2';q.fillRect(x+.25,y+.25,.5,.42);q.fillStyle='#333';for(let i=0;i<3;i++)q.fillRect(x+.33+i*.14,y+.31,.04,.28)}
  if(p.t=='quilt'){box('#c94a5a','#7c2737',.18);q.fillStyle='#3d6fa8';rr(q,x+.3,y+Math.min(.3,h*.2),w-.6,h-Math.min(.6,h*.4),.1);q.fill();q.fillStyle='#fbf6e9';rr(q,x+.35,y+.1,w-.7,.34,.14);q.fill()}
  if(p.t=='screen'){box('#e9dcb9','#5a3622',.04);q.strokeStyle='#5a3622';q.lineWidth=.06;for(let i=1;i<w;i++){q.beginPath();q.moveTo(x+i,y+.05);q.lineTo(x+i,y+h-.05);q.stroke()}q.strokeStyle='#4d6b78';q.lineWidth=.06;for(let i=0;i<w;i++){q.beginPath();q.moveTo(x+i+.2,y+.7);q.quadraticCurveTo(x+i+.5,y+.1,x+i+.8,y+.7);q.stroke()}}
  if(p.t=='mill'){q.fillStyle='#6f6b75';q.beginPath();q.arc(x+1.5,y+1.5,1.42,0,7);q.fill();q.fillStyle='#97929c';q.beginPath();q.arc(x+1.5,y+1.5,1.08,0,7);q.fill();q.fillStyle='#54505c';q.beginPath();q.arc(x+1.5,y+1.5,.2,0,7);q.fill();q.strokeStyle='#75716f';q.lineWidth=.07;for(let i=0;i<8;i++){q.beginPath();q.moveTo(x+1.5+Math.cos(i*.785)*.35,y+1.5+Math.sin(i*.785)*.35);q.lineTo(x+1.5+Math.cos(i*.785)*.95,y+1.5+Math.sin(i*.785)*.95);q.stroke()}}
  if(p.t=='sack')for(let j=0;j<h;j++)for(let i=0;i<w;i++){q.fillStyle='#c9b184';rr(q,x+i+.08,y+j+.08,.84,.84,.28);q.fill();q.strokeStyle='#8d7548';q.lineWidth=.05;q.stroke();q.fillStyle='#fffdf4';q.beginPath();q.arc(x+i+.5,y+j+.45,.2,0,7);q.fill()}}
function house(q,h){const{x,y,w}=h,H2=h.h;q.fillStyle='rgba(20,18,40,.35)';q.fillRect(x+.2,y+.3,w,H2);q.fillStyle='#efe2c6';q.fillRect(x+.12,y+.12,w-.24,H2-.24);
  const e=.22,m=y+H2/2;q.fillStyle=h.c;q.beginPath();q.moveTo(x+e,y+e);q.quadraticCurveTo(x+w/2,y+e+.25,x+w-e,y+e);q.lineTo(x+w-e,y+H2-e);q.quadraticCurveTo(x+w/2,y+H2-e-.25,x+e,y+H2-e);q.fill();
  q.save();q.clip();q.lineWidth=.13;for(let i=x+.4;i<x+w;i+=.42){q.strokeStyle='rgba(0,0,0,.22)';q.beginPath();q.moveTo(i,y);q.lineTo(i,y+H2);q.stroke();q.strokeStyle='rgba(255,255,255,.09)';q.beginPath();q.moveTo(i+.13,y);q.lineTo(i+.13,y+H2);q.stroke()}q.fillStyle='rgba(0,0,10,.16)';q.fillRect(x,m,w,H2);
  q.fillStyle='rgba(238,243,252,.9)';if(MT.roofTop)for(let i=0;i<w*1.3;i++){const v=rnd(i+x,y+3);q.beginPath();q.ellipse(x+v*w,y+rnd(y,i+x)*H2*.5,.5+v*.6,.22,0,0,7);q.fill()}q.restore();
  q.fillStyle='#f3f6fc';rr(q,x+.7,m-.2,w-1.4,.34,.17);q.fill();q.fillStyle='#24263a';rr(q,x+.7,m+.06,w-1.4,.14,.07);q.fill();
  q.font='700 .62px "Pretendard Variable",Pretendard,sans-serif';q.textAlign='center';q.textBaseline='middle';const tw=h.n.length*.6+.5;q.fillStyle='#2b1c16';rr(q,x+w/2-tw/2,m+.42,tw,.86,.08);q.fill();q.fillStyle='#ffe3a3';q.fillText(h.n,x+w/2,m+.87)}
function door(q,d,r){const v={u:[0,-1],d:[0,1],l:[-1,0],r:[1,0]}[d.d],cx=d.x+.5+v[0]*.76,cy=d.y+.5+v[1]*.76;
  const gl=q.createRadialGradient(d.x+.5,d.y+.5,.05,d.x+.5,d.y+.5,.95);gl.addColorStop(0,d.c+'cc');gl.addColorStop(1,d.c+'00');q.fillStyle=gl;q.fillRect(d.x-.5,d.y-.5,2,2);
  q.save();q.translate(cx,cy);q.rotate(v[0]?Math.PI/2:0);q.fillStyle='#3b2015';rr(q,-.62,-.29,1.24,.58,.07);q.fill();q.fillStyle=d.tun?'#120d18':'#fff0c9';q.fillRect(-.5,-.2,1,.4);q.strokeStyle=d.c;q.lineWidth=.1;q.strokeRect(-.55,-.24,1.1,.48);if(!d.tun){q.strokeStyle='#80502f';q.lineWidth=.045;for(let i=-3;i<4;i++){q.beginPath();q.moveTo(i*.15,-.2);q.lineTo(i*.15,.2);q.stroke()}}q.restore()}
function drawP(p){const run=Math.hypot(p.vx,p.vy)>.5,fy=p.tag&&G.head<=0,d=Math.abs(p.fx)>Math.abs(p.fy)+.01?(p.fx>0?'right':'left'):p.fy<0?'up':'down',mv=fy?motion(p.ch):'',fr=run&&(!fy||mv=='run')?[1,0,2,0][(p.walk*2.6|0)%4]:0;
  const a=avatar(p.ch,d,fr,fy),u=fy?.082*AOJC.size(p.ch).k:.07,el=fy?now()-G.morph:9,k=fy&&el<.5?1+Math.sin(el*6.28)*.35:1,hov=mv=='fly'?.2+Math.sin(now()*5)*.07:(run?(fr?0:.05):0),sh=frozen(p)?Math.sin(now()*70)*(.03+.09*(1-G.head/SHK)):0;
  g.fillStyle='rgba(15,12,30,.38)';g.beginPath();g.ellipse(p.x,p.y+.3,fy?.46:.36,.16,0,0,7);g.fill();
  if(fy&&d!='x'){g.fillStyle='rgba(210,49,72,.16)';g.beginPath();g.arc(p.x,p.y-.6,1.15+Math.sin(now()*6)*.06,0,7);g.fill()}
  g.imageSmoothingEnabled=false;g.drawImage(a.c,p.x-a.w*u*k/2+sh,p.y+.42-hov-a.by*u*k,a.w*u*k,a.h*u*k);g.imageSmoothingEnabled=true;
  if(fy&&el<.45){g.globalAlpha=1-el/.45;g.fillStyle='#fff';g.beginPath();g.arc(p.x,p.y-.5,.4+el*5,0,7);g.fill();g.globalAlpha=1}
  {g.font='700 .38px "Pretendard Variable",Pretendard,sans-serif';g.textAlign='center';g.lineJoin='round';g.lineWidth=.1;g.strokeStyle='rgba(15,12,30,.85)';const t=fy?p.n+' (마감요정)':p==G.me?'나':p.n,y=p.y-(fy?AOJC.size(p.ch).top+hov:1.2);g.strokeText(t,p.x,y);g.fillStyle=fy?'#ff9aa8':p==G.me?'#ffe08a':'#fff';g.fillText(t,p.x,y)}}
/* 마감요정이 달릴 때 뒤에 날리는 것: 스킨마다 다름 (char.js) */
function trail(dt){const T=G.T;if(T&&G.on&&G.head<=0&&!G.over&&Math.hypot(T.vx,T.vy)>1&&(G.pt=(G.pt||0)-dt)<=0){const b=AOJC.newBit(T.ch,T.x,T.y,T.fx,T.fy);G.pt=b.gap;G.papers.push(b)}G.papers=G.papers.filter(p=>(p.t+=dt)<(p.life||1.1))}
function papers(dt,r){trail(dt);for(const p of G.papers)if(p.sh&&regOf(p.x,p.y)==r){const q=AOJC.bitAt(p);g.save();g.globalAlpha=Math.min(1,(1-p.t/p.life)*2);g.translate(q.x,q.y+.35-q.h*.6);g.rotate(p.mv=='note'||p.mv=='zap'?0:q.ry);for(const[a,b,c,w,h,d,k]of p.sh){g.fillStyle=k;const up=p.mv=='note'||p.mv=='zap'||p.mv=='bub',H=up?h:Math.max(h,d);g.fillRect((a-w/2)*q.s,((up?-b:c)-H/2)*q.s,w*q.s,H*q.s)}g.restore()}}
const snow=Array.from({length:70},(_,i)=>[rnd(i,1),rnd(i,2),.4+rnd(i,3)]);
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
/* 입체 화면이 준비될 때까지는 도트 화면 대신 어두운 배경만 */
let WAIT=true;const ready=()=>{WAIT=false};setTimeout(ready,8000);
function draw(dt){if(V3)return draw3(dt);if(WAIT){g.setTransform(1,0,0,1,0,0);g.fillStyle='#171a2e';g.fillRect(0,0,cv.width,cv.height);return}g.setTransform(1,0,0,1,0,0);g.fillStyle='#12101a';g.fillRect(0,0,cv.width,cv.height);const w=G.watch||IDLE;const r=regOf(w.x,w.y),k=REG.indexOf(r),vw=cv.width/S,vh=cv.height/S;
  const cl=(v,a,n,view)=>n<=view?a+n/2:Math.max(a+view/2,Math.min(a+n-view/2,v)),tx=cl(w.x,r.x,r.w,vw),ty=cl(w.y,r.y,r.h,vh);if(cam.x==null){cam.x=tx;cam.y=ty}else{const q=1-Math.exp(-dt*11);cam.x+=(tx-cam.x)*q;cam.y+=(ty-cam.y)*q}
  const ox=Math.round(cv.width/2-cam.x*S),oy=Math.round(cv.height/2-cam.y*S);g.drawImage(layer(k),ox+r.x*S,oy+r.y*S);g.setTransform(S,0,0,S,ox,oy);
  const vis=G.ps.filter(p=>p.alive&&regOf(p.x,p.y)==r).sort((a,b)=>a.y-b.y);
  if(G.papers)papers(dt,r);for(const p of vis)drawP(p);
  for(const p of G.ps)if(p.fly&&p.fly.t<FLY){p.fly.t+=dt;const[x,h,y,sp]=flyAt(p.fly);if(regOf(p.fly.x,p.fly.y)!=r)continue;const a=avatar(p.ch,'down',1,false),u=.07;g.save();g.translate(x,y-h*.8-.5);g.rotate(sp);g.imageSmoothingEnabled=false;g.drawImage(a.c,-a.w*u/2,-a.h*u/2,a.w*u,a.h*u);g.restore()}
  for(const f of G.fx){f.t+=dt;if(f.t<.9&&regOf(f.x,f.y)==r)for(let i=0;i<9;i++){const a=i*.7,d=f.t*1.7;g.globalAlpha=1-f.t/.9;g.fillStyle=f.c;g.beginPath();g.arc(f.x+Math.cos(a)*d,f.y+Math.sin(a)*d,.11*(1-f.t),0,7);g.fill()}g.globalAlpha=1}
  over(dt,w,r)}
function over(dt,w,r){
  g.setTransform(1,0,0,1,0,0);
  if(!r.in){if(!V3){g.fillStyle='rgba(28,30,78,.2)';g.fillRect(0,0,cv.width,cv.height)}if(!still&&MT.fall)falling()}
  /* 가까워질수록 가장자리가 붉어짐 */
  let near=0;if(G.on&&!G.over&&!w.tag&&w.alive&&G.head<=0&&regOf(G.T.x,G.T.y)==r)near=Math.max(0,1-Math.hypot(G.T.x-w.x,G.T.y-w.y)/8);
  const hb=near>0||(G.on&&!G.over&&!w.tag&&w.alive&&G.head<=0&&regOf(G.T.x,G.T.y)==r)?Math.max(0,1-Math.max(0,Math.hypot(G.T.x-w.x,G.T.y-w.y)-1)/11):0;G.near=hb;const sd=sideOf(w);aim(sd);heart(hb,dt);TO=null;steps(w);
  if(near>0){/* 1인칭에서는 마감요정이 있는 쪽 가장자리가 더 붉음 */const ex=sd?-sd.side*cv.width*.3:0,ey=sd?sd.front*cv.height*.22:0,q=g.createRadialGradient(cv.width/2+ex,cv.height/2+ey,cv.height*.38,cv.width/2+ex,cv.height/2+ey,cv.width*(sd?.72:.62));q.addColorStop(0,'rgba(190,20,20,0)');q.addColorStop(1,`rgba(190,20,20,${near*.55})`);g.fillStyle=q;g.fillRect(0,0,cv.width,cv.height)}
  tickT-=dt;if(near>0&&tickT<=0){tickT=.75-near*.6;G.tk=!G.tk;if(AC&&!mute){aim(sd);tone(G.tk?1350:950,500,.035,'square',.015+near*.13);TO=null}}
  if(G.fade>0){G.fade-=dt*5;g.fillStyle=`rgba(10,8,16,${Math.max(0,G.fade)})`;g.fillRect(0,0,cv.width,cv.height)}}

/* 심장 소리: 11칸쯤부터 희미하게 들리고, 가까울수록 크고 빠르게 쿠궁 */
let hbT=0;
function thump(at,v){const t=AC.currentTime+at,out=AC.createGain(),f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=620;out.gain.setValueAtTime(.0001,t);out.gain.exponentialRampToValueAtTime(v,t+.012);out.gain.exponentialRampToValueAtTime(.0001,t+.24);f.connect(out).connect(TO||OUT);
  for(const[ty,a,b,g]of[['sine',98,46,1],['triangle',165,70,.8],['triangle',290,120,.38]]){const o=AC.createOscillator(),q=AC.createGain();o.type=ty;o.frequency.setValueAtTime(a,t);o.frequency.exponentialRampToValueAtTime(b,t+.13);q.gain.value=g;o.connect(q).connect(f);o.start(t);o.stop(t+.26)}}
/* 발소리: 보고 있는 사람이 1.2칸 달릴 때마다 가볍게 척. 떠다니는 마감요정은 없음 */
let stepAt=0,stepW=null,stepN=0,stepB=null;
function steps(w){if(!G.on||!w.alive||w.walk==null||(w.tag&&G.head<=0)){stepW=null;return}if(stepW!=w){stepW=w;stepAt=w.walk;return}if(w.walk-stepAt<1.2)return;stepAt=w.walk;if(!AC||mute)return;step1(++stepN%2,regOf(w.x,w.y).in)}
function step1(odd,inn){if(!stepB){stepB=AC.createBuffer(1,AC.sampleRate*.09|0,AC.sampleRate);const d=stepB.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.exp(-i/AC.sampleRate*62)}
  const t=AC.currentTime,s=AC.createBufferSource(),f=AC.createBiquadFilter(),g2=AC.createGain();s.buffer=stepB;s.playbackRate.value=.94+Math.random()*.12;f.type='bandpass';f.frequency.value=(inn?1250:2100)*(odd?1:.86);f.Q.value=.8;g2.gain.setValueAtTime(.0001,t);g2.gain.linearRampToValueAtTime(.24,t+.004);g2.gain.linearRampToValueAtTime(.0001,t+.085);s.connect(f).connect(g2).connect(OUT);s.start(t)}
function heart(n,dt){hbT-=dt;if(n<=0){hbT=Math.min(hbT,.1);return}if(hbT>0)return;hbT=1.05-n*.63;if(!AC||mute)return;const v=.08+.46*Math.pow(n,1.4);thump(0,v);thump(.15-n*.03,v*.72)}
/* 눈, 꽃잎, 비, 별처럼 맵마다 떠다니는 것 */
function falling(){const[c,k]=MT.fall,t=now(),Wd=cv.width,Hg=cv.height;g.fillStyle=g.strokeStyle=c;g.lineWidth=1.2*DPR;for(const[a,b,s]of snow){
  if(k=='rain'){const x=((a+t*.02)%1)*Wd,y=((b+t*1.1*s)%1)*Hg;g.globalAlpha=.35;g.beginPath();g.moveTo(x,y);g.lineTo(x-2*DPR,y+16*DPR*s);g.stroke();continue}
  if(k=='star'||k=='spark'){g.globalAlpha=.25+.5*Math.abs(Math.sin(t*s*1.6+a*20));const z=(k=='spark'?2.6:1.4)*s*DPR;g.fillRect(a*Wd,((b-(k=='spark'?t*.03*s:0))%1+1)%1*Hg,z,z);continue}
  const x=((a+t*(k=='petal'?.03:.012)*s+Math.sin(t*.5+a*9)*.012)%1)*Wd,y=((b+t*(k=='petal'?.07:.045)*s)%1)*Hg;g.globalAlpha=k=='petal'?.8:.65;if(k=='petal'){g.save();g.translate(x,y);g.rotate(t*s+a*9);g.fillRect(-3*DPR*s,-2*DPR*s,6*DPR*s,4*DPR*s);g.restore()}else{g.beginPath();g.arc(x,y,s*2*DPR,0,7);g.fill()}}g.globalAlpha=1}
/* ---------- 복셀 화면 (안 되는 기기에서는 평면 그림으로 나옴) ---------- */
let V3=null;const VX=5;
function initV(T){
  const gl=document.createElement('canvas');gl.id='gl';document.body.prepend(gl);let ren;try{ren=new T.WebGLRenderer({canvas:gl,antialias:true,powerPreference:'high-performance'})}catch(e){gl.remove();return}
  ren.shadowMap.enabled=true;ren.shadowMap.type=T.PCFSoftShadowMap;ren.shadowMap.autoUpdate=false;
  const sc=new T.Scene(),cm=new T.PerspectiveCamera(32,1,1,90),hemi=new T.HemisphereLight(0xffffff,0x555566,1),sun=new T.DirectionalLight(0xffffff,1);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0008;sun.shadow.normalBias=.04;sc.add(hemi,sun,sun.target);
  const mat=new T.MeshLambertMaterial({vertexColors:true}),col=new T.Color(),cc={},cof=h=>{if(cc[h])return cc[h];/* 끝에 *가 붙은 색은 스스로 빛나 보이게 밝게 */const lit=h.length>7?2.6:1;col.set(h.slice(0,7));return cc[h]=[col.r*lit,col.g*lit,col.b*lit]};
  const F=[[1,0,0,[[1,0,0],[1,1,0],[1,1,1],[1,0,1]]],[-1,0,0,[[0,0,1],[0,1,1],[0,1,0],[0,0,0]]],[0,1,0,[[0,1,1],[1,1,1],[1,1,0],[0,1,0]]],[0,-1,0,[[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],[0,0,1,[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],[0,0,-1,[[1,0,0],[0,0,0],[0,1,0],[1,1,0]]]];
  /* get(x,위,깊이) 색 → 덩어리 하나. 모서리는 살짝 어둡게 */
  function mesh(nx,ny,nz,get,face,s,skip){const P=[],N=[],K=[],X=[];let n=0;const on=(x,y,z)=>x>=0&&y>=0&&z>=0&&x<nx&&y<ny&&z<nz&&!!get(x,y,z);
    for(let y=0;y<ny;y++)for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const c0=get(x,y,z);if(!c0)continue;for(const[dx,dy,dz,q]of F){if(on(x+dx,y+dy,z+dz)||(skip&&dy<0))continue;const c=cof(face&&face(x,y,z,dx,dy,dz)||c0),ao=[];
      for(const v of q){const a=dx?[0,v[1]*2-1,0]:[v[0]*2-1,0,0],b=dz||dx?(dz?[0,v[1]*2-1,0]:[0,0,v[2]*2-1]):[0,0,v[2]*2-1],s1=on(x+dx+a[0],y+dy+a[1],z+dz+a[2]),s2=on(x+dx+b[0],y+dy+b[1],z+dz+b[2]),cr=on(x+dx+a[0]+b[0],y+dy+a[1]+b[1],z+dz+a[2]+b[2]),o=1-.13*(s1&&s2?3:s1+s2+cr);ao.push(o);P.push((x+v[0])*s,(y+v[1])*s,(z+v[2])*s);N.push(dx,dy,dz);K.push(c[0]*o,c[1]*o,c[2]*o)}
      ao[0]+ao[2]>=ao[1]+ao[3]?X.push(n,n+1,n+2,n,n+2,n+3):X.push(n+1,n+2,n+3,n+1,n+3,n);n+=4}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('color',new T.Float32BufferAttribute(K,3));g.setIndex(X);return g}
  /* 1인칭용 덩어리는 따로 만듦(fp): 앞을 가리지 않게 낮춰 둔 벽을 모두 높이고, 세로로 늘려서 눈높이보다 높게 */
  const HT=22,VY=1.9,top=[],eye=[];
  function region(k,fp){const regs=fp?eye:top;if(regs[k])return regs[k];const r=REG[k],nx=r.w*VX,nz=r.h*VX,A=new Array(nx*nz*HT),id=(x,y,z)=>(y*nz+z)*nx+x,set=(x,y,z,c)=>{y++;if(x>=0&&y>=0&&z>=0&&x<nx&&y<HT&&z<nz)A[id(x,y,z)]=c},T4=(x,y)=>r.in||x<0||y<0||x>=r.w||y>=r.h?0:TER[I(x,y)],get=(x,y,z)=>A[id(x,y,z)];
    const box=(x,z,w,d,y0,y1,c)=>{for(let y=y0;y<y1;y++)for(let j=0;j<d;j++)for(let i=0;i<w;i++){const v=typeof c=='function'?c(i,y,j):c;if(v)set(x+i,y,z+j,v)}};
    const ball=(cx,cy,cz,R0,c)=>{for(let y=Math.ceil(cy-R0);y<=cy+R0;y++)for(let z=Math.ceil(cz-R0);z<=cz+R0;z++)for(let x=Math.ceil(cx-R0);x<=cx+R0;x++)if((x-cx)**2+(y-cy)**2+(z-cz)**2<=R0*R0)set(x,y,z,typeof c=='function'?c(x,y,z):c)};
    const Q=MT,two=(a,x,y)=>a[rnd(x,y)>.5?1:0];
    /* 바닥 */
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const tx=x/VX|0,tz=z/VX|0,tk=T4(tx,tz);let c;if(tk==1||tk==2)continue;
      if(r.in)c=x%10==0||z%10==0?Q.inn.floor[2]:Q.inn.floor[((x/10|0)+(z/10|0))%2];
      else{const v=rnd(x>>1,z>>1),sn=rnd(tx,tz);c=v>.86?Q.g[1]:v<.1?Q.g[2]:Q.g[0];if(sn>Q.patch[2]&&(x%VX-2)**2+(z%VX-2)**2<4+sn*4)c=v>.5?Q.patch[0]:Q.patch[1];const pc=Q.path&&Q.path(tx,tz);if(pc)c=v>.8?tint(pc,.93):pc;if(tk==4){const hz=T4(tx-1,tz)==4||T4(tx+1,tz)==4,al=T4(tx,tz-1)!=4&&T4(tx,tz+1)!=4||!hz?z:x;c=Q.plank[(hz&&T4(tx,tz-1)!=4?x:z)%3?0:1]}}set(x,0,z,c);if(!r.in)set(x,-1,z,tint(c,.7))}
    if(r.in){const bm=Q.inn.beam,wl=Q.inn.wall,dk=tint(bm,.75),w=(x,z,a,b,h)=>box(x,z,a,b,0,h,(i,y,j)=>y>=h-1?dk:y<2?bm:wl);
      box(0,0,nx,VX,0,9,(i,y,j)=>y>7?dk:y<2||i%10==0?bm:y==4?tint(wl,.82):wl);if(fp){const W2=(i,y,j)=>y>7?dk:y<2||(i+j)%10==0?bm:y==4?tint(wl,.82):wl;box(0,VX,VX,nz-VX,0,9,W2);box(nx-VX,VX,VX,nz-VX,0,9,W2);box(0,nz-VX,nx,VX,0,9,W2)}else{w(0,VX,VX,nz-VX,5);w(nx-VX,VX,VX,nz-VX,5);box(0,nz-VX,nx,VX,0,2,dk)}}
    else for(let tz=0;tz<r.h;tz++)for(let tx=0;tx<r.w;tx++){const k=T4(tx,tz);if(k==0||k==4)continue;const x=tx*VX,z=tz*VX;
      /* 골목 맵의 벽: 색은 맵마다 정함(skin). 위에서 볼 때는 길을 가리지 않게 남쪽 가장자리를 낮춤 */
      if(Q.skin){const wl=(a,b)=>a<0||b<0||a>=r.w||b>=r.h||T4(a,b)==1;let near=3;for(let q=1;q<3&&near==3;q++)for(let b=-q;b<=q;b++)for(let a=-q;a<=q;a++)if(!wl(tx+a,tz+b))near=q;let d=1;while(d<4&&tz-d>=0&&wl(tx,tz-d))d++;const h=fp?Q.fh||15:Q.low?4:tz<1?5:2+d*2;box(x,z,VX,VX,0,Math.min(HT-1,h+1),(i,y,j)=>Q.skin(x+i,y,z+j,h,near,tx,tz,fp,i==0&&!wl(tx-1,tz)||i==4&&!wl(tx+1,tz)||j==0&&!wl(tx,tz-1)||j==4&&!wl(tx,tz+1)));continue}
      if(k==2||(k==1&&Q.edge=='sea'&&tz>2)){box(x,z,VX,VX,-1,0,(i,y,j)=>{const a=x+i,b=z+j,f=(i==0&&[0,4].includes(T4(tx-1,tz)))||(i==4&&[0,4].includes(T4(tx+1,tz)))||(j==0&&[0,4].includes(T4(tx,tz-1)))||(j==4&&[0,4].includes(T4(tx,tz+1)));return f&&rnd(a,b)>.35?'#eaf6fb':Math.sin(a*.5+Math.sin(b*.35)*2)+Math.sin(b*.7)>1.25?Q.water[1]:Q.water[0]});continue}
      if(Q.edge=='void'){/* 난간 */for(const[dx,dz,f]of[[-1,0,i=>[4,i]],[1,0,i=>[0,i]],[0,-1,i=>[i,4]],[0,1,i=>[i,0]]])void 0;
        for(let j=0;j<VX;j++)for(let i=0;i<VX;i++){const n=(i==4&&T4(tx+1,tz)!=k&&tx+1<r.w)||(i==0&&T4(tx-1,tz)!=k&&tx>0)||(j==4&&T4(tx,tz+1)!=k&&tz+1<r.h)||(j==0&&T4(tx,tz-1)!=k&&tz>0);if(n){box(x+i,z+j,1,1,-1,3,(a,y)=>y==2?Q.wallTop:y==1&&(x+i+z+j)%4?'#6ff0ff':Q.eg[1])}}continue}
      /* 언덕, 건물, 울타리: 북쪽 길을 가리지 않게 남쪽 가장자리는 낮게 */
      let d=1;while(d<4&&[1,3].includes(T4(tx,tz-d)))d++;const cap=fp||tz<1?14:4+d*3,e=k==3?0:1;
      if(Q.edge=='block'&&k==1){const bw=rnd(tx>>2,(tz>>2)+7),h=Math.min(cap+2,8+(bw*11|0));box(x,z,VX,VX,0,h,(i,y,j)=>y==h-1?tint(Q.eg[bw*3|0],1.35):(i%5==2||i%5==3||j%5==2)&&y%3==1&&rnd(x+i+y*3,z+j)>.45?['#ffd98a','#7df0ff','#ff9ad0'][bw*7%3|0]:Q.eg[bw*3|0]);continue}
      if(Q.edge=='hedge'){box(x,z,VX,VX,0,HT,(i,y,j)=>{const h=Math.min(cap,4+Math.round(rnd((x+i)>>1,(z+j)>>1)*3)+(e?2:0));return y<h?(y==h-1&&rnd(x+i,z+j*3)>.86?Q.eg[2]:two(Q.eg,x+i+y,z+j)):0});continue}
      box(x,z,VX,VX,0,HT,(i,y,j)=>{const a=x+i,b=z+j,h=Math.min(cap,Math.round(4+(NZ(a*.22,b*.22)+1.6)*(e?2.6:.7)+(e?1.5:0)));return y<h?(y==h-1?(Q.roofTop?'#eef3fc':e?(rnd(a>>1,b>>1)>.6?Q.g[1]:Q.g[2]):tint(Q.eg[2],1.18)):Q.eg[rnd((a>>1)+y*7,(b>>1)+(y>>1))*3|0]):0})}
    /* 물건 */
    for(const p of props){if(regOf(p.x,p.y)!=r)continue;let up=0;if(p.t=='etree'){for(let y=HT-2;y>=0;y--)if(A[id((p.x-r.x)*VX+2,y,(p.y-r.y)*VX+2)]){up=y-1;break}if(up>9)continue}const pt=p.t=='etree'?'tree':p.t,set2=(a,b,c,q)=>set(a,b+up,c,q),box2=(a,b,w,d,y0,y1,q)=>box(a,b,w,d,y0+up,y1+up,typeof q=='function'?(i,y,j)=>q(i,y-up,j):q),ball2=(a,b,c,R0,q)=>ball(a,b+up,c,R0,typeof q=='function'?(a,b,c)=>q(a,b-up,c):q);const x=(p.x-r.x)*VX,z=(p.y-r.y)*VX,w=p.w*VX,d=p.h*VX,L=Q.leaf,LT=Q.leafTop,edge=(i,j)=>i==0||j==0||i==w-1||j==d-1;
      if(p.t=='wall')box(x,z,w,d,1,6,(i,y,j)=>y==5?(edge(i,j)&&rnd(i+x,j+z)>.6?Q.wall[2]:Q.wallTop):Q.wall[rnd(((i+x)>>1)+y*31,((j+z)>>1)+y)*3|0]);
      if(pt=='tree'&&!(up&&['lamp','palm','cactus'].includes(Q.tree))){const G2=(a,b,c)=>two(L,a*3+b,c);
        if(Q.tree=='pine'){box2(x+2,z+2,1,1,1,5,'#5a3b27');ball2(x+2,6,z+2,3.1,G2);ball2(x+2,9,z+2,2.3,(a,b,c)=>b>9?LT:G2(a,b,c));ball2(x+2,11,z+2,1.3,LT)}
        if(Q.tree=='round'){box2(x+2,z+2,1,1,1,6,'#5e4030');ball2(x+2,8,z+2,3.7,(a,b,c)=>b>9&&rnd(a,c+b)>.45?LT:G2(a,b,c))}
        if(Q.tree=='palm'){for(let y=1;y<11;y++)set2(x+2+(y>6?1:0),y,z+2,y%2?'#a8794a':'#936840');for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]])for(let q=0;q<5;q++)set2(x+3+a*q,11-(q>2?q-2:0),z+2+b*q,q%2?L[0]:L[1]);set2(x+3,12,z+2,LT);set2(x+2,10,z+3,'#8a5a2b')}
        if(Q.tree=='cactus'){box2(x+1,z+1,2,2,1,10,(i,y,j)=>(i+j+y)%3?L[0]:L[1]);box2(x-1,z+1,2,2,5,6,L[0]);box2(x-1,z+1,1,2,5,8,L[1]);box2(x+3,z+1,2,2,3,4,L[0]);box2(x+4,z+1,1,2,3,7,L[1]);box2(x+1,z+1,2,2,10,11,LT)}
        if(Q.tree=='lamp'){box2(x+1,z+1,3,3,1,2,'#2a2c3e');box2(x+2,z+2,1,1,2,10,'#3a3d55');box2(x+1,z+1,3,3,10,13,(i,y,j)=>y==11?LT:L[(p.x+p.y)%2]);box2(x+2,z+2,1,1,13,14,'#2a2c3e')}
        if(Q.tree=='crystal'){ball2(x+2,1,z+2,2.6,Q.patch[1]);[[2,2,11],[1,3,7],[4,2,6],[2,0,5]].forEach(([a,b,h],n)=>{for(let y=1;y<h;y++)set2(x+a,y,z+b,y==h-1?LT:L[n%2]);if(!n)for(let y=1;y<7;y++){set2(x+3,y,z+2,L[0]);set2(x+2,y,z+3,L[1])}})}}
      if(p.t=='ob')OB[p.k](x,z,box,ball,rnd(p.x,p.y));
      if(p.t=='cell'){const h=fp?9:4,[c0,c1,c2]=Q.cell;box(x,z,w,d,1,h,(i,y,j)=>y==h-1?(edge(i,j)?c1:c2):y==5&&(i+j)%4==0?c1:(i+j+y)%7==0?tint(c0,.82):c0)}
      if(p.t=='pillar'){const h=6+(rnd(p.x,p.y)*7|0);box(x,z,5,5,1,2,Q.wall[1]);box(x+1,z+1,3,3,2,h,(i,y,j)=>(i%2&&j%2)?0:y%3?Q.wallTop:Q.wall[2]);if(h>8)box(x,z,5,5,h,h+1,Q.wallTop);else box(x+3,z+3,2,2,1,3,Q.wall[2])}
      if(p.t=='notch'){const bm=Q.inn.beam,south=!fp&&p.y-r.y>r.h/2,h=south?3:9;box(x,z,w,d,0,h,(i,y,j)=>y>=h-1?tint(bm,.75):y<2||(!south&&(i%10==0||j%10==0))?bm:y==4?tint(Q.inn.wall,.82):Q.inn.wall)}
      if(p.t=='jar')for(let j=0;j<p.h;j++)for(let i=0;i<p.w;i++){ball(x+i*VX+2,3,z+j*VX+2,2.3,(a,b)=>b>3?Q.pot[0]:Q.pot[1]);box(x+i*VX+1,z+j*VX+1,3,3,5,6,Q.pot[2]);if(!r.in&&Q.pot[3])box(x+i*VX+1,z+j*VX+1,3,3,6,7,Q.pot[3])}
      if(p.t=='chest')box(x,z,w,d,1,7,(i,y,j)=>y==6?'#8a4a30':i%5==0?'#4a2417':y==3&&i%5==2?'#e6bd62':'#73382a');
      if(p.t=='table'){box(x+1,z+1,w-2,d-2,1,3,(i,y,j)=>(i<1||i>w-4)&&(j<1||j>d-4)?'#54301a':0);box(x,z,w,d,3,4,(i,y,j)=>edge(i,j)?'#8d4f2b':'#ab693d');box(x+2,z+2,2,2,4,5,'#f6f2e6');if(w>6)box(x+w-4,z+d-4,2,2,4,6,'#8fc0ad')}
      if(p.t=='desk'){box(x,z,w,d,1,4,(i,y,j)=>y==3?'#96613a':(i==0||i==w-1)?'#5d3820':0);box(x+1,z+1,2,2,4,5,'#fbf7ea');if(w>6)box(x+5,z+1,3,2,4,5,(i)=>i==1?'#c9473f':'#fbf7ea')}
      if(p.t=='quilt')box(x,z,w,d,1,3,(i,y,j)=>y==1?'#a93a4a':j<2?'#fdf8ec':i==0||i==w-1||j==d-1?'#cf4f5f':(i+j)%6==0?'#5b8bc4':'#3f74b0');
      if(p.t=='screen')box(x,z+1,w,2,1,9,(i,y,j)=>i%5==0||y==8||y==1?'#5a3622':y<5&&Math.abs(i%5-2.5)+y<5.2?'#6f93a0':'#f0e5c6');
      if(p.t=='mill'){for(const[R0,a,b,c]of[[7,1,4,'#6c6876'],[5.4,4,6,'#99949f']])box(x,z,w,d,a,b,(i,y,j)=>{const q=Math.hypot(i-7,j-7);return q<R0?(q<1.2?'#403c48':y==b-1&&(i==7||j==7)?'#7d7885':c):0});box(x+11,z+7,2,1,6,8,'#7a4d2c')}
      if(p.t=='sack')for(let j=0;j<p.h;j++)for(let i=0;i<p.w;i++)box(x+i*VX,z+j*VX,5,5,1,5,(a,y,b)=>(a%4==0&&b%4==0)?0:y==4?(a>0&&a<4&&b>0&&b<4?'#fffdf4':'#a98f5f'):'#cbb387');
      if(p.t=='drum'){const cyl=(cx,cz,R0,a,b,c,t)=>box(x,z,w,d,a,b,(i,y,j)=>Math.hypot(i-cx,j-cz)<R0?(y==b-1?t:c):0);cyl(7,6,3.4,1,6,'#c8302c','#f4ead8');cyl(3,4,1.9,3,6,'#c8302c','#f4ead8');cyl(11,4,1.9,3,6,'#c8302c','#f4ead8');cyl(2,8,2.2,1,5,'#d8d8de','#f4ead8');cyl(12,8,2.3,1,5,'#c8302c','#f4ead8');for(const[a,b]of[[1,1],[13,1]]){box(x+a,z+b,1,1,1,8,'#7c7c88');cyl(a,b+.3,2,8,9,'#e8c33a','#f2d25a')}}
      if(p.t=='amp')box(x,z,w,d,1,7,(i,y,j)=>y==6?'#26262e':j==d-1?(y==5?(i%2?'#e8c33a':'#4a4a55'):i%5==0||i%5==4?'#26262e':'#6a6a76'):'#33333c');
      if(p.t=='piano')box(x,z,w,d,1,6,(i,y,j)=>{if(j>d-4)return y==3?(j==d-1||j==d-2?(i%2?'#f6f4ee':j==d-2?'#15151a':'#f6f4ee'):'#1d1d26'):y<3&&(i<2||i>w-3)?'#1d1d26':0;return y==5&&i>1&&i<w-2&&j>0&&j<d-5?'#34343f':'#1d1d26'});
      if(p.t=='couch')box(x,z,w,d,1,6,(i,y,j)=>{const back=w>d?j<2:i<2,arm=w>d?(i<1||i>w-2):(j<1||j>d-2);return back?'#4a6bb8':y<3?(y==2?'#7f9ce0':'#5d7fd0'):y<4&&arm?'#4a6bb8':0});
      if(p.t=='shelf')box(x,z,w,d,1,10,(i,y,j)=>j<2?'#6b4423':j>3||j<2?0:i==0||i==w-1||y%3==0?'#8a5a2b':['#c8302c','#e8c33a','#2f9a57','#5d7fd0','#d0406a'][rnd(i+x,y)*5|0]);
      if(p.t=='crate')for(let j=0;j<p.h;j++)for(let i=0;i<p.w;i++)box(x+i*VX,z+j*VX,5,5,1,6+((i+j)%2?0:2),(a,y,b)=>a%4==0||b%4==0||y%4==1?'#9a7040':'#c49a5c');
      if(p.t=='plant'){box(x+1,z+1,3,3,1,4,'#c9724a');ball(x+2,6,z+2,2.5,(a,b,c)=>rnd(a+b,c)>.5?'#3f9a57':'#57b36c')}
      if(p.t=='rack')box(x,z,w,d,1,10,(i,y,j)=>j==d-1||(w<d&&(i==w-1||i==0))?(y%2?'#3a4060':rnd(i+j,y)>.6?'#7df0ff':rnd(i,y+j)>.6?'#ff8a5c':'#5c6488'):y==9?'#7a83ab':'#4a5178')}
    /* 집 */
    if(!r.in)for(const h of houses){const x=h.x*VX,z=h.y*VX,w=h.w*VX,d=h.h*VX,[bd,bm,wn]=Q.body,rk=Q.roofKind;box(x+1,z+1,w-2,d-2,1,6,(i,y,j)=>y<2?Q.wall[0]:i%6==0&&(j==0||j==d-3)||j%6==0&&(i==0||i==w-3)?bm:(j==d-3&&i%6>1&&i%6<5&&y>2&&y<5)?wn:bd);
      for(let j=0;j<d;j++)for(let i=0;i<w;i++){const ed=Math.min(i,j,w-1-i,d-1-j);
        if(rk=='gable'){const t=6+Math.round(Math.min(j,d-1-j)*.42),q=Q.roofTop?Math.sin((i+x)*.21+j*.09)+Math.sin((i-x)*.09+z)*.8+rnd(i>>1,j>>1)*.5:-9,sn=j<d*.5?q+(1-j/d*2)*.5>.75:q>1.45;for(let y=6;y<=t;y++)set(x+i,y,z+j,y==t&&sn&&j>1&&j<d-2?Q.roofTop[(i+1)%2]:i%3==0?tint(h.c,.72):tint(h.c,1.12));if(j==d>>1)set(x+i,t+1,z+j,Q.roofTop?'#f7faff':tint(h.c,1.3))}
        if(rk=='flat'){set(x+i,6,z+j,ed==0?tint(h.c,1.35):(i+j)%7==0?tint(h.c,.9):h.c);if(ed==0)set(x+i,7,z+j,tint(h.c,1.5));if(ed>2&&i>3&&i<9&&j>3&&j<8)for(let y=7;y<9;y++)set(x+i,y,z+j,y==8&&i%2?'#8a90a8':'#aeb4c8');if((MAPK==1||Q.sign)&&j==d-1&&i>4&&i<w-5)for(let y=7;y<10;y++)set(x+i,y,z+j,y==8?'#fff6cf':['#ff5fa2','#5fe0ff','#ffd45e'][(h.x+h.y)%3])}
        if(rk=='tent'){const t=6+Math.min(8,Math.round(ed*.62)),st=((Math.atan2(j-d/2,i-w/2)+Math.PI)*12/6.2832|0)%2;for(let y=6;y<=t;y++)set(x+i,y,z+j,st?h.c:'#f6efe2');if(ed>=Math.min(w,d)/2-1&&Math.abs(i-w/2)<1){set(x+i,t+1,z+j,'#ffe27a');set(x+i,t+2,z+j,'#d9516a')}}
        if(rk=='dome'){const u=1-((i-w/2+.5)/(w/2))**2,v=1-((j-d/2+.5)/(d/2))**2,t=6+Math.round(Math.sqrt(Math.max(0,u*v))*5.4);for(let y=6;y<=t;y++)set(x+i,y,z+j,(i%8==0||j%8==0)?tint(h.c,.8):y>9&&(i%8>2&&i%8<6)&&(j%8>2&&j%8<6)?Q.dw||'#7df0ff':h.c)}
        if(rk=='step'){const t=6+Math.min(4,ed>>1)*2;for(let y=6;y<t;y++)set(x+i,y,z+j,y==t-1?(ed%2?h.c:tint(h.c,1.15)):tint(h.c,.72));if(ed>=(Math.min(w,d)>>1)-1)set(x+i,t,z+j,'#ffe27a*')}}}
    /* 문: 테두리는 짝마다 같은 색 */
    for(const q of doors){if(regOf(q.x,q.y)!=r)continue;const x=(q.x-r.x)*VX,z=(q.y-r.y)*VX,tp=!fp&&r.in&&q.d=='d'?2:6;
      for(let i=0;i<VX;i++)for(let y=1;y<=tp;y++){const e=i==0||i==4||y==tp,c=e?q.c:q.tun?'#17101f':i==2||y==3?'#7f5030':'#fff2cc',o=r.in?0:1;const D={u:[x+i,z-1-o],d:[x+i,z+VX+o],l:[x-1-o,z+i],r:[x+VX+o,z+i]}[q.d];set(D[0],y,D[1],c);if(o){const E={u:[x+i,z-1],d:[x+i,z+VX],l:[x-1,z+i],r:[x+VX,z+i]}[q.d];if(e)set(E[0],y,E[1],c)}}
      for(let j=0;j<VX;j++)for(let i=0;i<VX;i++){const e=i%4==0||j%4==0;set(x+i,0,z+j,e?q.c:(i==2&&j==2)?q.c:tint(q.c,.62))}}
    const m=new T.Mesh(mesh(nx,HT,nz,get,null,1/VX,true),mat);m.position.set(r.x,-2/VX,r.y);m.castShadow=m.receiveShadow=true;sc.add(m);
    if(fp){m.scale.y=VY;m.position.y*=VY;if(r.in){const c=new T.Mesh(new T.BoxGeometry(r.w,.1,r.h),new T.MeshLambertMaterial({color:tint(Q.inn.wall,.8),emissive:tint(Q.inn.wall,.22)}));c.position.set(r.w/2,1.7+2/VX,r.h/2);m.add(c);const bmM=new T.MeshLambertMaterial({color:Q.inn.beam});for(let x=2;x<r.w-1;x+=3){const b=new T.Mesh(new T.BoxGeometry(.24,.12,r.h-2),bmM);b.position.set(x+.5,1.59+2/VX,r.h/2);m.add(b)}}
      /* 굴이나 건물 속 맵은 바깥에도 천장 */
      if(!r.in&&Q.roofed){const y=((Q.fh||15)+1)/VX,c=new T.Mesh(new T.BoxGeometry(r.w,.1,r.h),new T.MeshLambertMaterial({color:Q.roofed,emissive:tint(Q.roofed,.35)}));c.position.set(r.w/2,y+.05,r.h/2);m.add(c);
        if(Q.panels){const q=new T.InstancedMesh(new T.BoxGeometry(1.4,.04,.6),new T.MeshBasicMaterial({color:0xffffff}),Math.floor(r.w/3)*Math.floor(r.h/3)),M4=new T.Matrix4();let n=0;for(let b=0;b<Math.floor(r.h/3);b++)for(let a=0;a<Math.floor(r.w/3);a++)q.setMatrixAt(n++,M4.makeTranslation(a*3+2,y-.01,b*3+2));q.frustumCulled=false;m.add(q)}}}
    return regs[k]=m}
  /* 1인칭에서만 보이는 하늘과 먼 바닥 */
  let sky=null;function mkSky(){if(sky){sc.remove(sky);sky.traverse(o=>o.geometry?.dispose())}const L=MT.light,bg=new T.Color(L.bg),dark=bg.r+bg.g+bg.b<.5,hz=new T.Color(L.sky).lerp(bg,dark?.62:.25),up=dark?bg:new T.Color(L.bg).lerp(new T.Color(0x3f86d8),MT.edge=='sea'||MT.edge=='hedge'?.45:.12);sky=new T.Group();
    const s=new T.SphereGeometry(80,24,16),q=s.attributes.position,C=[];for(let i=0;i<q.count;i++){const h=Math.max(0,q.getY(i)/80),c=hz.clone().lerp(up,Math.min(1,h*1.9));C.push(c.r,c.g,c.b)}s.setAttribute('color',new T.Float32BufferAttribute(C,3));sky.add(new T.Mesh(s,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,depthWrite:false,fog:false})));
    if(dark){const P=[];for(let i=0;i<260;i++){const a=rnd(i,3)*6.283,h=.08+rnd(i,7)*.9,w=Math.sqrt(1-h*h*.98);P.push(Math.cos(a)*w*78,h*78,Math.sin(a)*w*78)}const b=new T.BufferGeometry();b.setAttribute('position',new T.Float32BufferAttribute(P,3));sky.add(new T.Points(b,new T.PointsMaterial({color:0xffffff,size:2.2,sizeAttenuation:false,transparent:true,opacity:.8,depthWrite:false})))}
    if(MT.edge!='void'){const f=new T.Mesh(new T.CircleGeometry(79,32),new T.MeshBasicMaterial({color:new T.Color(MT.edge=='sea'||MT.edge=='void'?MT.water[0]:tint(MT.eg[0],.8)).multiplyScalar(dark?.45:.9)}));f.rotation.x=-Math.PI/2;f.position.y=-.9;sky.add(f)}
    sky.position.set(VW/2,0,VH/2);sc.add(sky)}
  /* 캐릭터 */
  const geo={};function body(c,fr,fy){if(fy&&motion(c)!='run')fr=0;const k=[c.k=c.k||AOJC.key(c),fr,fy].join();if(geo[k])return geo[k];const P=pose(c,fr,fy);
    /* 모양이 차지하는 만큼만 훑음 */let x0=0,x1=10,y0=0,y1=10,h=20;const q=(a,b,c,d,z)=>{x0=Math.min(x0,a);x1=Math.max(x1,b);y0=Math.min(y0,c);y1=Math.max(y1,d);h=Math.max(h,z)};for(const p of P)p[0]=='b'?q(p[1],p[1]+p[4],p[2],p[2]+p[5],p[3]+p[6]):p[0]=='c'?q(p[1]-p[4],p[1]+p[4],p[2]-p[4],p[2]+p[4],p[3]+p[5]):p[0]=='s'?q(p[1]-p[4],p[1]+p[4],p[2]-p[4],p[2]+p[4],p[3]+p[4]):q(p[1]-p[3],p[1]+p[3],p[4],p[5],p[2]+p[3]);
    const ox=Math.floor(x0)-1,oy=Math.floor(y0)-1,w=Math.ceil(x1)+1-ox,d=Math.ceil(y1)+1-oy;h=Math.ceil(h)+1;
    const g=mesh(w,h,d,(x,y,z)=>at(P,x+ox+.5,z+oy+.5,y+.5),(x,y,z,dx,dy,dz)=>at(P,x+ox+.5+dx*.72,z+oy+.5+dz*.72,y+.5+dy*.72),1);g.translate(ox-5,0,oy-5.5);return geo[k]=g}
  const pool=[];function actor(p){if(p.o3)return p.o3;const g=new T.Group(),m=new T.Mesh(body(p.ch,0,false),mat),sh=new T.Mesh(blobG,blobM);m.scale.setScalar(.072);sh.position.y=.012;g.add(m,sh);g.m=m;g.sh=sh;sc.add(g);pool.push(g);g.a=Math.atan2(p.fx,p.fy);return p.o3=g}
  const blobG=new T.CircleGeometry(.4,8);blobG.rotateX(-Math.PI/2);const blobM=new T.MeshBasicMaterial({color:0x0b0918,transparent:true,opacity:.36,depthWrite:false});
  const cube=new T.BoxGeometry(1,1,1),bits=new T.InstancedMesh(cube,new T.MeshLambertMaterial(),320);bits.frustumCulled=false;sc.add(bits);const M4=new T.Matrix4(),qn=new T.Quaternion(),eu=new T.Euler(),ps=new T.Vector3(),sl=new T.Vector3();
  const lamp=new T.PointLight(0xff3552,0,5,1.6),flash=new T.PointLight(0xffb040,0,14,1.4);sc.add(lamp,flash);
  let ck=-1,ww=0,hh=0;const v=new T.Vector3();
  V3={ren,region,proj(x,y,z){v.set(x,y,z).project(cm);if(v.z>1)return[-9999,-9999];return[(v.x+1)/2*cv.width,(1-v.y)/2*cv.height]},clear(){pool.forEach(o=>sc.remove(o));pool.length=0},
  render(dt,r,k,w){const fp=FPV(),mk=k+(fp?100:0);if(ww!=innerWidth||hh!=innerHeight){ww=innerWidth;hh=innerHeight;ren.setPixelRatio(Math.min(1.75,devicePixelRatio||1));ren.setSize(ww,hh,false);cm.aspect=ww/hh;cm.updateProjectionMatrix()}
    region(k,fp);if(ck!=mk){ck=mk;top.forEach((m,i)=>m.visible=!fp&&i==k);eye.forEach((m,i)=>m.visible=fp&&i==k);cm.fov=fp?fovOf():32;cm.near=fp?.05:1;cm.far=fp?170:90;cm.updateProjectionMatrix();if(fp&&!sky)mkSky();if(sky)sky.visible=fp&&!r.in;const cx=r.x+r.w/2,cz=r.y+r.h/2,s=Math.max(r.w,r.h)*.62;sun.target.position.set(cx,0,cz);sun.position.set(cx-14,30,cz+(r.in?10:12));Object.assign(sun.shadow.camera,{left:-s,right:s,top:s,bottom:-s,near:1,far:75});sun.shadow.camera.updateProjectionMatrix();
      const L=MT.light;hemi.color.set(r.in?0xfff6ea:L.sky);hemi.groundColor.set(r.in?0x8d7a72:L.gr);hemi.intensity=r.in?1.75:L.hi;sun.color.set(r.in?0xffeccd:L.sun);sun.intensity=r.in?1.7:L.si;sc.background=new T.Color(r.in?0x130f19:L.bg);ren.shadowMap.needsUpdate=true}
    if(fp&&cm.fov!=fovOf()){cm.fov=fovOf();cm.updateProjectionMatrix()}
    if(fp){/* 눈높이에서 보기: 달릴 때 살짝 출렁이고, 변신 직전엔 떨림 */
      const run=Math.hypot(w.vx,w.vy)>.5,bob=still||!run?0:Math.sin(w.walk*5.2)*.035,hy=(w.tag&&G.head<=0?1.62:1.25)+bob,sh=frozen(w)&&!still?Math.sin(now()*70)*.018*(1-G.head/SHK):0;cam.x=null;
      cm.position.set(w.x+sh,hy,w.y);const cp=Math.cos(look.pit);cm.lookAt(w.x+sh+Math.sin(look.yaw)*cp,hy+Math.sin(look.pit),w.y+Math.cos(look.yaw)*cp);if(G.shake>0){const q=G.shake*G.shake*(still?.03:.12);cm.position.x+=Math.sin(now()*71)*q;cm.position.y+=Math.sin(now()*93)*q;G.shake=Math.max(0,G.shake-dt*1.9)}}
    else{const half=Math.tan(cm.fov*Math.PI/360),dist=Math.max(12.3/(half*cm.aspect),7.3/half),pit=1.02,vw=half*dist*cm.aspect*2,vh=half*dist*2/Math.sin(pit);
    const cl=(q,a,n,f)=>n<=f+1?a+n/2:Math.max(a+f/2-.5,Math.min(a+n-f/2+.5,q)),tx=cl(w.x,r.x,r.w,vw),ty=cl(w.y,r.y,r.h,vh);if(cam.x==null){cam.x=tx;cam.y=ty}else{const q=1-Math.exp(-dt*9);cam.x+=(tx-cam.x)*q;cam.y+=(ty-cam.y)*q}
    cm.position.set(cam.x,Math.sin(pit)*dist,cam.y+Math.cos(pit)*dist);cm.lookAt(cam.x,0,cam.y);if(G.shake>0){const q=G.shake*G.shake*(still?.15:.55);cm.position.x+=Math.sin(now()*71)*q;cm.position.y+=Math.sin(now()*93)*q;G.shake=Math.max(0,G.shake-dt*1.9)}}cm.updateMatrixWorld();
    lamp.intensity=0;for(const p of G.ps){const o=actor(p),on=p.alive&&regOf(p.x,p.y)==r;o.visible=on&&!(fp&&(p==w||!(p.tag&&G.head<=0)&&Math.hypot(p.x-w.x,p.y-w.y)<.72));o.sh.visible=o.visible;if(!on){const f=p.fly;if(f&&f.t<FLY){f.t+=dt;if(regOf(f.x,f.y)==r){const[x,h,z,s]=flyAt(f);o.visible=true;o.m.geometry=body(p.ch,1+(f.t*14|0)%2,false);o.position.set(x,0,z);o.m.position.y=h+.35;o.m.rotation.set(s,o.a+s*.6,s*.35);o.m.scale.setScalar(.072*Math.min(1,(FLY-f.t)*5));if(f.t<1.15&&(f.pt=(f.pt||0)-dt)<=0){f.pt=.035;G.papers.push({x,y:z,h,t:0,a:Math.random()*6,smoke:1})}}}continue}const run=Math.hypot(p.vx,p.vy)>.5,fy=p.tag&&G.head<=0,mv=fy?motion(p.ch):'',sz=fy?AOJC.size(p.ch):null,fr=run&&(!fy||mv=='run')?[1,0,2,0][(p.walk*2.6|0)%4]:0,el=now()-G.morph,k2=fy&&el<.6?1+Math.sin(el*5.2)*.45:1;
      o.m.geometry=body(p.ch,fr,fy);let da=Math.atan2(p.fx,p.fy)-o.a;da=Math.atan2(Math.sin(da),Math.cos(da));o.a+=da*(1-Math.exp(-dt*16));o.m.rotation.set(fy&&run&&mv!='ride'?(mv=='run'?.1:.22):0,o.a+(fy&&el<.6?el*21:0),mv=='fly'?Math.sin(now()*4)*.05:mv=='ride'&&run?Math.sin(now()*34)*.025:0);o.m.scale.setScalar((fy?.082*sz.k:.072)*k2);o.m.position.x=fy?-Math.sin(o.a)*sz.back:0;o.m.position.z=fy?-Math.cos(o.a)*sz.back:0;o.sh.position.x=o.m.position.x;o.sh.position.z=o.m.position.z;o.sh.scale.setScalar(fy?Math.max(1,Math.min(sz.w,sz.l)*.95):1);o.m.position.y=mv=='ride'?(run?Math.abs(Math.sin(now()*26))*.05:0):mv=='fly'?.28+Math.sin(now()*5)*.08:run&&!fr?.05:0;o.position.set(p.x+(frozen(p)&&G.on?Math.sin(now()*70)*(.03+.09*(1-G.head/SHK)):0),0,p.y);if(fy){lamp.position.set(p.x,1.3,p.y+.3);lamp.intensity=fp&&p==w?1.2:r.in?3:6}else if(frozen(p)&&G.on){const q=1-G.head/SHK;lamp.position.set(p.x,1.3,p.y+.3);lamp.intensity=q*(8+4*Math.sin(now()*30));o.m.rotation.z=Math.sin(now()*55)*.12*q}}
    /* 흩날리는 종이와 잡힐 때 튀는 조각 */
    let n=0;const add=(x,y,z,a,b,c,rx,ry,h)=>{if(n>=320)return;eu.set(rx,ry,rx*.6);M4.compose(ps.set(x,y,z),qn.setFromEuler(eu),sl.set(a,b,c));bits.setMatrixAt(n,M4);bits.setColorAt(n,col.set(h));n++};
    trail(dt);
    for(const p of G.papers){if(regOf(p.x,p.y)!=r)continue;if(p.smoke){const z=.34*(1-p.t/1.1);add(p.x,p.h+.4+p.t*.5,p.y,z,z,z,p.a,p.a+p.t*3,p.t<.2?'#ffb347':'#8b8794');continue}
      const q=AOJC.bitAt(p),cs=Math.cos(q.ry),sn=Math.sin(q.ry);for(const[a,b,c,w,h,d,k]of p.sh)add(q.x+(a*cs+c*sn)*q.s,q.h+b*q.s,q.y+(c*cs-a*sn)*q.s,w*q.s,h*q.s,d*q.s,q.rx,q.ry,k)}
    flash.intensity=0;for(const f of G.fx){f.t+=dt;if(f.t>1.3||regOf(f.x,f.y)!=r)continue;const t=f.t;if(t<.35){flash.position.set(f.x,1.6,f.y);flash.intensity=90*(1-t/.35)}
      if(t<.45)for(let i=0;i<26;i++){const a=i*2.4,b=((i*7)%13)/13,e=(1-Math.exp(-t*9))*(.7+b*2.3),s=.95*(1-t/.45)*(.6+b*.6);add(f.x+Math.cos(a)*e,.7+(b-.3)*e*1.3,f.y+Math.sin(a)*e,s,s,s,a,t*5+i,t<.09?'#fffbe0':['#ffe066','#ff9a2e','#ff5a26'][i%3])}
      if(t<.5)for(let i=0;i<30;i++){const a=i*.2094,e=t*10,s=.26*(1-t/.5);add(f.x+Math.cos(a)*e,.1,f.y+Math.sin(a)*e,s,s*.6,s,0,a,'#fff1c4')}
      for(let i=0;i<18;i++){const a=i*1.13+i%3,sp=2.4+i%5*.9,k=Math.min(t,1.1),s=.2*(1-t/1.3);add(f.x+Math.cos(a)*k*sp,Math.max(.08,.9+k*(6.5-i%4)-k*k*9.5),f.y+Math.sin(a)*k*sp,s,s,s,t*9+i,a,i%4==0?'#fffaf0':i%3?f.c:'#ffd9b8')}
      if(t>.12)for(let i=0;i<12;i++){const a=i*2.1,e=.3+t*(.5+i%3*.35),s=.5*(1-t/1.3);add(f.x+Math.cos(a)*e,.5+t*(1.5+i%4*.4),f.y+Math.sin(a)*e,s,s,s,a,t+i,i%2?'#6f6a78':'#4c4856')}}
    bits.count=n;bits.instanceMatrix.needsUpdate=true;if(bits.instanceColor)bits.instanceColor.needsUpdate=true;
    ren.render(sc,cm)}};
  /* 문을 처음 열 때 멈칫하지 않게 미리 만들어 둠 */
  let gen=0;V3.reset=()=>{for(const l of[top,eye]){l.forEach(m=>{sc.remove(m);m.traverse(o=>o.geometry?.dispose())});l.length=0}if(sky){sc.remove(sky);sky=null}ck=-1;const q=++gen;/* 1인칭 판이면 1인칭용을 먼저, 관전용은 뒤에 */for(let j=0;j<REG.length*2;j++)setTimeout(()=>{if(q!=gen)return;const n=REG.length,i=j%n,fp=!!G.fp&&j<n;if(!G.fp&&j>=n)return;region(i,fp).visible=ck==i+(fp?100:0)},40+j*50)};V3.reset();V3.warm=()=>{for(const p of G.ps){for(const f of[0,1,2])body(p.ch,f,false);if(p.tag)for(const f of[0,1,2])body(p.ch,f,true)}};}
function talkDot(id,x,y){if(!NET.talking(id))return;const z=8*DPR;y-=20*DPR;g.fillStyle='#3ee08a';for(let i=-1;i<2;i++){const h=z*(.5+Math.abs(Math.sin(now()*9+i*1.3))*.9);g.fillRect(x+i*z*.55-z*.17,y-h/2,z*.34,h)}}
function draw3(dt){const w=G.watch||IDLE,r=regOf(w.x,w.y),k=REG.indexOf(r);V3.render(dt,r,k,w);g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);
  const fs=Math.round(15*DPR);g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';const tx=(t,x,y,c,z=fs)=>{g.font=`700 ${z}px "Pretendard Variable",Pretendard,sans-serif`;g.lineWidth=z*.26;g.strokeStyle='rgba(15,12,30,.85)';g.strokeText(t,x,y);g.fillStyle=c;g.fillText(t,x,y)};
  if(!r.in)for(const h of houses){const[x,y]=V3.proj(h.x+h.w/2,FPV()?3.6:1.75,h.y+h.h*(FPV()?.5:.62));if(FPV()&&Math.hypot(h.x+h.w/2-w.x,h.y+h.h/2-w.y)>17)continue;if(x>-200&&x<cv.width+200)tx(h.n,x,y,'#ffe9b8',Math.round(20*DPR))}
  const fp=FPV();for(const p of G.ps)if(p.alive&&regOf(p.x,p.y)==r&&!(fp&&(p==w||!clear(w.x,w.y,p.x,p.y,.05)))){const fy=p.tag&&G.head<=0,[x,y]=V3.proj(p.x,fy?AOJC.size(p.ch).label:p.ch.hat&&p.ch.hat<8||[4,6,7].includes(p.ch.style)?2.45:2.0,p.y);tx(fy?p.n+' (마감요정)':p==G.me?'나':p.n,x,y,fy?'#ff9aa8':p==G.me?'#ffe08a':'#fff');talkDot(p.id,x,y)}
  if(fp)miniMap(w,r);over(dt,w,r)}

/* ---------- 1인칭 ---------- */
/* yaw: 보는 방향(0이면 아래쪽), pit: 위아래 */
const look={yaw:0,pit:0},FPV=()=>!!(G.fp&&V3&&G.on&&G.me&&G.me.alive&&G.watch==G.me);
/* 시야 넓이: 60~110도 */
const fovOf=()=>Math.round(60+SET.fov.v*50);
const locked=()=>document.pointerLockElement==cv;
function lock(){if(!FPV()||locked()||!cv.requestPointerLock)return;try{const q=cv.requestPointerLock();q?.catch?.(()=>{})}catch(e){}}
function unlock(){if(locked())document.exitPointerLock()}
function turn(dx,dy){const s=.00063*12**SET.look.v;/* 1이면 아주 느리게, 100이면 12배 */look.yaw-=dx*s;look.pit=Math.max(-1.2,Math.min(1.2,look.pit-dy*s))}
let jumpN=0;addEventListener('mousemove',e=>{if(!FPV())return;const dx=e.movementX||0,dy=e.movementY||0;/* 가끔 튀는 값은 버림 */if(Math.abs(dx)+Math.abs(dy)>400&&jumpN++<2)return;jumpN=0;if(locked()||(e.buttons&1&&e.target==cv))turn(dx,dy)});
addEventListener('mousedown',e=>{if(e.target==cv&&FPV()){e.preventDefault();lock()}});
/* 작은 지도: 지금 있는 곳의 길과 문, 내 위치만. 다른 사람은 안 나옴 */
let mmC=null,mmK='';function miniMap(w,r){const k=MAPK+'|'+REG.indexOf(r),z=4;if(mmK!=k){mmK=k;mmC=document.createElement('canvas');mmC.width=r.w*z;mmC.height=r.h*z;const q=mmC.getContext('2d');for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++){const i=I(r.x+x,r.y+y),t=r.in?0:TER[i];q.fillStyle=t==2?'#3f6fb0':solid[i]?'#4b5074':'#c9cde6';q.fillRect(x*z,y*z,z,z)}
    if(!r.in)for(const h of houses){q.fillStyle=h.c;q.fillRect((h.x-r.x)*z,(h.y-r.y)*z,h.w*z,h.h*z)}for(const d of doors)if(regOf(d.x,d.y)==r){q.fillStyle=d.c;q.fillRect((d.x-r.x)*z-1,(d.y-r.y)*z-1,z+2,z+2)}}
  const W0=Math.min(190,innerWidth*.24)*DPR,s=Math.min(W0/mmC.width,W0*.8/mmC.height),mw=mmC.width*s,mh=mmC.height*s,ox=cv.width-mw-18*DPR,oy=cv.height-mh-18*DPR;g.save();g.globalAlpha=.82;g.fillStyle='#171a2e';g.beginPath();g.roundRect(ox-6*DPR,oy-6*DPR,mw+12*DPR,mh+12*DPR,8*DPR);g.fill();g.imageSmoothingEnabled=false;g.drawImage(mmC,ox,oy,mw,mh);g.globalAlpha=1;
  g.translate(ox+(w.x-r.x)*z*s,oy+(w.y-r.y)*z*s);g.rotate(-look.yaw);g.fillStyle='#ff7a1a';g.strokeStyle='#171a2e';g.lineWidth=1.5*DPR;g.beginPath();g.moveTo(0,8*DPR);g.lineTo(5.5*DPR,-5*DPR);g.lineTo(0,-2*DPR);g.lineTo(-5.5*DPR,-5*DPR);g.closePath();g.fill();g.stroke();g.restore()}
/* 마감요정이 있는 쪽: side 왼쪽 -1 ~ 오른쪽 1, front 앞 1 ~ 뒤 -1 */
function sideOf(w){if(!FPV()||!G.T||G.T==w)return null;const x=G.T.x-w.x,y=G.T.y-w.y,d=Math.hypot(x,y)||1,s=Math.sin(look.yaw),c=Math.cos(look.yaw);return{side:(-c*x+s*y)/d,front:(s*x+c*y)/d}}
let TO=null,panN=null,panA=null;function aim(o){if(!o||!AC||!AC.createStereoPanner){TO=null;return}if(panA!=AC){panA=AC;panN=AC.createStereoPanner();panN.connect(OUT)}panN.pan.setTargetAtTime(o.side*.92,AC.currentTime,.03);TO=panN}
const IDLE={get x(){return SP[0]},get y(){return SP[1]+2}};
let lastMsg='';
function hud(){if(!FPV())unlock();if(G.on&&!G.over&&G.watch&&!G.watch.alive&&!(now()-G.watch.diedAt<1.9))nextWatch(1);const l=alive().length,me=G.me;$('#time').textContent=fmt(G.t);$('#left').textContent=G.on?`남은 사람 ${l}명`:'';
  let m='';if(G.on){if(G.over)m=G.result.t;else if(G.head>0)m=(!me?'곧 시작해요\n':me.tag?(frozen(me)?'몸이 떨려요! 곧 변신해요\n':'당신이 마감요정이에요. 들키지 마세요\n'):'어서 도망가세요\n')+Math.ceil(G.head);else if(now()-G.morph<1.4)m=(G.T==me?'':G.T.n+' 님이\n')+'마감요정으로 변신!';else if(me&&!me.alive&&now()-G.dead<1.8)m='마감당했어요'}
  if(m!=lastMsg)$('#msg').textContent=lastMsg=m;
  let h='';if(G.on&&!G.over){if(!me||!me.alive)h=`<kbd>← →</kbd>${esc(G.watch.n)} 관전 중`;else{const d=nearDoor(me);if(FPV()&&!locked()&&$('#set').hidden)h='화면을 누르면 마우스로 둘러볼 수 있어요';else if(d)h=me.cd>0?'문이 막 닫혔어요':`<kbd>F</kbd>${d.tun?'비밀 통로':regOf(d.to.x,d.to.y).in?esc(regOf(d.to.x,d.to.y).n)+' 들어가기':'밖으로 나가기'}`}}
  const e=$('#hint');if(e.dataset.h!=h){e.dataset.h=h;e.innerHTML=h;e.hidden=!h}}
/* ---------- 조작 ---------- */
addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select'))return;const fp=FPV();if(!/^Arrow/.test(e.code)&&e.code!='KeyF'&&!(fp&&/^Key[WASD]$/.test(e.code)&&!e.ctrlKey&&!e.metaKey))return;if(!G.on||!$('#ui').hidden)return;e.preventDefault();if(e.repeat)return;
  if(!G.me||!G.me.alive){if(e.code=='ArrowRight')nextWatch(1);if(e.code=='ArrowLeft')nextWatch(-1);return}
  if(e.code=='KeyF')useDoor(G.me);else keys[e.code]=true});
addEventListener('keyup',e=>{keys[e.code]=false});addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
/* ---------- 소리 설정: 막대 0~1과 음소거, 이 브라우저에 기억함 ---------- */
const SET={bg:{v:.6,m:false},fx:{v:.6,m:false},vo:{v:1,m:false},mic:{v:.6,hp:false},look:{v:.5},fov:{v:.5}};
try{if(localStorage.getItem('magam-music')=='0')SET.bg.m=true;const o=JSON.parse(localStorage.getItem('magam-sound')||'{}');for(const k in SET){const q=o[k];if(!q)continue;if(q.v>=0&&q.v<=1)SET[k].v=+q.v;if('m'in SET[k]&&typeof q.m=='boolean')SET[k].m=q.m;if(k=='mic')SET.mic.hp=q.hp===true}}catch(e){}
/* 방 음성채팅 쪽에서 채워 넣음 */
const VOICE={room:()=>false,mic:()=>false,toggle:async()=>{},gain:()=>{},again:async()=>{},label:()=>''};
const ROWS=[['bg','배경음악'],['fx','효과음'],['vo','다른 사람 목소리'],['mic','내 마이크']];
function applySet(save){mute=SET.fx.m;if(OUT)OUT.gain.value=SET.fx.v/.6;VOICE.gain(SET.mic.v);if(save)try{localStorage.setItem('magam-sound',JSON.stringify(SET));localStorage.removeItem('magam-music')}catch(e){}
  for(const[k]of ROWS){const w=$('#s_'+k),on=k=='mic'?VOICE.mic():!SET[k].m,b=w.querySelector('button'),n=Math.round(SET[k].v*100);w.querySelector('input').value=n;w.querySelector('output').textContent=on?n:k=='mic'?'꺼짐':'음소거';w.classList.toggle('off',!on);b.textContent=on?(k=='mic'?'마이크 끄기':'음소거'):k=='mic'?'마이크 켜기':'소리 켜기';b.setAttribute('aria-pressed',!on);if(k=='mic'){const r=VOICE.room();b.disabled=!r;w.querySelector('small').hidden=r}}
  $('#r_fov').value=fovOf();$('#o_fov').textContent=fovOf();$('#r_look').value=Math.round(SET.look.v*100);$('#o_look').textContent=Math.round(SET.look.v*100);
  const live=VOICE.mic();$('#micHp').checked=SET.mic.hp;$('#micBt').hidden=!(live&&/hands-?free|핸즈|bluetooth|블루투스|airpods|buds|\(ag audio/i.test(VOICE.label()));$('#hSet').textContent=live?'설정 (마이크 켜짐)':'설정';$('#hSet').classList.toggle('on',live)}
$('#sRows').innerHTML='<div class="srow"><label for="r_look">마우스 감도 (1인칭)</label><output for="r_look" id="o_look"></output><input type="range" id="r_look" class="wide" min="1" max="100" step="1"></div><div class="srow"><label for="r_fov">시야 넓이 (1인칭)</label><output for="r_fov" id="o_fov"></output><input type="range" id="r_fov" class="wide" min="60" max="110" step="1"></div>'+ROWS.map(([k,n])=>`<div class="srow" id="s_${k}"><label for="r_${k}">${n}</label><output for="r_${k}"></output><input type="range" id="r_${k}" min="0" max="100" step="5"><button type="button"></button>${k=='mic'?'<small>방에 들어가면 켤 수 있어요.</small><label class="hp"><input type="checkbox" id="micHp">마이크를 켜면 게임 소리가 줄거나 사라질 때 켜기 (이어폰을 낄 때만)</label><p class="bt" id="micBt" hidden>무선 이어폰의 마이크를 쓰고 있어요. 통화 모드로 바뀌면서 게임 소리가 안 나올 수 있어요. 방 화면에서 컴퓨터 마이크로 바꿔 보세요.</p>':''}</div>`).join('');
$('#r_fov').oninput=e=>{SET.fov.v=(e.target.value-60)/50;applySet(true)};$('#r_fov').onpointerup=e=>e.target.blur();
$('#r_look').oninput=e=>{SET.look.v=e.target.value/100;applySet(true)};$('#r_look').onpointerup=e=>e.target.blur();
for(const[k]of ROWS){const w=$('#s_'+k),i=w.querySelector('input');
  i.oninput=()=>{SET[k].v=i.value/100;if('m'in SET[k])SET[k].m=false;applySet(true)};
  i.onchange=()=>{if(k=='fx'){audio();if(AC&&!mute)tone(900,500,.09,'triangle',.12)}};i.onpointerup=()=>i.blur();
  w.querySelector('button').onclick=async e=>{const b=e.currentTarget;b.blur();if(k=='mic'){$('#sErr').textContent='';try{await VOICE.toggle()}catch(x){$('#sErr').textContent=x.message}}else SET[k].m=!SET[k].m;applySet(true)}}
$('#micHp').onchange=async e=>{SET.mic.hp=e.target.checked;e.target.blur();applySet(true);$('#sErr').textContent='';try{await VOICE.again()}catch(x){$('#sErr').textContent='마이크를 다시 켜 주세요.'}applySet()};
function openSet(on){if(on)unlock();$('#set').hidden=!on;if(on){$('#sErr').textContent='';applySet();for(const k in keys)keys[k]=false}}
$('#hSet').onclick=e=>{e.currentTarget.blur();openSet($('#set').hidden)};$('#sX').onclick=()=>openSet(false);
addEventListener('keydown',e=>{if(e.key=='Escape'&&!$('#set').hidden){e.stopImmediatePropagation();openSet(false)}},true);
/* ---------- 배경음악: 그 맵의 곡이나 공통 곡 가운데 하나로 시작하고, 끝나면 다음 곡 ---------- */
const BG={a:new Audio(),k:-1,gid:0,v:0};BG.a.preload='auto';BG.a.volume=0;
const song=k=>{BG.k=k%12;BG.a.src='assets/game-bgm/'+String(BG.k+1).padStart(2,'0')+'.m4a';BG.a.play().catch(()=>{})};BG.a.onended=()=>song(BG.k+1);BG.a.onerror=()=>{BG.k=-1};
/* 마이크를 켜고 끄거나 이어폰이 바뀌면 소리 장치가 멎을 수 있어서, 몇 번 살펴보고 멎었으면 다시 살림 */
let wakeN=0;function wake(){const n=++wakeN;let c0=-1,b0=-1;[60,500,1300,2600].forEach(ms=>setTimeout(()=>{if(n!=wakeN)return;
  if(AC){if(AC.state!='running')AC.resume().catch(()=>{});else if(c0>=0&&AC.currentTime==c0){const old=AC;AC=OUT=null;try{old.close()}catch(e){}audio()}c0=AC&&AC.state=='running'?AC.currentTime:-1}
  if(G.on&&!SET.bg.m&&BG.k>=0){const a=BG.a;if(a.paused)a.play().catch(()=>{});else if(b0>=0&&a.currentTime==b0&&a.readyState>2){const t=a.currentTime;a.load();a.currentTime=t;a.play().catch(()=>{})}b0=a.paused?-1:a.currentTime}},ms))}
navigator.mediaDevices?.addEventListener?.('devicechange',wake);
function music(dt){const go=G.on&&!SET.bg.m;if(go&&BG.gid!=G.gid){BG.gid=G.gid;BG.a.volume=BG.v=0;song([MAPK,8,9,10,11][G.gid%5])}else if(go&&BG.a.paused&&BG.k>=0&&!BG.a.ended)BG.a.play().catch(()=>{});
  const t=!go||G.over&&!0?0:SET.bg.v*(1-.72*(G.near||0));BG.v+=(t-BG.v)*(1-Math.exp(-dt*(t<BG.v?5:2)));BG.a.volume=Math.max(0,Math.min(1,BG.v));if(!go&&BG.v<.01&&!BG.a.paused){BG.a.pause();if(!G.on)BG.gid=0}}
applySet();
/* ---------- 시계 ---------- */
let last=0,acc=0,sendT=0;
function advance(cap){const t=performance.now(),dt=Math.min(cap,(t-last)/1000||0);last=t;acc+=dt;while(acc>=1/120){step(1/120);acc-=1/120}
  if(G.on&&!G.over&&G.mode!='solo'&&t-sendT>(G.mode=='host'?50:36)){sendT=t;NET.push()}return dt}
/* 게임 중에는 마우스 화살표를 숨김. 위에서 보기에서는 마우스를 움직이면 단추를 누를 수 있게 잠깐 보임 */
let mvT=-9,curN=0;addEventListener('mousemove',e=>{if(Math.abs(e.movementX)+Math.abs(e.movementY)>1&&++curN>2)mvT=now()});
function cursor(){const on=G.on&&$('#ui').hidden,c=document.body.classList;if(!on||now()-mvT>1.2)curN=on?Math.min(curN,2):0;c.toggle('nocur',on&&$('#set').hidden&&(locked()||now()-mvT>1.2&&!(FPV()&&!locked())));c.toggle('fpv',FPV())}
function loop(){const dt=advance(.1);draw(dt);music(dt);if(G.on)hud();cursor();requestAnimationFrame(loop)}
/* 다른 탭을 보고 있어도 방장의 판정과 연결이 멈추지 않게 따로 도는 시계 */
let TICK=()=>{};try{const w=new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'])));w.onmessage=()=>TICK()}catch(e){setInterval(()=>TICK(),33)}
