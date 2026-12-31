// Live Session 의 소리 파일. 운영자의 자기 프로젝트인지 aoj_live_ok 로 확인한 뒤 올리기·받기 주소를 내준다.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const files = sb.storage.from("aoj-live");
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// 소리 번호 + .f0, .f1 …(파일 조각)
const okName = (n: unknown) => typeof n === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.f\d{1,2}$/.test(n);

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
    const q = await req.json(), project = String(q.project || "");
    if (!UUID.test(project)) throw new Error("프로젝트를 찾을 수 없어요.");
    const { error } = await sb.rpc("aoj_live_ok", { p_token: q.token, p_project: project });
    if (error) return json({ error: error.message }, 403);

    if (q.action === "up" || q.action === "down") {
      const names: string[] = Array.isArray(q.names) ? q.names : [];
      if (!names.length || names.length > 60 || !names.every(okName)) throw new Error("파일 이름이 올바르지 않아요.");
      if (q.action === "down") {
        const { data, error } = await files.createSignedUrls(names.map((n) => `${project}/${n}`), 600);
        if (error) throw new Error("받기 주소를 만들지 못했어요.");
        return json({ urls: (data || []).map((d) => d.signedUrl) });
      }
      const urls = [];
      for (const n of names) {
        const { data, error } = await files.createSignedUploadUrl(`${project}/${n}`);
        if (error || !data) throw new Error("올리기 주소를 받지 못했어요.");
        urls.push(data.signedUrl);
      }
      return json({ urls });
    }
    if (q.action === "delete") {
      const gone = (await folder(project)).map((f) => `${project}/${f.name}`);
      const { error } = await sb.rpc("aoj_live_del", { p_token: q.token, p_project: project });
      if (error) return json({ error: error.message }, 403);
      await wipe(gone);
      return json({ ok: true });
    }
    if (q.action !== "prune") throw new Error("알 수 없는 요청이에요.");
    // 안 쓰는 소리 치우기. 올리는 중인 파일을 지우지 않게 한 시간이 지난 것만
    const { data: refs, error: bad } = await sb.rpc("aoj_live_refs", { p_project: project });
    if (bad || !refs) throw new Error("파일을 정리하지 못했어요.");
    const old = Date.now() - 3600e3, keep = new Set<string>(refs);
    const gone = (await folder(project)).filter((f) => !keep.has(f.name.slice(0, 36)) && Date.parse(f.created_at || "") < old).map((f) => `${project}/${f.name}`);
    await wipe(gone);
    return json({ ok: true, removed: gone.length });
  } catch (e) {
    return json({ error: (e as Error).message || "파일을 처리하지 못했어요." }, 400);
  }
});
