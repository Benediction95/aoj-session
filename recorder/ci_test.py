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

# ---------- 레코딩 룸: 드럼처럼 여러 채널 + 미디 건반 ----------
ws.close(); time.sleep(1)
ws = websocket.create_connection("ws://127.0.0.1:47800", origin="http://localhost:1", timeout=20)
got, parts, air = {}, {}, 0

def wait(until, limit=20):
    global air
    end = time.time() + limit
    while time.time() < end:
        op, d = ws.recv_data()
        if op == 2:
            if d[0] == 6: air += len(d) - 4
            if d[0] == 7: parts.setdefault(d[1], bytearray()).extend(d[4:]); got["part"] = 1
        elif op == 1:
            m = json.loads(d); got[m["t"]] = m
        if until(): return
    sys.exit(f"::error::룸 시간 초과: {got.get('toast')} {got.get('state', {}).get('phase')}")

send(t="hello", role="room"); wait(lambda: "state" in got)
send(t="room_open", title="시험 곡 / ci", tracks=[{"name": "Kick", "ch": [0]}, {"name": "OH", "ch": [4, 5]}, {"name": "건반", "ch": [], "midi": True}])
wait(lambda: "room" in got and got["state"]["room"]); got.pop("room")
send(t="air", on=True); send(t="record", a=1, b=None)
wait(lambda: got.get("tick", {}).get("pos", 0) > 1.6 and got["tick"]["phase"] == "rec")
send(t="midi_test", m=[0x90, 60, 100]); time.sleep(0.3); send(t="midi_test", m=[0x80, 60, 0])
wait(lambda: got["tick"]["pos"] > 3); send(t="stop"); wait(lambda: "room" in got)
send(t="export"); wait(lambda: "exported" in got)
fs = got["exported"]["files"]
for i, f in enumerate(fs):
    while len(parts.get(i, b"")) < f["size"]:
        got.pop("part", None); send(t="file", i=i, off=len(parts.get(i, b""))); wait(lambda: "part" in got)
at = lambda b, ch, t: int.from_bytes(b[44 + round(t * sr) * ch * 3:][:3], "little", signed=True) / 8388607
err = max(abs(at(parts[0], 1, t) - tone[round(t * sr)]) for t in (1.2, 1.9, 2.6))
print(f"::notice::room ok: {[f['name'] for f in fs]} error={err:.6f} air={air} dir={got['room']['dir']}")
assert [f["name"] for f in fs] == ["01 Kick.wav", "02 OH.wav", "03 건반.mid"], fs
assert err < 1e-3 and air > 100000 and parts[2][:4] == b"MThd" and b"\x90\x3c" in parts[2]
send(t="room_close"); got.pop("state"); wait(lambda: "state" in got and not got["state"]["room"])

# 건반만 쓰는 방: 네 가지 소리가 모두 준비되고, 치면 보내는 소리에 들려야 함
got.pop("room", None)
send(t="set", cfg={"monitor": 0}); send(t="room_open", title="ci keys", tracks=[{"name": "Keys", "ch": [], "midi": True}]); wait(lambda: "room" in got)
for tone in range(4):
    t0 = time.time(); send(t="set", cfg={"tone": tone}); time.sleep(0.2); got.pop("tick", None)
    wait(lambda: got.get("tick", {}).get("snd"), 60); print(f"::notice::tone {tone} ready in {time.time() - t0:.1f}s")

# 멀티트랙: 두 트랙을 받고, 하나를 다시 보내지 않고도 그대로 쓰는지
send(t="guide_begin", frames=sr, bpm=120, first=0, bpb=4, title="m1", stems=[{"id": 1, "ch": 1}, {"id": 2, "ch": 2}])
ws.send_binary(b"\x08\0\0\0" + struct.pack("<h", 8000) * sr); ws.send_binary(b"\x08\1\0\0" + struct.pack("<h", 4000) * sr * 2)
send(t="guide_end"); wait(lambda: got["state"]["guide"]["title"] == "m1")
send(t="guide_begin", frames=sr, bpm=120, first=0, bpb=4, title="m2", stems=[{"id": 2}]); send(t="guide_end"); wait(lambda: got["state"]["guide"]["title"] == "m2")
send(t="mix", g=[0.5]); print("::notice::multitrack ok")
ws.close()
