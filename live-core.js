/* Live Session 의 조각과 노트 계산 (화면 없이 시험할 수 있는 것만).
   자리는 모두 박(beat). 미디 조각 {id, at, len, notes:[[자리, 길이, 음, 세기]]}, 소리 조각 {id, at, src, off, len} 에서 off 와 len 은 초.
   한 트랙의 조각은 서로 겹치지 않는다. */
'use strict';
const CORE=(()=>{
const E=1e-4,uid=()=>crypto.randomUUID(),r5=x=>Math.round(x*1e5)/1e5;
/* s: 한 박의 초 */
const len=(c,s)=>c.notes?c.len:c.len/s,end=(c,s)=>c.at+len(c,s),sort=L=>L.sort((a,b)=>a.at-b.at);
/* x 에서 조각 하나를 둘로. 자르는 자리에 걸친 음은 거기서 끝남 */
function split(c,x,s){const d=x-c.at;if(c.notes)return[{...c,len:d,notes:c.notes.filter(n=>n[0]<d-E).map(n=>[n[0],Math.min(n[1],d-n[0]),n[2],n[3]])},{...c,id:uid(),at:x,len:c.len-d,notes:c.notes.filter(n=>n[0]>=d-E).map(n=>[Math.max(0,n[0]-d),n[1],n[2],n[3]])}];
  return[{...c,len:d*s},{...c,id:uid(),at:x,off:c.off+d*s,len:c.len-d*s}]}
const cut=(L,x,s)=>L.flatMap(c=>x>c.at+E&&x<end(c,s)-E?split(c,x,s):[c]);
/* [a, b) 를 비움 */
const clear=(L,a,b,s)=>cut(cut(L,a,s),b,s).filter(c=>end(c,s)<=a+E||c.at>=b-E);
/* 조각을 놓음. 있던 자리는 새 조각이 차지함 */
const put=(L,c,s)=>sort([...clear(L.filter(k=>k.id!=c.id),c.at,end(c,s),s),c]);
/* 끝을 당기기. side: 'a' 왼쪽, 'b' 오른쪽. dur: 소리 파일의 길이(초) */
function trim(c,side,x,s,dur){const o=c.at,z=end(c,s);if(side=='b'){x=Math.max(x,o+.05);return c.notes?{...c,len:x-o}:{...c,len:Math.min((x-o)*s,dur-c.off)}}
  x=Math.max(0,Math.min(x,z-.05));if(!c.notes){x=Math.max(x,o-c.off/s);return{...c,at:x,off:Math.max(0,c.off+(x-o)*s),len:c.len-(x-o)*s}}
  /* 앞을 자른 음은 자리를 음수로 남겨서, 다시 당기면 나옴 */
  return{...c,at:x,len:z-x,notes:c.notes.map(n=>[n[0]+o-x,n[1],n[2],n[3]])}}
/* 들리는 음만, 곡의 자리로 */
const heard=c=>c.notes.filter(n=>n[0]>=-E&&n[0]<c.len-E).map(n=>[c.at+Math.max(0,n[0]),Math.min(n[1],c.len-n[0]),n[2],n[3]]);
const notes=L=>L.flatMap(heard).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
/* 트랙의 음을 통째로 바꿈. 조각 안의 음은 그 조각에, 밖의 음은 마디에 맞춘 새 조각에 */
function setNotes(L,N,bar){const out=sort(L.map(c=>({...c,notes:c.notes.filter(n=>!(n[0]>=-E&&n[0]<c.len-E))}))),fresh=new Set();
  for(const n of[...N].sort((a,b)=>a[0]-b[0]||a[2]-b[2])){const s=n[0],e=s+n[1];let c=out.find(c=>s>=c.at-E&&s<c.at+c.len-E);const next=Math.min(1e9,...out.filter(k=>k.at>s+E&&k!==c).map(k=>k.at)),want=Math.min(next,Math.ceil(e/bar-E)*bar);
    if(!c){const prev=out.filter(k=>k.at+k.len<=s+E).pop(),a=Math.max(Math.floor(s/bar+E)*bar,prev?prev.at+prev.len:0),b=Math.min(next,Math.max(want,Math.floor(s/bar+E)*bar+bar));
      if(prev&&fresh.has(prev)&&Math.abs(prev.at+prev.len-a)<E){c=prev;c.len=b-c.at}else{c={id:uid(),at:a,len:b-a,notes:[]};fresh.add(c);out.push(c);sort(out)}}
    else if(e>c.at+c.len+E&&want>c.at+c.len)c.len=want-c.at;
    c.notes.push([s-c.at,n[1],n[2],n[3]])}
  return out}
/* 저장할 모양 */
const flat=L=>L.map(c=>c.notes?{id:c.id,at:r5(c.at),len:r5(c.len),notes:c.notes.map(n=>[r5(n[0]),r5(n[1]),n[2],n[3]])}:{id:c.id,at:r5(c.at),src:c.src,off:r5(c.off),len:r5(c.len)});
/* 빠르기가 달라져 소리 조각이 박으로 길어지면 다음 조각과 겹친 만큼 뒤를 줄임 */
const fitAudio=(L,s)=>sort(L.map(c=>({...c}))).map((c,i,A)=>A[i+1]&&!c.notes&&end(c,s)>A[i+1].at+E?{...c,len:Math.max(.01,(A[i+1].at-c.at)*s)}:c);
/* 여러 트랙을 담은 미디 파일. files: KEYS.smf 가 만든 한 트랙 파일들 */
function smf1(files){const n=files.length,out=[77,84,104,100,0,0,0,6,0,1,n>>8,n&255,files[0][12],files[0][13]],P=[new Uint8Array(out),...files.map(f=>f.subarray(14))],u=new Uint8Array(P.reduce((a,p)=>a+p.length,0));let o=0;for(const p of P){u.set(p,o);o+=p.length}return u}
return{len,end,cut,clear,put,trim,heard,notes,setNotes,flat,fitAudio,smf1,uid}})();
if(typeof module!='undefined')module.exports=CORE;
