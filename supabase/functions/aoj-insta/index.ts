// 인스타그램 계정 분석: 회원은 신청만 하고, 여기서는 공개 숫자를 가져와 계산해 둔다. 조언은 매일 아침 도는 에이전트가 쓴다 (db/insta-agent.sql).
import { createClient } from "npm:@supabase/supabase-js@2";
import { bestOf, calc, cleanName, DAY, peerRow, trimMedia } from "./stats.js";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const env = (k: string) => Deno.env.get(k) || "";
const sb = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const GRAPH = "https://graph.facebook.com/v25.0";
const ready = () => !!(env("IG_TOKEN") && env("IG_USER_ID"));
class Say extends Error { gone = false; } // 회원에게 그대로 보여 줘도 되는 말

async function graph(path: string, q: Record<string, string>) {
  const r = await fetch(`${GRAPH}/${path}?${new URLSearchParams(q)}`, { headers: { Authorization: `Bearer ${env("IG_TOKEN")}` }, signal: AbortSignal.timeout(25000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) { const e = new Error(j.error?.message || `graph ${r.status}`) as Error & { code?: number; sub?: number }; e.code = j.error?.code; e.sub = j.error?.error_subcode; throw e; }
  return j;
}
async function look(name: string) {
  const m = "caption,timestamp,permalink,media_type,media_product_type,like_count,comments_count,view_count";
  try {
    const j = await graph(env("IG_USER_ID"), { fields: `username,business_discovery.username(${name}){username,name,biography,followers_count,media_count,media.limit(30){${m}}}` });
    return { d: j.business_discovery, own: String(j.username || "").toLowerCase() === name };
  } catch (e) {
    const x = e as Error & { code?: number; sub?: number };
    console.error("look", x.code, x.sub, x.message);
    if (x.sub === 2207013 || x.code === 110) { const g = new Say("계정을 찾지 못했어요. 이름이 맞는지, 프로페셔널 계정(비즈니스 또는 크리에이터)인지 확인해 주세요."); g.gone = true; throw g; }
    throw new Say("인스타그램에서 정보를 가져오지 못했어요. 잠시 뒤 다시 해주세요.");
  }
}
// 우리 연결 계정일 때만 하루별 도달(게시물을 본 계정 수)을 볼 수 있다
async function reach(now: number) {
  try {
    const j = await graph(`${env("IG_USER_ID")}/insights`, { metric: "reach", period: "day", since: String(Math.floor((now - 28 * DAY) / 1000)), until: String(Math.floor(now / 1000)) });
    return (j.data?.[0]?.values || []).map((v: { end_time: string; value: number }) => ({ t: Date.parse(v.end_time), v: v.value })).filter((v: { t: number; v: number }) => isFinite(v.t) && typeof v.v === "number");
  } catch (e) { console.error("reach", (e as Error).message); return null; }
}
const must = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error) { console.error("db", r.error.message); throw new Error("db"); } return r.data; };

type Ig = { nick: string; username: string | null; last_run_at: string | null; next_at: string | null; busy_until: string; err: string | null; peers: string[]; peers_no: string[] };
async function collect(nick: string) {
  const now = Date.now(), until = new Date(now + 3 * 60e3).toISOString(), iso = (t: number) => new Date(t).toISOString();
  // 같은 회원이 겹쳐 돌지 않게 먼저 자리를 잡는다
  const got = must(await sb.from("aoj_ig").update({ busy_until: until }).eq("nick", nick).not("username", "is", null).lte("next_at", iso(now)).lt("busy_until", iso(now)).select("*")) as Ig[];
  if (!got.length) return false;
  const a = got[0], name = a.username!;
  try {
    const { d, own } = await look(name), media = trimMedia(d.media?.data), stats = calc(d.followers_count, d.media_count, media, now);
    if (!media.length) throw new Say("아직 분석할 게시물이 없어요. 게시물을 올린 뒤 다시 해주세요.");
    const names = a.peers.slice(0, 10), rs = await Promise.allSettled(names.map(async (n) => peerRow(n, (await look(n)).d, now)));
    const peers = rs.flatMap((r) => r.status === "fulfilled" && r.value.top.length ? [r.value] : []);
    // 없거나 프로페셔널이 아닌 계정은 다음부터 비교에서 뺀다
    const gone = names.filter((_, i) => rs[i].status === "rejected" && ((rs[i] as PromiseRejectedResult).reason as Say)?.gone);
    if (gone.length) await sb.from("aoj_ig").update({ peers: a.peers.filter((n) => !gone.includes(n)), peers_no: [...new Set([...a.peers_no, ...gone])].slice(-60) }).eq("nick", nick);
    const flow = own ? await reach(now) : null;
    must(await sb.from("aoj_ig_runs").insert({ nick, username: name, ran_at: iso(now), stats, media, best: bestOf(media), peers, advice: null, reach: flow }));
    return true;
  } catch (e) {
    const x = e as Say;
    await sb.from("aoj_ig").update({ err: e instanceof Say ? x.message : "분석하지 못했어요. 내일 다시 해볼게요.", next_at: iso(now + (x.gone ? 7 : 0.9) * DAY) }).eq("nick", nick).eq("username", name);
    throw e;
  } finally { await sb.from("aoj_ig").update({ busy_until: iso(0) }).eq("nick", nick).eq("busy_until", until); }
}
const mine = async (nick: string) => must(await sb.from("aoj_ig").select("*").eq("nick", nick).maybeSingle()) as Ig | null;
async function view(nick: string) {
  const a = await mine(nick);
  const u = must(await sb.from("aoj_users").select("is_admin").eq("nick", nick).maybeSingle()) as { is_admin: boolean } | null, admin = !!u?.is_admin;
  if (!a?.username) return { ready: ready(), admin, username: null };
  const runs = must(await sb.from("aoj_ig_runs").select("ran_at,stats,media,advice,reach,peers").eq("nick", nick).eq("username", a.username).not("advice", "is", null).order("ran_at", { ascending: false }).limit(1)) as Record<string, unknown>[];
  const hist = must(await sb.from("aoj_ig_runs").select("ran_at,f:stats->followers,v:stats->viewsMid").eq("nick", nick).eq("username", a.username).not("advice", "is", null).order("ran_at", { ascending: false }).limit(26)) as { ran_at: string; f: number; v: number }[];
  const c = runs[0], next = Date.parse(a.next_at || "") || Date.now();
  return { ready: ready(), admin, username: a.username, err: a.err, next, wait: next <= Date.now(), peers: a.peers,
    run: c ? { ...c, peers: (c.peers as Record<string, unknown>[]).map(({ top: _t, bio: _b, ...p }) => p), t: Date.parse(String(c.ran_at)) } : null, hist: hist.reverse().map((h) => ({ t: Date.parse(h.ran_at), f: h.f, v: h.v })) };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const q = await req.json();
    if (q.action === "collect") {
      const { data: k } = await sb.from("aoj_config").select("value").eq("key", "ig_cron_key").maybeSingle();
      if (!k?.value || q.key !== k.value) return json({ error: "권한이 없어요." }, 403);
      if (!ready()) return json({ ready: false });
      const rs = await Promise.allSettled((Array.isArray(q.nicks) ? q.nicks : []).slice(0, 3).map((n: unknown) => collect(String(n))));
      return json({ done: rs.filter((r) => r.status === "fulfilled" && r.value).length, failed: rs.filter((r) => r.status === "rejected").length });
    }
    if (!/^[0-9a-f-]{36}$/i.test(String(q.token || ""))) throw new Say("로그인이 필요해요. 다시 로그인해 주세요.");
    const { data: nick, error } = await sb.rpc("aoj_me", { p_token: q.token });
    if (error || !nick) throw new Say("로그인이 필요해요. 다시 로그인해 주세요.");
    if (q.action === "get") return json(await view(nick));
    if (q.action === "off") {
      must(await sb.from("aoj_ig_runs").delete().eq("nick", nick));
      must(await sb.from("aoj_ig").update({ username: null, err: null, peers: [], peers_no: [] }).eq("nick", nick));
      return json(await view(nick));
    }
    if (!ready()) throw new Say("아직 준비 중인 기능이에요.");
    const name = cleanName(q.username), a = await mine(nick);
    if (!name) throw new Say("인스타그램 계정 이름이나 프로필 주소를 확인해 주세요.");
    if (q.action === "set") {
      // 일주일에 한 번: 껐다 켜거나 계정을 바꿔도 지난 분석 뒤 정해진 차례를 기다린다
      const last = Date.parse(a?.last_run_at || ""), early = isFinite(last) && Date.now() - last < 6 * DAY && a?.next_at;
      const same = a?.username === name;
      must(await sb.from("aoj_ig_runs").delete().eq("nick", nick).is("advice", null));
      must(await sb.from("aoj_ig").upsert({ nick, username: name, err: null, next_at: early ? a!.next_at : new Date().toISOString(), ...(same ? {} : { peers: [], peers_no: [] }) }));
      return json(await view(nick));
    }
    if (!a?.username) throw new Say("먼저 분석 받기를 켜 주세요.");
    if (q.action === "peerOff") {
      must(await sb.from("aoj_ig").update({ peers: a.peers.filter((n) => n !== name), peers_no: [...new Set([...a.peers_no, name])].slice(-60) }).eq("nick", nick));
      return json(await view(nick));
    }
    if (q.action === "peerAdd") {
      if (name === a.username) throw new Say("내 계정은 비교 계정으로 넣을 수 없어요.");
      if (!a.peers.includes(name) && a.peers.length >= 10) throw new Say("비교 계정은 10개까지예요. 하나를 빼고 넣어 주세요.");
      must(await sb.from("aoj_ig").update({ peers: [...new Set([...a.peers, name])], peers_no: a.peers_no.filter((n) => n !== name) }).eq("nick", nick));
      return json(await view(nick));
    }
    throw new Say("알 수 없는 요청이에요.");
  } catch (e) {
    if (!(e instanceof Say)) console.error(e);
    return json({ error: e instanceof Say ? e.message : "처리하지 못했어요. 잠시 뒤 다시 해주세요." }, 400);
  }
});
