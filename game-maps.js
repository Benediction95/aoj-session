'use strict';
/* 맵 13개. 앞의 8개는 집과 길목은 정해 두고, 담과 가구는 번호로 섞어서 늘 같은 모양이 나오게 함 */
const W=108,H=42,FUR={chest:[[3,1],[2,1]],quilt:[[3,2],[2,3]],table:[[2,2],[3,2]],screen:[[4,1],[3,1]],desk:[[2,1]],jar:[[2,1],[1,2]],sack:[[2,2],[2,1]],drum:[[3,2]],amp:[[2,1],[1,1]],piano:[[3,2]],couch:[[3,1],[1,3]],shelf:[[4,1],[3,1]],crate:[[2,2],[1,2]],plant:[[1,1]],rack:[[1,3],[2,1]],mill:[[3,3]]};
/* 땅 모양을 만드는 도구 */
const NZ=(x,y)=>nz(x,y);
const el=(x,y,cx,cy,rx,ry)=>((x+.5-cx)/rx)**2+((y+.5-cy)/ry)**2,bx=(x,y,a,b,w,h)=>x>=a&&x<a+w&&y>=b&&y<b+h;
const nz=(x,y)=>Math.sin(x*.55+1.3)*Math.cos(y*.47)+Math.sin((x+y)*.31)*.7+Math.sin((x-y)*.23+2)*.6;
const DCOL={b:'#ffd166',t:'#b8f28c',l:'#7bdff2',r:'#ff8fa3'},TUN=['#d2a8ff','#ffb067','#ff7ad9','#8ff0c8'];
const WARM={floor:['#dcae66','#d4a259','#b9863f'],wall:'#f3e8cc',beam:'#7a4e30'};
const MAPS=[
{name:'눈 오는 한옥마을',seed:12,w:46,h:34,tree:'pine',roofKind:'gable',roof:['#48527c','#6b4a5e','#3f6468','#5d5a3f','#7a4a3c','#4a4470'],roofTop:['#e7eefb','#f4f8ff'], hs:[['윗집',5,5,8,5,'br'],['방앗간',30,4,9,5,'bl'],['서당',7,14,8,5,'tr'],['아랫집',6,23,8,5,'tr'],['큰 기와집',29,13,11,7,'tbl'],['주막',30,25,8,5,'tl']],tun:[[0,5],[2,4],[1,3]],
 edge:'hill',eg:['#6f6b7b','#5c5968','#8a8590'],
 open:(x,y)=>((x-22.5)/22)**4+((y-16.5)/16)**4+nz(x,y)*.09<1,wet:(x,y)=>{const c=22.5+Math.sin(y*.3)*3.2;return x>=c-1.2&&x<c+1.2&&![[8,3],[16,3],[25,3]].some(([a,n])=>y>=a&&y<a+n)},bridge:(x,y)=>{const c=22.5+Math.sin(y*.3)*3.2;return x>=c-1.2&&x<c+1.2},water:['#a9cdf0','#c3def7'],plank:['#8a5a3a','#7a4d30'],fur:['chest','quilt','table','screen','desk','jar','sack'],special:{1:'mill'},
 g:['#7d7a88','#8d8a96','#6f6c7a'],patch:['#e9effb','#dbe4f5',.74],wall:['#6d6979','#5c5968','#7d798a'],wallTop:'#eef3fc',leaf:['#2f5f50','#3a705d'],leafTop:'#eef3fc',pot:['#8a5733','#6d4126','#54301b','#eef3fc'],body:['#efe3c9','#6b4028','#ffdf8f'],inn:WARM,
 light:{sky:0xb9c8ff,gr:0x4a4a78,hi:1.65,sun:0xe6eaff,si:1.8,bg:0x1c2040},fall:['#ffffff','snow']},
{name:'네온 합주실 골목',seed:21,w:46,h:33,tree:'lamp',roofKind:'flat',roof:['#3b3f5c','#50375e','#2f5160','#5a3f46','#44406a','#33505a'], hs:[['악기점',4,3,7,6,'br'],['합주실',15,3,8,5,'bl'],['녹음실',32,8,9,6,'bl'],['편의점',4,22,8,6,'tr'],['라이브 클럽',16,12,11,7,'tblr'],['노래방',32,22,9,6,'tl']],tun:[[0,4],[2,3],[1,5]],
 edge:'block',eg:['#2c2f47','#353957','#24273c'],
 open:(x,y)=>[[1,1,25,13],[20,6,25,13],[9,12,30,11],[1,18,23,14],[25,19,20,13]].some(q=>bx(x,y,...q)),path:(x,y)=>(x+y*2)%46<2||y==16||y==17?'#5d6180':null,
 g:['#4a4c5e','#515468','#434557'],patch:['#6b6f8c','#5d6180',.86],wall:['#c2603a','#a84e30','#8f4229'],wallTop:'#e08a52',leaf:['#ffe9a0','#ffd45e'],leafTop:'#fff6cf',pot:['#4f7f95','#3e677b','#2c4b5b',null],body:['#6d7090','#3a3c55','#7df0ff'],inn:{floor:['#6d5d74','#645569','#54465a'],wall:'#8f8aa6',beam:'#3d3950'},
 fur:['drum','amp','piano','couch','rack','table','amp'],light:{sky:0xb7a9ff,gr:0x5a3f78,hi:1.7,sun:0xffc7e8,si:1.35,bg:0x17142a},fall:['#9fc4ff','rain']},
{name:'벚꽃 음대',seed:33,w:46,h:34,tree:'round',roofKind:'gable',roof:['#b4654f','#7a86a8','#a35a52','#8a7a9c','#c08552'], hs:[['도서관',6,8,8,6,'br'],['콘서트홀',17,3,12,5,'blr'],['연습동',33,8,7,6,'bl'],['학생회관',6,20,8,6,'tr'],['매점',32,20,7,6,'tl']],tun:[[0,4],[2,3]],
 edge:'hedge',eg:['#5f9a55','#548b4c','#f7b6cd'],
 open:(x,y)=>el(x,y,23,17,22,16)<1,wet:(x,y)=>el(x,y,23,17,4.6,3.9)<1&&el(x,y,23,17,1.7,1.4)>1,water:['#7cc4e8','#96d4f0'],path:(x,y)=>{const e=el(x,y,23,17,8,6.8);return e>.72&&e<1.15||Math.abs(x-22.5)<1.2&&e>1||Math.abs(y-16.5)<1.2&&e>1?'#dcc8a0':null},arcs:[[23,30,4,3.6],[23,30,7,6.2]],
 g:['#8fbf6d','#9bca79','#84b363'],patch:['#f6c6d8','#efb2c9',.8],wall:['#5f9a55','#548b4c','#6ba75f'],wallTop:'#7fbd6d',leaf:['#f7b6cd','#f19fbd'],leafTop:'#ffdbe7',pot:['#c98a5a','#a86f45','#7fbd6d','#f7a0b8'],body:['#f4ead6','#b89a7a','#a9d8f0'],inn:{floor:['#d9b98a','#d1ae7c','#b8925f'],wall:'#f2efe4',beam:'#a37c58'},
 fur:['piano','desk','shelf','drum','couch','plant','desk'],light:{sky:0xfff2fb,gr:0x90a070,hi:1.9,sun:0xfff0d2,si:2.1,bg:0xbfdcef},fall:['#ffc4d9','petal']},
{name:'파도 소리 바닷가',seed:47,w:46,h:35,tree:'palm',roofKind:'gable',roof:['#e0a552','#4aa3b8','#d9694f','#f0f0ea','#5fb79a','#c98d58','#4f86c0'], hs:[['민박',3,3,7,5,'br'],['서핑 가게',14,3,6,5,'bl'],['횟집',24,3,8,5,'br'],['창고',36,5,6,5,'bl'],['파도 카페',4,11,8,5,'tr'],['해변 식당',18,11,9,5,'tlr'],['등대',36,26,4,4,'tb']],tun:[[0,6],[3,4]],
 edge:'sea',eg:['#8a6a48','#7a5c3e','#a07c55'],
 open:(x,y)=>y>0&&x>0&&x<45&&(y<18.5+Math.sin(x*.32)*2||bx(x,y,8,18,3,14)||bx(x,y,22,18,3,14)||bx(x,y,8,29,17,3)||bx(x,y,24,29,9,3)||bx(x,y,38,17,3,8)||el(x,y,38,28,6.6,5.8)<1),bridge:(x,y)=>y>=18.5+Math.sin(x*.32)*2&&el(x,y,38,28,6.6,5.8)>=1,water:['#3fa7c9','#58bcd9'],plank:['#b98a5c','#a97b4f'],
 g:['#ecd6a0','#f3dfae','#e2ca92'],patch:['#fbeecb','#d9bf85',.84],wall:['#a97b4f','#946a42','#b98a5c'],wallTop:'#d2a672',leaf:['#4aa35a','#3c8f4d'],leafTop:'#63bb6c',pot:['#e8695a','#d25548','#f4f0e2',null],body:['#fbf4e4','#c9a878','#8fdcf0'],inn:{floor:['#d8c29a','#cfb88d','#b89d6e'],wall:'#e6f3f2',beam:'#6fa3a8'},
 fur:['table','crate','couch','plant','jar','shelf','quilt'],light:{sky:0xeafaff,gr:0xc9a86a,hi:1.95,sun:0xfff4d8,si:2.2,bg:0x7fcbe0},fall:null},
{name:'단풍 산장',seed:58,w:44,h:34,tree:'round',roofKind:'gable',roof:['#6b4a3a','#7d5a34','#59493f','#84513a','#5a5a48'], hs:[['큰 산장',16,14,12,7,'tblr'],['오두막',5,4,7,5,'br'],['버섯 창고',29,3,8,5,'bl'],['장작 창고',5,25,7,5,'tr'],['온천',29,26,8,4,'tl']],tun:[[1,4],[2,3]],
 edge:'hill',eg:['#7a6248','#69533c','#8c7252'],
 open:(x,y)=>((x-21.5)/21)**4+((y-16.5)/16)**4+nz(x,y)*.12<1,ridge:(x,y)=>{const a=Math.round(12+3*Math.sin(x*.2)),b=Math.round(23-3*Math.sin(x*.2));return y==a&&x>5&&x<39&&![[13,3],[26,3]].some(([p,n])=>x>=p&&x<p+n)||y==b&&x>5&&x<39&&![[11,3],[22,3],[33,3]].some(([p,n])=>x>=p&&x<p+n)},
 g:['#8c8248','#968c50','#807642'],patch:['#d9772f','#c9572c',.72],wall:['#7a5636','#69492d','#8a6440'],wallTop:'#a37a50',leaf:['#e07a2c','#cf5a28'],leafTop:'#f2a53c',pot:['#8f5e38','#76492a','#5a3a22','#d9772f'],body:['#a8774a','#6b4528','#ffd98a'],inn:{floor:['#b98452','#b07b4a','#8f6038'],wall:'#d9b98c',beam:'#6b4528'},
 fur:['chest','quilt','table','shelf','couch','crate','jar'],light:{sky:0xffe7c4,gr:0x7a5a3a,hi:1.75,sun:0xffd49a,si:2.2,bg:0x5a3a30},fall:['#ff9a3d','petal']},
{name:'한밤의 놀이공원',seed:66,w:46,h:36,tree:'lamp',roofKind:'tent',roof:['#6a3fa0','#3b7fc4','#c43b5a','#e0a92e','#d1568f','#2f9a7a'], hs:[['유령의 집',4,13,6,6,'br'],['거울의 방',19,2,8,5,'blr'],['공포 영화관',36,13,6,6,'bl'],['서커스 천막',19,15,8,6,'tblr'],['인형 가게',9,26,7,5,'tr'],['오락실',30,26,7,5,'tl']],tun:[[0,5],[2,4],[1,3]],
 edge:'hedge',eg:['#5a3f80','#6a4a96','#ffe27a'],
 open:(x,y)=>el(x,y,23,18,22,17.2)<1,wet:(x,y)=>{const o=el(x,y,23,18,9.8,8.3)<1&&el(x,y,23,18,7.6,6.2)>1;return o&&!(Math.abs(x-22.5)<1.6||Math.abs(y-17.5)<1.6)},bridge:(x,y)=>el(x,y,23,18,9.8,8.3)<1&&el(x,y,23,18,7.6,6.2)>1,water:['#3f58b8','#5670d0'],plank:['#ffe08a','#d9516a'],path:(x,y)=>{const e=el(x,y,23,18,12,10.4);return e>.76&&e<1.02?((Math.atan2(y-17.5,x-22.5)*6|0)%2?'#8a6fb0':'#75609c'):null},
 g:['#5b5378','#665d86','#50496b'],patch:['#e6c34a','#d9569a',.93],wall:['#d9516a','#f4ead8','#d9516a'],wallTop:'#ffe08a',leaf:['#ff8fd0','#8fe3ff'],leafTop:'#ffffff',pot:['#e0a92e','#c48a20','#d9516a','#fff0c0'],body:['#f3e6d0','#8a4a8f','#ffe27a'],inn:{floor:['#7f5a8c','#765283','#5f3f6b'],wall:'#d9c2e0',beam:'#5b2f6b'},
 fur:['crate','screen','drum','couch','table','amp','plant'],light:{sky:0xc9b0ff,gr:0x5a3f80,hi:1.75,sun:0xffd0f0,si:1.5,bg:0x1b1030},fall:['#ffe27a','spark']},
{name:'사막 오아시스',seed:74,w:46,h:34,tree:'cactus',roofKind:'flat',roof:['#d9a565','#cf9553','#e2b678','#c98a4c','#d9a05c','#c4834a'], hs:[['향신료 가게',5,7,7,5,'br'],['시장',15,3,11,5,'blr'],['궁전',31,5,8,7,'bl'],['숙소',5,20,8,6,'tr'],['우물집',17,25,7,5,'tl'],['보물 창고',32,20,6,5,'tlb']],tun:[[0,5],[2,3]],
 edge:'hill',eg:['#c98d55','#b87c47','#dba56a'],
 open:(x,y)=>((x-22.5)/22)**2*.55+((y-16.5)/16)**4*.8+nz(x,y)*.16<.86,wet:(x,y)=>el(x,y,20,16,5,3.6)+nz(x,y)*.14<1,water:['#3fb3a8','#5fc9bd'],path:(x,y)=>bx(x,y,28,16,13,13)?((x+y)%2?'#d9a868':'#e0b278'):null,pillars:[28,15,12,14,3],
 g:['#e3b06a','#eab976','#d8a45f'],patch:['#4fb3a8','#f0cc8f',.9],wall:['#c98d55','#b87c47','#d59b63'],wallTop:'#e8b780',leaf:['#4f8f56','#417c49'],leafTop:'#e86a8a',pot:['#b85c3c','#9c4a2f','#7a3823',null],body:['#efcf9c','#b57f4a','#5fb8c9'],inn:{floor:['#c98f5a','#c08550','#9f6a3c'],wall:'#f2d9ae',beam:'#a5643a'},
 fur:['jar','quilt','sack','chest','table','screen','couch'],light:{sky:0xfff0d8,gr:0xb87a48,hi:1.8,sun:0xffe2ac,si:2.4,bg:0xe8a868},fall:null},
{name:'달 기지',seed:89,w:46,h:36,tree:'crystal',roofKind:'dome',roof:['#dfe5f0','#a9c4e8','#bfe3c4','#e8c9a5','#c9bfe8'], hs:[['관제실',18,14,10,7,'tblr'],['산소실',6,6,5,4,'br'],['식물 재배실',35,6,5,4,'bl'],['수면실',6,26,5,4,'tr'],['격납고',35,26,5,4,'tl']],tun:[[1,4],[2,3]],
 edge:'void',eg:['#6d7390','#5f6580','#9aa2c4'],
 open:(x,y)=>el(x,y,23,18,10,9.4)<1||[[8.5,8],[37.5,8],[8.5,28],[37.5,28]].some(([a,b])=>el(x,y,a,b,7.6,7)<1)||bx(x,y,8,6,30,3)||bx(x,y,8,27,30,3)||bx(x,y,7,8,3,20)||bx(x,y,36,8,3,20)||bx(x,y,7,16,32,3),bridge:(x,y)=>el(x,y,23,18,10,9.4)>=1&&![[8.5,8],[37.5,8],[8.5,28],[37.5,28]].some(([a,b])=>el(x,y,a,b,7.6,7)<1),plank:['#7b81a0','#8f96b6'],
 g:['#a3a7b8','#adb1c2','#989caf'],patch:['#7f8399','#8b8fa5',.76],wall:['#6d7390','#5f6580','#7b81a0'],wallTop:'#9aa2c4',leaf:['#66e0ff','#9a7bff'],leafTop:'#e6fbff',pot:['#f08a3c','#d97428','#444b66',null],body:['#eef1f8','#7f8bb0','#7df0ff'],inn:{floor:['#c4cad9','#bbc1d2','#98a0b8'],wall:'#e8ecf6',beam:'#6d7aa5'},
 fur:['rack','crate','desk','plant','table','couch','rack'],light:{sky:0xe6ecff,gr:0x50587e,hi:1.5,sun:0xffffff,si:2.2,bg:0x070814},fall:['#cfe4ff','star']}];
const rng=a=>()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
/* ---------- 골목 맵을 만드는 도구 (plan이 있는 맵) ---------- */
/* 색 뒤에 *를 붙이면 스스로 빛나는 색 */
const h2=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5;return s-Math.floor(s)};
function dig(w,h){const g=new Uint8Array(w*h),set=(x,y)=>{if(x>0&&y>0&&x<w-1&&y<h-1)g[y*w+x]=1};let px,py;
  const at=(x,y,r)=>{const a=Math.floor(x),b=Math.floor(y);if(px!=null&&a!=px&&b!=py)set(a,py);px=a;py=b;set(a,b);for(let j=Math.floor(y-r);j<=y+r;j++)for(let i=Math.floor(x-r);i<=x+r;i++)if(Math.hypot(i+.5-x,j+.5-y)<=r)set(i,j)};
  return{rect(x,y,a,b){for(let j=y;j<y+b;j++)for(let i=x;i<x+a;i++)set(i,j)},line(p,r){px=null;for(let k=1;k<p.length;k++){const[a,b]=p[k-1],[c,d]=p[k],n=Math.ceil(Math.hypot(c-a,d-b)*5)||1;for(let t=0;t<=n;t++)at(a+(c-a)*t/n,b+(d-b)*t/n,r)}},ring([,x,y,a,b]){this.rect(x-1,y-1,a+2,b+2)},open:(x,y)=>!!g[y*w+x]}}
/* 네모를 골목으로 계속 쪼갬 */
function split(x,y,w,h,R,mn,mx,wide){const L=R()<wide?2:1,c=v=>(v?w:h)>=2*mn+L;let v=w>h;if(w<=mx&&h<=mx)return[[x,y,w,h]];if(!c(v))v=!v;if(!c(v))return[[x,y,w,h]];
  const n=v?w:h,p=mn+Math.floor(R()*(n-2*mn-L+1)),q=p+L;return v?[...split(x,y,p,h,R,mn,mx,wide),...split(x+q,y,w-q,h,R,mn,mx,wide)]:[...split(x,y,w,p,R,mn,mx,wide),...split(x,y+q,w,h-q,R,mn,mx,wide)]}
/* 서로 멀리 떨어진 것부터 고름 */
function spread(l,n,c){const o=[l[0]],d=(a,b)=>Math.hypot(c(a)[0]-c(b)[0],c(a)[1]-c(b)[1]);while(o.length<n&&o.length<l.length)o.push(l.filter(q=>!o.includes(q)).sort((a,b)=>Math.min(...o.map(q=>d(b,q)))-Math.min(...o.map(q=>d(a,q))))[0]);return o}
const NEON=['#ff2f9e*','#25e6ff*','#ffd23a*','#8f5bff*','#3dff9a*','#ff6a3a*'];
/* 길을 막는 물건: x,z는 칸의 왼쪽 위, n은 칸마다 다른 0~1 */
const OB={
 vend:(x,z,box,ball,n)=>box(x,z+1,5,4,1,9,(i,y,j)=>j==3?(i==0||i==4||y==1||y==8?'#2b3052':i==3?(y==5?'#ffd23a*':'#3b4270'):NEON[(n*6+y|0)%6]):y==8?NEON[n*6|0]:'#3b4270'),
 bags:(x,z,box,ball,n)=>{ball(x+1.5,2,z+1.5,1.9,'#23263a');ball(x+3.4,2,z+3,1.8,'#2f3350');ball(x+1.6,1.8,z+3.6,1.4,'#1b1e30');ball(x+2.4,3.8,z+2.2,1.2,'#3a3f60')},
 block:(x,z,box)=>{box(x,z+2,5,1,2,6,(i,y)=>(i+y)%4<2?'#ffb52e*':'#1f2235');box(x,z+1,1,3,1,2,'#50567a');box(x+4,z+1,1,3,1,2,'#50567a')},
 sign:(x,z,box,ball,n)=>{const c=NEON[n*6|0];box(x+1,z+1,3,3,1,2,'#2b3052');box(x,z+2,5,1,2,9,(i,y)=>i==0||i==4||y==2||y==8?c:(y*3+i+(n*9|0))%4==0?'#ffffff*':'#191b2e')},
 egg:(x,z,box,ball,n)=>{for(let y=1;y<7;y++){const R=[0,2.3,2.7,2.7,2.3,1.8,1.4][y];box(x,z,5,5,y,y+1,(i,_,j)=>{const d=Math.hypot(i-2,j-2);return d>R?0:y==6?(d<1.1?'#8dff3a*':'#7a5a55'):h2(i+y*3,j+x)>.8?'#8dff3a*':h2(i,j+y)>.5?'#5c4a48':'#4a3b3d'})}box(x,z,1,1,1,2,'#39303a');box(x+4,z+4,1,1,1,2,'#39303a')},
 tank:(x,z,box,ball,n)=>box(x,z,5,5,1,10,(i,y,j)=>{const d=Math.hypot(i-2,j-2);return d>2.5?0:y==1||y==2||y==9?'#59617f':(i==2&&y>3&&y<8)||(y==7&&d<1.5)?'#b6ff7a*':d>1.6?'#1fae7c*':'#137a5c*'}),
 spike:(x,z,box,ball,n)=>{for(const[a,b,h]of[[2,2,9],[1,3,6],[3,1,7],[4,3,5],[0,1,4]])box(x+a,z+b,1,1,1,h,(i,y)=>y==h-1?'#c4ff5a*':y%2?'#3a3346':'#4d4460');box(x+1,z+1,3,3,1,3,'#332c3e')},
 cookie:(x,z,box,ball,n)=>box(x,z,5,5,1,5,(i,y,j)=>{const d=Math.hypot(i-2,j-2);return d>2.6||(i==4&&j<2)?0:y==4&&h2(i+x,j)>.62?'#4a2a1a':y%2?'#c98a4b':'#dba35f'}),
 sugar:(x,z,box)=>{box(x,z,4,4,1,5,(i,y,j)=>h2(i*3+y,j)>.75?'#dfe9f7':'#ffffff');box(x+2,z+2,3,3,5,7,(i,y,j)=>h2(i+y,j)>.6?'#e8effa':'#ffffff')},
 shroom:(x,z,box,ball,n)=>{box(x+2,z+2,1,1,1,6,'#f1e2c4');ball(x+2,6,z+2,2.6,(a,b,c)=>b<6?0:h2(a,c+b)>.7?'#fff4d8*':n>.5?'#38d6c4*':'#ff7a5c*');box(x,z+4,1,1,1,3,'#f1e2c4');box(x+4,z,1,1,1,3,'#38d6c4*')},
 berry:(x,z,box,ball,n)=>{ball(x+2,3,z+2,2.5,(a,b,c)=>h2(a+b,c)>.85?'#ffb0bd':n>.5?'#d9304f':'#7a4fd0');box(x+2,z+2,1,1,5,7,'#4f9a4a')},
 coffin:(x,z,box)=>{box(x,z+1,5,4,1,10,(i,y,j)=>(y>7||y<2)&&(i==0||i==4)?0:j==3?(y==8&&i==2?'#f3d9a0':y>6?(i%2?'#2f62b8':'#f0b93a'):y%2?'#f0b93a':'#2f62b8'):'#c9902c')},
 fire:(x,z,box,ball,n)=>{box(x+1,z+1,3,3,1,2,'#6d4a2c');box(x+2,z+2,1,1,2,4,'#8a5f38');box(x,z,5,5,4,5,(i,y,j)=>Math.hypot(i-2,j-2)>2.5?0:'#b87a34');box(x+1,z+1,3,3,5,6,'#ff7a1e*');box(x+1,z+1,2,2,6,7,'#ffb02e*');box(x+2,z+2,1,1,6,9,'#ffe27a*')},
 statue:(x,z,box)=>{box(x,z,5,5,1,2,'#9c7440');box(x+1,z+1,3,3,2,6,'#2b2a38');box(x+1,z+1,3,3,6,8,(i,y,j)=>j==2&&y==7&&i!=1?'#ffd23a*':'#35344a');box(x+1,z+1,1,1,8,10,'#d9a83a');box(x+3,z+1,1,1,8,10,'#d9a83a');box(x+1,z+3,3,1,5,6,'#d9a83a')},
 papers:(x,z,box,ball,n)=>{const h=6+(n*4|0);box(x,z,5,5,1,h,(i,y,j)=>{const o=y%3==1?1:0;return i<o&&j<o?0:h2(i+y*5,j+x)>.93?'#e0506a':y%2?'#fbfaf3':'#d9d8cf'});box(x+1,z+1,3,2,h,h+1,'#ffe27a')},
 copier:(x,z,box)=>{box(x,z,5,5,1,6,(i,y,j)=>j==4&&y==2?'#565c70':j==4&&y==4&&i==3?'#3dff9a*':'#cfd4e0');box(x,z,5,4,6,7,(i,y,j)=>i<3&&j>0?'#7df0ff*':'#8d94a8')},
 chair:(x,z,box,ball,n)=>{const c=['#3f74d0','#d9506a','#38a07a'][n*3|0];box(x+2,z+2,1,1,1,4,'#444a5e');box(x+1,z+2,3,1,1,2,'#444a5e');box(x+2,z+1,1,3,1,2,'#444a5e');box(x,z,5,5,4,5,c);box(x,z,5,1,5,9,c)},
 water:(x,z,box)=>{box(x+1,z+1,3,3,1,6,(i,y,j)=>j==2&&y==4?(i?'#3f74d0':'#d9506a'):'#eef1f6');box(x+1,z+1,3,3,6,9,'#6fc7ff*')}};
/* tac: 마감요정이 방향을 바꾸는 힘. 좁은 골목은 꺾는 곳이 많아 기본값 40이면 아무도 못 잡아서 맵마다 맞춤 (빠르기는 모두 같음) */
MAPS.push(
{name:'나이트시티',seed:104,tac:65,w:46,h:40,alley:1,sign:1,tree:'lamp',roofKind:'flat',roof:['#4a2a6b','#233a72','#6b2450','#1f5563','#57306b','#5e3a2c'],tun:[[0,5],[1,6],[2,4]],edge:'block',eg:['#1d2040','#262a52','#161833'],
 plan(){const R=rng(this.seed),B=split(3,3,40,34,R,4,8,.62),d=dig(46,40),id=new Int16Array(46*40).fill(-1);d.rect(1,1,44,38);B.forEach(([x,y,w,h],k)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)id[j*46+i]=k});
  const N=['라멘집','오락실','전당포','사이버 클럽','해커의 방','캡슐 호텔','암시장','네온 바'],hs=spread(B.filter(([, ,w,h])=>w>4&&h>3),8,b=>[b[0]+b[2]/2,b[1]+b[3]/2]).map((b,i)=>[N[i],...b,'tblr'[i%4]+'btrl'[i%4]+(i%3?'':'lrbt'[i%4])]);
  this.bid=(x,y)=>id[y*46+x];return{open:(x,y)=>d.open(x,y)&&id[y*46+x]<0,hs}},
 path:(x,y)=>{const v=h2(x*3,y*7);return v>.93?'#8a2f78':v>.86?'#1f7f93':v>.8?'#5a3a9a':null},
 skin(a,y,b,h,n,tx,tz,fp,e){if(y>=h)return 0;const k=this.bid(tx,tz),c=NEON[(k+6)%6],base=['#2a2f5c','#3a2554','#1f3a57','#46264a'][(k+4)%4];if(e&&(y==h-1||h>8&&(y==8||y==3&&k%3==0)))return c;if(y==h-1)return h2(a>>1,b>>1)>.9?'#59608c':'#343a68';return y%4>1&&h2((a>>1)+y*9,(b>>1)+k)>.62?['#ffd98a*','#7df0ff*','#ff9ad0*'][(k+3)%3]:base},
 g:['#33365c','#3a3e68','#2c2f52'],patch:['#4b5290','#5a3f86',.88],wall:['#3a3f70','#2f335e','#474d86'],wallTop:'#25e6ff',leaf:['#ff2f9e','#25e6ff'],leafTop:'#ffffff',pot:['#ff2f9e','#8f5bff','#25e6ff',null],body:['#343a68','#1d2040','#ffd23a*'],inn:{floor:['#4a3f74','#433868','#352c55'],wall:'#5c5794',beam:'#2a2450'},cell:['#3b3470','#ff2f9e*','#2b2f5c'],
 ob:['vend','bags','block','sign'],light:{sky:0xb9a4ff,gr:0x5a2f78,hi:1.75,sun:0xff9ade,si:1.2,bg:0x0d0b22},fall:['#8fd4ff','rain']},
{name:'에일리언 우주기지',seed:117,tac:88,w:46,h:38,alley:1,ring:1,tree:'crystal',roofKind:'dome',dw:'#8dff3a*',roof:['#4b5470','#3f4a5e','#5a4a66','#465a58'],tun:[[0,6],[1,5],[2,4]],edge:'void',eg:['#2b2f45','#3d4460','#20233a'],
 plan(){const d=dig(46,38),R0=7,C=[];for(let r=0;r<3;r++)for(let c=0;c<3;c++)C.push([7.6+c*12.12+(r%2)*6.06,8.4+r*10.5]);
  for(const[x,y]of C){const p=[];for(let k=0;k<7;k++){const a=Math.PI/3*k+Math.PI/6;p.push([x+Math.cos(a)*R0,y+Math.sin(a)*R0])}d.line(p,.98)}
  /* 벌집 바깥으로 도는 좁은 통로 */d.line([[37.9,5],[42.5,5],[42.5,12]],.6);d.line([[37.9,33],[42.5,33],[42.5,24]],.6);d.line([[1.8,12],[1.8,25]],.6);
  const N=['산란실','격리 병동','숙주 보관실','여왕의 방','폐쇄된 함교','실험실','탈출 포드'],hs=[0,2,1,4,6,8,7].map((k,i)=>[N[i],Math.round(C[k][0]-2.5),Math.round(C[k][1]-2),5,4,['tb','lr','br','tblr','lt','rb','tl'][i]]);
  [0,2,1,4,6,8,7].forEach((k,i)=>{const[x,y]=C[k];for(const s of i%2?[0,2,4]:[1,3,5]){const a=Math.PI/3*s;d.line([[x,y],[x+Math.cos(a)*6,y+Math.sin(a)*6]],.6)}});return{open:d.open,hs}},
 path:(x,y)=>h2(x,y*3)>.88?'#3f7a36':h2(x*5,y)>.9?'#54603f':(x+y)%5==0?'#4d5470':null,
 skin(a,y,b,h,n,tx,tz,fp,e){if(n>1)return 0;if(h>10)h=11+(h2(a>>2,b>>2)*4|0);const rib=(a+b)%4==0;if(y>=h)return 0;if(h>10&&y>4&&y<9&&!rib&&h2(a>>3,b>>3)>.45)return 0;return y==h-1?(e&&(a+b)%4<2?'#8dff3a*':rib?'#5f6785':'#474d6b'):rib?'#565d7c':h2(a+y*3,b)>.9?'#6cc22e*':y%2?'#2f3450':'#383e5c'},
 g:['#434960','#4b526b','#3a4056'],patch:['#4f8a3a','#3a6a34',.86],wall:['#3d4460','#2b2f45','#565d7c'],wallTop:'#8dff3a',leaf:['#8dff3a','#5c4a48'],leafTop:'#c4ff5a',pot:['#5c4a48','#4a3b3d','#8dff3a',null],body:['#596080','#2f3450','#8dff3a*'],inn:{floor:['#454b62','#3f4559','#30354a'],wall:'#5b627e',beam:'#2b2f45'},cell:['#3a3350','#8dff3a*','#463d5c'],
 ob:['egg','tank','egg','spike'],light:{sky:0xc4ffd2,gr:0x2f4a48,hi:1.6,sun:0xd8e6ff,si:1.7,bg:0x05070f},fall:['#cfe4ff','star']},
{name:'개미굴',seed:131,tac:90,w:46,h:40,alley:1,ring:1,roofed:'#6b4630',tree:'round',roofKind:'dome',dw:'#ffd98a*',roof:['#9a6238','#86532f','#a8703f','#7a4a34'],tun:[[0,4],[1,5],[2,3]],edge:'hill',eg:['#5f3b27','#704830','#4e2f20'],
 plan(){const R=rng(this.seed),d=dig(46,40),P=[];for(let t=0;t<4000;t++){const p=[2.5+R()*41,2.5+R()*35];if(P.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>6.3))P.push(p)}
  P.forEach((a,i)=>P.forEach((b,j)=>{if(j<=i)return;const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,l=Math.hypot(a[0]-b[0],a[1]-b[1]);if(P.some((q,k)=>k!=i&&k!=j&&Math.hypot(q[0]-mx,q[1]-my)<l/2))return;
   const nx=-(b[1]-a[1])/l,ny=(b[0]-a[0])/l,w=(R()-.5)*3.4,s=R()<.5?0:1.1,pts=[];for(let t=0;t<=10;t++){const u=t/10,k=Math.sin(u*Math.PI)*w+Math.sin(u*Math.PI*2)*s;pts.push([Math.max(1.5,Math.min(44.4,a[0]+(b[0]-a[0])*u+nx*k)),Math.max(1.5,Math.min(38.4,a[1]+(b[1]-a[1])*u+ny*k))])}d.line(pts,R()<.55?1:.6)}));
  const N=['여왕개미 방','알 방','식량 창고','버섯 농장','일개미 숙소','비밀 굴'],hs=spread(P.filter(([x,y])=>x>7&&x<39&&y>6&&y<34).sort((a,b)=>Math.hypot(a[0]-23,a[1]-20)-Math.hypot(b[0]-23,b[1]-20)),6,p=>p).map(([x,y],i)=>[N[i],Math.round(x-3),Math.round(y-2),6,4,['tblr','br','tl','lr','tb','rt'][i]]);return{open:d.open,hs}},
 path:(x,y)=>h2(x*2,y)>.9?'#c79a63':null,
 skin(a,y,b,h,n,tx,tz,fp){const q=fp?h:Math.max(2,h-(n==1&&h2(a>>1,b>>1)>.6?1:0));if(y>=q)return 0;const v=h2((a>>1)+y*5,(b>>1)+(y>>1));return y==q-1&&!fp?(v>.93?'#ece0c4':v>.6?'#8a5a3a':'#7a4d32'):v>.95?'#d9c8a4':v>.9?'#ffb347*':v>.6?'#6b4430':y%4==0?'#52321f':'#5f3b27'},
 g:['#a87848','#b18251','#9b6d3f'],patch:['#c49560','#8a5f38',.78],wall:['#6b4430','#5f3b27','#7a4d32'],wallTop:'#8a5a3a',leaf:['#ff7a5c','#38d6c4'],leafTop:'#fff4d8',pot:['#d9304f','#a82038','#4f9a4a',null],body:['#8a5a3a','#5f3b27','#ffd98a*'],inn:{floor:['#b08050','#a77848','#8a6038'],wall:'#8a5a3a',beam:'#5f3b27'},cell:['#6b4430','#a8703f','#7a4d32'],
 ob:['cookie','sugar','shroom','berry'],light:{sky:0xffe2bd,gr:0x7a4a2a,hi:1.8,sun:0xffc98a,si:1.7,bg:0x2a1810},fall:null},
{name:'파라오의 미로',seed:149,tac:68,w:46,h:40,alley:1,roofed:'#8a6236',tree:'cactus',roofKind:'step',roof:['#e0b060','#d09a48','#c98a3f','#e6bd74'],tun:[[0,2],[0,5],[1,4],[3,6]],edge:'hill',eg:['#b88a4e','#c99a5c','#a67a42'],
 plan(){const d=dig(46,40),fr=(q,t)=>{const w=46-q*2,h=40-q*2;d.rect(q,q,w,t);d.rect(q,q+h-t,w,t);d.rect(q,q,t,h);d.rect(q+w-t,q,t,h)};fr(1,2);fr(8,1);fr(14,2);d.rect(17,17,12,6);
  /* 고리와 고리를 잇는 샛길: 서로 엇갈리게 */
  for(const[x,y,w,h]of[[6,3,1,5],[17,3,1,5],[29,3,1,5],[38,3,1,5],[11,32,1,5],[23,32,1,5],[34,32,1,5],[3,12,5,1],[3,26,5,1],[38,9,5,1],[38,21,5,1],[38,33,5,1],[12,9,1,5],[25,9,1,5],[33,9,1,5],[14,26,1,5],[21,26,1,5],[31,26,1,5],[9,16,5,1],[9,24,5,1],[32,18,5,1],[32,27,5,1],[21,16,1,1],[27,23,1,1],[16,21,1,1],[29,18,1,1],[8,31,1,6],[37,3,1,6]])d.rect(x,y,w,h);
  /* 막힌 벽 속을 한 번 더 파서 갈림길을 늘림 */
  for(const[x,y,w,h]of[[17,5,12,1],[11,34,12,1],[5,12,1,14],[40,21,1,12],[25,11,8,1],[14,28,7,1],[11,16,1,8],[34,18,1,9]])d.rect(x,y,w,h);
  return{open:d.open,hs:[['파라오의 방',18,18,10,4,'tblr'],['보물 창고',8,3,8,5,'tb'],['미라의 방',30,3,7,5,'bl'],['함정의 방',24,32,9,5,'tbl'],['제물의 방',3,27,5,8,'rl'],['별의 방',38,10,5,10,'lt'],['저주의 방',22,26,8,5,'tb']]}},
 path:(x,y)=>(x+y)%7==0&&h2(x,y)>.4?'#cf9f58':h2(x*3,y)>.93?'#8a6236':null,
 skin(a,y,b,h,n){if(y>=h)return 0;const r=y%3==0,v=h2(((a+b+(y/3|0)*2)/5|0)*3,y/3|0);if(y==h-1)return n==1&&(a+b)%6<2?'#f6d48c':'#d9ae68';if(h>10&&(y==7||y==8))return(a+b)%4==0?'#2f62b8':(a+b)%4==2?'#c0452e':'#f0c25a';return r?'#96692f':v>.5?'#c4924e':'#b88644'},
 g:['#d9b070','#e0b87a','#cfa562'],patch:['#e8c78e','#b98d50',.85],wall:['#b88644','#96692f','#c4924e'],wallTop:'#e0b86c',leaf:['#ff7a1e','#2f62b8'],leafTop:'#ffe27a',pot:['#c0452e','#a03520','#f0c25a',null],body:['#c9964f','#8a5f2c','#ffb02e*'],inn:{floor:['#c9994f','#c09048','#9f7434'],wall:'#d9ae68',beam:'#7a5426'},cell:['#b88644','#2f62b8','#d9ae68'],
 ob:['coffin','fire','statue','fire'],light:{sky:0xffe0ae,gr:0x8a5a28,hi:1.7,sun:0xffcf80,si:2,bg:0x2e1c0c},fall:['#ffcf80','spark']},
{name:'마감 전날 사무실',seed:158,tac:68,w:46,h:40,alley:1,low:1,fh:11,roofed:'#dfe4ec',panels:1,tree:'round',roofKind:'flat',roof:['#5b7fae','#6f8f7a','#a87a6a','#7a6fa8'],tun:[[0,5],[1,4],[2,3]],edge:'block',eg:['#7b8fa8','#8a9db5','#6c7f98'],
 plan(){const R=rng(this.seed),d=dig(46,40),A=15,B=13,H=[['대표실',6,5,3,2,'tblr'],['회의실',2,1,3,2,'br'],['서버실',11,2,2,2,'lb'],['탕비실',1,8,3,2,'tr'],['자료실',11,8,3,2,'tl'],['야근 수면실',6,10,3,2,'tl']],no=new Uint8Array(A*B),seen=new Uint8Array(A*B),deg=new Uint8Array(A*B),D=[[1,0],[0,1],[-1,0],[0,-1]],cut=new Set();
  for(const[,x,y,w,h]of H)for(let j=0;j<h;j++)for(let i=0;i<w;i++)no[(y+j)*A+x+i]=1;const ok=(x,y)=>x>=0&&y>=0&&x<A&&y<B&&!no[y*A+x];
  for(let y=0;y<B;y++)for(let x=0;x<A;x++)if(ok(x,y))d.rect(1+x*3,1+y*3,2,2);
  const join=(x,y,k)=>{const[a,b]=D[k],key=[x*2+a,y*2+b].join();if(cut.has(key))return;cut.add(key);deg[y*A+x]++;deg[(y+b)*A+x+a]++;a?d.rect(1+(a>0?x:x-1)*3+2,1+y*3,1,2):d.rect(1+x*3,1+(b>0?y:y-1)*3+2,2,1)};
  const st=[[0,0]];seen[0]=1;while(st.length){const[x,y]=st[st.length-1],o=[0,1,2,3].filter(k=>ok(x+D[k][0],y+D[k][1])&&!seen[(y+D[k][1])*A+x+D[k][0]]);if(!o.length){st.pop();continue}const k=o[R()*o.length|0],n=[x+D[k][0],y+D[k][1]];join(x,y,k);seen[n[1]*A+n[0]]=1;st.push(n)}
  /* 막다른 곳은 옆 칸과 뚫고, 군데군데 더 뚫어서 돌아 나갈 길을 만듦 */
  for(let y=0;y<B;y++)for(let x=0;x<A;x++)if(ok(x,y)&&(deg[y*A+x]<2||R()<.1)){const o=[0,1,2,3].filter(k=>ok(x+D[k][0],y+D[k][1])&&!cut.has([x*2+D[k][0],y*2+D[k][1]].join()));if(o.length)join(x,y,o[R()*o.length|0])}
  const hs=H.map(([n,x,y,w,h,s])=>[n,x*3,y*3,w*3+1,h*3+1,s]);return{open:d.open,hs}},
 path:(x,y)=>h2(x,y*2)>.95?'#f4f2ea':(x+y)%2?'#7d8aa3':null,
 skin(a,y,b,h,n,tx,tz){if(y>=h)return 0;const k=(tx/7|0)+(tz/7|0)*3;if(y==h-1)return'#e9edf3';if(y<2)return'#5d6980';const v=h2((a+b)>>1,y>>1);return v>.93?['#ffe27a','#ff9ab0','#9fe0a8'][(a+b)%3]:['#8fa6c4','#a3b6a4','#c0a8a0'][k%3]},
 g:['#75829b','#7b88a1','#6f7c94'],patch:['#8390a8','#6a7690',.9],wall:['#8fa6c4','#5d6980','#a3b6a4'],wallTop:'#e9edf3',leaf:['#fbfaf3','#ffe27a'],leafTop:'#ffffff',pot:['#cfd4e0','#8d94a8','#3f74d0',null],body:['#dfe4ec','#5d6980','#bfe6ff*'],inn:{floor:['#a9927a','#a08a72','#87735e'],wall:'#e6e9ef',beam:'#5d6980'},cell:['#8fa6c4','#e9edf3','#5d6980'],
 ob:['papers','copier','chair','water','papers'],light:{sky:0xf4f8ff,gr:0x7a8296,hi:1.9,sun:0xfffaf0,si:1.7,bg:0x2a3040},fall:null});
const mapC=[];
/* ter: 0 바닥, 1 맵 바깥, 2 물, 3 언덕 턱, 4 다리(걸을 수 있음) */
function genMap(k){if(mapC[k])return mapC[k];const M=MAPS[k];if(M.plan&&!M.hs)Object.assign(M,M.plan());const AL=M.alley,s=new Uint8Array(W*H).fill(1),ter=new Uint8Array(W*H),I=(x,y)=>y*W+x,reg=[{n:'밖',x:0,y:0,w:M.w,h:M.h}],props=[],houses=[],doors=[],bad=[];
  const fill=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)s[I(i,j)]=1},put=(t,x,y,w=1,h=1,o)=>{props.push({t,x,y,w,h,...o});fill(x,y,w,h)};
  const link=(ax,ay,ad,bx,by,bd,c,tun)=>{const a={x:ax,y:ay,d:ad,c,tun},b={x:bx,y:by,d:bd,c,tun};a.to=b;b.to=a;doors.push(a,b)};
  const R=rng(M.seed),ri=(a,b)=>a+Math.floor(R()*(b-a+1)),keep=new Set(),used={},free=(x,y,w,h,m)=>{for(let j=y-m;j<y+h+m;j++)for(let i=x-m;i<x+w+m;i++)if(i<0||j<0||i>=W||j>=H||s[I(i,j)]||keep.has(I(i,j)))return false;return true};
  /* 땅 */
  for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++){const c=I(x,y),rim=x<1||y<1||x>=M.w-1||y>=M.h-1;if(rim||!M.open(x,y))ter[c]=1;else if(M.wet&&M.wet(x,y))ter[c]=2;else if(M.ridge&&M.ridge(x,y))ter[c]=3;else{s[c]=0;if(M.bridge&&M.bridge(x,y))ter[c]=4}}
  /* 골목 맵: 집 자리는 비우고, ring이면 집을 한 칸 골목으로 두름 */
  if(AL)M.hs.forEach(([,x,y,w,h])=>{for(let j=y-1;j<=y+h;j++)for(let i=x-1;i<=x+w;i++){const b=i<x||j<y||i>=x+w||j>=y+h;if(!b)ter[I(i,j)]=0;else if(M.ring&&i>0&&j>0&&i<M.w-1&&j<M.h-1)s[I(i,j)]=ter[I(i,j)]=0}});
  /* 집 */
  M.hs.forEach(([n,x,y,w,h],i)=>{for(let b=y-1;b<=y+h;b++)for(let a=x-1;a<=x+w;a++)if(!AL&&s[I(a,b)])bad.push(n+' '+a+','+b)});
  M.hs.forEach(([n,x,y,w,h],i)=>{houses.push({x,y,w,h,n,c:M.roof[i%M.roof.length]});fill(x,y,w,h);const rw=Math.min(19,Math.max(13,w+6)),rh=Math.min(13,Math.max(10,h+5)),r={n,x:48+(i%3)*20,y:(i/3|0)*14,w:rw,h:rh,in:1};reg.push(r);for(let b=1;b<rh-1;b++)for(let a=1;a<rw-1;a++)s[I(r.x+a,r.y+b)]=0;
    /* 골목 맵은 방 안도 좁은 골목 */
    if(AL){split(r.x+2,r.y+2,rw-4,rh-4,R,2,4,.3).forEach(q=>put('cell',...q));return}
    /* 방 모양: 네모, ㄱ자, ㄷ자, 십자 */
    const nk=(a,b,w,h)=>put('notch',r.x+a,r.y+b,w,h),a=ri(3,4),b=ri(3,Math.min(4,rh-8+1)),q=(i+M.seed)%5;
    if(q==0)nk(rw-1-a,1,a,b);if(q==1){nk(1,1,a,b);nk(rw-1-a,rh-1-b,a,b)}if(q==2)nk((rw>>1)-2,1,4,b);if(q==3){for(const[x0,y0]of[[1,1],[rw-3,1],[1,rh-3],[rw-3,rh-3]])nk(x0,y0,2,2)}if(q==4)nk(1,rh-1-b,a+1,b)});
  const inside=(i,sd0,want)=>{const r=reg[i+1];for(const sd of[sd0,...'lrtb'].filter((v,k,a)=>a.indexOf(v)==k)){const u=used[i+sd]=used[i+sd]||[],n=sd=='t'||sd=='b'?r.w:r.h,at=v=>sd=='t'?[r.x+v,r.y+1,'u']:sd=='b'?[r.x+v,r.y+r.h-2,'d']:sd=='l'?[r.x+1,r.y+v,'l']:[r.x+r.w-2,r.y+v,'r'];
    const ok=v=>{if(v<1||v>n-2||u.some(q=>Math.abs(q-v)<3))return false;const[x,y]=at(v);if(s[I(x,y)]||keep.has(I(x,y)))return false;const[dx,dy]=sd=='t'||sd=='b'?[1,0]:[0,1];return!s[I(x+dx,y+dy)]&&!s[I(x-dx,y-dy)]};
    for(let d=0;d<n;d++)for(const v of[want+d,want-d])if(ok(v)){u.push(v);const a=at(v);keep.add(I(a[0],a[1]));return a}}bad.push('문 자리 없음 '+r.n+sd0);return[r.x+2,r.y+2,'u']};
  M.hs.forEach(([,x,y,w,h,sds],i)=>{for(const sd of sds){const hz=sd=='t'||sd=='b',v0=hz?ri(1,w-2):ri(1,h-2),pad=v=>sd=='b'?[x+v,y+h,'u']:sd=='t'?[x+v,y-1,'d']:sd=='l'?[x-1,y+v,'r']:[x+w,y+v,'l'],r=reg[i+1];let v=v0;if(AL){const n=hz?w:h,ok=[...Array(n).keys()].filter(q=>{const[a,b]=pad(q);return!s[I(a,b)]&&!keep.has(I(a,b))}).sort((a,b)=>Math.abs(a-v0)-Math.abs(b-v0));if(!ok.length){bad.push('바깥 문 자리 없음 '+r.n+sd);continue}v=ok[0]}const o=pad(v);link(...o,...inside(i,sd,Math.round((v+.5)/(hz?w:h)*(hz?r.w:r.h))),DCOL[sd]);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)keep.add(I(o[0]+a,o[1]+b))}});
  M.tun.forEach(([a,b],i)=>link(...inside(a,'l',ri(2,8)),...inside(b,'r',ri(2,8)),TUN[i],1));
  /* 다리 앞은 비워 둠 */
  for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++)if(ter[I(x,y)]==4)for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)keep.add(I(x+a,y+b));
  /* 골목 맵: 길이 끊기지 않는 자리에만 장애물. 둘레의 빈칸이 한 줄로 이어져 있으면 막아도 돌아갈 수 있음 */
  if(AL){const RG=[-W,1-W,1,W+1,W,W-1,-1,-W-1],l=[];for(let c=0;c<W*H;c++)if(!s[c])l.push([R(),c]);l.sort((a,b)=>a[0]-b[0]);const no=new Set();let n=0;for(const[,c]of l){if(no.has(c)||keep.has(c))continue;const f=RG.map(d=>!s[c+d]);let runs=0;for(let i=0;i<8;i++)if(f[i]&&!f[(i+7)%8]){let o=false;for(let j=i;f[j%8]&&j<i+8;j++)if(j%2==0)o=true;if(o)runs++}if(runs!=1||f.filter((v,i)=>v&&i%2==0).length<2)continue;put('ob',c%W,c/W|0,1,1,{k:M.ob[n++%M.ob.length]});for(let a=-2;a<3;a++)for(let b=-2;b<3;b++)no.add(c+a*W+b)}}
  /* 맵마다 다른 구조물 */
  if(M.arcs)for(const[cx,cy,rx,ry]of M.arcs)for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const e=el(x,y,cx,cy,rx,ry),t=1/Math.min(rx,ry);if(e<1&&e>(1-t*1.25)**2&&y<cy-1&&Math.abs(x-cx+.5)>1.4&&!s[I(x,y)]&&!keep.has(I(x,y)))put('wall',x,y)}
  if(M.pillars){const[a,b,w,h,st]=M.pillars;for(let y=b;y<b+h;y+=st)for(let x=a;x<a+w;x+=st)if(free(x,y,1,1,1))put('pillar',x,y)}
  let n=0;if(!AL){const big=M.edge=='block'?56:M.edge=='void'?120:78;for(let t=0;t<900&&n<M.w*M.h/big;t++){const l=ri(2,5),v=R()<.5,w=v?1:l,h=v?l:1,x=ri(1,M.w-2-w),y=ri(1,M.h-2-h);if(free(x,y,w,h,t<600?2:1)){put('wall',x,y,w,h);n++;if(R()<.4&&l>2){const[a,b]=v?[x+1,y]:[x,y+1];if(free(a+(v?1:0),b+(v?0:1),1,1,1)&&!s[I(a,b)]&&!keep.has(I(a,b)))put('wall',a,b)}}}
  n=0;for(let t=0;t<700&&n<M.w*M.h/95;t++){const x=ri(1,M.w-2),y=ri(1,M.h-2);if(free(x,y,1,1,1)){put('tree',x,y);n++}}
  n=0;for(let t=0;t<300&&n<6;t++){const w=ri(1,2),x=ri(1,M.w-3),y=ri(1,M.h-2);if(free(x,y,w,1,1)){put('jar',x,y,w,1);n++}}}
  /* 막다른 칸과 갈 수 없는 칸은 메움 */
  const pads=new Set(doors.map(d=>I(d.x,d.y))),N=[1,-1,W,-W];for(let go=true;go;){go=false;for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const c=I(x,y);if(!s[c]&&!pads.has(c)&&N.filter(d=>!s[c+d]).length<2){s[c]=1;if(ter[c]!=2)ter[c]=AL||M.edge=='sea'||M.edge=='void'?1:3;go=true}}}
  const D=new Map(doors.map(d=>[I(d.x,d.y),I(d.to.x,d.to.y)])),seen=new Uint8Array(W*H),st=[I(doors[0].x,doors[0].y)];while(st.length){const c=st.pop();if(seen[c]||s[c])continue;seen[c]=1;for(const d of N)st.push(c+d);if(D.has(c))st.push(D.get(c))}
  for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const c=I(x,y);if(!s[c]&&!seen[c]){s[c]=1;ter[c]=AL||M.edge=='sea'||M.edge=='void'?1:3}}
  let sp=null,bd=1e9;for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++)if(!s[I(x,y)]){const d=Math.hypot(x-M.w/2,y-M.h/2);if(d<bd){bd=d;sp=[x+.5,y+.5]}}
  reg.forEach((r,i)=>{if(!i||AL)return;const bag=[...M.fur];let c=0;const sx=M.special&&M.special[i-1];for(let t=0;t<300&&c<r.w*r.h/17;t++){const ty=sx&&!c&&t<60?sx:bag[(c+i+(t>120?ri(0,6):0))%bag.length],[w,h]=FUR[ty][ri(0,FUR[ty].length-1)],x=r.x+ri(2,r.w-2-w),y=r.y+ri(2,r.h-2-h);if(x+w>r.x+r.w-2||y+h>r.y+r.h-2)continue;if(free(x,y,w,h,1)){put(ty,x,y,w,h);c++}}});
  /* 바깥 언덕과 울타리에 심는 나무 (모양만) */
  if(!AL&&(M.edge=='hill'||M.edge=='hedge'))for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++)if(ter[I(x,y)]==1&&R()<.13&&(x+y)%2)props.push({t:'etree',x,y,w:1,h:1});
  doors.forEach(d=>d.i=I(d.x,d.y));return mapC[k]={k,M,s,ter,reg,props,houses,doors,sp,bad}}
const EDGE={hill:M=>M.eg[0],hedge:M=>M.eg[0],block:M=>M.eg[0],sea:(M,y)=>y<3?M.eg[0]:M.water[0],void:()=>'#0b0c1c'};
function mapThumb(c,k){const q=c.getContext('2d'),w=c.width,h=c.height;q.fillStyle='#1a1d33';q.fillRect(0,0,w,h);if(!k){q.fillStyle='#f6ead2';q.font='800 '+h*.62+'px sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillText('?',w/2,h*.54);return}
  const m=genMap(k-1),M=m.M,z=Math.min(w/M.w,h/M.h);q.save();q.translate((w-M.w*z)/2,(h-M.h*z)/2);q.scale(z,z);for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++){const t=m.ter[y*W+x];q.fillStyle=t==1?EDGE[M.edge](M,y):t==2?M.water[0]:t==3?M.eg[1]:t==4?M.plank[0]:M.path&&M.path(x,y)||M.g[0];q.fillRect(x,y,1.06,1.06)}for(const p of m.props)if(p.x<M.w&&p.t!='etree'&&p.t!='notch'){q.fillStyle=p.t=='wall'||p.t=='pillar'?M.wallTop:p.t=='tree'||p.t=='ob'?M.leaf[0]:M.pot[0];q.fillRect(p.x,p.y,p.w,p.h)}for(const o of m.houses){q.fillStyle=o.c;q.fillRect(o.x,o.y,o.w,o.h);q.fillStyle='rgba(255,255,255,.2)';q.fillRect(o.x,o.y+o.h/2-.25,o.w,.5)}for(const d of m.doors)if(d.x<M.w&&!d.tun){q.fillStyle=d.c;q.fillRect(d.x,d.y,1,1)}q.restore()}
if(typeof module!='undefined')module.exports={genMap,MAPS,OB,W,H};
