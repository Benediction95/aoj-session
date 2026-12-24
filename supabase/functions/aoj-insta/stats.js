// 인스타그램 계정 분석: 숫자 계산만 하는 곳 (바깥 연결 없음)
export const DAY = 864e5;
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const num = (v) => typeof v === "number" && isFinite(v) ? v : null;

// 주소나 @이름에서 계정 이름만 꺼낸다. 아니면 ''
export function cleanName(v) {
  let s = String(v || "").trim();
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/([^/?#]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, "").toLowerCase();
  if (["p", "reel", "reels", "tv", "stories", "explore", "accounts"].includes(s)) return "";
  return /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/.test(s) ? s : "";
}
export function trimMedia(list) {
  return (list || []).filter((m) => m && m.timestamp && !isNaN(Date.parse(m.timestamp))).map((m) => ({
    t: Date.parse(m.timestamp),
    kind: m.media_product_type === "REELS" ? "릴스" : m.media_type === "CAROUSEL_ALBUM" ? "넘겨 보는 글" : m.media_type === "VIDEO" ? "영상" : "사진",
    views: num(m.view_count), likes: num(m.like_count), comments: num(m.comments_count),
    cap: [...String(m.caption || "").replace(/\s+/g, " ").trim()].slice(0, 120).join(""),
    url: /^https:\/\/(www\.)?instagram\.com\//.test(m.permalink || "") ? m.permalink : "",
  })).sort((a, b) => a.t - b.t);
}
export function calc(followers, mediaCount, media, now) {
  const reels = media.filter((m) => m.kind === "릴스" && m.views != null);
  const react = media.filter((m) => m.likes != null).map((m) => m.likes + (m.comments || 0));
  // 고정 게시물처럼 아주 오래된 글이 간격을 흐리지 않게 최근 90일만 본다
  const rec = media.filter((m) => now - m.t <= 90 * DAY), gaps = rec.slice(1).map((m, i) => (m.t - rec[i].t) / DAY);
  const weeks = Array.from({ length: 8 }, (_, i) => { const end = now - (7 - i) * 7 * DAY, start = end - 7 * DAY; return { t: start, n: media.filter((m) => m.t > start && m.t <= end).length }; });
  const reactAvg = avg(react);
  return {
    followers: num(followers), mediaCount: num(mediaCount), looked: media.length, reels: reels.length,
    viewsMid: med(reels.map((m) => m.views)), reactAvg: reactAvg == null ? null : Math.round(reactAvg * 10) / 10,
    reactRate: reactAvg != null && followers > 0 ? Math.round(reactAvg / followers * 1000) / 10 : null,
    gapAvg: gaps.length ? Math.round(avg(gaps) * 10) / 10 : null, gapMax: gaps.length ? Math.round(Math.max(...gaps)) : null,
    lastDays: media.length ? Math.floor((now - media[media.length - 1].t) / DAY) : null, weeks,
  };
}
export function bestOf(media) {
  const score = (m) => m.views != null ? m.views : null, reels = media.filter((m) => score(m) != null);
  const L = reels.length >= 3 ? reels : media.filter((m) => m.likes != null), f = reels.length >= 3 ? score : (m) => m.likes + (m.comments || 0);
  return [...L].sort((a, b) => f(b) - f(a)).slice(0, 3);
}
// 비교 계정 하나를 숫자와 잘된 글 몇 개로 줄인다
export function peerRow(name, d, now) {
  const media = trimMedia(d.media?.data), s = calc(d.followers_count, d.media_count, media, now);
  return { name, followers: s.followers, viewsMid: s.viewsMid, reactRate: s.reactRate, gapAvg: s.gapAvg, lastDays: s.lastDays, bio: [...String(d.biography || "").replace(/\s+/g, " ").trim()].slice(0, 150).join(""),
    top: bestOf(media).concat(media.slice(-4)).filter((m, i, a) => a.indexOf(m) === i).map((m) => ({ kind: m.kind, views: m.views, likes: m.likes, comments: m.comments, text: m.cap })) };
}
