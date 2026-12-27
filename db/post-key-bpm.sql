-- 의뢰에 곡의 Key와 BPM을 적는다. 둘 다 비워 둘 수 있다.
alter table public.aoj_posts add column if not exists song_key text not null default '', add column if not exists bpm text not null default '';

-- 빈 값이면 '', 20~400 사이의 수면 그대로, 아니면 오류
create or replace function public.aoj_bpm(v text) returns text language plpgsql immutable set search_path to 'public' as $f$
declare t text := trim(coalesce(v,''));
begin
  if t = '' then return ''; end if;
  if t !~ '^[0-9]{2,3}(\.[0-9]{1,2})?$' or t::numeric not between 20 and 400 then raise exception 'BPM은 20에서 400 사이의 숫자로 적어주세요.'; end if;
  return t;
end $f$;
revoke all on function public.aoj_bpm(text) from public, anon, authenticated;

-- 글 올리기·고치기·보기 함수는 지금 서버에 있는 내용에서 필요한 줄만 바꾼다. 줄을 못 찾으면 아무것도 바꾸지 않고 멈춘다.
do $do$
declare c text[]; d text;
begin
  foreach c slice 1 in array array[
    ['aoj_post_create', 'title, body, yt, due, files, parts)', 'title, body, yt, due, song_key, bpm, files, parts)'],
    ['aoj_post_create', $a$left(coalesce(p->>'due',''), 10), aoj_files$a$, $a$left(coalesce(p->>'due',''), 10), left(trim(coalesce(p->>'key','')), 12), aoj_bpm(p->>'bpm'), aoj_files$a$],
    ['aoj_post_update', $a$due = left(coalesce(p->>'due',''), 10),$a$, $a$due = left(coalesce(p->>'due',''), 10),
    song_key = case when p ? 'key' then left(trim(coalesce(p->>'key','')), 12) else song_key end,
    bpm = case when p ? 'bpm' then aoj_bpm(p->>'bpm') else bpm end,$a$],
    ['aoj_snapshot', $a$'due', p.due,$a$, $a$'due', p.due, 'key', p.song_key, 'bpm', p.bpm,$a$]]
  loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = c[1];
    if position(c[3] in d) > 0 then continue; end if;
    if (length(d) - length(replace(d, c[2], ''))) <> length(c[2]) then raise exception '% 함수에서 바꿀 줄을 찾지 못했어요.', c[1]; end if;
    execute replace(d, c[2], c[3]);
  end loop;
end $do$;
