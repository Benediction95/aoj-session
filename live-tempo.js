/* 빠르기와 첫 박 찾기: room.html 안의 것과 같음 */
'use strict';
function makeFFT(n){
  const cos=new Float32Array(n/2), sin=new Float32Array(n/2), rev=new Uint32Array(n);
  for(let i=0;i<n/2;i++){ cos[i]=Math.cos(2*Math.PI*i/n); sin[i]=Math.sin(2*Math.PI*i/n); }
  const bits=Math.log2(n);
  for(let i=0;i<n;i++){ let r=0; for(let b=0;b<bits;b++) r|=((i>>b)&1)<<(bits-1-b); rev[i]=r; }
  return (re,im)=>{
    for(let i=0;i<n;i++){ const j=rev[i]; if(j>i){ let t=re[i];re[i]=re[j];re[j]=t; t=im[i];im[i]=im[j];im[j]=t; } }
    for(let size=2; size<=n; size<<=1){
      const half=size>>1, step=n/size;
      for(let i=0;i<n;i+=size){
        for(let j=i,k=0;j<i+half;j++,k+=step){
          const l=j+half, tre=re[l]*cos[k]+im[l]*sin[k], tim=-re[l]*sin[k]+im[l]*cos[k];
          re[l]=re[j]-tre; im[l]=im[j]-tim; re[j]+=tre; im[j]+=tim;
        }
      }
    }
  };
}
function hann(N){ const w=new Float32Array(N); for(let i=0;i<N;i++) w[i]=0.5-0.5*Math.cos(2*Math.PI*i/N); return w; }
function mixMono(buf){
  const n=buf.length, out=new Float32Array(n), C=buf.numberOfChannels;
  for(let c=0;c<C;c++){ const d=buf.getChannelData(c); for(let i=0;i<n;i++) out[i]+=d[i]/C; }
  return out;
}
/* spectral flux (log-magnitude, half-wave rectified); also low-band flux */
function spectralFlux(x, sr, N, hop){
  const fft=makeFFT(N), w=hann(N), nb=N/2, re=new Float32Array(N), im=new Float32Array(N);
  const prev=new Float32Array(nb), prevLin=new Float32Array(nb), frames=Math.max(1, Math.floor((x.length-N)/hop)+1);
  const flux=new Float32Array(frames), low=new Float32Array(frames), mid=new Float32Array(frames), rms=new Float32Array(frames);
  const lowBin=Math.max(2, Math.round(160*N/sr)), midBin=Math.round(1200*N/sr);
  for(let f=0; f<frames; f++){
    const o=f*hop; let e=0;
    for(let i=0;i<N;i++){ const v=x[o+i]||0; re[i]=v*w[i]; im[i]=0; e+=v*v; }
    rms[f]=Math.sqrt(e/N);
    fft(re,im);
    let s=0, sl=0, sm=0;
    for(let b=1;b<nb;b++){
      const mag=Math.hypot(re[b],im[b]), m=Math.log1p(100*mag), d=m-prev[b];
      if(d>0) s+=d;
      if(b<=lowBin){ const dl=mag-prevLin[b]; if(dl>0) sl+=dl; prevLin[b]=mag; }   // linear: keeps loudness differences (kick on 1)
      else if(b<=midBin){ const dm=mag-prevLin[b]; if(dm>0) sm+=dm; prevLin[b]=mag; }
      prev[b]=m;
    }
    flux[f]= f? s:0; low[f]= f? sl:0; mid[f]= f? sm:0;
  }
  return {flux, low, mid, rms, frames};
}
function movingAvg(a, r){
  const n=a.length, out=new Float32Array(n); let s=0, c=0, lo=0, hi=-1;
  for(let i=0;i<n;i++){
    while(hi<Math.min(n-1,i+r)){ hi++; s+=a[hi]; c++; }
    while(lo<i-r){ s-=a[lo]; lo++; c--; }
    out[i]=s/c;
  }
  return out;
}
const interp = (a, p) => { const i=Math.floor(p), f=p-i; if(i<0||i+1>=a.length) return 0; return a[i]*(1-f)+a[i+1]*f; };

/* ---------- tempo + downbeat detection ---------- */
function detectTempo(buf, bpb, compound){
  const sr=buf.sampleRate, x=mixMono(buf);
  const hop=Math.round(sr/100), N=1024, fps=sr/hop;
  const {flux, low, mid} = spectralFlux(x, sr, N, hop);
  const avg=movingAvg(flux, 16), n=flux.length, o=new Float32Array(n);
  for(let i=0;i<n;i++) o[i]=Math.max(0, flux[i]-avg[i]);
  // autocorrelation in 55–210 BPM
  // simple meters: beat 55–210 BPM (prior 120). compound (6/8, 12/8): 8th-note pulse 110–330 (prior 180), grouped in 3s
  const lo=compound?110:55, hi=compound?330:210, center=compound?180:120;
  const Lmin=Math.floor(60*fps/hi), Lmax=Math.ceil(60*fps/lo);
  const ac=new Float32Array((compound?6:2)*Lmax+2);
  for(let L=Lmin; L<ac.length; L++){ let s=0; for(let i=0;i+L<n;i++) s+=o[i]*o[i+L]; ac[L]=s/(n-L||1); }
  const acm=(x,r)=>{ let m=0; for(let k=x-r;k<=x+r;k++) if(k>0&&k<ac.length) m=Math.max(m,ac[k]); return m; };  // tolerate frame quantization
  let bestL=Lmin, bestS=-1;
  for(let L=Lmin; L<=Lmax; L++){
    const bpm=60*fps/L, w=Math.exp(-0.5*Math.pow(Math.log2(bpm/center)/0.72,2));
    const sc= compound ? (ac[L]+acm(3*L,1)+0.5*acm(6*L,2))*w : (ac[L]+0.5*acm(2*L,1))*w;
    if(sc>bestS){ bestS=sc; bestL=L; }
  }
  let P0=bestL;
  if(bestL>Lmin && bestL<Lmax){ const a=ac[bestL-1], b=ac[bestL], c=ac[bestL+1], d=a-2*b+c; if(d<0) P0=bestL+0.5*(a-c)/d; }
  // fine period + phase search (comb over whole track)
  const combBest = P => { let bs=-1, bp=0; for(let ph=0; ph<P; ph+=0.5){ let s=0; for(let t=ph; t<n-1; t+=P) s+=interp(o,t); if(s>bs){bs=s;bp=ph;} } return {s:bs, ph:bp}; };
  let best={s:-1}, bestP=P0;
  for(let P=P0*0.97; P<=P0*1.03; P+=P0*0.0006){ const r=combBest(P); if(r.s>best.s){ best=r; bestP=P; } }
  // drums (kick + snare) decide between related tempos: hi-hat accents can fake a 3/16 or 3/8 pulse
  let lm=null, lmPk=null;
  if(!compound){
    let ml=0, mm=0; for(let i=0;i<n;i++){ ml+=low[i]; mm+=mid[i]; } ml=ml/n||1; mm=mm/n||1;
    lm=new Float32Array(n); for(let i=0;i<n;i++) lm[i]=low[i]/ml+0.7*mid[i]/mm;
    const pk=(a,t)=>{ const i=Math.round(t); let m=0; for(let k=i-2;k<=i+2;k++) if(k>=0&&k<n&&a[k]>m) m=a[k]; return m; };   // onset peaks are 1–2 frames wide
    lmPk=pk;
    const combLM=P=>{ let bs=0; for(let ph=0; ph<P; ph+=1){ let sm=0,c=0; for(let t=ph;t<n-1;t+=P){ sm+=pk(lm,t); c++; } sm/=c||1; if(sm>bs) bs=sm; } return bs; };
    let pick=bestP, ps=-1;
    for(const f of [1,4/3,3/4,3/2,2/3]){ const P=bestP*f, b=60*fps/P; if(b<55||b>210) continue;
      const sc=combLM(P)*Math.exp(-0.5*Math.pow(Math.log2(b/120)/0.9,2))*(f===1?1.08:1); if(sc>ps){ ps=sc; pick=P; } }
    if(pick!==bestP){ const P1=pick; best={s:-1}; for(let P=P1*0.985; P<=P1*1.015; P+=P1*0.0005){ const r=combBest(P); if(r.s>best.s){ best=r; bestP=P; } } }
  }
  let bpm=60*fps/bestP;
  if(Math.abs(bpm-Math.round(bpm))<0.2){ const Pi=60*fps/Math.round(bpm), alt=combBest(Pi); if(alt.s>=best.s*0.975){ bpm=Math.round(bpm); bestP=Pi; best=alt; } else bpm=Math.round(bpm*100)/100; }   // round only if the whole song agrees
  else bpm=Math.round(bpm*100)/100;
  if(!compound && lm){   // which 16th is the beat? (1 / e / and / a) — kick + snare sit on the beat, hats on every 16th
    const sc=[0,0,0,0]; for(let q=0;q<4;q++) for(let t=best.ph+q*bestP/4; t<n-1; t+=bestP) sc[q]+=lmPk(lm,t);
    let bq=0; for(let q=1;q<4;q++) if(sc[q]>sc[bq]*1.0) bq=q;
    if(bq && sc[bq]>sc[0]*1.05) best.ph=(best.ph+bq*bestP/4)%bestP; }
  // downbeat: beat with strongest low-band (kick) energy
  let bestJ=0, bestLow=-1;
  for(let j=0;j<bpb;j++){ let s=0; for(let t=best.ph+j*bestP; t<n-1; t+=bestP*bpb) s+=interp(low,t); if(s>bestLow){bestLow=s;bestJ=j;} }
  const bl = 60/bpm*bpb;
  let firstBeat = (best.ph + bestJ*bestP)*hop/sr + N/(2*sr);
  firstBeat = ((firstBeat % bl) + bl) % bl;
  const beatSec=60/bpm, beatPhase=(((best.ph*hop/sr + N/(2*sr)) % beatSec)+beatSec)%beatSec;
  return {bpm, firstDownbeat:firstBeat, beatSec, beatPhase, confidence: best.s};
}
