-- 파트 목록을 새로 나누고(보컬은 아티스트로 통합, 믹싱과 마스터링 분리, 코러스 추가),
-- 프로필에 없는 파트에도 신청할 수 있게 한다. index.html 의 PGROUPS, OLDPART 와 같은 규칙.
begin;

create or replace function public.aoj_new_roles(r text[]) returns text[] language sql immutable set search_path to 'public' as $f$
  select coalesce(array_agg(x order by n), '{}') from (
    select x, min(n * 10 + m) n from unnest(r) with ordinality as t(k, n),
      unnest(case k when '보컬' then array['아티스트'] when '믹싱·마스터링' then array['믹싱', '마스터링'] when '영상편집자' then array['영상 편집자'] else array[k] end) with ordinality as y(x, m)
    group by x) q $f$;
revoke all on function public.aoj_new_roles(text[]) from public, anon, authenticated;

-- 되돌릴 때 쓸 원래 값
create table if not exists public.aoj_part_backup(kind text, id text, old jsonb, at timestamptz default now(), primary key (kind, id));
alter table public.aoj_part_backup enable row level security;
revoke all on public.aoj_part_backup from public, anon, authenticated;
insert into public.aoj_part_backup(kind, id, old) select 'user', nick, to_jsonb(roles) from aoj_users where roles is distinct from aoj_new_roles(roles) on conflict do nothing;
insert into public.aoj_part_backup(kind, id, old) select 'post', p.id::text, p.parts from aoj_posts p
  where exists(select 1 from jsonb_array_elements(p.parts) e where e->>'role' in ('보컬', '영상편집자')) on conflict do nothing;

update aoj_users set roles = aoj_new_roles(roles) where roles is distinct from aoj_new_roles(roles);
update aoj_posts p set parts = (select jsonb_agg(case e->>'role' when '보컬' then e || '{"role":"아티스트"}' when '영상편집자' then e || '{"role":"영상 편집자"}' else e end order by n)
    from jsonb_array_elements(p.parts) with ordinality as t(e, n))
  where exists(select 1 from jsonb_array_elements(p.parts) e where e->>'role' in ('보컬', '영상편집자'));

-- 지금 서버에 있는 함수에서 필요한 줄만 바꾼다. 줄을 못 찾으면 아무것도 바꾸지 않고 멈춘다.
do $do$
declare c text[]; d text;
begin
  foreach c slice 1 in array array[
    ['aoj_part_apply', $a$  select roles into v_roles from aoj_users where nick = v_me;
  if not (s->>'role' = any(v_roles)) then raise exception '내 파트가 아니에요.'; end if;
$a$, ''],
    ['aoj_part_apply', ' v_roles text[];', ''],
    ['aoj_signup3', $a$v_roles text[] := coalesce(p_roles, '{}');$a$, $a$v_roles text[] := aoj_new_roles(coalesce(p_roles, '{}'));$a$],
    ['aoj_signup3', 'array_length(v_roles,1) > 12', 'array_length(v_roles,1) > 20'],
    ['aoj_signup3', $a$v_roles && array['아티스트','보컬']$a$, $a$'아티스트' = any(v_roles)$a$],
    ['aoj_signup3', '아티스트와 보컬은 인스타그램', '아티스트는 인스타그램'],
    ['aoj_save_profile', $a$jsonb_array_length(p->'roles') > 12$a$, $a$jsonb_array_length(p->'roles') > 20$a$],
    ['aoj_save_profile', $a$then array(select jsonb_array_elements_text(p->'roles')) else$a$, $a$then aoj_new_roles(array(select jsonb_array_elements_text(p->'roles'))) else$a$]]
  loop
    select pg_get_functiondef(p.oid) into strict d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = c[1];
    if (length(d) - length(replace(d, c[2], ''))) <> length(c[2]) then raise exception '% 함수에서 바꿀 줄을 찾지 못했어요: %', c[1], c[2]; end if;
    execute replace(d, c[2], c[3]);
  end loop;
end $do$;
commit;
