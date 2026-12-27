/* 미디 건반: AOJ Recorder의 건반과 같은 소리 (recorder/src/tone.rs, reverb.rs 를 그대로 옮긴 것).
   피아노: Salamander Grand Piano V3, Alexander Holm (CC BY 3.0) · 스트링: VSCO 2 Community Edition (CC0)
   칠 때는 오디오 줄(AudioWorklet) 안에서, 저장한 연주는 일꾼(Worker) 안에서 소리로 만들어요. 음표는 [초, 미디 3바이트] 그대로 저장해서 소리를 나중에 바꿔도 돼요. */
'use strict';
const KEYS=(()=>{
const TONES=['피아노','오르간','패드','스트링'],SR=48000;
/* 일꾼과 오디오 줄에서도 쓰므로 바깥 것을 쓰지 않음 */
function CORE(){
  const N=2048,ST=Float32Array.from({length:N+1},(_,i)=>Math.sin(i/N*2*Math.PI)),fr=x=>x-Math.floor(x),sin=p=>{const x=(p-Math.floor(p))*N,i=Math.min(x|0,N-1);return ST[i]+(ST[i+1]-ST[i])*(x-i)};
  const soft=x=>{const a=Math.abs(x);return a<=.7?x:Math.sign(x)*(.7+.3*Math.tanh((a-.7)/.3))};
  class Reverb{constructor(sr){const k=sr/44100,mk=o=>({c:[1116,1188,1277,1356,1422,1491,1557,1617].map(n=>({b:new Float32Array(Math.floor((n+o)*k)),i:0,s:0})),a:[556,441,341,225].map(n=>({b:new Float32Array(Math.floor((n+o)*k)),i:0}))});this.ch=[mk(0),mk(23)];this.pre=new Float32Array(Math.floor(sr/10));this.pi=0;this.pl=Math.floor(.022*sr);this.room=.86*.28+.7;this.damp=.35*.4;this.o=[0,0]}
    run(x){const n=this.pre.length,d=this.pre[(this.pi+n-this.pl)%n];this.pre[this.pi]=x;this.pi=(this.pi+1)%n;const q=d*.015;
      for(let h=0;h<2;h++){let s=0;for(const c of this.ch[h].c){const o=c.b[c.i];c.s=o*(1-this.damp)+c.s*this.damp;c.b[c.i]=q+c.s*this.room;if(++c.i>=c.b.length)c.i=0;s+=o}for(const a of this.ch[h].a){const b=a.b[a.i],o=b-s;a.b[a.i]=s+b*.5;if(++a.i>=a.b.length)a.i=0;s=o}this.o[h]=s}return this.o}}
  class Line{constructor(sr){let n=1;while(n<Math.floor(sr*.05))n*=2;this.b=new Float32Array(n);this.i=0;this.m=n-1}put(x){this.i=(this.i+1)&this.m;this.b[this.i]=x}get(d){const k=d|0,f=d-k,n=this.b.length,a=this.b[(this.i+n-k)&this.m];return a+(this.b[(this.i+n-k-1)&this.m]-a)*f}}
  /* 칠 때 쓸 소리 조각들. z: 색인(zones), have: 지금 쓸 수 있는 것만 */
  const near=(z,n,l,s,have)=>{let b=-1,m=1e9;for(let i=0;i<z.length;i++)if(z[i].l==l&&z[i].s==s&&(!have||z[i].d)){const d=Math.abs(z[i].n-n);if(d<m){m=d;b=i}}return b};
  function pick(tone,B,n,vel,have){
    if(tone==0){const C=[30,45,60,85,108],k=vel*127,l=[38,53,73,97].filter(x=>k>=x).length,i=Math.min(4,Math.max(1,C.filter(x=>k>=x).length))-1,t=(k-C[i])/(C[i+1]-C[i]),want=Math.exp(Math.log(B.lev[i])+(Math.log(B.lev[i+1])-Math.log(B.lev[i]))*t);
      let z=-1,L=l;for(const d of[0,1,-1,2,-2,3,-3,4,-4]){L=l+d;if(L>=0&&L<5&&(z=near(B.z,n,L,0,have))>=0&&(!have||Math.abs(B.z[z].n-n)<13))break}if(z<0)return[];return[{z,g:B.z[z].g*want/B.lev[L]*.95,att:1,env:1,rel:n>=89?9:.1+Math.max(0,60-n)*.004}]}
    const sec=n<=35?[[0,1]]:n<=42?[[0,.8],[1,.8]]:n<=47?[[1,1.1]]:n<=54?[[1,.9],[2,.6]]:n<=76?[[2,.6],[3,.9]]:n<=88?[[3,1],[2,.4]]:[[3,1]],w=Math.min(1,Math.max(0,(vel-.25)/.6))*1.5708,out=[];
    for(const[s,g]of sec)for(const[l,c]of[[0,Math.cos(w)],[1,Math.sin(w)]]){if(c<.05)continue;const z=near(B.z,n,l,s,have);if(z>=0)out.push({z,g:B.z[z].g*c*g*(.45+.75*vel)*.62,att:1/(.02+.1*(1-vel)),env:0,rel:.22})}return out}
  const BAR=[[.5,8],[1.5,7],[1,8],[2,6],[3,4],[4,4],[5,2],[6,3],[8,5]],DET=[-11,-6,-2,3,7,12,0,0],saw=(p,d)=>{let b=0;if(p<d){const t=p/d;b=t+t-t*t-1}else if(p>1-d){const t=(p-1)/d;b=t*t+t+t+1}return 2*p-1-b};
  class Synth{constructor(sr){Object.assign(this,{sr,v:[],tone:0,banks:{},pedal:false,expr:1,exprTo:1,bend:0,rnd:1,rv:new Reverb(sr),click:0,fast:false,spin:[0,.3],hz:[.8,.7],vib:0,lo:0,hp:[0,0],ln:[new Line(sr),new Line(sr),new Line(sr)],lfo:[0,.33,.66],L:0,R:0})}
    setTone(t){if(t!=this.tone){this.off();this.exprTo=1;this.bend=0;this.v=[];this.tone=t}}
    off(){this.pedal=false;for(const v of this.v)v.held=false}
    rand(){this.rnd=(Math.imul(this.rnd,1664525)+1013904223)>>>0;return(this.rnd>>>8)/16777216}
    event(a,n,x){const k=a&0xf0;if(k==0x90&&x>0)this.start(n,x/127);else if(k==0x80||k==0x90){for(const v of this.v)if(v.note==n)v.held=false}
      else if(k==0xb0){if(n==1)this.fast=x>=64;else if(n==11)this.exprTo=(x/127)**2;else if(n==64)this.pedal=x>=64;else if(n>=120)this.off()}else if(k==0xe0)this.bend=((n|x<<7)-8192)/8192*2}
    add(v){if(this.v.length>=96){let w=0,m=1e9;this.v.forEach((o,i)=>{const s=o.env*Math.max(.01,o.g)+(o.held?10:0)-o.age*.01;if(s<m){m=s;w=i}});this.v.splice(w,1)}this.v.push(v)}
    start(n,vel){const first=!this.v.some(v=>v.held);for(const v of this.v)if(v.note==n){v.held=false;v.rel=Math.min(v.rel,.12);if(this.tone!=0)v.cut=true}
      const hz=440*2**((n-69)/12),base=()=>({held:true,cut:false,note:n,vel,age:0,env:0,att:0,rel:0,pos:0,inc:0,g:0,ph:null,pi:null,pg:null,f:[0,0,0,0]});
      if(this.tone==0||this.tone==3){const B=this.banks[this.tone];if(!B)return;for(const p of pick(this.tone,B,n,vel,true)){const z=B.z[p.z];this.add({...base(),z,g:p.g,att:p.att,env:p.env,rel:p.rel,inc:2**((n-z.n)/12)*48000/this.sr})}}
      else if(this.tone==1){const v={...base(),att:260,rel:.012,g:.075,pi:[],pg:[],ph:[]};BAR.forEach(([m,d])=>{let f=hz*m;while(f>5900)f*=.5;v.pi.push(f/this.sr);v.pg.push(10**(-(8-d)*.15));v.ph.push(this.rand())});v.f[0]=first?1:0;this.click=1;this.add(v)}
      else{const v={...base(),att:1/(.55-.35*vel),rel:.75,g:.05*(.55+.45*vel),pi:[],ph:[]};DET.forEach((d,i)=>{v.pi.push(hz*2**(d/1200)/this.sr*(i==6?.5:1));v.ph.push(this.rand())});this.add(v)}}
    /* 다음 한 점을 L, R 에 */
    next(){const dt=1/this.sr,T=this.tone;this.expr+=(this.exprTo-this.expr)*dt*60;let l=0,r=0,dead=false;const bend=this.bend?2**(this.bend/12):1;this.lfo[0]=fr(this.lfo[0]+.11*dt);const slow=T==2?sin(this.lfo[0]):0;
      for(const v of this.v){v.age+=dt;const down=v.held||this.pedal;if(v.cut)v.env-=v.env*dt/.012;else if(!down)v.env-=v.env*dt/v.rel;else if(v.env<1)v.env=Math.min(1,v.env+dt*v.att);if(v.env<.0003&&(v.cut||!down)){v.dead=dead=true;continue}
        if(T==0||T==3){const z=v.z,d=z.d,i=v.pos|0;if(i*2+7>=d.length){v.dead=dead=true;continue}const t=v.pos-i,g=v.g*v.env,j=i*2,p=i?j-2:j;
          let a=d[p],b=d[j],c=d[j+2],e=d[j+4];l+=(b+.5*t*(c-a+t*(2*a-5*b+4*c-e+t*(3*(b-c)+e-a))))*g;a=d[p+1];b=d[j+1];c=d[j+3];e=d[j+5];r+=(b+.5*t*(c-a+t*(2*a-5*b+4*c-e+t*(3*(b-c)+e-a))))*g;v.pos+=v.inc*bend;if(z.b&&v.pos>=z.b)v.pos-=z.b-z.a}
        else if(T==1){let s=0;for(let k=0;k<9;k++){s+=sin(v.ph[k])*v.pg[k];v.ph[k]=fr(v.ph[k]+v.pi[k]*bend)}if(v.f[0]>.001){s+=sin(v.ph[4])*v.f[0]*.9;v.f[0]-=v.f[0]*dt/.22}l+=s*v.env*v.g}
        else{let a=0,b=0;for(let k=0;k<6;k++){const s=saw(v.ph[k],v.pi[k]);if(k%2){b+=s;a+=s*.35}else{a+=s;b+=s*.35}}const sub=sin(v.ph[6])*.9+sin(v.ph[7])*.8;for(let k=0;k<8;k++)v.ph[k]=fr(v.ph[k]+v.pi[k]*bend);
          const open=1-Math.exp(-v.age*1.1),fc=Math.min(9000,v.pi[7]*this.sr*(1.3+open*(1.6+2.4*v.vel)+slow*.5)+180);let g=Math.min(.9,Math.PI*fc*dt);g*=1+g*g/3;const d=1/(1+g*(g+1.25)),F=v.f,e=v.env*v.env*v.g;
          for(let q=0;q<4;q+=2){const x=q?b:a,hp=(x-F[q+1]-(g+1.25)*F[q])*d,bp=g*hp+F[q],lp=g*bp+F[q+1];F[q]=g*hp+bp;F[q+1]=g*bp+lp;if(q)r+=(lp+sub)*e;else l+=(lp+sub)*e}}}
      if(dead)this.v=this.v.filter(v=>!v.dead);let wet=.34;const ms=this.sr*.001,A=this.ln;
      if(T==0)wet=.16;else if(T==1){this.leslie(l,dt,ms);l=this.L;r=this.R;wet=.14}
      else if(T==2){A[0].put(l);A[1].put(r);this.lfo[1]=fr(this.lfo[1]+.31*dt);this.lfo[2]=fr(this.lfo[2]+.47*dt);const a=sin(this.lfo[1]),b=sin(this.lfo[2]),cl=A[0].get((9+3*a)*ms)+A[1].get((14-3.5*b)*ms),cr=A[1].get((10-3*a)*ms)+A[0].get((15+3.5*b)*ms);l=l*.75+cl*.45;r=r*.75+cr*.45;wet=.45}
      l*=this.expr;r*=this.expr;const o=this.rv.run((l+r)*.5+1e-18);this.L=soft(l+o[0]*wet*3);this.R=soft(r+o[1]*wet*3)}
    leslie(x,dt,ms){const A=this.ln;if(this.click>.001){x+=(this.rand()-.5)*this.click*.05;this.click-=this.click*dt/.0022}this.vib=fr(this.vib+6.9*dt);A[2].put(x);x=x*.72+A[2].get((.55+.26*sin(this.vib))*ms)*.38;x=(Math.tanh(x*2.1+.08)-.0798)*.52;this.lo+=(x-this.lo)*(2*Math.PI*800*dt);
      const to=this.fast?[6.7,5.7]:[.83,.67];for(let k=0;k<2;k++){this.hz[k]+=(to[k]-this.hz[k])*dt/(k?1.8:.45);this.spin[k]=fr(this.spin[k]+this.hz[k]*dt)}A[0].put(x-this.lo);A[1].put(this.lo);
      for(let q=0;q<2;q++){const off=q?.31:0,h=sin(this.spin[0]+off),d=sin(1-this.spin[1]+off),y=A[0].get((1.2+.45*h)*ms)*(.78+.3*h)*1.55+A[1].get((1.2+.18*d)*ms)*(.9+.13*d);this.hp[q]+=(y-this.hp[q])*160*dt;if(q)this.R=y-this.hp[1];else this.L=y-this.hp[0]}}}
  return{Synth,pick}}
const{pick}=CORE(),blob=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}));

/* ---------- 소리 묶음 ---------- */
const slot={0:'piano',3:'strings'},packs={};
/* 묶음의 색인과 몸통. 스트링은 떨림 때문에 잰 음높이를 절반만, 피아노는 맨 위쪽만 바로잡음 */
function pack(t){return packs[t]??=(async()=>{const r=await fetch(`recorder/sounds/${slot[t]}.bin`);if(!r.ok)throw new Error();const b=await r.arrayBuffer(),n=new DataView(b).getUint32(4,true),z=JSON.parse(new TextDecoder().decode(new Uint8Array(b,8,n))).map(v=>({n:v.n+(t==3?v.t/200:v.n>=84?-v.t/200:0),l:v.l,s:v.s||0,g:v.g/32768,r:v.r,a:v.a||0,b:v.b||0,o:8+n+v.off,len:v.len}));
  return{b,z,lev:[0,1,2,3,4].map(l=>z.find(x=>x.l==l)?.r??1)}})().catch(()=>{delete packs[t];throw new Error('건반 소리를 받지 못했어요. 인터넷 연결을 확인해 주세요.')})}
async function zone(P,i){const z=P.z[i],a=await new OfflineAudioContext(2,1,SR).decodeAudioData(P.b.slice(z.o,z.o+z.len)),l=a.getChannelData(0),r=a.numberOfChannels>1?a.getChannelData(1):l,d=new Int16Array(l.length*2);for(let k=0;k<l.length;k++){d[k*2]=Math.max(-32768,Math.min(32767,l[k]*32768));d[k*2+1]=Math.max(-32768,Math.min(32767,r[k]*32768))}return d}
const many=async(L,f)=>{const q=[...L];await Promise.all(Array.from({length:4},async()=>{while(q.length)await f(q.shift())}))},index=P=>({lev:P.lev,z:P.z.map(({o,len,...x})=>x)});

/* ---------- 저장한 연주를 소리로 ---------- */
/* mid: {tone, ev:[[초,a,b,c]…], dur} → [왼쪽, 오른쪽] 48kHz */
async function render(mid){const t=mid.tone,msg={tone:t,ev:mid.ev,dur:mid.dur,sr:SR},move=[];
  if(slot[t]){const P=await pack(t),I=index(P),use=new Set();for(const e of mid.ev)if((e[1]&0xf0)==0x90&&e[3]>0)for(const p of pick(t,P,e[2],e[3]/127))use.add(p.z);await many(use,async i=>{I.z[i].d=await zone(P,i);move.push(I.z[i].d.buffer)});msg.bank=I}
  const w=new Worker(blob(`const{Synth}=(${CORE})();onmessage=e=>{const m=e.data,s=new Synth(m.sr);s.setTone(m.tone);if(m.bank)s.banks[m.tone]=m.bank;const n=Math.max(1,Math.round(m.dur*m.sr)),L=new Float32Array(n),R=new Float32Array(n);let i=0;for(let f=0;f<n;f++){while(i<m.ev.length&&m.ev[i][0]*m.sr<=f){const v=m.ev[i++];s.event(v[1],v[2],v[3])}s.next();const g=Math.min(1,(n-1-f)/960);L[f]=s.L*g;R[f]=s.R*g}postMessage([L,R],[L.buffer,R.buffer])}`));
  try{return await new Promise((res,rej)=>{w.onmessage=e=>res(e.data);w.onerror=()=>rej(new Error('건반 소리를 만들지 못했어요.'));w.postMessage(msg,move)})}finally{w.terminate()}}

/* ---------- 바로 치기 ---------- */
const WK=`const{Synth}=(${CORE})();class K extends AudioWorkletProcessor{constructor(){super();const s=this.s=new Synth(sampleRate);this.go=true;this.port.onmessage=e=>{const m=e.data;if(m.ev)s.event(...m.ev);else if(m.tone!=null)s.setTone(m.tone);else if(m.bank)s.banks[m.t]=m.bank;else if(m.d){const B=s.banks[m.t];if(B)B.z[m.i].d=m.d}else if(m.off)s.off();else if(m.end)this.go=false}}
 process(I,O){const L=O[0][0],R=O[0][1]||L;for(let i=0;i<L.length;i++){this.s.next();L[i]=this.s.L;R[i]=this.s.R}return this.go}}registerProcessor('aoj-keys',K)`;
/* 바로 치는 악기 하나. tone(t): 소리 바꾸기. 피아노와 스트링은 가운데 세기부터 받아서 받는 동안에도 칠 수 있음 */
async function live(cx,out,on){await(cx.keyMod??=cx.audioWorklet.addModule(blob(WK)));const n=new AudioWorkletNode(cx,'aoj-keys',{numberOfInputs:0,outputChannelCount:[2]}),done={};let dead=false;n.connect(out);
  return{ev:(a,b,c)=>n.port.postMessage({ev:[a,b,c]}),off:()=>n.port.postMessage({off:1}),end(){dead=true;n.port.postMessage({end:1});n.disconnect()},
    async tone(t){n.port.postMessage({tone:t});if(!slot[t]||done[t])return on(t,1);done[t]=true;try{on(t,0);const P=await pack(t),rank=t==0?[4,2,0,1,3]:[0,1];let k=0;n.port.postMessage({t,bank:index(P)});await many([...P.z.keys()].sort((a,b)=>rank[P.z[a].l]-rank[P.z[b].l]),async i=>{if(dead)return;const d=await zone(P,i);n.port.postMessage({t,i,d},[d.buffer]);on(t,++k/P.z.length)})}catch(e){done[t]=false;throw e}}}}

/* ---------- 건반 잇기 ---------- */
let acc=null;
async function open(change){if(!navigator.requestMIDIAccess)throw new Error('이 브라우저에서는 미디 건반을 쓸 수 없어요. 크롬에서 열어 주세요.');if(!acc)try{acc=await navigator.requestMIDIAccess()}catch(e){throw new Error('미디 건반이 막혀 있어요. 주소창 왼쪽 단추를 눌러 미디 기기를 허용해 주세요.')}acc.onstatechange=change;return inputs()}
const inputs=()=>acc?[...acc.inputs.values()].filter(i=>i.state!='disconnected'):[];
/* name 이 비어 있으면 모든 건반. f(미디 3바이트, 누른 때) */
function listen(name,f){for(const i of inputs())i.onmidimessage=f&&(!name||i.name==name)?e=>{const d=e.data;if(d&&d[0]>=0x80&&d[0]<0xf0)f([d[0]&0xf0,d[1]||0,d[2]||0],e.timeStamp)}:null}

/* ---------- 음표 다루기 ---------- */
/* 곡의 [a, b) 에서 친 것만, a를 0초로. 구간 바로 앞(0.08초)에 조금 일찍 친 음은 첫 박으로 봄. 안 뗀 음은 b에서 뗌 */
function cut(ev,a,b,early=.08){const out=[],on=new Map(),st=new Map();for(const[t,x,n,v]of ev){const k=x&0xf0;if(k==0x90&&v>0){if(on.has(n)){out.push([Math.min(t,b)-a,0x80,n,0]);on.delete(n)}if(t>=a-early&&t<b){on.set(n,1);out.push([Math.max(0,t-a),0x90,n,v])}}
    else if(k==0x80||k==0x90){if(on.delete(n))out.push([Math.min(b,Math.max(t,a+.02))-a,0x80,n,0])}else if(t<a)st.set(k==0xb0?k+':'+n:k,[0,k,n,v]);else if(t<b)out.push([t-a,k,n,v])}
  for(const n of on.keys())out.push([b-a,0x80,n,0]);out.push([b-a,0xb0,64,0]);return[...st.values(),...out].map(e=>[Math.round(e[0]*1e5)/1e5,...e.slice(1)]).sort((x,y)=>x[0]-y[0]||(x[1]==0x90)-(y[1]==0x90))}
const count=ev=>ev.filter(e=>e[1]==0x90).length;
/* 표준 미디 파일 (.mid). ev 의 0초가 파일 처음 */
function smf(name,ev,bpm,bpb){const P=960,o=[],vl=n=>{const b=[n&127];while(n>>=7)b.unshift(n&127|128);return b},be=(n,k)=>Array.from({length:k},(_,i)=>n>>>8*(k-1-i)&255),nm=[...new TextEncoder().encode(name)];o.push(0,255,81,3,...be(Math.round(6e7/bpm),3),0,255,88,4,bpb,2,24,8,0,255,3,...vl(nm.length),...nm);let last=0;
  for(const[t,a,b,c]of ev){const k=Math.max(last,Math.round(t*bpm/60*P));for(const x of vl(k-last))o.push(x);last=k;o.push(a,b);if(a!=0xd0&&a!=0xc0)o.push(c)}o.push(0,255,47,0);return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,...be(P,2),77,84,114,107,...be(o.length,4),...o])}
return{TONES,open,inputs,listen,live,render,cut,count,smf,CORE}})();
