"""윈도우에서 켜 둔 프로그램(AOJ_FAKE=1)에 스튜디오처럼 붙어서 녹음, 웹캠, 위치를 확인해요."""
import json, math, struct, sys, time
import websocket

ws = websocket.create_connection("ws://127.0.0.1:47800", origin="http://localhost:1", timeout=20)
send = lambda **o: ws.send(json.dumps(o))
state, takes, cur, audio, video = {}, [], None, b"", b""

def pump(until, limit):
    global state, cur, audio, video
    end = time.time() + limit
    while time.time() < end:
        op, d = ws.recv_data()
        if op == 2:
            if d[0] == 3: audio += d[4:]
            if d[0] == 4: video += d[4:]
        elif op == 1:
            m = json.loads(d)
            if m["t"] == "state": state = m
            if m["t"] == "take": cur, audio, video = m, b"", b""
            if m["t"] == "take_end":
                takes.append((cur, audio, video)); send(t="take_ok", id=m["id"])
        if until(): return
    sys.exit(f"::error::시간 초과: {state.get('phase')} {state.get('err')} takes={len(takes)}")

send(t="hello", role="studio"); pump(lambda: state.get("ready"), 10)
send(t="set", cfg={"cam": True, "monitor": 0}); time.sleep(4)
send(t="latency"); pump(lambda: state.get("phase") == "latency", 5); pump(lambda: state.get("phase") == "idle", 10)
assert state["corr"] is not None, "지연 재기 실패"
sr, n = state["sr"], state["sr"] * 6
tone = [0.4 * math.sin(i * i * 1e-6) for i in range(n)]
send(t="guide_begin", frames=n, bpm=120, first=0, bpb=4, title="ci")
raw = struct.pack("<%df" % (2 * n), *[x for v in tone for x in (v, v)])
for o in range(0, len(raw), 1 << 19): ws.send_binary(b"\1\0\0\0" + raw[o:o + (1 << 19)])
send(t="guide_end", title="ci"); pump(lambda: state["guide"]["title"] == "ci", 10)
send(t="record", a=2.5, b=4.5, punch=True); pump(lambda: takes, 40)
m, a, v = takes[0]
a = struct.unpack("<%df" % (len(a) // 4), a)
assert len(a) == m["frames"]
off = max(abs(a[round((t - m["t0"]) * sr)] - tone[round(t * sr)]) for t in (2.6, 3.1, 3.9, 4.4))
print(f"::notice::take ok: corr={state['corr']} error={off:.6f} video={m['video']} bytes={len(v)}")
assert off < 1e-3, "녹음 위치가 어긋남"
assert m["video"] and len(v) == m["video"]["size"] > 10000, "웹캠 영상이 없음"
