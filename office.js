/* 마이룸 회사 자료실: 운영자만. 자료는 서버가 운영자인지 확인한 뒤에만 내려준다. */
(()=>{
const css=`#office{display:none}body[data-tab=room] #office:not([hidden]){display:block}@media (min-width:900px){body[data-tab=room] #office{grid-column:1/-1}}
#office .ofh{display:flex;flex-wrap:wrap;align-items:center;gap:8px}#office .ofh h2{margin:0}#office .lock{font-size:12px;font-weight:700;color:var(--pt);border:1px solid var(--pt);border-radius:999px;padding:2px 9px}
#office .oft{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:14px 0}#office .oft div{border:1px solid var(--line);border-radius:8px;padding:9px 11px}#office .oft small{display:block;font-size:12px;color:var(--sub)}#office .oft b{font-size:20px;font-weight:600}
#office .ofc{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}#office ul.ofl{list-style:none;margin:0;padding:0}#office .ofl>li{border-top:1px solid var(--line)}
#office .ofr{display:flex;width:100%;align-items:center;gap:10px;text-align:left;border:0;background:none;color:inherit;padding:12px 2px;min-height:44px}#office .ofr b{flex:1;min-width:0;overflow-wrap:anywhere}#office .ofr small{color:var(--sub);white-space:nowrap}#office .ofr i{font-style:normal;font-size:12px;color:var(--pt);flex:none;width:30px}
#office .ofb{padding:0 2px 16px;font-size:14px;line-height:1.65;overflow-wrap:anywhere}#office .ofb h4{margin:16px 0 4px;font-size:15px}#office .ofb p{margin:4px 0}#office .ofb ul{margin:4px 0;padding-left:20px}#office .ofb a{color:var(--pt)}
#office .ofx{overflow-x:auto;margin:8px 0}#office table{border-collapse:collapse;font-size:13px;min-width:100%}#office td,#office th{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top}#office th{background:var(--soft)}
#office textarea{width:100%;min-height:220px}.gpick label{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line);cursor:pointer}.gpick input{width:18px;height:18px;min-height:0;margin:3px 0 0;flex:none}.gpick span{font-size:13px;color:var(--sub)}.gpick b{display:block;font-size:15px;color:var(--ink)}.gbadge{display:inline-block;font-style:normal;font-size:11px;font-weight:700;line-height:1;padding:3px 6px;border-radius:5px;margin-left:5px;vertical-align:1px;border:1px solid var(--pt);color:var(--pt)}.gbadge.owner{background:var(--pt);color:var(--onpt)}`;
document.head.appendChild(Object.assign(document.createElement('style'),{textContent:css}));
const KINDS=['보고','계획','운영','재무','계약','기타'];
const el=Object.assign(document.createElement('section'),{id:'office',className:'card',hidden:true});$('#side').insertBefore(el,$('#igSec'));
let D=null,tok=null,asked=0,open=null,kind='전체',edit=null,del=null,err='',busy=false;
const inl=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/https?:\/\/[^\s<)]+/g,u=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
function md(t){const L=String(t||'').split('\n'),o=[];let i=0;while(i<L.length){const l=L[i];
  if(/^\s*\|/.test(l)){const R=[];while(i<L.length&&/^\s*\|/.test(L[i]))R.push(L[i++].trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim()));const h=R.length>1&&R[1].every(c=>/^:?-+:?$/.test(c));
    o.push('<div class="ofx"><table>'+R.filter((_,k)=>!(h&&k==1)).map((r,k)=>'<tr>'+r.map(c=>h&&k==0?`<th>${inl(c)}</th>`:`<td>${inl(c)}</td>`).join('')+'</tr>').join('')+'</table></div>');continue}
  if(/^\s*([-*]|\d+\.)\s+/.test(l)){const n=/^\s*\d/.test(l),R=[];while(i<L.length&&/^\s*([-*]|\d+\.)\s+/.test(L[i]))R.push(L[i++].replace(/^\s*([-*]|\d+\.)\s+/,''));o.push(`<${n?'ol':'ul'}>${R.map(x=>`<li>${inl(x)}</li>`).join('')}</${n?'ol':'ul'}>`);continue}
  const h=l.match(/^#{1,4}\s+(.*)/);if(h)o.push(`<h4>${inl(h[1])}</h4>`);else if(l.trim())o.push(`<p>${inl(l)}</p>`);i++}return o.join('')}
const isOwner=()=>ONLINE&&!!TOKEN&&FLAGS.grade=='owner'&&!!S.me;
function clear(){D=null;tok=null;asked=0;open=edit=del=null;err='';kind='전체';busy=false;el.innerHTML='';el.hidden=true}
function form(){const x=edit=='new'?{kind:'보고',title:'',body:''}:D.items.find(i=>i.id==edit)||{};
  return`<form class="form" id="ofForm"><label for="ofKind">종류</label><select id="ofKind">${KINDS.map(k=>`<option ${k==x.kind?'selected':''}>${k}</option>`).join('')}</select><label for="ofTitle">제목</label><input id="ofTitle" maxlength="80" required value="${esc(x.title)}"><label for="ofBody">내용</label><textarea id="ofBody" maxlength="20000" placeholder="구글 드라이브 주소를 붙여넣으면 누를 수 있는 링크가 돼요">${esc(x.body)}</textarea><p class="err" id="ofErr" role="alert"></p><div class="bar"><span class="sp"></span><button type="button" data-of="cancel">취소</button><button class="main">저장</button></div></form>`}
function draw(){
  if(TOKEN!==tok&&tok!==null)clear();
  if(!isOwner()){if(el.innerHTML)clear();el.hidden=true;return}
  el.hidden=roomOf!==S.me;if(el.hidden)return;
  if(Date.now()-asked>3e5)load();
  if(el.querySelector('#ofForm')&&edit)return;
  if(!D){el.innerHTML=`<div class="ofh"><h2>회사 자료실</h2><span class="lock">나만 보여요</span></div><p class="note" role="status">${esc(err||'자료를 불러오고 있어요.')}</p>`;return}
  const s=D.stat,L=kind=='전체'?D.items:D.items.filter(i=>i.kind==kind);
  el.innerHTML=`<div class="ofh"><h2>회사 자료실</h2><span class="lock">나만 보여요</span><span class="sp" style="flex:1"></span>${edit?'':'<button class="main" data-of="new">자료 추가</button>'}</div>
  <div class="oft">${[['회원',s.members+'명'],['최근 7일 가입',s.week+'명'],['승인 대기',s.pending+'명'],['진행 중 의뢰',s.open+'개'],['완료한 의뢰',s.done+'개']].map(([a,b])=>`<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
  ${err?`<p class="err" role="alert">${esc(err)}</p>`:''}
  ${edit?form():`<div class="ofc">${['전체',...KINDS].map(k=>`<button class="chip" data-of="kind" data-k="${k}" aria-pressed="${kind==k}">${k} <small>${k=='전체'?D.items.length:D.items.filter(i=>i.kind==k).length}</small></button>`).join('')}</div>
  ${L.length?`<ul class="ofl">${L.map(x=>`<li><button class="ofr" data-of="open" data-id="${x.id}" aria-expanded="${open==x.id}"><i>${esc(x.kind)}</i><b>${esc(x.title)}</b><small>${day(x.t)}</small></button>${open==x.id?`<div class="ofb">${md(x.body)||'<p class="note">내용이 없어요.</p>'}<div class="bar"><small class="note">${esc(x.source)}</small><span class="sp"></span>${del==x.id?`<span class="note">정말 지울까요?</span><button data-of="delNo">아니요</button><button class="main" data-of="delYes" data-id="${x.id}">지우기</button>`:`<button data-of="edit" data-id="${x.id}">고치기</button><button data-of="del" data-id="${x.id}">지우기</button>`}</div></div>`:''}</li>`).join('')}</ul>`:'<p class="empty">아직 자료가 없어요.</p>'}`}`}
async function load(){asked=Date.now();const t=tok=TOKEN;try{const j=await rpc('aoj_office_list',{p_token:t});if(t!==TOKEN||!isOwner())return;D=j;err=''}catch(e){if(t!==TOKEN)return;err=e.message}draw()}
const room0=renderRoom;renderRoom=function(){room0.apply(this,arguments);draw()};
window.aojOffice=draw;
document.addEventListener('click',e=>{const b=e.target.closest('[data-of],[data-grade-nick]');if(!b)return;
  if(b.dataset.gradeNick){const n=b.dataset.gradeNick,now=S.users[n]?.grade||'member';let to=now;
    const ask=askConfirm(n+' 님의 등급',`<div class="gpick">${[['member','지금처럼 의뢰를 올리고 참여해요.'],['partner','이름 옆에 협업 아티스트 표시가 붙어요. 할 수 있는 일은 회원과 같아요.'],['manager','새 회원의 가입을 승인하거나 거절할 수 있어요. 회사 자료실, 공지, 비밀번호 초기화는 할 수 없어요.']].map(([g,d])=>`<label><input type="radio" name="gpick" value="${g}" ${g==now?'checked':''}><span><b>${GRADE[g]}</b>${d}</span></label>`).join('')}</div>`,'저장');
    $('#askM').onchange=x=>{if(x.target.name=='gpick')to=x.target.value};
    ask.then(ok=>{$('#askM').onchange=null;if(!ok||to==now)return;return rpc('aoj_grade_set',{p_token:TOKEN,p_nick:n,p_grade:to}).then(()=>{if(S.users[n])S.users[n].grade=to;renderMembers();tell(n+' 님 등급을 '+GRADE[to]+'(으)로 바꿨어요.')})}).catch(x=>tell(x.message));return}
  const k=b.dataset.of,id=b.dataset.id;if(busy)return;err='';
  if(k=='new')edit='new';if(k=='edit')edit=id;if(k=='cancel'){edit=null;el.querySelector('#ofForm').remove()}if(k=='kind'){kind=b.dataset.k;open=null}if(k=='open'){open=open==id?null:id;del=null}if(k=='del')del=id;if(k=='delNo')del=null;
  if(k=='delYes'){busy=true;b.disabled=true;rpc('aoj_office_delete',{p_token:TOKEN,p_id:id}).then(()=>{open=del=null;return load()}).catch(x=>{err=x.message;draw()}).finally(()=>{busy=false});return}
  draw();if(edit&&(k=='new'||k=='edit'))$('#ofTitle').focus()});
document.addEventListener('submit',e=>{if(e.target.id!='ofForm')return;e.preventDefault();e.stopImmediatePropagation();if(busy)return;busy=true;const go=e.target.querySelector('.main');go.disabled=true;
  rpc('aoj_office_save',{p_token:TOKEN,p_id:edit=='new'?null:edit,p_kind:$('#ofKind').value,p_title:$('#ofTitle').value,p_body:$('#ofBody').value}).then(id=>{open=id;kind='전체';edit=null;e.target.remove();return load()}).catch(x=>{const p=$('#ofErr');if(p)p.textContent=x.message;go.disabled=false}).finally(()=>{busy=false})},true);
draw();
})();
