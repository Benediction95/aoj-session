/* 마감을 피하라 맵 검사: node --test test/game-maps.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { genMap, MAPS, OB, W, H } = createRequire(import.meta.url)('../game-maps.js');

MAPS.forEach((M, k) => test(`${k + 1}. ${M.name}`, () => {
  const m = genMap(k), I = (x, y) => y * W + x;
  if (M.alley) assert.deepEqual(m.bad, [], '집과 문 자리');
  assert.ok(M.w <= 46 && M.h <= H, '맵 크기');
  assert.equal(new Set(m.doors.map(d => d.i)).size, m.doors.length, '문이 겹치지 않음');
  for (const d of m.doors) { assert.equal(m.s[d.i], 0); assert.match(d.c, /^#[0-9a-f]{6}$/); }
  /* 시작 자리에서 모든 칸에 갈 수 있고, 문 자리 말고는 막다른 칸이 없음 */
  const to = new Map(m.doors.map(d => [d.i, d.to.i])), seen = new Set(), st = [I(m.sp[0] | 0, m.sp[1] | 0)];
  while (st.length) { const c = st.pop(); if (seen.has(c) || m.s[c]) continue; seen.add(c); st.push(c + 1, c - 1, c + W, c - W); if (to.has(c)) st.push(to.get(c)); }
  for (let c = 0; c < W * H; c++) if (!m.s[c]) {
    assert.ok(seen.has(c), `갈 수 없는 칸 ${c % W},${c / W | 0}`);
    if (M.alley && c % W < 46 && !to.has(c)) assert.ok([1, -1, W, -W].filter(d => !m.s[c + d]).length > 1, `막다른 칸 ${c % W},${c / W | 0}`);
  }
  if (!M.alley) return;
  for (const p of m.props) if (p.t == 'ob') assert.ok(OB[p.k], p.k);
  /* 골목 맵은 어디에도 3칸 x 3칸 빈터가 없음 */
  for (let y = 1; y < M.h - 3; y++) for (let x = 1; x < M.w - 3; x++) {
    let open = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) if (!m.s[I(x + a, y + b)]) open++;
    if (open == 9) assert.ok(M.name == '개미굴', `넓은 곳 ${x},${y}`);
  }
}));
