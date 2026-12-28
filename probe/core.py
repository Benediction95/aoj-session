"""진짜 맥 소리 장치(가상 장치 BlackHole 16ch: 나간 소리가 같은 번호 입력으로 돌아옴)로 여러 입력 녹음을 확인해요."""
import json, math, struct, sys, time
import websocket
import numpy as np

DEV = "BlackHole 16ch"
ws = websocket.create_connection("ws://127.0.0.1:47800", origin="https://aojmusic.com", timeout=20)
send = lambda **o: ws.send(json.dumps(o))
st, tick, take, done, pcm, toast = {}, {}, None, False, {}, ""

def pump(until, limit, what):
    global st, tick, take, done, toast
    end = time.time() + limit
    while time.time() < end:
        op, d = ws.recv_data()
        if op == 2 and d[0] == 3: pcm[d[1]] = pcm.get(d[1], b"") + d[4:]
        if op == 1:
            m = json.loads(d)
            if m["t"] == "state": st = m
            if m["t"] == "tick": tick = m
            if m["t"] == "toast": toast = m["msg"]
            if m["t"] == "take": take = m; pcm.clear()
            if m["t"] == "take_end": done = True; send(t="take_ok", id=m["id"])
        if until(): return
    print(f"::error::{what}: {toast} | {json.dumps({k: st.get(k) for k in ('phase', 'err', 'ready', 'in_ch', 'out_ch', 'sr', 'mic_off', 'hosts')}, ensure_ascii=False)}")
    sys.exit(1)

send(t="hello", role="studio"); pump(lambda: st, 10, "연결")
send(t="set", cfg={"input": DEV, "output": DEV, "monitor": 0, "out_pair": 2, "buffer": 128, "in_mask": 16, "in_gain": 1, "out_gain": 1})
pump(lambda: st["ready"] and st["cfg"]["input"] == DEV and st["cfg"]["output"] == DEV, 15, "장치 열기")
print(f"::notice::core audio open: in={st['in_ch']} out={st['out_ch']} sr={st['sr']} buffer={st['buf_min']}-{st['buf_max']} devices={[d['name'] for d in st['hosts'][0]['inputs']]}")
assert st["in_ch"] == 16 and st["out_ch"] == 16
time.sleep(1); send(t="latency"); pump(lambda: st["phase"] == "latency", 5, "지연 재기 시작"); pump(lambda: st["phase"] == "idle", 10, "지연 재기")
assert st["corr"] is not None, "지연 재기 실패: " + toast
sr, n = st["sr"], st["sr"] * 6
tone = [0.4 * math.sin(i * i * 1e-6) for i in range(n)]
send(t="guide_begin", frames=n, bpm=120, first=0, bpb=4, title="core")
raw = struct.pack("<%df" % (2 * n), *[x for v in tone for x in (v, v)])
for o in range(0, len(raw), 1 << 19): ws.send_binary(b"\1\0\0\0" + raw[o:o + (1 << 19)])
send(t="guide_end"); pump(lambda: st["guide"]["title"] == "core", 10, "가이드")
T = np.array(tone)
chs = [0, 4]
send(t="inputs", chs=chs); pump(lambda: st["inputs"] == chs, 5, "입력 고르기")
print(f"::notice::{sys.argv[1]} corr={st['corr']:.3f}ms")
for k in range(8):
    done = False; pcm.clear()
    if k % 2 == 0: send(t="latency"); pump(lambda: st["phase"] == "latency", 5, "지연"); pump(lambda: st["phase"] == "idle", 10, "지연")
    send(t="record", a=2.0, b=4.0, punch=True); pump(lambda: done, 30, "녹음")
    x = np.frombuffer(pcm[1], "<f4")[:take["frames"]]
    off = []
    for t in np.arange(1.0, 4.0, 0.25):
        g = round(t * sr); w = T[g:g + 2400]; b = round((t - take["t0"]) * sr)
        best = min(range(-1500, 1501), key=lambda d: np.abs(x[b + d:b + d + 2400:7] - w[::7]).sum() if 0 <= b + d and b + d + 2400 <= len(x) else 1e9)
        off.append(best)
    print(f"::notice::{sys.argv[1]} take {k} corr={st['corr']:.3f} t0={take['t0']*sr:.1f} off={off}")
