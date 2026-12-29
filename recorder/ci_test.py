"""윈도우나 맥에서 켜 둔 프로그램(AOJ_FAKE=1)에 스튜디오처럼 붙어서 녹음, 웹캠, 위치를 확인해요."""
import json, math, struct, sys, time
import websocket

ws = websocket.create_connection("ws://127.0.0.1:47800", origin="http://localhost:1", timeout=20)
send = lambda **o: ws.send(json.dumps(o))
state, takes, cur, audio, video, more, lvs = {}, [], None, b"", b"", {}, []

def pump(until, limit):
    global state, cur, audio, video, more, lvs
    end = time.time() + limit
    while time.time() < end:
        op, d = ws.recv_data()
        if op == 2:
            if d[0] == 3 and d[1] == 0: audio += d[4:]
            if d[0] == 3 and d[1] > 0: more[d[1]] = more.get(d[1], b"") + d[4:]
            if d[0] == 4: video += d[4:]
        elif op == 1:
            m = json.loads(d)
            if m["t"] == "state": state = m
            if m["t"] == "tick": lvs = m["lvs"]
            if m["t"] == "take": cur, audio, video, more = m, b"", b"", {}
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

# ---------- 예비 카운트: 마디 중간에서 녹음해도 마디 첫 박부터 한 마디 ----------
froms = []
_recv = ws.recv_data
def recv():
    op, d = _recv()
    if op == 1 and (x := json.loads(d))["t"] == "rec": froms.append((x["a"], x["from"]))
    return op, d
ws.recv_data = recv
send(t="set", cfg={"cam": False, "count_in": True}); pump(lambda: state["cfg"]["count_in"], 5)
for a, first, want in ((2.7, 0, 0.0), (0.0, 0.7, -1.3)):
    send(t="tempo", bpm=120, first=first, bpb=4); pump(lambda: state["guide"]["first"] == first, 5)
    froms.clear(); send(t="record", a=a, b=None); pump(lambda: froms, 5)
    assert froms[0][0] == a and abs(froms[0][1] - want) < 1e-6, (a, first, froms)
    send(t="stop"); pump(lambda: state["phase"] == "idle", 10)
send(t="tempo", bpm=120, first=0, bpb=4); pump(lambda: state["guide"]["first"] == 0, 5)
print("::notice::count-in ok")

# ---------- 스튜디오에서 드럼처럼 입력 여러 개를 따로 ----------
assert "chs" not in m, "입력 하나일 때는 예전과 같아야 함"
send(t="set", cfg={"cam": False}); send(t="inputs", chs=[0, 4, 9, 11]); pump(lambda: state.get("inputs") == [0, 4, 9, 11], 5)
send(t="latency"); pump(lambda: state.get("phase") == "latency", 5); pump(lambda: state.get("phase") == "idle", 10)
assert abs(state["corr"]) < 200, "여러 입력일 때 지연 재기"
takes.clear(); send(t="record", a=1.0, b=3.0, punch=True); pump(lambda: len(lvs) == 4 and lvs[3] > 0.05, 15); pump(lambda: takes, 20)
m, a, v = takes[0]
assert m["chs"] == [0, 4, 9, 11] and sorted(more) == [1, 2, 3], (m, sorted(more))
errs = []
for k, c in enumerate(m["chs"]):
    raw = a if k == 0 else more[k]; x = struct.unpack("<%df" % (len(raw) // 4), raw); assert len(x) == m["frames"]
    errs.append(max(abs(x[round((t - m["t0"]) * sr)] - tone[round(t * sr)] * (1 - c * 0.05)) for t in (1.1, 1.7, 2.3, 2.9)))
print(f"::notice::multi ok: errors={[round(e, 6) for e in errs]}")
assert max(errs) < 1e-3, "입력이 섞였거나 위치가 어긋남"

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
# 앞 한 마디(-1~1초)도 녹음되어 있어서 왼쪽을 당기면 0초부터 나와야 함
tk = got.pop("room")["takes"][-1]; assert tk["a"] == 1 and tk["t0"] <= 0, tk["t0"]
send(t="take_trim", id=tk["id"], a=0.4, b=tk["b"]); wait(lambda: "room" in got)
assert got["room"]["takes"][-1]["a"] == 0.4 and got["room"]["takes"][-1]["b"] == tk["b"]
send(t="export"); wait(lambda: "exported" in got)
fs = got["exported"]["files"]
for i, f in enumerate(fs):
    while len(parts.get(i, b"")) < f["size"]:
        got.pop("part", None); send(t="file", i=i, off=len(parts.get(i, b""))); wait(lambda: "part" in got)
at = lambda b, ch, t: int.from_bytes(b[44 + round(t * sr) * ch * 3:][:3], "little", signed=True) / 8388607
err = max(abs(at(parts[0], 1, t) - tone[round(t * sr)]) for t in (0.7, 1.2, 1.9, 2.6))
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
