"""건반 소리 꾸러미 만들기 (한 번만 돌리면 됨).
피아노: Salamander Grand Piano V3, Alexander Holm (CC BY 3.0)
스트링: VSCO 2 Community Edition, Versilian Studios / Sam Gossner / Simon Dalzell (CC0)
꾸러미: "AOJS" · 색인 길이(u32) · 색인(JSON) · Ogg Vorbis 조각들 (48kHz 스테레오)"""
import glob, json, os, re, struct, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import resample_poly
PIANO, VSCO, OUT = sys.argv[1:4]
N = {'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11}
SR = 48000

def ogg(x, q):
    p = '/tmp/snd/o/t'; sf.write(p + '.wav', x.astype(np.float32), SR, subtype='FLOAT')
    subprocess.run(['ffmpeg','-v','error','-y','-i',p+'.wav','-c:a','libvorbis','-q:a',str(q),'-map_metadata','-1',p+'.ogg'], check=True)
    return open(p + '.ogg','rb').read()

def pack(name, idx, blobs):
    off = 0
    for i, b in zip(idx, blobs): i['off'], i['len'] = off, len(b); off += len(b)
    j = json.dumps(idx, separators=(',',':')).encode()
    open(f'{OUT}/{name}.bin','wb').write(b'AOJS' + struct.pack('<I', len(j)) + j + b''.join(blobs)); print(name, len(idx), off/1e6, 'MB')

# ---- 피아노 ----
tune = [int(v) for v in re.findall(r'TUNE\d+ (-?\d+)', open(PIANO + '/Data/tune_ret.txt').read())]
LV = [2, 5, 8, 11, 14]; idx, blobs, lev = [], [], {v: [] for v in LV}
offs = {v: [int(o) for o in re.findall(r'OFF\d+ (\d+)', open(f'{PIANO}/Data/vel_{v:02d}.txt').read())] for v in LV}
notes = sorted((N[m[1]] + 12 * int(m[2]) + 12, f) for f in glob.glob(PIANO + '/Samples/*v8.flac') for m in [re.search(r'([A-G]#?)(\d)v8', f)])
for k, (n, f) in enumerate(notes):
    for li, v in enumerate(LV):
        x, sr = sf.read(f.replace('v8.flac', f'v{v}.flac')); assert sr == SR
        x = x[max(0, offs[v][k] - 48):]
        dur = np.interp(n, [21, 45, 60, 84, 108], [15, 12, 9, 5, 3]) * (0.8 if v < 4 else 1); L = min(len(x), int(dur * SR)); x = x[:L].copy()
        fade = min(L // 2, int(dur * .35 * SR)); x[-fade:] *= (np.cos(np.linspace(0, np.pi, fade)) * .5 + .5)[:, None]; x[:48] *= np.linspace(0, 1, 48)[:, None]
        lev[v].append(np.sqrt((x[:SR // 2] ** 2).mean()))
        g = .9 / np.abs(x).max(); idx.append(dict(n=n, l=li, t=tune[k], g=round(1 / g, 6))); blobs.append(ogg(x * g, 4))
idx_l = [float(np.sqrt((np.array(lev[v]) ** 2).mean())) for v in LV]; print('레이어 크기', idx_l)
for i in idx: i['r'] = round(idx_l[i['l']], 6)
pack('piano', idx, blobs)

# ---- 스트링 ----
def pitch(m, n):
    s = m[2 * SR:4 * SR]; Z = 1 << 19; S = np.abs(np.fft.rfft(s * np.hanning(len(s)), Z)); best = None
    for c in np.arange(-24, 25, 1):
        f = 440 * 2 ** ((n - 69 + c / 100) / 12); v = sum(np.log(1e-6 + S[int(round(f * h * Z / SR))]) for h in range(1, 7) if f * h < SR / 2)
        if best is None or v > best[0]: best = (v, c)
    return int(best[1])
idx, blobs = [], []
for sec, d, soft in [(0,'Solo Contrabass/SusVib','v1'),(1,'Cello Section/susvib','v1'),(2,'Viola Section/susvib','v1'),(3,'Violin Section/susVib','v1')]:
    for f in sorted(glob.glob(f'{VSCO}/Strings/{d}/*.wav')):
        b = os.path.basename(f)
        if b.endswith('_2.wav'): continue
        m = re.search(r'_([A-G]#?)(\d)_(v\d)', b); n = N[m[1]] + 12 * int(m[2]) + 24
        if sec == 0 and n > 50: continue
        x, sr = sf.read(f); x = resample_poly(x, 160, 147, axis=0); mono = x.mean(1)
        e = np.sqrt(np.convolve(mono ** 2, np.ones(960) / 960, 'same')); ref = np.median(e[SR:4 * SR]); st = max(0, int(np.argmax(e > ref * .3)) - 480)
        x = x[st:]; mono = mono[st:]; t = pitch(mono, n)
        # 뒤에서 작아지기 전까지만 써서 끝없이 이어지게: [a, b) 를 돌리고 b 앞 1.2초를 a 앞과 섞음
        e = np.sqrt(np.convolve(mono ** 2, np.ones(9600) / 9600, 'same')); ok = np.where(e[2 * SR:] < ref * .45)[0]; end = 2 * SR + (ok[0] if len(ok) else len(e) - 2 * SR - SR // 2)
        a = int(1.6 * SR); end = int(min(end, a + 4.8 * SR, len(x) - 10)); X = int(min(1.2 * SR, (end - a) * .5))
        if end - a < 1.4 * SR: print('빼기', b, end / SR); continue
        w = np.linspace(0, np.pi / 2, X)[:, None]; y = x[:end].copy(); y[end - X:end] = x[end - X:end] * np.cos(w) + x[a - X:a] * np.sin(w)
        y = np.concatenate([y, y[a:a + 64]]); y[:480] *= np.linspace(0, 1, 480)[:, None]
        r = np.sqrt((y[a:end].mean(1) ** 2).mean()); y *= .08 / r; pk = np.abs(y).max(); g = min(1, .95 / pk)
        idx.append(dict(n=n, l=0 if m[3] == soft else 1, s=sec, t=t, g=round(1 / g, 6), r=1, a=a, b=end)); blobs.append(ogg(y * g, 4))
pack('strings', idx, blobs)
