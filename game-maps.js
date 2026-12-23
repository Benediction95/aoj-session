'use strict';
/* 맵 8개. 집과 길목은 정해 두고, 담과 가구는 번호로 섞어서 늘 같은 모양이 나오게 함 */
const W=108,H=42,FUR={chest:[[3,1],[2,1]],quilt:[[3,2],[2,3]],table:[[2,2],[3,2]],screen:[[4,1],[3,1]],desk:[[2,1]],jar:[[2,1],[1,2]],sack:[[2,2],[2,1]],drum:[[3,2]],amp:[[2,1],[1,1]],piano:[[3,2]],couch:[[3,1],[1,3]],shelf:[[4,1],[3,1]],crate:[[2,2],[1,2]],plant:[[1,1]],rack:[[1,3],[2,1]]};
const DCOL={b:'#ffd166',t:'#b8f28c',l:'#7bdff2',r:'#ff8fa3'},TUN=['#d2a8ff','#ffb067','#ff7ad9'];
const WARM={floor:['#dcae66','#d4a259','#b9863f'],wall:'#f3e8cc',beam:'#7a4e30'};
const MAPS=[
{name:'눈 오는 한옥마을',fixed:1,w:46,h:30,tree:'pine',roofKind:'gable',roof:['#48527c','#6b4a5e','#3f6468','#5d5a3f','#7a4a3c','#4a4470'],roofTop:['#e7eefb','#f4f8ff'],
 g:['#7d7a88','#8d8a96','#6f6c7a'],patch:['#e9effb','#dbe4f5',.74],wall:['#6d6979','#5c5968','#7d798a'],wallTop:'#eef3fc',leaf:['#2f5f50','#3a705d'],leafTop:'#eef3fc',pot:['#8a5733','#6d4126','#54301b','#eef3fc'],body:['#efe3c9','#6b4028','#ffdf8f'],inn:WARM,
 light:{sky:0xb9c8ff,gr:0x4a4a78,hi:1.65,sun:0xe6eaff,si:1.8,bg:0x1c2040},fall:['#ffffff','snow']},
{name:'네온 합주실 골목',seed:21,w:46,h:28,tree:'lamp',roofKind:'flat',roof:['#3b3f5c','#50375e','#2f5160','#5a3f46','#44406a','#33505a'],
 hs:[['악기점',4,4,8,6,'br'],['합주실',17,4,10,6,'tblr'],['녹음실',33,4,8,5,'bl'],['편의점',5,17,7,6,'tr'],['라이브 클럽',18,16,11,7,'tblr'],['노래방',35,16,7,6,'tl']],tun:[[0,4],[2,3]],
 g:['#4a4c5e','#515468','#434557'],patch:['#6b6f8c','#5d6180',.86],wall:['#c2603a','#a84e30','#8f4229'],wallTop:'#e08a52',leaf:['#ffe9a0','#ffd45e'],leafTop:'#fff6cf',pot:['#4f7f95','#3e677b','#2c4b5b',null],body:['#6d7090','#3a3c55','#7df0ff'],inn:{floor:['#6d5d74','#645569','#54465a'],wall:'#8f8aa6',beam:'#3d3950'},
 fur:['drum','amp','piano','couch','rack','table','amp'],light:{sky:0xb7a9ff,gr:0x5a3f78,hi:1.7,sun:0xffc7e8,si:1.35,bg:0x17142a},fall:['#9fc4ff','rain']},
{name:'벚꽃 음대',seed:33,w:44,h:30,tree:'round',roofKind:'gable',roof:['#b4654f','#7a86a8','#a35a52','#8a7a9c','#c08552'],
 hs:[['도서관',5,5,10,6,'br'],['콘서트홀',20,4,12,8,'blr'],['연습동',35,14,6,10,'tl'],['학생회관',6,18,9,7,'tr'],['매점',22,20,7,5,'tb']],tun:[[0,4],[1,3]],
 g:['#8fbf6d','#9bca79','#84b363'],patch:['#f6c6d8','#efb2c9',.8],wall:['#5f9a55','#548b4c','#6ba75f'],wallTop:'#7fbd6d',leaf:['#f7b6cd','#f19fbd'],leafTop:'#ffdbe7',pot:['#c98a5a','#a86f45','#7fbd6d','#f7a0b8'],body:['#f4ead6','#b89a7a','#a9d8f0'],inn:{floor:['#d9b98a','#d1ae7c','#b8925f'],wall:'#f2efe4',beam:'#a37c58'},
 fur:['piano','desk','shelf','drum','couch','plant','desk'],light:{sky:0xfff2fb,gr:0x90a070,hi:1.9,sun:0xfff0d2,si:2.1,bg:0xbfdcef},fall:['#ffc4d9','petal']},
{name:'파도 소리 바닷가',seed:47,w:46,h:26,tree:'palm',roofKind:'gable',roof:['#e0a552','#4aa3b8','#d9694f','#f0f0ea','#5fb79a','#c98d58','#4f86c0'],
 hs:[['민박',4,4,7,5,'br'],['서핑 가게',15,3,6,5,'bl'],['횟집',26,4,8,5,'br'],['등대',38,5,5,5,'bl'],['파도 카페',8,16,9,6,'tr'],['창고',22,15,6,5,'tb'],['해변 식당',33,16,8,6,'tl']],tun:[[0,6],[3,4]],
 g:['#ecd6a0','#f3dfae','#e2ca92'],patch:['#fbeecb','#d9bf85',.84],wall:['#a97b4f','#946a42','#b98a5c'],wallTop:'#d2a672',leaf:['#4aa35a','#3c8f4d'],leafTop:'#63bb6c',pot:['#e8695a','#d25548','#f4f0e2',null],body:['#fbf4e4','#c9a878','#8fdcf0'],inn:{floor:['#d8c29a','#cfb88d','#b89d6e'],wall:'#e6f3f2',beam:'#6fa3a8'},
 fur:['table','crate','couch','plant','jar','shelf','quilt'],light:{sky:0xeafaff,gr:0xc9a86a,hi:1.95,sun:0xfff4d8,si:2.2,bg:0x7fcbe0},fall:null},
{name:'단풍 산장',seed:58,w:42,h:30,tree:'round',roofKind:'gable',roof:['#6b4a3a','#7d5a34','#59493f','#84513a','#5a5a48'],
 hs:[['큰 산장',15,10,13,9,'tblr'],['오두막',4,4,7,5,'br'],['버섯 창고',30,4,8,5,'bl'],['장작 창고',4,20,7,6,'tr'],['온천',30,21,8,5,'tl']],tun:[[1,4],[2,3]],
 g:['#8c8248','#968c50','#807642'],patch:['#d9772f','#c9572c',.72],wall:['#7a5636','#69492d','#8a6440'],wallTop:'#a37a50',leaf:['#e07a2c','#cf5a28'],leafTop:'#f2a53c',pot:['#8f5e38','#76492a','#5a3a22','#d9772f'],body:['#a8774a','#6b4528','#ffd98a'],inn:{floor:['#b98452','#b07b4a','#8f6038'],wall:'#d9b98c',beam:'#6b4528'},
 fur:['chest','quilt','table','shelf','couch','crate','jar'],light:{sky:0xffe7c4,gr:0x7a5a3a,hi:1.75,sun:0xffd49a,si:2.2,bg:0x5a3a30},fall:['#ff9a3d','petal']},
{name:'한밤의 놀이공원',seed:66,w:46,h:30,tree:'lamp',roofKind:'tent',roof:['#6a3fa0','#3b7fc4','#c43b5a','#e0a92e','#d1568f','#2f9a7a'],
 hs:[['유령의 집',4,4,9,7,'br'],['거울의 방',19,3,7,6,'blr'],['공포 영화관',33,4,9,7,'bl'],['서커스 천막',17,14,12,8,'tblr'],['인형 가게',4,20,8,6,'tr'],['오락실',34,20,8,6,'tl']],tun:[[0,5],[2,4],[1,3]],
 g:['#5b5378','#665d86','#50496b'],patch:['#e6c34a','#d9569a',.93],wall:['#d9516a','#f4ead8','#d9516a'],wallTop:'#ffe08a',leaf:['#ff8fd0','#8fe3ff'],leafTop:'#ffffff',pot:['#e0a92e','#c48a20','#d9516a','#fff0c0'],body:['#f3e6d0','#8a4a8f','#ffe27a'],inn:{floor:['#7f5a8c','#765283','#5f3f6b'],wall:'#d9c2e0',beam:'#5b2f6b'},
 fur:['crate','screen','drum','couch','table','amp','plant'],light:{sky:0xc9b0ff,gr:0x5a3f80,hi:1.75,sun:0xffd0f0,si:1.5,bg:0x1b1030},fall:['#ffe27a','spark']},
{name:'사막 오아시스',seed:74,w:40,h:26,tree:'cactus',roofKind:'flat',roof:['#d9a565','#cf9553','#e2b678','#c98a4c','#d9a05c','#c4834a'],
 hs:[['향신료 가게',4,4,7,5,'br'],['시장',15,4,10,5,'bl'],['궁전',28,4,8,7,'bl'],['숙소',5,16,8,6,'tr'],['우물집',18,14,6,5,'tb'],['보물 창고',29,17,7,5,'tl']],tun:[[0,5],[2,3]],
 g:['#e3b06a','#eab976','#d8a45f'],patch:['#4fb3a8','#f0cc8f',.9],wall:['#c98d55','#b87c47','#d59b63'],wallTop:'#e8b780',leaf:['#4f8f56','#417c49'],leafTop:'#e86a8a',pot:['#b85c3c','#9c4a2f','#7a3823',null],body:['#efcf9c','#b57f4a','#5fb8c9'],inn:{floor:['#c98f5a','#c08550','#9f6a3c'],wall:'#f2d9ae',beam:'#a5643a'},
 fur:['jar','quilt','sack','chest','table','screen','couch'],light:{sky:0xfff0d8,gr:0xb87a48,hi:1.8,sun:0xffe2ac,si:2.4,bg:0xe8a868},fall:null},
{name:'달 기지',seed:89,w:44,h:28,tree:'crystal',roofKind:'dome',roof:['#dfe5f0','#a9c4e8','#bfe3c4','#e8c9a5','#c9bfe8'],
 hs:[['관제실',17,10,10,7,'tblr'],['산소실',4,4,7,6,'br'],['식물 재배실',32,4,8,6,'bl'],['수면실',4,18,7,6,'tr'],['격납고',31,18,9,6,'tl']],tun:[[1,4],[2,3]],
 g:['#a3a7b8','#adb1c2','#989caf'],patch:['#7f8399','#8b8fa5',.76],wall:['#6d7390','#5f6580','#7b81a0'],wallTop:'#9aa2c4',leaf:['#66e0ff','#9a7bff'],leafTop:'#e6fbff',pot:['#f08a3c','#d97428','#444b66',null],body:['#eef1f8','#7f8bb0','#7df0ff'],inn:{floor:['#c4cad9','#bbc1d2','#98a0b8'],wall:'#e8ecf6',beam:'#6d7aa5'},
 fur:['rack','crate','desk','plant','table','couch','rack'],light:{sky:0xe6ecff,gr:0x50587e,hi:1.5,sun:0xffffff,si:2.2,bg:0x070814},fall:['#cfe4ff','star']}];
const rng=a=>()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const mapC=[];
function genMap(k){if(mapC[k])return mapC[k];const M=MAPS[k],s=new Uint8Array(W*H).fill(1),I=(x,y)=>y*W+x,reg=[{n:'밖',x:0,y:0,w:M.w,h:M.h}],props=[],houses=[],doors=[];
  const carve=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)s[I(i,j)]=0},fill=(x,y,w,h)=>{for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)s[I(i,j)]=1},put=(t,x,y,w=1,h=1)=>{props.push({t,x,y,w,h});fill(x,y,w,h)};
  const link=(ax,ay,ad,bx,by,bd,c,tun)=>{const a={x:ax,y:ay,d:ad,c,tun},b={x:bx,y:by,d:bd,c,tun};a.to=b;b.to=a;doors.push(a,b)};
  carve(1,1,M.w-2,M.h-2);
  if(M.fixed){
    [[4,4,8,5,'윗집'],[18,4,9,5,'방앗간'],[34,4,8,5,'서당'],[4,20,8,6,'아랫집'],[17,14,12,7,'큰 기와집'],[34,20,8,6,'주막']].forEach(([x,y,w,h,n],i)=>{houses.push({x,y,w,h,n,c:M.roof[i]});fill(x,y,w,h)});
    [[14,2,1,5],[14,10,1,4],[30,3,1,6],[30,11,1,5],[3,11,5,1],[10,11,2,1],[36,11,6,1],[2,14,5,1],[9,15,4,1],[37,14,2,3],[14,17,1,5],[14,24,1,4],[31,18,1,4],[31,24,1,4],[33,17,2,1],[41,17,3,1],[17,11,4,1],[24,11,4,1],[17,24,5,1],[25,24,4,1]].forEach(a=>put('wall',...a));
    [[2,2],[16,2],[28,2],[43,2],[16,10],[29,9],[43,13],[34,13],[2,17],[12,27],[2,27],[43,27],[28,27],[19,27],[43,19]].forEach(a=>put('tree',...a));[[6,17,3,1],[22,2,2,1],[39,18,1,1],[22,27,2,1]].forEach(a=>put('jar',...a));
    const IN=[[50,1,15,10,[['chest',4,3,3,1],['quilt',9,2,3,3],['table',4,6,2,2],['jar',9,7,2,1]]],[68,1,17,10,[['mill',4,3,3,3],['sack',10,2,2,2],['sack',4,7,2,1],['table',10,6,4,2]]],[50,14,15,10,[['desk',3,3,2,1],['desk',7,3,2,1],['desk',11,3,1,1],['desk',3,6,2,1],['desk',7,6,2,1],['desk',11,6,1,2]]],[50,27,15,11,[['quilt',3,3,3,3],['screen',8,3,4,1],['chest',8,6,4,1],['table',4,8,2,1]]],
      [68,14,19,13,[['screen',3,3,5,1],['screen',11,3,5,1],['table',3,6,3,2],['chest',8,5,3,3],['table',13,6,3,2],['quilt',3,10,4,1],['jar',12,10,4,1]]],[68,30,17,11,[['table',3,3,3,2],['table',8,3,3,2],['jar',13,3,2,2],['chest',3,7,4,2],['table',9,7,2,2],['jar',13,7,2,2]]]];
    IN.forEach(([x,y,w,h,f],i)=>{reg.push({n:houses[i].n,x,y,w,h,in:1});carve(x+1,y+1,w-2,h-2);f.forEach(([t,a,b,c,d])=>put(t,x+a,y+b,c,d))});
    const n=(i,x,y)=>[IN[i][0]+x,IN[i][1]+y],D=['#ffd166','#7bdff2','#ff8fa3','#b8f28c'];
    link(7,9,'u',...n(0,7,8),'d',D[0]);link(12,6,'l',...n(0,13,4),'r',D[1]);link(20,9,'u',...n(1,3,8),'d',D[2]);link(17,6,'r',...n(1,1,4),'l',D[1]);link(25,3,'d',...n(1,13,1),'u',D[3]);link(33,6,'r',...n(2,1,4),'l',D[1]);link(38,9,'u',...n(2,9,8),'d',D[2]);link(8,19,'d',...n(3,7,1),'u',D[3]);link(12,22,'l',...n(3,13,5),'r',D[0]);
    link(16,17,'r',...n(4,1,5),'l',D[1]);link(29,17,'l',...n(4,17,5),'r',D[0]);link(23,13,'d',...n(4,9,1),'u',D[3]);link(21,21,'u',...n(4,8,11),'d',D[2]);link(37,19,'d',...n(5,7,1),'u',D[3]);link(33,23,'r',...n(5,1,5),'l',D[1]);link(...n(0,1,2),'l',...n(5,15,6),'r',TUN[0],1);link(...n(2,13,5),'r',...n(3,1,7),'l',TUN[1],1);
  }else{const R=rng(M.seed),ri=(a,b)=>a+Math.floor(R()*(b-a+1)),free=(x,y,w,h,m)=>{for(let j=y-m;j<y+h+m;j++)for(let i=x-m;i<x+w+m;i++)if(i<0||j<0||i>=W||j>=H||s[I(i,j)]||keep.has(I(i,j)))return false;return true},keep=new Set(),used={};
    M.hs.forEach(([n,x,y,w,h],i)=>{houses.push({x,y,w,h,n,c:M.roof[i%M.roof.length]});fill(x,y,w,h);reg.push({n,x:48+(i%3)*20,y:(i/3|0)*14,w:Math.min(19,Math.max(13,w+6)),h:Math.min(13,Math.max(10,h+5)),in:1});const r=reg[i+1];carve(r.x+1,r.y+1,r.w-2,r.h-2)});
    const inside=(i,sd,want)=>{const r=reg[i+1],u=used[i+sd]=used[i+sd]||[],n=sd=='t'||sd=='b'?r.w:r.h;let v=want,t=0;while((u.some(q=>Math.abs(q-v)<4)||v<2||v>n-3)&&t++<80)v=ri(2,n-3);u.push(v);return sd=='t'?[r.x+v,r.y+1,'u']:sd=='b'?[r.x+v,r.y+r.h-2,'d']:sd=='l'?[r.x+1,r.y+v,'l']:[r.x+r.w-2,r.y+v,'r']};
    M.hs.forEach(([,x,y,w,h,sds],i)=>{for(const sd of sds){const v=sd=='t'||sd=='b'?ri(1,w-2):ri(1,h-2),o=sd=='b'?[x+v,y+h,'u']:sd=='t'?[x+v,y-1,'d']:sd=='l'?[x-1,y+v,'r']:[x+w,y+v,'l'],r=reg[i+1];link(...o,...inside(i,sd,Math.round(v/(sd=='t'||sd=='b'?w:h)*(sd=='t'||sd=='b'?r.w:r.h))),DCOL[sd]);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)keep.add(I(o[0]+a,o[1]+b))}});
    M.tun.forEach(([a,b],i)=>link(...inside(a,'l',ri(2,8)),...inside(b,'r',ri(2,8)),TUN[i],1));
    const mid=[M.w/2|0,M.h/2|0];let n=0;for(let t=0;t<900&&n<M.w*M.h/46;t++){const l=ri(2,6),v=R()<.5,w=v?1:l,h=v?l:1,x=ri(2,M.w-3-w),y=ri(2,M.h-3-h);if(free(x,y,w,h,t<500?2:1)){put('wall',x,y,w,h);n++}}
    n=0;for(let t=0;t<600&&n<M.w*M.h/80;t++){const x=ri(2,M.w-3),y=ri(2,M.h-3);if(free(x,y,1,1,1)){put('tree',x,y);n++}}
    n=0;for(let t=0;t<300&&n<6;t++){const w=ri(1,2),x=ri(2,M.w-4),y=ri(2,M.h-3);if(free(x,y,w,1,1)){put('jar',x,y,w,1);n++}}
    reg.forEach((r,i)=>{if(!i)return;const bag=[...M.fur];let c=0;for(let t=0;t<260&&c<r.w*r.h/17;t++){const ty=bag[(c+i+(t>120?ri(0,6):0))%bag.length],[w,h]=FUR[ty][ri(0,FUR[ty].length-1)],x=r.x+ri(2,r.w-2-w),y=r.y+ri(2,r.h-2-h);if(x+w>r.x+r.w-2||y+h>r.y+r.h-2)continue;if(free(x,y,w,h,1)){put(ty,x,y,w,h);c++}}});
  }
  doors.forEach(d=>d.i=I(d.x,d.y));
  /* 술래가 서 있을 자리: 가운데에서 가장 가까운 빈칸 */
  let sp=null,bd=1e9;for(let y=1;y<M.h-1;y++)for(let x=1;x<M.w-1;x++)if(!s[I(x,y)]){const d=Math.hypot(x-M.w/2,y-M.h/2);if(d<bd){bd=d;sp=[x+.5,y+.5]}}
  return mapC[k]={k,M,s,reg,props,houses,doors,sp}}
function mapThumb(c,k){const q=c.getContext('2d'),w=c.width,h=c.height;q.fillStyle='#1a1d33';q.fillRect(0,0,w,h);if(!k){q.fillStyle='#f6ead2';q.font='800 '+h*.62+'px sans-serif';q.textAlign='center';q.textBaseline='middle';q.fillText('?',w/2,h*.54);return}
  const m=genMap(k-1),M=m.M,z=Math.min(w/M.w,h/M.h);q.save();q.translate((w-M.w*z)/2,(h-M.h*z)/2);q.scale(z,z);q.fillStyle=M.wallTop;q.fillRect(0,0,M.w,M.h);q.fillStyle=M.g[0];q.fillRect(.6,.6,M.w-1.2,M.h-1.2);for(const p of m.props)if(p.x<M.w&&p.y<M.h){q.fillStyle=p.t=='wall'?M.wallTop:p.t=='tree'?M.leaf[0]:M.pot[0];q.fillRect(p.x,p.y,p.w,p.h)}for(const o of m.houses){q.fillStyle=o.c;q.fillRect(o.x,o.y,o.w,o.h);q.fillStyle='rgba(255,255,255,.2)';q.fillRect(o.x,o.y+o.h/2-.25,o.w,.5)}for(const d of m.doors)if(d.x<M.w&&d.y<M.h&&!d.tun){q.fillStyle=d.c;q.fillRect(d.x,d.y,1,1)}q.restore()}
if(typeof module!='undefined')module.exports={genMap,MAPS,W,H};
