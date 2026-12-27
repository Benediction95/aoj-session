-- 레코딩 룸의 "공동작업": 의뢰 하나에 프로젝트 하나. 의뢰를 올린 사람과 참여가 확정된 사람(parts 의 taker)만 들어온다.
-- 참여가 취소되면 그 순간부터 들어올 수 없다. 완료된 의뢰는 듣기와 받기만 된다.
-- 소리 파일은 저장 공간 aoj-collab 에 있고, 엣지 함수 aoj-collab 이 이 규칙(aoj_col_ok)을 확인한 뒤 주소를 내준다.
begin;

create table if not exists public.aoj_col(
  post_id uuid primary key references public.aoj_posts(id) on delete cascade,
  bpm numeric not null default 120, bpb int not null default 4, first numeric not null default 0, tempo_set boolean not null default false,
  secs jsonb not null default '[]', chan uuid not null default gen_random_uuid(), team text not null default '', rev bigint not null default 1, created_at timestamptz not null default now());
create table if not exists public.aoj_col_tracks(
  id uuid primary key default gen_random_uuid(), post_id uuid not null references public.aoj_col(post_id) on delete cascade,
  owner text references public.aoj_users(nick) on update cascade on delete set null,
  name text not null, vol numeric not null default 1, pan numeric not null default 0, n bigint generated always as identity);
-- 소리 파일 하나. fmt: flac(원본 음질), raw(올린 파일 그대로), midi(건반 연주: 원본은 음표, 듣기용은 소리). 조각(clips)이 이 소리의 한 부분을 가리킨다. 자르거나 옮겨도 소리 파일은 그대로다.
create table if not exists public.aoj_col_srcs(
  id uuid primary key, post_id uuid not null references public.aoj_col(post_id) on delete cascade, name text not null, dur float8 not null,
  fmt text not null check (fmt in ('flac', 'raw', 'midi')), parts int not null check (parts between 1 and 20), lo boolean not null default false,
  size bigint not null, peaks text not null default '', gone_at timestamptz default now());
create table if not exists public.aoj_col_clips(
  id uuid primary key, track_id uuid not null references public.aoj_col_tracks(id) on delete cascade, src uuid not null references public.aoj_col_srcs(id) on delete cascade,
  at float8 not null, off float8 not null, len float8 not null, fi float8 not null default 0, fo float8 not null default 0, n float8 not null default 0);
create table if not exists public.aoj_col_on(
  post_id uuid not null references public.aoj_col(post_id) on delete cascade, nick text not null references public.aoj_users(nick) on update cascade on delete cascade,
  seen_at timestamptz not null default now(), primary key (post_id, nick));
create index if not exists aoj_col_tracks_post on public.aoj_col_tracks(post_id);
create index if not exists aoj_col_srcs_post on public.aoj_col_srcs(post_id);
create index if not exists aoj_col_clips_track on public.aoj_col_clips(track_id);
create index if not exists aoj_col_clips_src on public.aoj_col_clips(src);
alter table public.aoj_col enable row level security;
alter table public.aoj_col_tracks enable row level security;
alter table public.aoj_col_srcs enable row level security;
alter table public.aoj_col_clips enable row level security;
alter table public.aoj_col_on enable row level security;
revoke all on public.aoj_col, public.aoj_col_tracks, public.aoj_col_srcs, public.aoj_col_clips, public.aoj_col_on from public, anon, authenticated;

insert into storage.buckets(id, name, public, file_size_limit) values ('aoj-collab', 'aoj-collab', false, 52428800) on conflict (id) do nothing;

-- 들어올 수 있는 사람인지. p_write 면 완료된 의뢰를 막는다. 내 닉네임을 돌려준다.
create or replace function public.aoj_col_ok(p_token uuid, p_post uuid, p_write boolean default false) returns text
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_me(p_token);
begin
  if not coalesce(aoj_team_member(p_post, v_me), false) then raise exception '의뢰를 올린 사람과 참여가 확정된 사람만 들어올 수 있어요.'; end if;
  if p_write and exists(select 1 from aoj_posts where id = p_post and done_at is not null) then raise exception '완료된 의뢰라서 바꿀 수 없어요. 듣기와 받기만 할 수 있어요.'; end if;
  return v_me;
end $f$;

-- 의뢰를 올린 사람 + 참여가 확정된 사람
create or replace function public.aoj_col_team(p_post uuid) returns jsonb
 language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('nick', q.nick, 'author', q.o = 0, 'part', q.part,
      'on', exists(select 1 from aoj_col_on s where s.post_id = p_post and s.nick = q.nick and s.seen_at > now() - interval '15 seconds')) order by q.o, q.nick), '[]'::jsonb)
  from (select nick, min(o) o, string_agg(part, ', ' order by o) part from (
      select author nick, 0 o, null::text part from aoj_posts where id = p_post
      union all select e->>'taker', i::int, e->>'role' from aoj_posts p, jsonb_array_elements(p.parts) with ordinality x(e, i) where p.id = p_post and e->>'taker' is not null) a
    group by nick) q $f$;
revoke all on function public.aoj_col_team(uuid) from public, anon, authenticated;

-- 트랙과 그 안의 조각을 바꿀 수 있는 사람: 트랙을 만든 사람과 의뢰를 올린 사람
create or replace function public.aoj_col_edit(p_track uuid, p_nick text) returns boolean
 language sql stable security definer set search_path to 'public' as $f$
  select exists(select 1 from aoj_col_tracks t join aoj_posts p on p.id = t.post_id where t.id = p_track and (t.owner = p_nick or p.author = p_nick)) $f$;
revoke all on function public.aoj_col_edit(uuid, text) from public, anon, authenticated;

-- 아무 조각도 쓰지 않는 소리에 표시한다. 되돌리기로 다시 쓰면 표시를 지운다.
create or replace function public.aoj_col_gone(p_post uuid) returns void
 language sql security definer set search_path to 'public' as $f$
  update aoj_col_srcs s set gone_at = case when s.gone_at is null then now() end
    where post_id = p_post and (gone_at is null) <> exists(select 1 from aoj_col_clips k where k.src = s.id) $f$;
revoke all on function public.aoj_col_gone(uuid) from public, anon, authenticated;

create or replace function public.aoj_col_list(p_token uuid) returns jsonb
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_me(p_token);
begin
  return jsonb_build_object('me', v_me, 'posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'done', p.done_at is not null, 'team', aoj_col_team(p.id),
      'tracks', (select count(*) from aoj_col_tracks t where t.post_id = p.id)) order by p.done_at is not null, p.created_at desc)
    from aoj_posts p where aoj_team_member(p.id, v_me) and (p.done_at is null or exists(select 1 from aoj_col_tracks t where t.post_id = p.id))), '[]'::jsonb));
end $f$;

-- 내가 있다고 알리고, 바뀐 것(p_rev 와 다르면 전체)과 새 채팅을 받는다.
create or replace function public.aoj_col_sync(p_token uuid, p_post uuid, p_rev bigint, p_msg bigint, p_leave boolean default false) returns jsonb
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_col_ok(p_token, p_post); c aoj_col; p aoj_posts; v_team jsonb; v_key text;
begin
  if p_leave then delete from aoj_col_on where post_id = p_post and nick = v_me; return null; end if;
  select * into p from aoj_posts where id = p_post;
  insert into aoj_col(post_id, bpm, tempo_set) select p_post, coalesce(b, 120), b is not null
    from (select case when trim(p.bpm) ~ '^[0-9]{2,3}(\.[0-9]{1,3})?$' and trim(p.bpm)::numeric between 20 and 400 then trim(p.bpm)::numeric end b) x on conflict do nothing;
  insert into aoj_col_on(post_id, nick) values (p_post, v_me) on conflict (post_id, nick) do update set seen_at = now();
  v_team := aoj_col_team(p_post);
  -- 사람이 바뀌면 서로 잇는 줄 이름도 바꿔서, 빠진 사람이 더 듣지 못하게 한다.
  select md5(string_agg(e->>'nick', '|' order by e->>'nick')) into v_key from jsonb_array_elements(v_team) e;
  update aoj_col set team = v_key, chan = gen_random_uuid() where post_id = p_post and team <> v_key;
  select * into c from aoj_col where post_id = p_post;
  return jsonb_build_object('me', v_me, 'title', p.title, 'author', p.author, 'done', p.done_at is not null, 'chan', c.chan, 'rev', c.rev, 'team', v_team,
    'msgs', coalesce((select jsonb_agg(m order by (m->>'id')::bigint) from (select jsonb_build_object('id', id, 'from', from_nick, 'text', body) m
        from aoj_team_msgs where post_id = p_post and id > coalesce(p_msg, 0) order by id desc limit 100) q), '[]'::jsonb))
    || case when c.rev is not distinct from p_rev then '{}'::jsonb else jsonb_build_object('meta', jsonb_build_object('bpm', c.bpm, 'bpb', c.bpb, 'first', c.first, 'set', c.tempo_set, 'secs', c.secs),
      'tracks', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'owner', owner, 'name', name, 'vol', vol, 'pan', pan) order by n) from aoj_col_tracks where post_id = p_post), '[]'::jsonb),
      'srcs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'dur', dur, 'fmt', fmt, 'parts', parts, 'lo', lo)) from aoj_col_srcs s where post_id = p_post and exists(select 1 from aoj_col_clips k where k.src = s.id)), '[]'::jsonb),
      'clips', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'track', k.track_id, 'src', k.src, 'at', k.at, 'off', k.off, 'len', k.len, 'fi', k.fi, 'fo', k.fo, 'n', k.n) order by k.n, k.id)
        from aoj_col_clips k join aoj_col_tracks t on t.id = k.track_id where t.post_id = p_post), '[]'::jsonb)) end;
end $f$;

create or replace function public.aoj_col_peaks(p_token uuid, p_post uuid, p_ids uuid[]) returns jsonb
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
begin
  perform aoj_col_ok(p_token, p_post);
  return coalesce((select jsonb_object_agg(id, peaks) from aoj_col_srcs where post_id = p_post and id = any(p_ids)), '{}'::jsonb);
end $f$;

-- 빠르기, 박자, 첫 박, 파트. 준 것만 바꾼다. 팀 누구나.
create or replace function public.aoj_col_meta(p_token uuid, p_post uuid, p_meta jsonb) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare b numeric := (p_meta->>'bpm')::numeric; k int := (p_meta->>'bpb')::int; f numeric := (p_meta->>'first')::numeric; s jsonb := p_meta->'secs';
begin
  perform aoj_col_ok(p_token, p_post, true);
  if b not between 20 and 400 or k not between 1 and 12 or f not between 0 and 60 then raise exception '빠르기를 다시 확인해 주세요.'; end if;
  if s is not null and (jsonb_typeof(s) <> 'array' or jsonb_array_length(s) > 100 or octet_length(s::text) > 10000) then raise exception '파트를 저장하지 못했어요.'; end if;
  update aoj_col set bpm = coalesce(b, bpm), bpb = coalesce(k, bpb), first = coalesce(f, first), secs = coalesce(s, secs), tempo_set = tempo_set or b is not null, rev = rev + 1 where post_id = p_post;
end $f$;

create or replace function public.aoj_col_track_add(p_token uuid, p_post uuid, p_id uuid, p_name text) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_col_ok(p_token, p_post, true);
begin
  update aoj_col set rev = rev + 1 where post_id = p_post;
  if (select count(*) from aoj_col_tracks where post_id = p_post) >= 48 then raise exception '트랙은 모두 48개까지 만들 수 있어요.'; end if;
  insert into aoj_col_tracks(id, post_id, owner, name) values (p_id, p_post, v_me, coalesce(nullif(left(trim(p_name), 60), ''), v_me));
end $f$;

-- 이름, 크기, 좌우. 크기와 좌우는 팀 누구나, 이름은 트랙을 만든 사람과 의뢰를 올린 사람만.
create or replace function public.aoj_col_track_set(p_token uuid, p_id uuid, p_set jsonb) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare t aoj_col_tracks; v_me text;
begin
  select * into t from aoj_col_tracks where id = p_id;
  if t.id is null then raise exception '이미 지워진 트랙이에요.'; end if;
  v_me := aoj_col_ok(p_token, t.post_id, true);
  if p_set ? 'name' and not aoj_col_edit(t.id, v_me) then raise exception '트랙을 만든 사람과 의뢰를 올린 사람만 바꿀 수 있어요.'; end if;
  update aoj_col set rev = rev + 1 where post_id = t.post_id;
  update aoj_col_tracks set name = coalesce(nullif(left(trim(p_set->>'name'), 60), ''), name), vol = least(1.4, greatest(0, coalesce((p_set->>'vol')::numeric, vol))),
    pan = least(1, greatest(-1, coalesce((p_set->>'pan')::numeric, pan))) where id = p_id;
end $f$;

create or replace function public.aoj_col_track_del(p_token uuid, p_id uuid) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_post uuid := (select post_id from aoj_col_tracks where id = p_id); v_me text;
begin
  if v_post is null then raise exception '이미 지워진 트랙이에요.'; end if;
  v_me := aoj_col_ok(p_token, v_post, true);
  if not aoj_col_edit(p_id, v_me) then raise exception '트랙을 만든 사람과 의뢰를 올린 사람만 지울 수 있어요.'; end if;
  update aoj_col set rev = rev + 1 where post_id = v_post;
  delete from aoj_col_tracks where id = p_id;
  perform aoj_col_gone(v_post);
end $f$;

-- 올린 소리 파일을 적어 둔다. 조각이 쓰기 전까지는 gone_at 이 있어서, 끝까지 넣지 못한 것은 나중에 치워진다.
create or replace function public.aoj_col_src_add(p_token uuid, p_post uuid, p_src jsonb) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare s bigint := greatest(0, (p_src->>'size')::bigint); d float8 := (p_src->>'dur')::float8;
begin
  perform aoj_col_ok(p_token, p_post, true);
  if d is null or d not between 0.01 and 1800 or length(coalesce(p_src->>'peaks', '')) > 40000 then raise exception '30분이 넘는 소리는 넣을 수 없어요.'; end if;
  perform pg_advisory_xact_lock(hashtext('aoj_col_size'));
  if (select coalesce(sum(size), 0) from aoj_col_srcs where post_id = p_post and gone_at is null) + s > 300 * 1048576 then raise exception '이 프로젝트의 저장 공간(300MB)이 가득 찼어요. 안 쓰는 소리를 지워 주세요.'; end if;
  if (select coalesce(sum(size), 0) from aoj_col_srcs) + s > 750 * 1048576::bigint then raise exception '공동작업 저장 공간이 가득 찼어요. 운영자에게 알려 주세요.'; end if;
  insert into aoj_col_srcs(id, post_id, name, dur, fmt, parts, lo, size, peaks) values ((p_src->>'id')::uuid, p_post, left(coalesce(p_src->>'name', ''), 80), d,
    p_src->>'fmt', (p_src->>'parts')::int, coalesce((p_src->>'lo')::boolean, false), s, coalesce(p_src->>'peaks', '')) on conflict (id) do nothing;
end $f$;

-- 조각 넣기, 옮기기, 다듬기, 자르기, 페이드, 지우기, 되돌리기를 모두 이것 하나로: p_put 은 그대로 넣거나 바꾸고 p_del 은 지운다. 하나라도 안 되면 모두 그대로 둔다.
create or replace function public.aoj_col_clips(p_token uuid, p_post uuid, p_put jsonb, p_del uuid[]) returns void
 language plpgsql security definer set search_path to 'public', 'extensions' as $f$
#variable_conflict use_column
declare v_me text := aoj_col_ok(p_token, p_post, true); e jsonb; v_t uuid; v_d float8; a float8; o float8; l float8; fi float8; fo float8;
begin
  if jsonb_typeof(p_put) is distinct from 'array' or jsonb_array_length(p_put) > 500 then raise exception '한 번에 바꿀 것이 너무 많아요.'; end if;
  update aoj_col set rev = rev + 1 where post_id = p_post;
  if exists(select 1 from aoj_col_clips k join aoj_col_tracks t on t.id = k.track_id where (k.id = any(coalesce(p_del, '{}')) or k.id in (select (x->>'id')::uuid from jsonb_array_elements(p_put) x))
      and (t.post_id <> p_post or not aoj_col_edit(t.id, v_me))) then raise exception '트랙을 만든 사람과 의뢰를 올린 사람만 바꿀 수 있어요.'; end if;
  delete from aoj_col_clips where id = any(coalesce(p_del, '{}'));
  for e in select * from jsonb_array_elements(p_put) loop
    select id into v_t from aoj_col_tracks where id = (e->>'track')::uuid and post_id = p_post;
    if v_t is null then raise exception '이미 지워진 트랙이에요.'; end if;
    if not aoj_col_edit(v_t, v_me) then raise exception '내 트랙에만 넣을 수 있어요.'; end if;
    select dur into v_d from aoj_col_srcs where id = (e->>'src')::uuid and post_id = p_post;
    if v_d is null then raise exception '소리 파일이 이미 지워졌어요.'; end if;
    a := (e->>'at')::float8; o := (e->>'off')::float8; l := (e->>'len')::float8; fi := coalesce((e->>'fi')::float8, 0); fo := coalesce((e->>'fo')::float8, 0);
    if (a >= 0 and a <= 7200 and o >= 0 and l >= 0.01 and o + l <= v_d + 0.05 and fi >= 0 and fo >= 0 and fi + fo <= l + 0.001) is not true then raise exception '소리의 위치가 올바르지 않아요.'; end if;
    insert into aoj_col_clips(id, track_id, src, at, off, len, fi, fo, n) values ((e->>'id')::uuid, v_t, (e->>'src')::uuid, a, o, l, fi, fo, coalesce((e->>'n')::float8, 0))
      on conflict (id) do update set track_id = excluded.track_id, src = excluded.src, at = excluded.at, off = excluded.off, len = excluded.len, fi = excluded.fi, fo = excluded.fo, n = excluded.n;
  end loop;
  if (select count(*) from aoj_col_clips k join aoj_col_tracks t on t.id = k.track_id where t.post_id = p_post) > 2000 then raise exception '조각이 너무 많아요.'; end if;
  perform aoj_col_gone(p_post);
end $f$;

-- 엣지 함수가 파일을 치울 때 본다: 하루 넘게 안 쓴 소리는 여기서 잊고, 남은 소리 번호와 남은 프로젝트를 알려 준다. (하루는 되돌리기를 위해 둔다)
create or replace function public.aoj_col_refs(p_post uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $f$
begin
  delete from aoj_col_srcs where post_id = p_post and gone_at < now() - interval '1 day';
  return jsonb_build_object('srcs', coalesce((select jsonb_agg(id) from aoj_col_srcs where post_id = p_post), '[]'::jsonb), 'posts', coalesce((select jsonb_agg(post_id) from aoj_col), '[]'::jsonb));
end $f$;
revoke all on function public.aoj_col_refs(uuid) from public, anon, authenticated;
grant execute on function public.aoj_col_refs(uuid) to service_role;

commit;
