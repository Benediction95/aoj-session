-- 등급: 회원(member) · 협업 아티스트(partner, 권한은 회원과 같음) · 관리자(manager) · 운영자(owner, 한 명). is_admin 은 운영자 표시로 계속 쓴다.
alter table public.aoj_users add column grade text not null default 'member' check (grade in ('member','partner','manager','owner'));
update public.aoj_users set grade = 'owner' where is_admin;
alter table public.aoj_users add constraint aoj_users_owner_is_admin check ((grade = 'owner') = is_admin);
create unique index aoj_users_one_owner on public.aoj_users ((true)) where grade = 'owner';

-- 회사 자료실: 표는 잠그고 아래 함수로만, 운영자에게만 내준다.
create table public.aoj_office(
  id uuid primary key default gen_random_uuid(),
  kind text not null default '기타' check (kind in ('보고','계획','운영','재무','계약','기타')),
  title text not null check (length(title) between 1 and 80),
  body text not null default '' check (length(body) <= 20000),
  source text not null default '직접 씀',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on public.aoj_office(updated_at desc);
alter table public.aoj_office enable row level security;
revoke all on public.aoj_office from public, anon, authenticated;

create function public.aoj_owner(p_token uuid) returns text language plpgsql security definer set search_path to 'public' as $f$
declare v text := aoj_me(p_token);
begin
  if not exists(select 1 from aoj_users where nick = v and grade = 'owner') then raise exception '운영자만 할 수 있어요.'; end if;
  return v;
end $f$;

create function public.aoj_office_list(p_token uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $f$
begin
  perform aoj_owner(p_token);
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'body', body, 'source', source, 't', aoj_ms(updated_at)) order by updated_at desc) from aoj_office), '[]'::jsonb),
    'stat', jsonb_build_object(
      'members', (select count(*) from aoj_users where approved),
      'week', (select count(*) from aoj_users where approved and created_at > now() - interval '7 days'),
      'pending', (select count(*) from aoj_users where not approved),
      'open', (select count(*) from aoj_posts where done_at is null),
      'done', (select count(*) from aoj_posts where done_at is not null)));
end $f$;

create function public.aoj_office_save(p_token uuid, p_id uuid, p_kind text, p_title text, p_body text) returns uuid language plpgsql security definer set search_path to 'public' as $f$
declare v uuid; t text := trim(coalesce(p_title,'')); b text := trim(coalesce(p_body,''));
begin
  perform aoj_owner(p_token);
  if length(t) < 1 or length(t) > 80 then raise exception '제목은 1~80자로 적어주세요.'; end if;
  if length(b) > 20000 then raise exception '내용은 20000자까지 쓸 수 있어요.'; end if;
  if p_id is null then insert into aoj_office(kind, title, body) values (p_kind, t, b) returning id into v;
  else update aoj_office set kind = p_kind, title = t, body = b, updated_at = now() where id = p_id returning id into v;
    if v is null then raise exception '없는 자료예요.'; end if;
  end if;
  return v;
end $f$;

create function public.aoj_office_delete(p_token uuid, p_id uuid) returns boolean language plpgsql security definer set search_path to 'public' as $f$
begin perform aoj_owner(p_token); delete from aoj_office where id = p_id; return found; end $f$;

-- 에이전트가 보고를 넣는 문. 홈페이지에서는 부를 수 없다.
create function public.aoj_office_add(p_kind text, p_title text, p_body text, p_source text) returns uuid language sql security definer set search_path to 'public' as $f$
  insert into aoj_office(kind, title, body, source) values (p_kind, left(trim(p_title),80), left(trim(p_body),20000), left(p_source,40)) returning id $f$;

create function public.aoj_grade_set(p_token uuid, p_nick text, p_grade text) returns boolean language plpgsql security definer set search_path to 'public' as $f$
declare g text;
begin
  perform aoj_owner(p_token);
  if p_grade is null or p_grade not in ('member','partner','manager') then raise exception '회원, 협업 아티스트, 관리자 중에서 골라주세요.'; end if;
  select grade into g from aoj_users where nick = p_nick and approved;
  if g is null then raise exception '없는 회원이에요.'; end if;
  if g = 'owner' then raise exception '운영자 등급은 바꿀 수 없어요.'; end if;
  update aoj_users set grade = p_grade where nick = p_nick;
  return true;
end $f$;

revoke all on function public.aoj_owner(uuid), public.aoj_office_add(text,text,text,text) from public, anon, authenticated;
revoke all on function public.aoj_office_list(uuid), public.aoj_office_save(uuid,uuid,text,text,text), public.aoj_office_delete(uuid,uuid), public.aoj_grade_set(uuid,text,text) from public;
grant execute on function public.aoj_office_list(uuid), public.aoj_office_save(uuid,uuid,text,text,text), public.aoj_office_delete(uuid,uuid), public.aoj_grade_set(uuid,text,text) to anon, authenticated;

-- 이미 있는 함수 손보기: 가입 승인은 관리자도, 내려주는 회원 정보에 등급 추가
do $d$
declare d text; n text; r record;
begin
  for r in select * from (values
    ('aoj_pending_list(uuid)', 'if not me.is_admin then', 'if me.grade not in (''manager'',''owner'') then'),
    ('aoj_pending_decide(uuid,text,boolean)', 'if not me.is_admin then', 'if me.grade not in (''manager'',''owner'') then'),
    ('aoj_flags(uuid)', '''admin'', u.is_admin,', '''admin'', u.is_admin, ''grade'', u.grade,'),
    ('aoj_flags(uuid)', 'case when u.is_admin then', 'case when u.grade in (''manager'',''owner'') then'),
    ('aoj_snapshot(uuid)', '''kind'', u.kind,', '''kind'', u.kind, ''grade'', u.grade,')) as v(fn, a, b)
  loop
    d := pg_get_functiondef(('public.' || r.fn)::regprocedure); n := replace(d, r.a, r.b);
    if n = d then raise exception '바꿀 곳이 없음: %', r.fn; end if;
    execute n;
  end loop;
end $d$;
