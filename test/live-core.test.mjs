import test from "node:test"; import assert from "node:assert/strict"; import { createRequire } from "node:module";
const C = createRequire(import.meta.url)("../live-core.js"), s = 0.5; // 120BPM
const midi = (at, len, notes) => ({ id: "m" + at, at, len, notes }), aud = (at, off, len) => ({ id: "a" + at, at, src: "s", off, len });
const N = (L) => C.notes(L).map((n) => n.map((x) => Math.round(x * 1000) / 1000));
test("자르기: 앞뒤가 이어지고, 걸친 음은 자른 자리에서 끝남", () => {
  const a = C.cut([aud(0, 1, 8)], 4, s); assert.deepEqual(a.map((c) => [c.at, c.off, c.len]), [[0, 1, 2], [4, 3, 6]]); assert.notEqual(a[0].id, a[1].id);
  const m = C.cut([midi(0, 8, [[3, 2, 60, 90], [4, 1, 62, 80]])], 4, s); assert.deepEqual(N(m), [[3, 1, 60, 90], [4, 1, 62, 80]]);
  assert.equal(C.cut([aud(0, 0, 4)], 0, s).length, 1); assert.equal(C.cut([aud(0, 0, 4)], 8, s).length, 1);
});
test("비우기와 놓기: 조각이 겹치지 않음", () => {
  assert.deepEqual(C.clear([aud(0, 0, 8)], 4, 8, s).map((c) => [c.at, c.off, c.len]), [[0, 0, 2], [8, 4, 4]]);
  const L = C.put([aud(0, 0, 4), aud(8, 0, 4)], aud(6, 0, 2), s); for (let i = 1; i < L.length; i++) assert.ok(L[i].at >= C.end(L[i - 1], s) - 1e-6);
});
test("끝 당기기: 파일보다 길어지지 않고, 가린 음은 다시 나옴", () => {
  assert.equal(C.trim(aud(0, 1, 2), "b", 99, s, 5).len, 4); const l = C.trim(aud(4, 1, 2), "a", 0, s, 5); assert.deepEqual([l.at, l.off, l.len], [2, 0, 3]);
  const m = midi(0, 4, [[0, 1, 60, 90], [2, 1, 62, 90]]), t = C.trim(m, "a", 2, s); assert.deepEqual(N([t]), [[2, 1, 62, 90]]); assert.deepEqual(N([C.trim(t, "a", 0, s)]), N([m]));
});
test("노트 저장: 조각 안팎의 음이 그대로 돌아옴", () => {
  const n = [[0.5, 1, 60, 90], [5, 1, 64, 90], [17.25, 3, 67, 70]], L = C.setNotes([midi(0, 4, [[1, 1, 50, 50]])], n, 4); assert.deepEqual(N(L), n);
  L.sort((a, b) => a.at - b.at); for (let i = 1; i < L.length; i++) assert.ok(L[i].at >= L[i - 1].at + L[i - 1].len - 1e-6);
  assert.deepEqual(N(C.setNotes(L, C.notes(L), 4)), n); assert.deepEqual(N(C.flat(L)), n); assert.deepEqual(C.notes(C.setNotes(L, [], 4)), []);
});
test("빠르기가 바뀌면 겹친 소리의 뒤를 줄임", () => { const L = C.fitAudio([aud(0, 0, 2), aud(4, 0, 2)], 0.25); assert.equal(L[0].len, 1); assert.equal(L[1].len, 2); });
