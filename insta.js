/* 마이룸: 인스타그램 계정 분석 (숫자 그래프 + 비슷한 계정 비교 + 에이전트 조언, 매주 월요일 아침 자동 업데이트) */
(()=>{
const css=`#igSec{display:none;container-type:inline-size}body[data-tab=room] #igSec:not([hidden]){display:block}@media (min-width:900px){body[data-tab=room] #igSec{grid-column:1/-1}}#igSec h2 small{font-weight:400}@container (min-width:820px){#igSec .igg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 28px}}#igSec .igg>div{min-width:0}#igSec .form,#igSec .igpn form{max-width:560px}#igSec .igpl{list-style:none;margin:8px 0;padding:0;max-width:560px}#igSec .igpl li{display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid var(--line);padding:4px 0}#igSec .igpl a{color:inherit}#igSec .igv tr>:nth-child(2){text-align:right}#igSec .igv .igme td{font-weight:700;background:var(--soft)}#igSec h4{margin:22px 0 2px;font-size:14px}#igSec .igauto{border:1px solid var(--line);background:var(--soft);border-radius:8px;padding:10px 12px;font-size:13px;margin:8px 0}
#igSec .igauto b{display:block}#igSec .igauto span{color:var(--sub);font-size:12px}
#igSec .igt{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}@container (min-width:560px){#igSec .igt{grid-template-columns:repeat(4,minmax(0,1fr))}}
#igSec .igt div{border:1px solid var(--line);border-radius:8px;padding:9px 11px;min-width:0}#igSec .igt small{display:block;font-size:12px;color:var(--sub)}#igSec .igt b{font-size:20px;font-weight:600}
#igSec .igc{position:relative}#igSec svg{display:block;width:100%;height:auto;overflow:visible}#igSec svg text{font-size:11px;fill:var(--sub);font-family:inherit}#igSec svg text.v{fill:var(--ink);font-weight:600}
#igSec svg .g{stroke:var(--line);stroke-width:1}#igSec svg .m{fill:var(--pt)}#igSec svg .l{fill:none;stroke:var(--pt);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}#igSec svg .d{fill:var(--pt);stroke:var(--paper);stroke-width:2}
#igSec svg .h{fill:transparent;outline:none}#igSec svg .on .m{opacity:.7}#igSec svg .h:focus-visible{stroke:var(--pt);stroke-width:1.5}
#igSec .igtip{position:absolute;z-index:3;pointer-events:none;max-width:210px;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:6px 9px;font-size:12px;line-height:1.45;box-shadow:0 6px 18px -8px rgba(0,0,0,.5)}#igSec .igtip b,#igSec .igtip span{display:block}#igSec .igtip span{color:var(--sub)}
#igSec ol{margin:6px 0 0;padding-left:20px;font-size:14px}#igSec ol li{margin:0 0 9px;line-height:1.55}#igSec ol b{display:block}#igSec ol span{font-size:13px;color:var(--sub)}#igSec ol a{color:inherit}
#igSec details{margin-top:16px;font-size:13px}#igSec summary{cursor:pointer}#igSec .igtb{overflow-x:auto}#igSec table{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}#igSec th,#igSec td{text-align:right;padding:5px 6px;border-bottom:1px solid var(--line);white-space:nowrap}#igSec th:nth-child(-n+2),#igSec td:nth-child(-n+2){text-align:left}
#igSec .form{margin-top:8px}#igSec p{margin:6px 0}`;
document.head.appendChild(Object.assign(document.createElement('style'),{textContent:css}));
let pnOpen=false,D=null,who=null,busy='',err='',edit=false,asked=0,drop=false;
const n=v=>v==null?'-':Number(v).toLocaleString('ko-KR'),short=v=>v>=1e8?+(v/1e8).toFixed(1)+'억':v>=1e4?+(v/1e4).toFixed(1)+'만':n(v);
const kd=t=>new Date(t+9*36e5),md=t=>{const d=kd(t);return(d.getUTCMonth()+1)+'/'+d.getUTCDate()};
const call=async b=>{let r;try{r=await fetch(SB.url+'/functions/v1/aoj-insta',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB.key},body:JSON.stringify(Object.assign({token:TOKEN},b))})}catch(e){throw new Error('연결이 잘 안 돼요. 잠시 뒤 다시 해주세요.')}const j=await r.json().catch(()=>null);if(!r.ok||!j||j.error)throw new Error(j&&j.error||'분석을 불러오지 못했어요.');return j};
const top=v=>{if(v<=4)return 4;const p=10**Math.floor(Math.log10(v));return[1,2,4,5,10].map(k=>k*p).find(k=>k>=v)};
const T=[];/* 말풍선 내용 */
const tip=(h,x)=>{T.push(h);return`data-ig="${T.length-1}" data-x="${x}" tabindex="0" role="img" aria-label="${esc(h.join(', '))}"`};
let W=560;const H=170,L=44,R=12,TP=20,B=24;
function frame(lo,hi,body,label){const y=v=>TP+(H-TP-B)*(1-(v-lo)/(hi-lo||1)),t=[lo,(lo+hi)/2,hi];
  return`<div class="igc"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(label)}">${t.map(v=>`<line class="g" x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end">${short(v)}</text>`).join('')}${body(y)}</svg></div>`}
function bars(a,label){const hi=top(Math.max(0,...a.map(x=>x.v))),s=(W-L-R)/a.length,w=Math.min(24,Math.max(3,s-2)),mx=a.reduce((m,x,i)=>x.v>a[m].v?i:m,0),step=Math.ceil(a.length/(W<400?5:7));
  return frame(0,hi,y=>a.map((x,i)=>{const cx=L+s*(i+.5),h=y(0)-y(x.v),r=Math.min(4,h,w/2),x0=cx-w/2,x1=cx+w/2,b=y(0),t=y(x.v);
    return`<g>${h>0?`<path class="m" d="M${x0} ${b}V${t+r}Q${x0} ${t} ${x0+r} ${t}H${x1-r}Q${x1} ${t} ${x1} ${t+r}V${b}Z"/>`:''}${i==mx&&x.v?`<text class="v" x="${cx}" y="${t-6}" text-anchor="middle">${short(x.v)}</text>`:''}${i%step==0?`<text x="${cx}" y="${H-7}" text-anchor="middle">${x.l}</text>`:''}<rect class="h" x="${L+s*i}" y="${TP}" width="${s}" height="${H-TP-B}" ${tip(x.tip,cx/W)}/></g>`}).join(''),label)}
function line(a,label){const vs=a.map(x=>x.v),mn=Math.min(...vs),mx=Math.max(...vs),u=top(Math.max(4,(mx-mn)*1.2)),lo=Math.max(0,Math.floor((mn-(u-(mx-mn))/2)/(u/4))*(u/4)),hi=lo+u*(lo+u<mx?1.5:1),s=(W-L-R-28)/Math.max(1,a.length-1),X=i=>L+12+s*i,step=Math.ceil(a.length/(W<400?5:7));
  return frame(lo,hi,y=>`<polyline class="l" points="${a.map((x,i)=>X(i)+','+y(x.v)).join(' ')}"/>`+a.map((x,i)=>`<g>${i==a.length-1||a.length<=12?`<circle class="d" cx="${X(i)}" cy="${y(x.v)}" r="5"/>`:''}${i==a.length-1?`<text class="v" x="${X(i)}" y="${Math.min(y(x.v),i?y(a[i-1].v):H)-10}" text-anchor="middle">${short(x.v)}</text>`:''}${i%step==0?`<text x="${X(i)}" y="${H-7}" text-anchor="middle">${x.l}</text>`:''}<rect class="h" x="${X(i)-Math.max(8,s/2)}" y="${TP}" width="${Math.max(16,s)}" height="${H-TP-B}" ${tip(x.tip,X(i)/W)}/></g>`).join(''),label)}
const ask=v=>`<form class="form" id="igForm"><label>인스타그램 계정 이름<input id="igName" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="예: aoj_music_production" value="${esc(v||'')}"></label><p class="note">본인 계정만 넣어 주세요. 인스타그램 설정에서 프로페셔널 계정(비즈니스 또는 크리에이터)으로 바꾼 계정만 분석할 수 있어요. 바꾸는 건 무료예요.</p><p class="note">공개된 숫자와 글을 인공지능이 읽고, 비슷한 계정과 비교해 조언을 써 드려요. 결과는 나만 볼 수 있어요.</p><div class="bar"><button class="main" ${busy?'disabled':''}>${busy||'분석 받기'}</button>${edit?'<button type="button" data-ig-do="cancel">취소</button>':''}</div></form>`;
const auto=()=>`<div class="igauto"><b>매주 월요일 아침에 자동으로 업데이트돼요</b><span>${D.run?`최근 분석 ${md(D.run.t)} · `:''}${D.wait?'새 분석을 준비하고 있어요. 늦어도 내일 아침까지 나와요.':`다음 업데이트 ${md(D.next)}. 따로 누르지 않아도 돼요.`}</span></div>`;
const list=a=>`<ol>${a.map(x=>`<li><b>${esc(x.title)}</b><span>${esc(x.text)}</span></li>`).join('')}</ol>`;
const PN=()=>`<details class="igpn" ${pnOpen?'open':''}><summary>비교 계정 ${D.peers.length}개 바꾸기</summary><p class="note">내 파트, 장르와 비슷한 계정을 골라 드려요. 바꾸면 다음 업데이트부터 반영돼요.</p>${D.peers.length?`<ul class="igpl">${D.peers.map(x=>`<li><a href="https://www.instagram.com/${esc(x)}/" target="_blank" rel="noopener noreferrer">@${esc(x)}</a><button data-ig-do="peerOff" data-n="${esc(x)}" aria-label="${esc(x)} 빼기">빼기</button></li>`).join('')}</ul>`:'<p class="note">아직 고른 계정이 없어요.</p>'}<form class="line" id="igPeer"><input id="igPeerName" maxlength="120" autocapitalize="none" spellcheck="false" placeholder="비교하고 싶은 계정 이름" aria-label="비교하고 싶은 계정 이름"><button>추가</button></form></details>`;
function versus(r,A){const P=r.peers||[],s=r.stats,row=(x,me)=>`<tr${me?' class="igme"':''}><td>${me?'나':`@${esc(x.name)}`}</td><td>${n(x.followers)}</td><td>${n(x.viewsMid)}</td><td>${x.reactRate==null?'-':x.reactRate+'%'}</td><td>${x.gapAvg==null?'-':x.gapAvg+'일'}</td></tr>`;
  return P.length?`<h4>비슷한 계정과 비교</h4><div class="igtb igv"><table><thead><tr><th>계정</th><th>팔로워</th><th>릴스 조회 중간값</th><th>반응률</th><th>올리는 간격</th></tr></thead><tbody>${row(s,true)}${P.map(x=>row(x)).join('')}</tbody></table></div><p class="note">반응률은 팔로워 수에 견준 게시물당 좋아요와 댓글이에요.</p>
  <div class="igg"><div>${(A.diff||[]).length?`<h4>비슷한 계정은 하는데 나는 안 하는 것</h4>${list(A.diff)}`:''}</div><div>${(A.strong||[]).length?`<h4>나만의 강점</h4>${list(A.strong)}`:''}</div></div>`:''}
function report(){const r=D.run,s=r.stats,P=r.media,A=r.advice,h=D.hist,pv=h.length>1?h[h.length-2]:null,df=pv&&pv.f!=null&&s.followers!=null?s.followers-pv.f:null;
  const cap=m=>m.cap?(m.cap.length>34?m.cap.slice(0,34)+'…':m.cap):m.kind,RL=P.filter(m=>m.kind=='릴스'&&m.views!=null).slice(-20),LK=P.filter(m=>m.likes!=null).slice(-20),F=h.filter(x=>x.f!=null),fl=r.reach||[];
  return`<p>${esc(A.summary)}</p>
  <div class="igt"><div><small>팔로워</small><b>${n(s.followers)}</b><small>${df==null?'다음 주부터 변화 표시':df==0?'지난번과 같음':`지난번보다 ${df>0?'+':'-'}${n(Math.abs(df))}`}</small></div><div><small>릴스 조회 중간값</small><b>${n(s.viewsMid)}</b><small>최근 릴스 ${s.reels}개</small></div><div><small>게시물당 반응</small><b>${n(s.reactAvg)}</b><small>좋아요와 댓글${s.reactRate!=null?` · 팔로워의 ${s.reactRate}%`:''}</small></div><div><small>올리는 간격</small><b>${s.gapAvg==null?'-':s.gapAvg+'일'}</b><small>마지막 글 ${s.lastDays==0?'오늘':s.lastDays+'일 전'}</small></div></div>
  <div class="igg"><div><h4>릴스 조회 수</h4>${RL.length?bars(RL.map(m=>({v:m.views,l:md(m.t),tip:['조회 '+n(m.views),md(m.t)+' · '+cap(m)]})),'릴스별 조회 수'):'<p class="note">조회 수를 볼 수 있는 릴스가 아직 없어요.</p>'}
  </div><div><h4>팔로워 변화</h4>${F.length>1?line(F.map(x=>({v:x.f,l:md(x.t),tip:['팔로워 '+n(x.f),md(x.t)]})),'주마다 팔로워 수'):`<p class="note">오늘 숫자를 기록했어요. ${md(D.next)} 업데이트부터 변화가 선으로 그려져요.</p>`}
  </div><div><h4>게시물 반응 (좋아요와 댓글)</h4>${LK.length?bars(LK.map(m=>({v:m.likes+(m.comments||0),l:md(m.t),tip:['좋아요 '+n(m.likes)+' · 댓글 '+n(m.comments||0),md(m.t)+' · '+cap(m)]})),'게시물별 좋아요와 댓글'):'<p class="note">좋아요 수를 숨긴 계정이라 표시할 수 없어요.</p>'}
  </div><div><h4>주마다 올린 횟수</h4>${bars(s.weeks.map(w=>({v:w.n,l:md(w.t),tip:[w.n+'개 올림',md(w.t)+'부터 7일']})),'주마다 올린 게시물 수')}
  </div><div><h4>유입 (하루에 내 게시물을 본 계정 수)</h4>${fl.length>1?line(fl.map(x=>({v:x.v,l:md(x.t),tip:[n(x.v)+'개 계정',md(x.t)]})),'하루별 도달'):'<p class="note">유입은 계정 주인만 볼 수 있는 숫자라, 인스타그램 로그인 연결이 열리면 보여 드릴게요.</p>'}
  </div></div><div class="igg"><div><h4>문제점</h4>${list(A.problems)}</div><div><h4>이번 주에 해볼 것</h4>${list(A.fixes)}</div></div>
  ${versus(r,A)}
  ${A.posts&&A.posts.length?`<h4>잘된 게시물</h4><ol>${A.posts.map((m,i)=>`<li><b>${m.url?`<a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${esc(cap(m))}</a>`:esc(cap(m))}</b><span>${md(m.t)} · ${m.views!=null?'조회 '+n(m.views):'좋아요 '+n(m.likes)}${A.best[i]?' · '+esc(A.best[i]):''}</span></li>`).join('')}</ol>`:''}
  <p class="note">조언은 인공지능이 공개된 숫자와 글만 보고 쓴 거라 틀릴 수 있어요. 영상의 화질과 소리는 아직 보지 않아요.</p>
  <details><summary>숫자로 보기</summary><div class="igtb"><table><thead><tr><th>날짜</th><th>종류</th><th>조회</th><th>좋아요</th><th>댓글</th></tr></thead><tbody>${[...P].reverse().map(m=>`<tr><td>${md(m.t)}</td><td>${esc(m.kind)}</td><td>${n(m.views)}</td><td>${n(m.likes)}</td><td>${n(m.comments)}</td></tr>`).join('')}</tbody></table></div></details>`}
function guess(){const l=(S.users[S.me].links||[]).find(x=>/instagram\.com\/[^/?#]+\/?(?:[?#]|$)/i.test(x.url));return l?l.url.match(/instagram\.com\/([^/?#]+)/i)[1]:''}
const el=Object.assign(document.createElement('section'),{id:'igSec',className:'card',hidden:true});$('#side').appendChild(el);
function draw(){const old=el.innerHTML?el:null;T.length=0;W=innerWidth<520?320:560;
  if(!S.me||!ONLINE||!D||(!D.ready&&!D.run&&!D.admin)){el.innerHTML='';el.hidden=true;return}
  el.hidden=roomOf!==S.me;if(el.hidden)return;
  const open=old&&old.querySelector('details:not(.igpn)')?.open;pnOpen=!!(old&&old.querySelector('.igpn')?.open);
  el.innerHTML=`<h2>인스타그램 분석${D.username?` <small class="note">@${esc(D.username)}</small>`:''} <small class="note">나만 보여요</small></h2>`+(!D.ready?'<p class="note">연결 준비 중이에요. 운영자에게만 보이는 안내이고, 준비가 끝나면 회원에게도 열려요.</p>':'')
   +(D.ready||D.run?auto():'')+(D.ready&&(!D.username||edit||(!D.run&&D.err))?ask(edit||D.username?D.username:guess()):'')
   +(err||(!D.run&&D.err)?`<p class="err" role="alert">${esc(err||D.err)}</p>`:'')+(D.username&&!D.run&&!D.err?`<p class="note">${D.wait?'신청됐어요. 비슷한 계정까지 살펴본 뒤 결과를 여기에 적어 드려요.':`분석은 일주일에 한 번이라 ${md(D.next)}에 결과가 나와요.`}</p>`:'')
   +(D.run?report():'')+(D.username&&!edit&&D.ready?PN():'')+(D.username&&!edit?`<div class="bar" style="margin-top:14px">${drop?'<span class="note">지금까지의 분석 기록이 모두 지워져요.</span><button data-ig-do="off">지우기</button><button data-ig-do="cancel">취소</button>':'<button data-ig-do="edit">계정 바꾸기</button><button data-ig-do="drop">분석 그만하기</button>'}</div>`:'');
  if(open&&el.querySelector('details:not(.igpn)'))el.querySelector('details:not(.igpn)').open=true}
const news=()=>{if(!D.run||D.hist.length<2)return;const k='aoj-ig-seen-'+S.me;try{const v=+localStorage.getItem(k)||0;if(v<D.run.t){localStorage.setItem(k,D.run.t);ping(null,'인스타그램 주간 분석','새 분석이 자동으로 업데이트됐어요. 마이룸에서 확인하세요.')}}catch(e){}};
async function load(){if(!ONLINE||!S.me||!TOKEN)return;const me=S.me;asked=Date.now();try{const j=await call({action:'get'});if(me!==S.me)return;D=j;news();if(!typing())draw()}catch(e){}}
/* 방이 다시 그려질 때마다 함께 맞춘다. 계정 이름을 쓰는 중이면 건드리지 않는다 */
const typing=()=>!el.hidden&&roomOf===S.me&&['#igName','#igPeerName'].some(k=>{const i=$(k);return i&&(document.activeElement===i||i.value!==i.defaultValue)});
const base=renderRoom;renderRoom=function(){base.apply(this,arguments);if(who!==S.me){who=S.me;D=null;err='';busy='';edit=drop=false;asked=0}
  if(S.me&&ONLINE&&Date.now()-asked>36e5)load();if(!typing())draw()};
document.addEventListener('submit',e=>{if(e.target.id!='igForm')return;e.preventDefault();e.stopImmediatePropagation();if(busy)return;const v=$('#igName').value.trim();if(!v){$('#igName').focus();return}
  const me=S.me;busy='신청하고 있어요';err='';e.target.querySelector('.main').disabled=true;e.target.querySelector('.main').textContent=busy;
  call({action:'set',username:v}).then(j=>{if(me!==S.me)return;D=j;edit=false}).catch(x=>{if(me===S.me)err=x.message}).finally(()=>{if(me===S.me){busy='';draw()}})},true);
const peer=(action,name,b)=>{b.disabled=true;const me=S.me;err='';return call({action,username:name}).then(j=>{if(me===S.me)D=j}).catch(x=>{if(me===S.me)err=x.message}).finally(()=>{if(me===S.me)draw()})};
document.addEventListener('submit',e=>{if(e.target.id!='igPeer')return;e.preventDefault();e.stopImmediatePropagation();const v=$('#igPeerName').value.trim();if(v)peer('peerAdd',v,e.target.querySelector('button'))},true);
document.addEventListener('click',e=>{const b=e.target.closest('[data-ig-do]');if(!b)return;const k=b.dataset.igDo;err='';if(k=='peerOff'){peer(k,b.dataset.n,b);return}if(k=='edit')edit=true;if(k=='drop')drop=true;if(k=='cancel')edit=drop=false;
  if(k=='off'){b.disabled=true;call({action:'off'}).then(j=>{D=j}).catch(x=>{err=x.message}).finally(()=>{drop=false;draw()});return}draw()});
const hide=()=>document.querySelectorAll('.igtip').forEach(x=>x.remove());
const show=e=>{const h=e.target.closest?.('[data-ig]');hide();if(!h)return;const c=h.closest('.igc'),t=T[+h.dataset.ig],x=+h.dataset.x;if(!t)return;const el=document.createElement('div');el.className='igtip';el.innerHTML=`<b>${esc(t[0])}</b><span>${esc(t[1])}</span>`;c.appendChild(el);el.style.left=Math.max(0,Math.min(c.clientWidth-el.offsetWidth,x*c.clientWidth-el.offsetWidth/2))+'px';el.style.top=-el.offsetHeight+12+'px'};
['pointerover','focusin'].forEach(k=>document.addEventListener(k,show));document.addEventListener('focusout',hide);
setInterval(()=>{if(!document.hidden&&Date.now()-asked>36e5)load()},6e4);
if(ONLINE&&S.me)renderRoom();
})();
