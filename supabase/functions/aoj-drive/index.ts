// AOJ Session: 회원 확인을 거친 뒤 구글드라이브 연결 프로그램에 폴더 만들기 · 올리기 준비 · 공유 · 폴더 휴지통으로 보내기를 부탁한다.
// 로그인 확인은 이 함수가 직접 한다(회원 토큰을 저장 창고 함수로 검사).
// 구글 쪽 연결 프로그램(Apps Script)은 저장소에 없다. 'trash' 요청을 받는 줄은 gas-trash.js에 있다.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SRK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function db(fn: string, args: Record<string, unknown>) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SRK, Authorization: `Bearer ${SRK}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const t = await r.text();
  let j: any = null;
  try { j = t ? JSON.parse(t) : null; } catch (_) { /* 빈 응답 */ }
  if (!r.ok) throw new Error(j?.message || "저장 창고 오류가 났어요.");
  return j;
}

async function gas(cfg: any, body: Record<string, unknown>) {
  const r = await fetch(cfg.gas_url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...body, key: cfg.gas_key }),
    redirect: "follow",
  });
  const t = await r.text();
  let j: any = null;
  try { j = JSON.parse(t); } catch (_) { throw new Error("구글드라이브 연결 프로그램이 응답하지 않아요."); }
  if (j.error) throw new Error(j.error);
  return j;
}

// 지워지거나 완료된 의뢰의 폴더를 휴지통으로. 지울 목록은 저장 창고만 정하므로 누가 불러도 다른 폴더는 건드리지 못한다.
async function sweep(cfg: any) {
  let ok = 0, left = 0;
  for (const id of (await db("aoj_drive_todo", {})) || []) {
    try {
      const r = await gas(cfg, { action: "trash", folderId: id });
      if (!r.ok) throw new Error("폴더를 지우지 못했어요.");
      await db("aoj_drive_trashed", { p_folder: id });
      ok++;
    } catch (e) {
      left++;
      await db("aoj_drive_trashed", { p_folder: id, p_err: (e as Error).message || "실패" });
    }
  }
  return { ok, left };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const q = await req.json();
    const cfg = (await db("aoj_cfg", {})) || {};
    const connected = !!(cfg.gas_url && cfg.gas_key);
    if (q.action === "ping") return json({ connected });
    if (!connected) throw new Error("구글드라이브가 아직 연결되지 않았어요.");
    if (q.action === "sweep") return json(await sweep(cfg));
    const idx = q.idx === undefined || q.idx === null ? null : Number(q.idx);
    const ck = await db("aoj_upload_check", { p_token: q.token, p_post: q.post_id, p_idx: idx });
    let folderId = ck.folder_id;
    if (!folderId) {
      folderId = (await gas(cfg, { action: "folder", name: `${ck.day} ${ck.title} (${ck.author})` })).folderId;
      await db("aoj_set_folder", { p_post: q.post_id, p_folder: folderId });
    }
    if (q.action === "folder") return json({ ok: true });
    if (q.action === "start") {
      const size = Number(q.size);
      if (!(size > 0)) throw new Error("빈 파일은 올릴 수 없어요.");
      const r = await gas(cfg, {
        action: "start", folderId,
        sub: idx === null ? "" : `작업 파일_${ck.role}_${ck.nick}`,
        name: String(q.name || "파일"), mime: String(q.mime || "application/octet-stream"), size,
        origin: req.headers.get("origin") || "",
      });
      if (!r.uploadUrl) throw new Error("올리기 주소를 받지 못했어요.");
      return json({ uploadUrl: r.uploadUrl, relay: cfg.gas_url });
    }
    if (q.action === "done") {
      const r = await gas(cfg, { action: "share", fileId: String(q.file_id) });
      await db("aoj_file_add", { p_post: q.post_id, p_idx: idx, p_file: { name: r.name, size: r.size, url: r.url, fid: String(q.file_id), kind: q.kind === "guide" || q.kind === "multi" ? q.kind : undefined } });
      return json({ ok: true, url: r.url });
    }
    throw new Error("알 수 없는 요청이에요.");
  } catch (e) {
    return json({ error: (e as Error).message || "파일을 처리하지 못했어요." }, 400);
  }
});
