-- AOJ Session: 표는 모두 잠그고(행 보안 켬, 정책 없음) 정해진 함수로만 읽고 쓴다.
create extension if not exists pgcrypto with schema extensions;

create table public.aoj_users(
  nick text primary key,
  login_id text unique not null,
  pw_hash text not null,
  sex text,
  roles text[] not null default '{}',
  pay text,
  bio text,
  room jsonb not null default '{}',
  links jsonb not null default '[]',
  folio jsonb not null default '[]',
  favs text[] not null default '{}',
  created_at timestamptz not null default now()
);
create table public.aoj_sessions(
  token uuid primary key default gen_random_uuid(),
  nick text not null references public.aoj_users(nick) on delete cascade,
  created_at timestamptz not null default now()
);
create index on public.aoj_sessions(nick);
create table public.aoj_posts(
  id uuid primary key default gen_random_uuid(),
  author text not null references public.aoj_users(nick) on delete cascade,
  type text,
  title text not null,
  body text not null,
  yt text,
  due text,
  files jsonb not null default '[]',
  parts jsonb not null default '[]',
  comments jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index on public.aoj_posts(author);
create table public.aoj_guest(
  id uuid primary key default gen_random_uuid(),
  owner text not null references public.aoj_users(nick) on delete cascade,
  from_nick text not null references public.aoj_users(nick) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.aoj_guest(owner);
create index on public.aoj_guest(from_nick);
create table public.aoj_chats(
  id bigint generated always as identity primary key,
  a text not null references public.aoj_users(nick) on delete cascade,
  b text not null references public.aoj_users(nick) on delete cascade,
  from_nick text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.aoj_chats(a);
create index on public.aoj_chats(b);

alter table public.aoj_users enable row level security;
alter table public.aoj_sessions enable row level security;
alter table public.aoj_posts enable row level security;
alter table public.aoj_guest enable row level security;
alter table public.aoj_chats enable row level security;

create or replace function public.aoj_me(p_token uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v text;
begin
  select nick into v from aoj_sessions where token = p_token;
  if v is null then raise exception '로그인이 필요해요. 다시 로그인해 주세요.'; end if;
  return v;
end $$;

create or replace function public.aoj_ms(t timestamptz) returns bigint
language sql immutable set search_path = public as $$ select (extract(epoch from t) * 1000)::bigint $$;

create or replace function public.aoj_signup(p_id text, p_pw text, p_nick text, p_sex text, p_roles text[], p_pay text, p_bio text, p_room jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id text := lower(trim(p_id)); v_nick text := trim(p_nick); v_tok uuid;
begin
  if v_id !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영문·숫자 4자 이상으로 적어주세요.'; end if;
  if length(p_pw) < 6 or length(p_pw) > 72 then raise exception '비밀번호는 6자 이상으로 적어주세요.'; end if;
  if length(v_nick) < 1 or length(v_nick) > 30 or v_nick ~ '[|<>]' then raise exception '닉네임을 다시 확인해 주세요.'; end if;
  if p_sex not in ('남','여') then raise exception '성별을 골라주세요.'; end if;
  if coalesce(array_length(p_roles,1),0) < 1 or array_length(p_roles,1) > 12 then raise exception '파트를 하나 이상 골라주세요.'; end if;
  if exists(select 1 from aoj_users where login_id = v_id) then raise exception '이미 있는 아이디예요.'; end if;
  if exists(select 1 from aoj_users where nick = v_nick) then raise exception '이미 있는 닉네임이에요. 다른 닉네임을 써주세요.'; end if;
  if octet_length(coalesce(p_room,'{}')::text) > 40000 then raise exception '방 자료가 너무 커요.'; end if;
  insert into aoj_users(nick, login_id, pw_hash, sex, roles, pay, bio, room)
  values (v_nick, v_id, crypt(p_pw, gen_salt('bf')), p_sex, p_roles, left(coalesce(p_pay,''),20), left(coalesce(p_bio,''),40), coalesce(p_room,'{}') - 'guest');
  insert into aoj_sessions(nick) values (v_nick) returning token into v_tok;
  return jsonb_build_object('token', v_tok, 'nick', v_nick);
end $$;

create or replace function public.aoj_login(p_id text, p_pw text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u aoj_users; v_tok uuid;
begin
  select * into u from aoj_users where login_id = lower(trim(p_id));
  if u.nick is null then raise exception '가입한 아이디가 아니에요. 회원가입을 먼저 해주세요.'; end if;
  if u.pw_hash <> crypt(p_pw, u.pw_hash) then raise exception '비밀번호가 맞지 않아요.'; end if;
  delete from aoj_sessions where nick = u.nick and created_at < now() - interval '60 days';
  insert into aoj_sessions(nick) values (u.nick) returning token into v_tok;
  return jsonb_build_object('token', v_tok, 'nick', u.nick);
end $$;

create or replace function public.aoj_logout(p_token uuid) returns void
language sql security definer set search_path = public as $$ delete from aoj_sessions where token = p_token $$;

create or replace function public.aoj_snapshot(p_token uuid default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_me text; v_users jsonb; v_posts jsonb; v_chats jsonb := '{}';
begin
  if p_token is not null then select nick into v_me from aoj_sessions where token = p_token; end if;
  select coalesce(jsonb_object_agg(u.nick,
    jsonb_build_object('roles', to_jsonb(u.roles), 'sex', u.sex, 'pay', u.pay, 'bio', u.bio, 'links', u.links, 'folio', u.folio,
      'room', u.room || jsonb_build_object('guest', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'from', g.from_nick, 'text', g.body, 't', aoj_ms(g.created_at)) order by g.created_at)
                                                         from aoj_guest g where g.owner = u.nick), '[]'::jsonb)))
    || case when u.nick = v_me then jsonb_build_object('id', u.login_id, 'favs', to_jsonb(u.favs)) else '{}'::jsonb end), '{}'::jsonb)
  into v_users from aoj_users u;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'author', p.author, 'type', p.type, 'title', p.title, 'body', p.body, 'yt', p.yt, 'due', p.due,
      'files', p.files, 'comments', p.comments, 't', aoj_ms(p.created_at),
      'parts', (select coalesce(jsonb_agg(case when v_me is not null and (p.author = v_me or x.e->>'taker' = v_me) then x.e else x.e - 'files' end order by x.ord), '[]'::jsonb)
                from jsonb_array_elements(p.parts) with ordinality as x(e, ord))) order by p.created_at), '[]'::jsonb)
  into v_posts from aoj_posts p;
  if v_me is not null then
    select coalesce(jsonb_object_agg(q.other, q.msgs), '{}'::jsonb) into v_chats from (
      select case when c.a = v_me then c.b else c.a end as other,
             jsonb_agg(jsonb_build_object('from', c.from_nick, 'text', c.body, 't', aoj_ms(c.created_at)) order by c.id) as msgs
      from aoj_chats c where c.a = v_me or c.b = v_me group by 1) q;
  end if;
  return jsonb_build_object('me', v_me, 'users', v_users, 'posts', v_posts, 'chats', v_chats);
end $$;

create or replace function public.aoj_save_profile(p_token uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  if octet_length(p::text) > 20000 then raise exception '내용이 너무 길어요.'; end if;
  if p ? 'roles' and (jsonb_typeof(p->'roles') <> 'array' or jsonb_array_length(p->'roles') < 1 or jsonb_array_length(p->'roles') > 12) then raise exception '파트를 하나 이상 골라주세요.'; end if;
  if p ? 'sex' and (p->>'sex') not in ('남','여') then raise exception '성별을 골라주세요.'; end if;
  if p ? 'links' and (jsonb_typeof(p->'links') <> 'array' or jsonb_array_length(p->'links') > 8) then raise exception '링크는 8개까지 넣을 수 있어요.'; end if;
  if p ? 'folio' and (jsonb_typeof(p->'folio') <> 'array' or jsonb_array_length(p->'folio') > 10) then raise exception '영상은 10개까지 넣을 수 있어요.'; end if;
  if p ? 'favs' and (jsonb_typeof(p->'favs') <> 'array' or jsonb_array_length(p->'favs') > 300) then raise exception '즐겨찾기가 너무 많아요.'; end if;
  update aoj_users set
    sex   = case when p ? 'sex' then p->>'sex' else sex end,
    roles = case when p ? 'roles' then array(select jsonb_array_elements_text(p->'roles')) else roles end,
    pay   = case when p ? 'pay' then left(p->>'pay', 20) else pay end,
    bio   = case when p ? 'bio' then left(p->>'bio', 40) else bio end,
    links = case when p ? 'links' then p->'links' else links end,
    folio = case when p ? 'folio' then p->'folio' else folio end,
    favs  = case when p ? 'favs' then array(select jsonb_array_elements_text(p->'favs')) else favs end
  where nick = v_me;
end $$;

create or replace function public.aoj_save_room(p_token uuid, p_room jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  if jsonb_typeof(p_room) <> 'object' or octet_length(p_room::text) > 40000 then raise exception '방 자료가 너무 커요.'; end if;
  update aoj_users set room = p_room - 'guest' where nick = v_me;
end $$;

create or replace function public.aoj_files(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', left(e->>'name', 120), 'size', coalesce((e->>'size')::bigint, 0), 't', coalesce((e->>'t')::bigint, 0))), '[]'::jsonb)
  from (select e from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) e limit 30) s
$$;

create or replace function public.aoj_post_create(p_token uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token); v_id uuid; v_parts jsonb;
begin
  if octet_length(p::text) > 30000 then raise exception '내용이 너무 길어요.'; end if;
  if length(trim(coalesce(p->>'title',''))) < 1 or length(trim(coalesce(p->>'body',''))) < 1 then raise exception '제목과 내용을 적어주세요.'; end if;
  if jsonb_typeof(p->'parts') <> 'array' or jsonb_array_length(p->'parts') < 1 or jsonb_array_length(p->'parts') > 8 then raise exception '구하는 파트를 1개에서 8개까지 넣어주세요.'; end if;
  select jsonb_agg(jsonb_build_object('role', left(e->>'role', 20), 'pay', left(e->>'pay', 20), 'taker', null, 'files', '[]'::jsonb)) into v_parts from jsonb_array_elements(p->'parts') e;
  insert into aoj_posts(author, type, title, body, yt, due, files, parts)
  values (v_me, left(p->>'type', 10), left(trim(p->>'title'), 60), left(trim(p->>'body'), 2000), left(coalesce(p->>'yt',''), 200), left(coalesce(p->>'due',''), 10), aoj_files(p->'files'), v_parts)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.aoj_post_delete(p_token uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  delete from aoj_posts where id = p_id and author = v_me;
  if not found then raise exception '내가 올린 글만 지울 수 있어요.'; end if;
end $$;

create or replace function public.aoj_part_take(p_token uuid, p_id uuid, p_idx int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token); r aoj_posts; s jsonb; v_roles text[];
begin
  select * into r from aoj_posts where id = p_id for update;
  if r.id is null then raise exception '글을 찾을 수 없어요.'; end if;
  s := r.parts -> p_idx;
  if s is null or p_idx < 0 then raise exception '파트를 찾을 수 없어요.'; end if;
  if r.author = v_me then raise exception '내가 올린 의뢰에는 참여할 수 없어요.'; end if;
  if s->>'taker' is not null then raise exception '이미 다른 분이 참여한 파트예요.'; end if;
  if coalesce(r.due,'') <> '' and r.due < to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD') then raise exception '기한이 지나 마감됐어요.'; end if;
  select roles into v_roles from aoj_users where nick = v_me;
  if not (s->>'role' = any(v_roles)) then raise exception '내 파트가 아니에요.'; end if;
  update aoj_posts set parts = jsonb_set(jsonb_set(parts, array[p_idx::text, 'taker'], to_jsonb(v_me)), array[p_idx::text, 'files'], '[]'::jsonb) where id = p_id;
end $$;

create or replace function public.aoj_part_untake(p_token uuid, p_id uuid, p_idx int) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token); r aoj_posts; s jsonb;
begin
  select * into r from aoj_posts where id = p_id for update;
  s := r.parts -> p_idx;
  if s is null or p_idx < 0 then raise exception '파트를 찾을 수 없어요.'; end if;
  if not (r.author = v_me or s->>'taker' = v_me) then raise exception '참여한 본인이나 글 작성자만 할 수 있어요.'; end if;
  update aoj_posts set parts = jsonb_set(jsonb_set(parts, array[p_idx::text, 'taker'], 'null'::jsonb), array[p_idx::text, 'files'], '[]'::jsonb) where id = p_id;
end $$;

create or replace function public.aoj_part_files(p_token uuid, p_id uuid, p_idx int, p_files jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token); r aoj_posts; s jsonb;
begin
  select * into r from aoj_posts where id = p_id for update;
  s := r.parts -> p_idx;
  if s is null or p_idx < 0 or s->>'taker' is distinct from v_me then raise exception '참여한 본인만 파일을 올릴 수 있어요.'; end if;
  update aoj_posts set parts = jsonb_set(parts, array[p_idx::text, 'files'], aoj_files(p_files)) where id = p_id;
end $$;

create or replace function public.aoj_comment(p_token uuid, p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  if length(trim(coalesce(p_text,''))) < 1 then raise exception '내용을 적어주세요.'; end if;
  update aoj_posts set comments = comments || jsonb_build_object('author', v_me, 'text', left(trim(p_text), 200), 't', aoj_ms(now()))
  where id = p_id and jsonb_array_length(comments) < 500;
  if not found then raise exception '댓글을 남길 수 없어요.'; end if;
end $$;

create or replace function public.aoj_guest_add(p_token uuid, p_owner text, p_text text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  if length(trim(coalesce(p_text,''))) < 1 then raise exception '내용을 적어주세요.'; end if;
  if not exists(select 1 from aoj_users where nick = p_owner) then raise exception '회원을 찾을 수 없어요.'; end if;
  insert into aoj_guest(owner, from_nick, body) values (p_owner, v_me, left(trim(p_text), 100));
end $$;

create or replace function public.aoj_guest_rm(p_token uuid, p_gid uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  delete from aoj_guest where id = p_gid and (owner = v_me or from_nick = v_me);
  if not found then raise exception '방 주인이나 글쓴이만 지울 수 있어요.'; end if;
end $$;

create or replace function public.aoj_chat_send(p_token uuid, p_to text, p_text text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_me text := aoj_me(p_token);
begin
  if length(trim(coalesce(p_text,''))) < 1 then raise exception '내용을 적어주세요.'; end if;
  if p_to = v_me or not exists(select 1 from aoj_users where nick = p_to) then raise exception '회원을 찾을 수 없어요.'; end if;
  insert into aoj_chats(a, b, from_nick, body)
  values (case when v_me < p_to then v_me else p_to end, case when v_me < p_to then p_to else v_me end, v_me, left(trim(p_text), 300));
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.aoj_signup(text,text,text,text,text[],text,text,jsonb), public.aoj_login(text,text), public.aoj_logout(uuid), public.aoj_snapshot(uuid),
  public.aoj_save_profile(uuid,jsonb), public.aoj_save_room(uuid,jsonb), public.aoj_post_create(uuid,jsonb), public.aoj_post_delete(uuid,uuid),
  public.aoj_part_take(uuid,uuid,int), public.aoj_part_untake(uuid,uuid,int), public.aoj_part_files(uuid,uuid,int,jsonb),
  public.aoj_comment(uuid,uuid,text), public.aoj_guest_add(uuid,text,text), public.aoj_guest_rm(uuid,uuid), public.aoj_chat_send(uuid,text,text)
to anon, authenticated;

-- 닉네임 바꾸기: 회원을 가리키는 곳을 한 번에 함께 바꿈
alter table aoj_sessions drop constraint aoj_sessions_nick_fkey, add constraint aoj_sessions_nick_fkey foreign key (nick) references aoj_users(nick) on update cascade on delete cascade;
alter table aoj_posts drop constraint aoj_posts_author_fkey, add constraint aoj_posts_author_fkey foreign key (author) references aoj_users(nick) on update cascade on delete cascade;
alter table aoj_guest drop constraint aoj_guest_owner_fkey, add constraint aoj_guest_owner_fkey foreign key (owner) references aoj_users(nick) on update cascade on delete cascade;
alter table aoj_guest drop constraint aoj_guest_from_nick_fkey, add constraint aoj_guest_from_nick_fkey foreign key (from_nick) references aoj_users(nick) on update cascade on delete cascade;
alter table aoj_chats drop constraint aoj_chats_a_fkey, add constraint aoj_chats_a_fkey foreign key (a) references aoj_users(nick) on update cascade on delete cascade;
alter table aoj_chats drop constraint aoj_chats_b_fkey, add constraint aoj_chats_b_fkey foreign key (b) references aoj_users(nick) on update cascade on delete cascade;

-- 완료된 의뢰의 잠금은 그대로. 닉네임을 바꾸는 동안에만 이름을 고칠 수 있음
create or replace function public.aoj_posts_lock() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if tg_op = 'DELETE' then
    if old.done_at is not null then raise exception '완료된 의뢰는 지울 수 없어요.'; end if;
    return old;
  end if;
  if coalesce(current_setting('aoj.rename', true), '') <> 'on' and old.done_at is not null and (to_jsonb(new) - 'comments' - 'result') is distinct from (to_jsonb(old) - 'comments' - 'result') then
    raise exception '완료된 의뢰는 바꿀 수 없어요.';
  end if;
  return new;
end $f$;

create or replace function public.aoj_nick_change(p_token uuid, p_nick text) returns text language plpgsql security definer set search_path to 'public', 'extensions' as $f$
declare v_me text := aoj_me(p_token); v_new text := trim(coalesce(p_nick, ''));
begin
  if length(v_new) < 1 or length(v_new) > 30 or v_new ~ '[|<>]' then raise exception '닉네임을 다시 확인해 주세요.'; end if;
  if v_new = v_me then return v_me; end if;
  if exists(select 1 from aoj_users where nick = v_new) then raise exception '이미 있는 닉네임이에요. 다른 닉네임을 써주세요.'; end if;
  if exists(select 1 from aoj_voice where nick = v_me and seen_at > now() - interval '40 seconds')
    or exists(select 1 from aoj_tag_seats where nick = v_me and seen_at > now() - interval '25 seconds')
    or exists(select 1 from aoj_rec_seats where nick = v_me and seen_at > now() - interval '25 seconds') then
    raise exception '통화나 게임, 레코딩 룸에서 나온 다음 바꿔 주세요.'; end if;
  perform set_config('aoj.rename', 'on', true);
  delete from aoj_chat_read where nick = v_new or other = v_new;
  delete from aoj_team_read where nick = v_new;
  delete from aoj_untake_log where nick = v_new;
  delete from aoj_voice where nick = v_me;
  delete from aoj_sig where from_nick = v_me or to_nick = v_me;
  update aoj_users set nick = v_new where nick = v_me;
  update aoj_users set favs = array_replace(favs, v_me, v_new) where v_me = any(favs);
  update aoj_guest set from_nick = v_new where from_nick = v_me;
  update aoj_chats set from_nick = v_new where from_nick = v_me;
  update aoj_chats set a = b, b = a where (a = v_new or b = v_new) and a > b;
  update aoj_chat_read set nick = v_new where nick = v_me;
  update aoj_chat_read set other = v_new where other = v_me;
  update aoj_team_msgs set from_nick = v_new where from_nick = v_me;
  update aoj_team_read set nick = v_new where nick = v_me;
  update aoj_untake_log set nick = v_new where nick = v_me;
  update aoj_notices set author = v_new where author = v_me;
  update aoj_studio_projects set nick = v_new where nick = v_me;
  update aoj_rec_msgs set from_nick = v_new where from_nick = v_me;
  update aoj_posts p set
    parts = coalesce((select jsonb_agg(e
        || case when e->>'taker' = v_me then jsonb_build_object('taker', v_new) else '{}'::jsonb end
        || case when jsonb_typeof(e->'apps') = 'array' then jsonb_build_object('apps', coalesce((select jsonb_agg(case when x->>'nick' = v_me then x || jsonb_build_object('nick', v_new) else x end order by i) from jsonb_array_elements(e->'apps') with ordinality as q(x, i)), '[]'::jsonb)) else '{}'::jsonb end
        || case when e->'no' ? v_me then jsonb_build_object('no', (e->'no') - v_me || to_jsonb(v_new)) else '{}'::jsonb end order by n)
      from jsonb_array_elements(p.parts) with ordinality as t(e, n)), p.parts),
    comments = coalesce((select jsonb_agg(case when c->>'author' = v_me then c || jsonb_build_object('author', v_new) else c end order by n) from jsonb_array_elements(p.comments) with ordinality as t(c, n)), p.comments)
  where position(to_jsonb(v_me)::text in p.parts::text) > 0 or position(to_jsonb(v_me)::text in p.comments::text) > 0;
  perform set_config('aoj.rename', '', true);
  return v_new;
end $f$;
revoke all on function public.aoj_nick_change(uuid, text) from public;
grant execute on function public.aoj_nick_change(uuid, text) to anon, authenticated, service_role;
