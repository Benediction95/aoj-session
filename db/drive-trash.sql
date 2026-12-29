-- 의뢰를 지우거나 완료하면 그 의뢰의 구글드라이브 폴더를 휴지통으로 보낸다.
-- 지울 폴더를 적어 두고(aoj_drive_trash) aoj-drive 함수가 처리한다. 못 지운 것은 매일 다시 해본다.
create table if not exists public.aoj_drive_trash(
  folder_id text primary key, post_id uuid, title text, was jsonb,
  at timestamptz not null default now(), done_at timestamptz, tries int not null default 0, err text);
alter table public.aoj_drive_trash enable row level security;
revoke all on public.aoj_drive_trash from public, anon, authenticated;

create or replace function public.aoj_drive_kick() returns void
 language sql security definer set search_path to 'public'
as $$ select net.http_post(url := 'https://xjteuuudirzoweqchjwb.supabase.co/functions/v1/aoj-drive', body := '{"action":"sweep"}'::jsonb,
  headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 60000) $$;
revoke all on function public.aoj_drive_kick() from public, anon, authenticated;

create or replace function public.aoj_posts_drive() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  -- was: 휴지통에서 되살릴 때 쓸 파일 주소
  insert into aoj_drive_trash(folder_id, post_id, title, was)
    values (old.folder_id, old.id, old.title, jsonb_build_object('files', old.files, 'parts', old.parts)) on conflict do nothing;
  -- 드라이브 쪽 사정으로 의뢰 삭제나 완료가 막히면 안 된다. 놓친 것은 매일 다시 한다.
  begin perform aoj_drive_kick(); exception when others then null; end;
  return null;
end $$;
revoke all on function public.aoj_posts_drive() from public, anon, authenticated;
drop trigger if exists aoj_posts_drive_del on public.aoj_posts;
create trigger aoj_posts_drive_del after delete on public.aoj_posts for each row when (old.folder_id is not null) execute function public.aoj_posts_drive();
drop trigger if exists aoj_posts_drive_done on public.aoj_posts;
create trigger aoj_posts_drive_done after update on public.aoj_posts for each row
  when (old.folder_id is not null and old.done_at is null and new.done_at is not null) execute function public.aoj_posts_drive();

create or replace function public.aoj_drive_todo() returns jsonb
 language sql security definer set search_path to 'public'
as $$ select coalesce(jsonb_agg(folder_id), '[]'::jsonb) from (select folder_id from aoj_drive_trash where done_at is null and tries < 60 order by tries, at limit 10) q $$;
revoke all on function public.aoj_drive_todo() from public, anon, authenticated;
grant execute on function public.aoj_drive_todo() to service_role;

-- 폴더가 지워졌으면 완료된 의뢰에 남은 파일 주소를 떼어 이름만 보이게 한다.
create or replace function public.aoj_drive_trashed(p_folder text, p_err text default null) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare v_post uuid;
begin
  if p_err is not null then update aoj_drive_trash set tries = tries + 1, err = left(p_err, 300) where folder_id = p_folder and done_at is null; return; end if;
  update aoj_drive_trash set done_at = now(), err = null where folder_id = p_folder and done_at is null returning post_id into v_post;
  if v_post is null then return; end if;
  perform set_config('aoj.rename', 'on', true);
  update aoj_posts p set
    files = coalesce((select jsonb_agg(f - 'url' - 'fid' order by n) from jsonb_array_elements(p.files) with ordinality t(f, n)), '[]'::jsonb),
    parts = coalesce((select jsonb_agg(case when jsonb_typeof(e->'files') = 'array' then e || jsonb_build_object('files',
        coalesce((select jsonb_agg(f - 'url' - 'fid' order by m) from jsonb_array_elements(e->'files') with ordinality u(f, m)), '[]'::jsonb)) else e end order by n)
      from jsonb_array_elements(p.parts) with ordinality t(e, n)), p.parts)
  where id = v_post and folder_id = p_folder and done_at is not null;
  perform set_config('aoj.rename', '', true);
end $$;
revoke all on function public.aoj_drive_trashed(text, text) from public, anon, authenticated;
grant execute on function public.aoj_drive_trashed(text, text) to service_role;

-- 완료된 의뢰에는 파일을 더 올리지 못하게 한다(지운 폴더로 들어가지 않게).
create or replace function public.aoj_upload_check(p_token uuid, p_post uuid, p_idx integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare v_me text := aoj_me(p_token); r aoj_posts; s jsonb;
begin
  select * into r from aoj_posts where id = p_post;
  if r.id is null then raise exception '글을 찾을 수 없어요.'; end if;
  if r.done_at is not null then raise exception '완료된 의뢰에는 파일을 올릴 수 없어요.'; end if;
  if p_idx is null then
    if r.author <> v_me then raise exception '글 작성자만 첨부할 수 있어요.'; end if;
    if jsonb_array_length(r.files) >= 30 then raise exception '첨부는 30개까지 넣을 수 있어요.'; end if;
  else
    s := r.parts -> p_idx;
    if s is null or p_idx < 0 or s->>'taker' is distinct from v_me then raise exception '참여한 본인만 파일을 올릴 수 있어요.'; end if;
    if jsonb_array_length(coalesce(s->'files','[]'::jsonb)) >= 30 then raise exception '파일은 30개까지 올릴 수 있어요.'; end if;
  end if;
  return jsonb_build_object('nick', v_me, 'author', r.author, 'title', r.title, 'folder_id', r.folder_id, 'role', coalesce(s->>'role',''),
    'day', to_char(r.created_at at time zone 'Asia/Seoul', 'YYMMDD'));
end $function$;

-- 매일 새벽 4시 20분(한국 시간)에 남은 것이 있으면 다시 한다.
select cron.schedule('aoj-drive-trash', '20 19 * * *', $$select public.aoj_drive_kick() where exists(select 1 from public.aoj_drive_trash where done_at is null and tries < 60)$$);
