'use strict';
/* 맵 8개. 집과 길목은 정해 두고, 담과 가구는 번호로 섞어서 늘 같은 모양이 나오게 함 */
const W=108,H=42,FUR={chest:[[3,1],[2,1]],quilt:[[3,2],[2,3]],table:[[2,2],[3,2]],screen:[[4,1],[3,1]],desk:[[2,1]],jar:[[2,1],[1,2]],sack:[[2,2],[2,1]],drum:[[3,2]],amp:[[2,1],[1,1]],piano:[[3,2]],couch:[[3,1],[1,3]],shelf:[[4,1],[3,1]],crate:[[2,2],[1,2]],plant:[[1,1]],rack:[[1,3],[2,1]],mill:[[3,3]]};
/* 땅 모양을 만드는 도구 */
const NZ=(x,y)=>nz(x,y);
const el=(x,y,cx,cy,rx,ry)=>((x+.5-cx)/rx)**2+((y+.5-cy)/ry)**2,bx=(x,y,a,b,w,h)=>x>=a&&x<a+w&&y>=b&&y<b+h;
const nz=(x,y)=>Math.sin(x*.55+1.3)*Math.cos(y*.47)+Math.sin((x+y)*.31)*.7+Math.sin((x-y)*.23+2)*.6;
const DCOL={b:'#ffd166',t:'#b8f28c',l:'#7bdff2',r:'#ff8fa3'},TUN=['#d2a8ff','#ffb067','#ff7ad9'];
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
const mapC=[];
/* ter: 0 바닥, 1 맵 바깥, 2 물, 3 언덕 턱, 4 다리(걸을 수 있음) */
function genMap(k){if(mapC[k])return mapC[k];const M=MAPS[k],s=new Uint8Array(W*H).fill(1),ter=new Uint8Array(W*H),I=(x,y)=>y*W+x,reg=[{n:'밖',x:0,y:0,w:M.w,h:M.h}],props=[],houses=[],doors=[],bad=[];
  const fill=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)s[I(i,j)]=1},put=(t,x,y,w=1,h=1,o)=>{props.push({t,x,y,w,h,...o});fill(x,y,w,h)};
  const link=(ax,ay,ad,bx,by,bd,c,tun)=>{const a={x:ax,y:ay,d:ad,c,tun},b={x:bx,y:by,d:bd,c,tun};a.to=b;b.to=a;doors.push(a,b)};
  const R=rng(M.seed),ri=(a,b)=>a+Math.floor(R()*(b-a+1)),keep=new Set(),used={},free=(x,y,w,h,m)=>{for(let j=y-m;j<y+h+m;j++)for(let i=x-m;i<x+w+m;i++)if(i<0||j<0||i>=W||j>=H||s[I(i,j)]||keep.has(I(i,j)))return false;return true};
  /* 땅 */
  for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++){const c=I(x,y),rim=x<1||y<1||x>=M.w-1||y>=M.h-1;if(rim||!M.open(x,y))ter[c]=1;else if(M.wet&&M.wet(x,y))ter[c]=2;else if(M.ridge&&M.ridge(x,y))ter[c]=3;else{s[c]=0;if(M.bridge&&M.bridge(x,y))ter[c]=4}}
  /* 집 */
  M.hs.forEach(([n,x,y,w,h],i)=>{for(let b=y-1;b<=y+h;b++)for(let a=x-1;a<=x+w;a++)if(s[I(a,b)])bad.push(n+' '+a+','+b)});
  M.hs.forEach(([n,x,y,w,h],i)=>{houses.push({x,y,w,h,n,c:M.roof[i%M.roof.length]});fill(x,y,w,h);const rw=Math.min(19,Math.max(13,w+6)),rh=Math.min(13,Math.max(10,h+5)),r={n,x:48+(i%3)*20,y:(i/3|0)*14,w:rw,h:rh,in:1};reg.push(r);for(let b=1;b<rh-1;b++)for(let a=1;a<rw-1;a++)s[I(r.x+a,r.y+b)]=0;
    /* 방 모양: 네모, ㄱ자, ㄷ자, 십자 */
    const nk=(a,b,w,h)=>put('notch',r.x+a,r.y+b,w,h),a=ri(3,4),b=ri(3,Math.min(4,rh-8+1)),q=(i+M.seed)%5;
    if(q==0)nk(rw-1-a,1,a,b);if(q==1){nk(1,1,a,b);nk(rw-1-a,rh-1-b,a,b)}if(q==2)nk((rw>>1)-2,1,4,b);if(q==3){for(const[x0,y0]of[[1,1],[rw-3,1],[1,rh-3],[rw-3,rh-3]])nk(x0,y0,2,2)}if(q==4)nk(1,rh-1-b,a+1,b)});
  const inside=(i,sd0,want)=>{const r=reg[i+1];for(const sd of[sd0,...'lrtb'].filter((v,k,a)=>a.indexOf(v)==k)){const u=used[i+sd]=used[i+sd]||[],n=sd=='t'||sd=='b'?r.w:r.h,at=v=>sd=='t'?[r.x+v,r.y+1,'u']:sd=='b'?[r.x+v,r.y+r.h-2,'d']:sd=='l'?[r.x+1,r.y+v,'l']:[r.x+r.w-2,r.y+v,'r'];
    const ok=v=>{if(v<1||v>n-2||u.some(q=>Math.abs(q-v)<3))return false;const[x,y]=at(v);if(s[I(x,y)]||keep.has(I(x,y)))return false;const[dx,dy]=sd=='t'||sd=='b'?[1,0]:[0,1];return!s[I(x+dx,y+dy)]&&!s[I(x-dx,y-dy)]};
    for(let d=0;d<n;d++)for(const v of[want+d,want-d])if(ok(v)){u.push(v);const a=at(v);keep.add(I(a[0],a[1]));return a}}bad.push('문 자리 없음 '+r.n+sd0);return[r.x+2,r.y+2,'u']};
  M.hs.forEach(([,x,y,w,h,sds],i)=>{for(const sd of sds){const hz=sd=='t'||sd=='b',v=hz?ri(1,w-2):ri(1,h-2),o=sd=='b'?[x+v,y+h,'u']:sd=='t'?[x+v,y-1,'d']:sd=='l'?[x-1,y+v,'r']:[x+w,y+v,'l'],r=reg[i+1];link(...o,...inside(i,sd,Math.round((v+.5)/(hz?w:h)*(hz?r.w:r.h))),DCOL[sd]);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)keep.add(I(o[0]+a,o[1]+b))}});
  M.tun.forEach(([a,b],i)=>link(...inside(a,'l',ri(2,8)),...inside(b,'r',ri(2,8)),TUN[i],1));
  /* 다리 앞은 비워 둠 */
  for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++)if(ter[I(x,y)]==4)for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)keep.add(I(x+a,y+b));
  /* 맵마다 다른 구조물 */
  if(M.arcs)for(const[cx,cy,rx,ry]of M.arcs)for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const e=el(x,y,cx,cy,rx,ry),t=1/Math.min(rx,ry);if(e<1&&e>(1-t*1.25)**2&&y<cy-1&&Math.abs(x-cx+.5)>1.4&&!s[I(x,y)]&&!keep.has(I(x,y)))put('wall',x,y)}
  if(M.pillars){const[a,b,w,h,st]=M.pillars;for(let y=b;y<b+h;y+=st)for(let x=a;x<a+w;x+=st)if(free(x,y,1,1,1))put('pillar',x,y)}
  let n=0;const big=M.edge=='block'?56:M.edge=='void'?120:78;for(let t=0;t<900&&n<M.w*M.h/big;t++){const l=ri(2,5),v=R()<.5,w=v?1:l,h=v?l:1,x=ri(1,M.w-2-w),y=ri(1,M.h-2-h);if(free(x,y,w,h,t<600?2:1)){put('wall',x,y,w,h);n++;if(R()<.4&&l>2){const[a,b]=v?[x+1,y]:[x,y+1];if(free(a+(v?1:0),b+(v?0:1),1,1,1)&&!s[I(a,b)]&&!keep.has(I(a,b)))put('wall',a,b)}}}
  n=0;for(let t=0;t<700&&n<M.w*M.h/95;t++){const x=ri(1,M.w-2),y=ri(1,M.h-2);if(free(x,y,1,1,1)){put('tree',x,y);n++}}
  n=0;for(let t=0;t<300&&n<6;t++){const w=ri(1,2),x=ri(1,M.w-3),y=ri(1,M.h-2);if(free(x,y,w,1,1)){put('jar',x,y,w,1);n++}}
  /* 막다른 칸과 갈 수 없는 칸은 메움 */
  const pads=new Set(doors.map(d=>I(d.x,d.y))),N=[1,-1,W,-W];for(let go=true;go;){go=false;for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const c=I(x,y);if(!s[c]&&!pads.has(c)&&N.filter(d=>!s[c+d]).length<2){s[c]=1;if(ter[c]!=2)ter[c]=M.edge=='sea'||M.edge=='void'?1:3;go=true}}}
  const D=new Map(doors.map(d=>[I(d.x,d.y),I(d.to.x,d.to.y)])),seen=new Uint8Array(W*H),st=[I(doors[0].x,doors[0].y)];while(st.length){const c=st.pop();if(seen[c]||s[c])continue;seen[c]=1;for(const d of N)st.push(c+d);if(D.has(c))st.push(D.get(c))}
  for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++){const c=I(x,y);if(!s[c]&&!seen[c]){s[c]=1;ter[c]=M.edge=='sea'||M.edge=='void'?1:3}}
  let sp=null,bd=1e9;for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++)if(!s[I(x,y)]){const d=Math.hypot(x-M.w/2,y-M.h/2);if(d<bd){bd=d;sp=[x+.5,y+.5]}}
  reg.forEach((r,i)=>{if(!i)return;const bag=[...M.fur];let c=0;const sx=M.special&&M.special[i-1];for(let t=0;t<300&&c<r.w*r.h/17;t++){const ty=sx&&!c&&t<60?sx:bag[(c+i+(t>120?ri(0,6):0))%bag.length],[w,h]=FUR[ty][ri(0,FUR[ty].length-1)],x=r.x+ri(2,r.w-2-w),y=r.y+ri(2,r.h-2-h);if(x+w>r.x+r.w-2||y+h>r.y+r.h-2)continue;if(free(x,y,w,h,1)){put(ty,x,y,w,h);c++}}});
  /* 바깥 언덕과 울타리에 심는 나무 (모양만) */
  if(M.edge=='hill'||M.edge=='hedge')for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++)if(ter[I(x,y)]==1&&R()<.13&&(x+y)%2)props.push({t:'etree',x,y,w:1,h:1});
  doors.forEach(d=>d.i=I(d.x,d.y));return mapC[k]={k,M,s,ter,reg,props,houses,doors,sp,bad}}
const EDGE={hill:M=>M.eg[0],hedge:M=>M.eg[0],block:M=>M.eg[0],sea:(M,y)=>y<3?M.eg[0]:M.water[0],void:()=>'#0b0c1c'};
function mapThumb(c,k){const q=c.getContext('2d'),w=c.width,h=c.height;q.fillStyle='#1a1d33';q.fillRect(0,0,w,h);if(!k){q.fillStyle='#f6ead2';q.font='800 '+h*.62+'px sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillText('?',w/2,h*.54);return}
  const m=genMap(k-1),M=m.M,z=Math.min(w/M.w,h/M.h);q.save();q.translate((w-M.w*z)/2,(h-M.h*z)/2);q.scale(z,z);for(let y=0;y<M.h;y++)for(let x=0;x<M.w;x++){const t=m.ter[y*W+x];q.fillStyle=t==1?EDGE[M.edge](M,y):t==2?M.water[0]:t==3?M.eg[1]:t==4?M.plank[0]:M.path&&M.path(x,y)||M.g[0];q.fillRect(x,y,1.06,1.06)}for(const p of m.props)if(p.x<M.w&&p.t!='etree'&&p.t!='notch'){q.fillStyle=p.t=='wall'||p.t=='pillar'?M.wallTop:p.t=='tree'?M.leaf[0]:M.pot[0];q.fillRect(p.x,p.y,p.w,p.h)}for(const o of m.houses){q.fillStyle=o.c;q.fillRect(o.x,o.y,o.w,o.h);q.fillStyle='rgba(255,255,255,.2)';q.fillRect(o.x,o.y+o.h/2-.25,o.w,.5)}for(const d of m.doors)if(d.x<M.w&&!d.tun){q.fillStyle=d.c;q.fillRect(d.x,d.y,1,1)}q.restore()}
if(typeof module!='undefined')module.exports={genMap,MAPS,W,H};
