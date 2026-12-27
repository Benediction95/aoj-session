// 레코딩 룸 공동작업의 소리 파일. 의뢰를 올린 사람과 참여가 확정된 사람인지 aoj_col_ok 로 확인한 뒤 올리기·받기 주소를 내준다.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const files = sb.storage.from("aoj-collab");
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// 소리 번호 + .o(듣기용) 또는 .f0, .f1 …(원본 조각)
const okName = (n: unknown) => typeof n === "string" && /^[0-9a-f-]{36}\.(o|f\d{1,2})$/.test(n);

async function wipe(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) await files.remove(paths.slice(i, i + 100));
}
async function folder(id: string) {
  const { data, error } = await files.list(id, { limit: 1000 });
  if (error) throw new Error("저장된 파일을 읽지 못했어요.");
  return (data || []).filter((f) => f.name && f.id);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const q = await req.json(), post = String(q.post || "");
    if (!UUID.test(post)) throw new Error("의뢰를 찾을 수 없어요.");
    const { error } = await sb.rpc("aoj_col_ok", { p_token: q.token, p_post: post, p_write: q.action !== "down" });
    if (error) return json({ error: error.message }, 403);

    if (q.action === "up" || q.action === "down") {
      const names: string[] = Array.isArray(q.names) ? q.names : [];
      if (!names.length || names.length > 60 || !names.every(okName)) throw new Error("파일 이름이 올바르지 않아요.");
      if (q.action === "down") {
        const { data, error } = await files.createSignedUrls(names.map((n) => `${post}/${n}`), 3600);
        if (error) throw new Error("받기 주소를 만들지 못했어요.");
        return json({ urls: (data || []).map((d) => d.signedUrl) });
      }
      const urls = [];
      for (const n of names) {
        const { data, error } = await files.createSignedUploadUrl(`${post}/${n}`, { upsert: true });
        if (error || !data) throw new Error("올리기 주소를 받지 못했어요.");
        urls.push(data.signedUrl);
      }
      return json({ urls });
    }
    if (q.action === "prune") {
      const { data: refs, error } = await sb.rpc("aoj_col_refs", { p_post: post });
      if (error || !refs) throw new Error("파일을 정리하지 못했어요.");
      // 올리는 중인 파일을 지우지 않게 한 시간이 지난 것만
      const old = Date.now() - 3600e3, srcs = new Set<string>(refs.srcs), posts = new Set<string>(refs.posts);
      const gone = (await folder(post)).filter((f) => !srcs.has(f.name.slice(0, 36)) && Date.parse(f.created_at) < old).map((f) => `${post}/${f.name}`);
      // 지워진 의뢰의 폴더
      const { data: roots } = await files.list("", { limit: 1000 });
      for (const r of roots || []) if (UUID.test(r.name) && !posts.has(r.name)) gone.push(...(await folder(r.name)).map((f) => `${r.name}/${f.name}`));
      await wipe(gone);
      return json({ ok: true, removed: gone.length });
    }
    throw new Error("알 수 없는 요청이에요.");
  } catch (e) {
    return json({ error: (e as Error).message || "파일을 처리하지 못했어요." }, 400);
  }
});
