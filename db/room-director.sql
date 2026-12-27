-- 레코딩 룸의 디렉터가 그 방에 연결된 의뢰의 가이드와 멀티를 가져올 수 있게 한다.
-- 의뢰를 올린 사람이 직접 만든 방에서 디렉터로 정한 사람만. 다른 회원이 만든 방의 디렉터는 전과 같다.
create or replace function public.aoj_rec_director(p_post uuid, p_nick text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists(select 1 from aoj_rec_rooms r join aoj_posts p on p.id = r.post_id and p.author = r.owner
    join aoj_rec_seats s on s.room_id = r.id where r.post_id = p_post and s.nick = p_nick and s.role = 'director') $function$;
revoke all on function public.aoj_rec_director(uuid, text) from public, anon, authenticated;

create or replace function public.aoj_mix_file_ok(p_token uuid, p_post uuid, p_fid text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare me text:=aoj_me(p_token); p aoj_posts; adm boolean; f jsonb;
begin
  select * into p from aoj_posts where id=p_post;
  if p.id is null then raise exception '의뢰 글을 찾을 수 없어요.'; end if;
  select x into f from jsonb_array_elements(coalesce(p.files,'[]'::jsonb)) x where x->>'fid'=p_fid limit 1;
  if f->>'kind'='guide' then return f; end if;
  if f is not null and aoj_rec_director(p_post, me) then return f; end if;
  select coalesce(is_admin,false) into adm from aoj_users where nick=me;
  if p.author<>me and not coalesce(adm,false) then raise exception '의뢰를 올린 사람만 멀티를 불러올 수 있어요.'; end if;
  if f is null then
    select x into f from jsonb_array_elements(coalesce(p.parts,'[]'::jsonb)) pt, jsonb_array_elements(coalesce(pt->'files','[]'::jsonb)) x where x->>'fid'=p_fid limit 1;
  end if;
  if f is null then raise exception '이 의뢰에 올라온 파일이 아니에요.'; end if;
  return f;
end $function$;

-- 방 화면에 의뢰 파일 목록을 보내는 곳. v_team 한 줄만 바뀌었다.
create or replace function public.aoj_rec_beat(p_token uuid, p_room uuid, p_after bigint, p_leave boolean default false)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare v_me text := aoj_me(p_token); r aoj_rec_rooms; v_role text; v_team boolean; p aoj_posts;
begin
  update aoj_rec_seats set seen_at = case when p_leave then null else now() end where room_id = p_room and nick = v_me returning role into v_role;
  if v_role is null then raise exception '이 레코딩 룸에 초대된 사람만 들어올 수 있어요.'; end if;
  select * into r from aoj_rec_rooms where id = p_room;
  v_team := r.post_id is not null and (coalesce(aoj_team_member(r.post_id, v_me), false) or (v_role = 'director' and aoj_rec_director(r.post_id, v_me)));
  if v_team then select * into p from aoj_posts where id = r.post_id; end if;
  return jsonb_build_object('me', v_me, 'role', v_role, 'title', r.title, 'owner', r.owner, 'post', case when v_team then r.post_id end, 'post_title', p.title,
    'files', coalesce(p.files, '[]'::jsonb), 'author', coalesce(p.author = v_me, false),
    'part', (select min(o) - 1 from jsonb_array_elements(coalesce(p.parts, '[]'::jsonb)) with ordinality x(e, o) where e->>'taker' = v_me),
    'seats', aoj_rec_seats_json(p_room),
    'msgs', coalesce((select jsonb_agg(m order by (m->>'id')::bigint) from (select jsonb_build_object('id', id, 'from', from_nick, 'text', body, 't', aoj_ms(created_at)) m
       from aoj_rec_msgs where room_id = p_room and id > coalesce(p_after, 0) order by id desc limit 200) q), '[]'::jsonb));
end $function$;
