import test from "node:test"; import assert from "node:assert/strict";
import { bestOf, calc, cleanName, DAY, peerRow, trimMedia } from "../supabase/functions/aoj-insta/stats.js";
const now = Date.parse("2026-12-24T02:00:00Z"), at = (d) => new Date(now - d * DAY).toISOString();
test("계정 이름", () => {
  for (const v of ["@I.am.Windi", "https://www.instagram.com/i.am.windi/?hl=ko", "instagram.com/i.am.windi"]) assert.equal(cleanName(v), "i.am.windi");
  for (const v of ["", "윈디", "a b", "https://instagram.com/reel/abc", "a){id}", "a..b", "x".repeat(31), "https://youtube.com/@a"]) assert.equal(cleanName(v), "");
});
test("숫자 계산", () => {
  const m = trimMedia([{ timestamp: at(1), media_product_type: "REELS", view_count: 300, like_count: 10, comments_count: 2 }, { timestamp: at(5), media_product_type: "REELS", view_count: 100, like_count: 4 }, { timestamp: at(400), media_type: "IMAGE" }, { caption: "시간 없음" }]);
  assert.equal(m.length, 3); const s = calc(100, 91, m, now);
  assert.equal(s.viewsMid, 200); assert.equal(s.reactAvg, 8); assert.equal(s.reactRate, 8); assert.equal(s.gapAvg, 4); assert.equal(s.lastDays, 1);
  assert.equal(s.weeks.length, 8); assert.equal(s.weeks[7].n, 2); assert.equal(bestOf(m)[0].likes, 10);
});
test("비어 있는 계정", () => { const s = calc(0, 0, [], now); assert.equal(s.viewsMid, null); assert.equal(s.reactRate, null); assert.equal(s.lastDays, null); assert.deepEqual(bestOf([]), []); });
test("비교 계정 줄이기", () => {
  const p = peerRow("a", { followers_count: 10, biography: "소개", media: { data: Array.from({ length: 9 }, (_, i) => ({ timestamp: at(i), media_product_type: "REELS", view_count: i * 10, like_count: 1, caption: "글" + i })) } }, now);
  assert.equal(p.viewsMid, 40); assert.equal(p.top.length, 7); assert.equal(p.top[0].views, 80); assert.deepEqual(peerRow("b", {}, now).top, []);
});
