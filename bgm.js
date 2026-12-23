/* 테마마다 다른 배경음악. 화면을 처음 누르면 작은 소리로 시작하고, 세 곡이 돌아가며 이어져요.
   통화 중이거나 다른 소리가 나거나 이 탭을 떠나면 멈춰요. */
(()=>{
const L={day:['맑은 아침 창가','첫 햇살','구름 사이로'],night:['깊은 밤 하늘','별이 도는 시간','고요한 안개'],vintage:['오래된 레코드 가게','늦은 오후 커피','골목길 산책'],forest:['산속 피리와 시냇물','나무 그늘 피아노','이슬 맺힌 숲'],sunset:['해 질 녘 기타','노을빛 창문','바람 부는 언덕']};
const $=q=>document.querySelector(q),de=document.documentElement,get=(k,d)=>{try{return localStorage.getItem('aoj-bgm-'+k)??d}catch(e){return d}},put=(k,v)=>{try{localStorage.setItem('aoj-bgm-'+k,v)}catch(e){}};
const a=new Audio();a.preload='none';a.volume=0;
let on=get('on','1')=='1',vol=Math.min(1,Math.max(0,+get('vol','.35')||0)),th='',at={},ready=false,want=0,raf=0,hold=null,miss=0;
const theme=()=>document.body.classList.contains('guest')?'night':L[de.dataset.theme]?de.dataset.theme:'day';
const load=()=>{a.src='assets/bgm/'+th+'-'+(at[th]+1)+'.m4a';ui()};
function fade(to,ms,done){cancelAnimationFrame(raf);const from=a.volume,t0=performance.now();const f=()=>{const k=Math.min(1,(performance.now()-t0)/ms);a.volume=Math.min(1,Math.max(0,from+(to-from)*k));if(k<1)raf=requestAnimationFrame(f);else done&&done()};if(document.hidden){a.volume=Math.max(0,to);done&&done()}else f()}
const other=()=>{try{if(typeof VC!='undefined'&&VC.room)return true}catch(e){}
  if(hold&&!hold.isConnected)hold=null;const f=document.activeElement;if(f&&f.tagName=='IFRAME')hold=f;
  return !!hold||[...document.querySelectorAll('audio,video')].some(m=>m.id!='bgv'&&!m.muted&&!m.paused&&m.volume>0)};
const home=$('#bgm').parentElement,nextEl=$('#bgm').nextElementSibling;
/* 로그인 전 첫 화면에는 위쪽 메뉴가 없어서 단추를 그 화면으로 옮겨 둠 */
function seat(){const g=document.body.classList.contains('guest'),c=$('#cover'),b=$('#bgm');if(g&&c&&b.parentElement!=c)c.append(b);else if(!g&&b.parentElement!=home)home.insertBefore(b,nextEl)}
function run(){seat();const go=on&&ready&&!document.hidden&&!other();
  if(go){if(theme()!=th){const first=!th;const sw=()=>{th=theme();at[th]??=Math.floor(Math.random()*3);load();play()};if(first||a.paused)sw();else if(!want){want=1;fade(0,700,()=>{want=0;sw()})}}else if(a.paused&&!want)play()}
  else if(!a.paused&&!want){want=1;fade(0,document.hidden?1:500,()=>{want=0;a.pause();ui()})}}
function play(){const p=a.play();fade(vol,1800);if(p)p.then(ui).catch(e=>{if(e.name=='NotAllowedError')ready=false;ui()})}
function next(d=1){if(!th)th=theme();at[th]=((at[th]??-1)+d+3)%3;load();if(on&&ready)play()}
a.addEventListener('ended',()=>next());a.addEventListener('playing',()=>{miss=0});a.addEventListener('error',()=>{if(a.src&&miss++<3)setTimeout(next,1500)});
const box=$('#bgm'),btn=$('#bgmBtn'),pop=$('#bgmPop');
function ui(){const p=on&&!a.paused;btn.classList.toggle('off',!on);btn.setAttribute('aria-label','배경음악 '+(on?'켜짐':'꺼짐'));$('#bgmOn').textContent=on?'끄기':'켜기';$('#bgmT').textContent=!on?'배경음악이 꺼져 있어요':th?L[th][at[th]]:'화면을 누르면 시작해요';$('#bgmS').textContent=!on?'':p?'재생 중':th&&ready?'잠깐 멈췄어요':'';$('#bgmN').disabled=!on}
const start=()=>{if(!ready){ready=true;run()}};
/* 단추를 누른 것이면 그 단추가 하는 일이 먼저 */
addEventListener('pointerup',e=>{if(!(e.target.closest&&e.target.closest('#bgm')))start()},{passive:true});addEventListener('keydown',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key!='Escape'&&e.key!='Tab')start()});
btn.onclick=()=>{pop.hidden=!pop.hidden;btn.setAttribute('aria-expanded',!pop.hidden);if(!pop.hidden&&on&&!ready)start();ui()};
/* 음악을 켜면 틀어 둔 영상은 멈춤 (같이 나오지 않게) */
const solo=()=>{ready=true;hold=null;if(typeof stopVideos=='function')stopVideos()};
$('#bgmOn').onclick=()=>{on=!on;put('on',on?'1':'0');if(on)solo();run();ui()};$('#bgmN').onclick=()=>{solo();next()};
const v=$('#bgmV');v.value=vol;v.oninput=()=>{vol=+v.value;put('vol',vol);cancelAnimationFrame(raf);if(!want)a.volume=vol};
addEventListener('click',e=>{if(!e.target.closest('#bgm')&&!pop.hidden){pop.hidden=true;btn.setAttribute('aria-expanded',false)}});addEventListener('keydown',e=>{if(e.key=='Escape'&&!pop.hidden){pop.hidden=true;btn.focus()}});
new MutationObserver(run).observe(de,{attributes:true,attributeFilter:['data-theme']});new MutationObserver(run).observe(document.body,{attributes:true,attributeFilter:['class']});
document.addEventListener('visibilitychange',run);addEventListener('pagehide',()=>a.pause());setInterval(run,900);
if(navigator.connection&&navigator.connection.saveData&&get('on',null)==null)on=false;
ui();window.AOJBGM={a,get s(){return{on,ready,th,i:at[th],hold:!!hold}}}})();
