-- Live Session: 운영자(대표)만 쓴다. 프로젝트를 만들고, 열고, 소리를 받는 모든 함수가 운영자인지, 자기 프로젝트인지 확인한다.
-- 소리 파일은 저장 공간 aoj-live 에 있고, 엣지 함수 aoj-live 가 같은 규칙(aoj_live_ok)을 확인한 뒤 주소를 내준다.
begin;

create table if not exists public.aoj_live(
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 1 and 80),
  owner text not null references public.aoj_users(nick) on update cascade on delete cascade,
  bpm numeric not null default 120, bpb int not null default 4, secs jsonb not null default '[]',
  rev bigint not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
-- clips: 미디는 {id, at, len, notes:[[자리, 길이, 음, 세기]]}(모두 박), 소리는 {id, at(박), src, off, len(초)}
create table if not exists public.aoj_live_tracks(
  id uuid primary key, project uuid not null references public.aoj_live(id) on delete cascade, kind text not null check (kind in ('midi', 'audio')),
  name text not null, inst text not null default '', vol numeric not null default 1, pan numeric not null default 0,
  clips jsonb not null default '[]', ver int not null default 1, n bigint generated always as identity);
create table if not exists public.aoj_live_srcs(
  id uuid primary key, project uuid not null references public.aoj_live(id) on delete cascade, name text not null, dur float8 not null,
  parts int not null check (parts between 1 and 20), size bigint not null, peaks text not null default '', gone_at timestamptz default now());
create index if not exists aoj_live_owner on public.aoj_live(owner);
create index if not exists aoj_live_tracks_project on public.aoj_live_tracks(project);
create index if not exists aoj_live_srcs_project on public.aoj_live_srcs(project);
alter table public.aoj_live enable row level security;
alter table public.aoj_live_tracks enable row level security;
alter table public.aoj_live_srcs enable row level security;
revoke all on public.aoj_live, public.aoj_live_tracks, public.aoj_live_srcs from public, anon, authenticated;

insert into storage.buckets(id, name, public, file_size_limit) values ('aoj-live', 'aoj-live', false, 52428800) on conflict (id) do nothing;

-- 운영자이고 자기 프로젝트인지. 내 닉네임을 돌려준다.
create or replace function public.aoj_live_ok(p_token uuid, p_project uuid) returns text
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_owner(p_token);
begin
  if not exists(select 1 from aoj_live where id = p_project and owner = v_me) then raise exception '프로젝트를 찾을 수 없어요.'; end if;
  return v_me;
end $f$;

create or replace function public.aoj_live_list(p_token uuid) returns jsonb
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_owner(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'bpm', p.bpm, 't', aoj_ms(p.updated_at),
      'tracks', (select count(*) from aoj_live_tracks t where t.project = p.id)) order by p.updated_at desc) from aoj_live p where p.owner = v_me), '[]'::jsonb);
end $f$;

create or replace function public.aoj_live_create(p_token uuid, p_title text) returns uuid
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_owner(p_token); v uuid;
begin
  if length(trim(coalesce(p_title, ''))) not between 1 and 80 then raise exception '프로젝트 이름을 적어 주세요. 80자까지 쓸 수 있어요.'; end if;
  insert into aoj_live(title, owner) values (trim(p_title), v_me) returning id into v;
  return v;
end $f$;

create or replace function public.aoj_live_rename(p_token uuid, p_project uuid, p_title text) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
begin
  perform aoj_live_ok(p_token, p_project);
  if length(trim(coalesce(p_title, ''))) not between 1 and 80 then raise exception '프로젝트 이름을 적어 주세요. 80자까지 쓸 수 있어요.'; end if;
  update aoj_live set title = trim(p_title), rev = rev + 1 where id = p_project;
end $f$;

create or replace function public.aoj_live_del(p_token uuid, p_project uuid) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
begin
  perform aoj_live_ok(p_token, p_project);
  delete from aoj_live where id = p_project;
end $f$;

-- p_rev 와 다르면 전체를, 같으면 이름만 돌려준다.
create or replace function public.aoj_live_sync(p_token uuid, p_project uuid, p_rev bigint) returns jsonb
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare p aoj_live;
begin
  perform aoj_live_ok(p_token, p_project);
  select * into p from aoj_live where id = p_project;
  return jsonb_build_object('title', p.title, 'rev', p.rev)
    || case when p.rev is not distinct from p_rev then '{}'::jsonb else jsonb_build_object('meta', jsonb_build_object('bpm', p.bpm, 'bpb', p.bpb, 'secs', p.secs),
      'tracks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'inst', inst, 'vol', vol, 'pan', pan, 'clips', clips, 'ver', ver) order by n) from aoj_live_tracks where project = p.id), '[]'::jsonb),
      'srcs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'dur', dur, 'parts', parts, 'peaks', peaks)) from aoj_live_srcs where project = p.id and gone_at is null), '[]'::jsonb)) end;
end $f$;

create or replace function public.aoj_live_meta(p_token uuid, p_project uuid, p_meta jsonb) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare b numeric := (p_meta->>'bpm')::numeric; k int := (p_meta->>'bpb')::int; s jsonb := p_meta->'secs';
begin
  perform aoj_live_ok(p_token, p_project);
  if b not between 20 and 400 or k not between 1 and 12 then raise exception '빠르기를 다시 확인해 주세요.'; end if;
  if s is not null and (jsonb_typeof(s) <> 'array' or jsonb_array_length(s) > 100 or octet_length(s::text) > 10000) then raise exception '파트를 저장하지 못했어요.'; end if;
  update aoj_live set bpm = coalesce(b, bpm), bpb = coalesce(k, bpb), secs = coalesce(s, secs), rev = rev + 1, updated_at = now() where id = p_project;
end $f$;

-- 아무 트랙도 쓰지 않는 소리에 표시한다. 되돌리기로 다시 쓰면 표시를 지운다.
create or replace function public.aoj_live_gone(p_project uuid) returns void
 language sql security definer set search_path to 'public' as $f$
  with used as (select distinct c->>'src' id from aoj_live_tracks t, jsonb_array_elements(t.clips) c where t.project = p_project and t.kind = 'audio')
  update aoj_live_srcs s set gone_at = case when s.gone_at is null then now() end
    where project = p_project and (gone_at is null) <> exists(select 1 from used u where u.id = s.id::text) $f$;
revoke all on function public.aoj_live_gone(uuid) from public, anon, authenticated;

-- 트랙 하나를 만들거나(p_set 에 kind), 준 것만 바꾼다. clips 를 바꿀 때는 내가 보고 있던 ver 를 함께 보내고, 그사이 다른 창에서 고쳤으면 막는다. 새 ver 를 돌려준다.
create or replace function public.aoj_live_track(p_token uuid, p_project uuid, p_id uuid, p_set jsonb, p_ver int default null) returns int
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare t aoj_live_tracks; c jsonb := p_set->'clips'; v int;
begin
  perform aoj_live_ok(p_token, p_project);
  update aoj_live set rev = rev + 1, updated_at = now() where id = p_project;
  if c is not null and (jsonb_typeof(c) <> 'array' or jsonb_array_length(c) > 1000 or octet_length(c::text) > 1000000) then raise exception '트랙 하나에 넣을 수 있는 양을 넘었어요.'; end if;
  select * into t from aoj_live_tracks where id = p_id;
  if t.id is not null and t.project <> p_project then raise exception '트랙을 찾을 수 없어요.'; end if;
  if t.id is null then
    if not p_set ? 'kind' then raise exception '이미 지워진 트랙이에요.'; end if;
    if (select count(*) from aoj_live_tracks where project = p_project) >= 48 then raise exception '트랙은 모두 48개까지 만들 수 있어요.'; end if;
    insert into aoj_live_tracks(id, project, kind, name) values (p_id, p_project, p_set->>'kind', 'Track');
  elsif c is not null and p_ver is distinct from t.ver then raise exception '다른 창에서 방금 이 트랙을 고쳤어요. 새로 받았으니 다시 해 주세요.'; end if;
  update aoj_live_tracks set name = coalesce(nullif(left(trim(p_set->>'name'), 60), ''), name), inst = coalesce(left(p_set->>'inst', 20), inst),
    vol = least(1.4, greatest(0, coalesce((p_set->>'vol')::numeric, vol))), pan = least(1, greatest(-1, coalesce((p_set->>'pan')::numeric, pan))),
    clips = coalesce(c, clips), ver = ver + case when c is null then 0 else 1 end where id = p_id returning ver into v;
  if c is not null then perform aoj_live_gone(p_project); end if;
  return v;
end $f$;

create or replace function public.aoj_live_track_del(p_token uuid, p_project uuid, p_id uuid) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
begin
  perform aoj_live_ok(p_token, p_project);
  update aoj_live set rev = rev + 1, updated_at = now() where id = p_project;
  delete from aoj_live_tracks where id = p_id and project = p_project;
  perform aoj_live_gone(p_project);
end $f$;

-- 올린 소리 파일을 적어 둔다. 트랙이 쓰기 전까지는 gone_at 이 있어서, 끝까지 넣지 못한 것은 나중에 치워진다.
create or replace function public.aoj_live_src_add(p_token uuid, p_project uuid, p_src jsonb) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare s bigint := (p_src->>'size')::bigint; d float8 := (p_src->>'dur')::float8;
begin
  perform aoj_live_ok(p_token, p_project);
  if d is null or d not between 0.01 and 1800 or length(coalesce(p_src->>'peaks', '')) > 40000 then raise exception '30분이 넘는 소리는 넣을 수 없어요.'; end if;
  if s is null or s < 1 then raise exception '소리 파일이 비어 있어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('aoj_live_size'));
  if (select coalesce(sum(size), 0) from aoj_live_srcs where project = p_project and gone_at is null) + s > 150 * 1048576 then raise exception '이 프로젝트의 저장 공간(150MB)이 가득 찼어요. 안 쓰는 소리를 지워 주세요.'; end if;
  if (select coalesce(sum(size), 0) from aoj_live_srcs) + s > 300 * 1048576 then raise exception 'Live Session 저장 공간(300MB)이 가득 찼어요. 안 쓰는 프로젝트를 지워 주세요.'; end if;
  insert into aoj_live_srcs(id, project, name, dur, parts, size, peaks) values ((p_src->>'id')::uuid, p_project, left(coalesce(p_src->>'name', ''), 80), d,
    (p_src->>'parts')::int, s, coalesce(p_src->>'peaks', ''));
end $f$;

-- 엣지 함수가 파일을 치울 때 본다: 하루 넘게 안 쓴 소리는 여기서 잊고, 남은 소리 번호를 알려 준다. (하루는 되돌리기를 위해 둔다)
create or replace function public.aoj_live_refs(p_project uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $f$
begin
  delete from aoj_live_srcs where project = p_project and gone_at < now() - interval '1 day';
  return coalesce((select jsonb_agg(id) from aoj_live_srcs where project = p_project), '[]'::jsonb);
end $f$;
revoke all on function public.aoj_live_refs(uuid) from public, anon, authenticated;
grant execute on function public.aoj_live_refs(uuid) to service_role;

commit;
