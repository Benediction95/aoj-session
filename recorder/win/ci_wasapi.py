"""진짜 윈도우 기본 소리(WASAPI)와 가상 케이블(나간 소리가 입력으로 돌아옴)로, 소리가 끊기거나 튀지 않는지 확인해요.
순음만 흘려보내면 표본 하나만 빠지거나 자리가 어긋나도 바로 드러나요."""
import json, math, struct, sys, time
import websocket

ws = websocket.create_connection("ws://127.0.0.1:47800", origin="https://aojmusic.com", timeout=20)
send = lambda **o: ws.send(json.dumps(o))
got, air, part = {}, bytearray(), bytearray()

def wait(until, limit=20, what=""):
    end = time.time() + limit
    while time.time() < end:
        op, d = ws.recv_data()
        if op == 2:
            if d[0] == 6: air.extend(d[4:])
            if d[0] == 7: part.extend(d[4:]); got["part"] = 1
        elif op == 1:
            m = json.loads(d); got[m["t"]] = m
        if until(): return
    s = got.get("state", {})
    sys.exit(f"::error::{what} 시간 초과: {got.get('toast')} {json.dumps({k: s.get(k) for k in ('phase', 'err', 'ready', 'in_ch', 'sr', 'hosts')}, ensure_ascii=False)}")

def breaks(x, sr, hz):
    """순음은 y[n] = 2cos(w)y[n-1] - y[n-2]. 어긋난 곳(20ms 안의 것은 하나로)을 셈"""
    c, out, last = 2 * math.cos(2 * math.pi * hz / sr), 0, -9999
    for i in range(2, len(x)):
        if abs(x[i] - c * x[i - 1] + x[i - 2]) > 0.004:
            if i - last > sr * 0.005: out += 1
            last = i
    return out

send(t="hello", role="room"); wait(lambda: "state" in got, what="연결")
hs = {h["name"]: h for h in got["state"]["hosts"]}
print("::notice::hosts", json.dumps(hs, ensure_ascii=False))
w = hs["WASAPI"]; inp = next(d["name"] for d in w["inputs"] if "CABLE" in d["name"]); out = next(d["name"] for d in w["outputs"] if "16 Ch" not in d["name"] and "Virtual Cable" in d["name"])
send(t="set", cfg={"host": "WASAPI", "input": inp, "output": out, "monitor": 0, "count_in": False, "buffer": 128, "in_mask": 1, "in_gain": 1, "out_gain": 0})
wait(lambda: got["state"]["ready"] and got["state"]["cfg"]["input"] == inp, what="장치 열기")
send(t="room_open", title="ci wasapi", tracks=[{"name": "Loop", "ch": [0]}]); wait(lambda: "room" in got and got["state"]["room"], what="방 열기")
time.sleep(1); sr, hz = got["state"]["sr"], 440.0
n = sr * 12
send(t="guide_begin", frames=n, bpm=120, first=0, bpb=4, title="w", stems=[{"id": 1, "ch": 1}])
ws.send_binary(b"\x08\0\0\0" + struct.pack("<%dh" % n, *[round(12000 * math.sin(2 * math.pi * hz * i / sr)) for i in range(n)]))
send(t="guide_end", title="w"); wait(lambda: got["state"]["guide"]["title"] == "w", what="가이드"); send(t="mix", g=[1.0])

# 1. 디렉터에게 보내는 소리 (되돌아온 소리는 꺼 둠)
send(t="air", on=True); send(t="play", **{"from": 0}); wait(lambda: got["tick"]["pos"] > 2, what="재생"); air.clear()
t0 = time.time(); wait(lambda: got["tick"]["pos"] > 8, what="재생"); took = time.time() - t0
send(t="stop"); a = struct.unpack("<%df" % (len(air) // 4), bytes(air))[::2]
b1 = breaks(a, sr, hz)
print(f"::notice::air: sr={sr} seconds={len(a) / sr:.2f}/{took:.2f} breaks={b1}")

# 2. 녹음 파일 (케이블로 되돌아온 소리)
time.sleep(1); send(t="air", on=False); send(t="set", cfg={"out_gain": 0.8}); got.pop("room"); got["tick"] = {"pos": 0}
send(t="record", a=0.5, b=None); wait(lambda: got["tick"]["pos"] > 9 and got["state"]["phase"] == "rec", 30, "녹음"); send(t="stop"); wait(lambda: "room" in got, what="녹음 끝")
send(t="export"); wait(lambda: "exported" in got, what="내보내기"); f = got["exported"]["files"][0]
while len(part) < f["size"]:
    got.pop("part", None); send(t="file", i=0, off=len(part)); wait(lambda: "part" in got)
r = [int.from_bytes(part[i:i + 3], "little", signed=True) / 8388607 for i in range(44 + 3 * sr * 2, len(part) - 2, 3)][: sr * 6]
b2 = breaks(r, sr, hz)
print(f"::notice::take: seconds={len(r) / sr:.2f} peak={max(map(abs, r)):.3f} breaks={b2} in_ms={got['tick']['in_ms']} out_ms={got['tick']['out_ms']}")
assert max(map(abs, r)) > 0.05, "되돌아온 소리가 없음"
assert b1 <= 2 and b2 <= 2, f"소리가 끊김: 보내는 소리 {b1}번, 녹음 {b2}번"
