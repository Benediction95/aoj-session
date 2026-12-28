-- 회원가입: 모두 본명을 적고, 파트와 상관없이 인스타그램이나 유튜브 주소를 하나 이상 적는다.
-- 본명은 관리자와 운영자만 본다. aoj_snapshot 에는 넣지 않는다.
-- 인자가 늘어나므로 aoj_signup3 를 지우고 다시 만든다. 새 인자는 기본값이 있어 예전 화면의 호출도 들어오고, 새로고침하라는 안내를 받는다.
begin;
alter table public.aoj_users add column real_name text;

drop function public.aoj_signup3(text, text, text, text, text[], text, text, jsonb, boolean, boolean, text, text, text);
create function public.aoj_signup3(p_id text, p_pw text, p_nick text, p_sex text, p_roles text[], p_pay text, p_bio text, p_room jsonb, p_video boolean, p_pledge boolean, p_kind text, p_insta text default null, p_youtube text default null, p_name text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare v_id text := lower(trim(p_id)); v_nick text := trim(p_nick); v_roles text[] := aoj_new_roles(coalesce(p_roles, '{}')); v_artist boolean := p_kind = 'artist';
  v_insta text := nullif(trim(p_insta), ''); v_yt text := nullif(trim(p_youtube), ''); v_links jsonb := '[]';
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if p_kind not in ('artist','player') then raise exception '아티스트인지 연주자인지 골라주세요.'; end if;
  if p_pledge is not true then raise exception '서약 세 가지에 모두 체크해야 가입할 수 있어요.'; end if;
  if v_id !~ '^[a-z0-9_]{4,20}$' then raise exception '아이디는 영문·숫자 4자 이상으로 적어주세요.'; end if;
  if length(p_pw) < 6 or length(p_pw) > 72 then raise exception '비밀번호는 6자 이상으로 적어주세요.'; end if;
  if v_name = '' then raise exception '본명을 적어주세요. 본명 칸이 안 보이면 화면을 새로고침해 주세요.'; end if;
  if length(v_name) < 2 or length(v_name) > 30 or v_name ~ '[0-9<>|@#$%^&*_=+~`!?,:;"/\\(){}\[\]ㄱ-ㅎㅏ-ㅣ]' then raise exception '본명을 다시 확인해 주세요.'; end if;
  if length(v_nick) < 1 or length(v_nick) > 30 or v_nick ~ '[|<>]' then raise exception '닉네임을 다시 확인해 주세요.'; end if;
  if p_sex not in ('남','여') then raise exception '성별을 골라주세요.'; end if;
  if v_artist and not ('아티스트' = any(v_roles)) then v_roles := array_prepend('아티스트', v_roles); end if;
  if coalesce(array_length(v_roles,1),0) < 1 or array_length(v_roles,1) > 20 then raise exception '파트를 하나 이상 골라주세요.'; end if;
  if v_insta is null and v_yt is null then
    raise exception '인스타그램이나 유튜브 주소를 하나 이상 적어주세요. 주소 칸이 안 보이면 화면을 새로고침해 주세요.'; end if;
  if v_insta !~ '^https://www\.instagram\.com/[A-Za-z0-9_.]{1,30}/$' then raise exception '인스타그램 주소를 다시 확인해 주세요.'; end if;
  if length(v_yt) > 300 or v_yt !~ '^https://((www\.|m\.)?youtube\.com|youtu\.be)/[^\s<>"]+$' then raise exception '유튜브 주소를 다시 확인해 주세요.'; end if;
  if v_insta is not null then v_links := v_links || jsonb_build_object('label', '인스타그램', 'url', v_insta); end if;
  if v_yt is not null then v_links := v_links || jsonb_build_object('label', '유튜브 채널', 'url', v_yt); end if;
  if exists(select 1 from aoj_users where login_id = v_id) then raise exception '이미 있는 아이디예요.'; end if;
  if exists(select 1 from aoj_users where nick = v_nick) then raise exception '이미 있는 닉네임이에요. 다른 닉네임을 써주세요.'; end if;
  if octet_length(coalesce(p_room,'{}')::text) > 40000 then raise exception '방 자료가 너무 커요.'; end if;
  insert into aoj_users(nick, login_id, pw_hash, sex, roles, pay, bio, room, video, pledged_at, kind, approved, links, real_name)
  values (v_nick, v_id, crypt(p_pw, gen_salt('bf')), p_sex, v_roles, case when v_artist then '' else left(coalesce(p_pay,''),20) end,
          left(coalesce(p_bio,''),40), coalesce(p_room,'{}') - 'guest', coalesce(p_video,false), now(), p_kind, false, v_links, v_name);
  return jsonb_build_object('pending', true, 'nick', v_nick);
end $function$;
grant execute on function public.aoj_signup3(text, text, text, text, text[], text, text, jsonb, boolean, boolean, text, text, text, text) to anon, authenticated, service_role;

create or replace function public.aoj_pending_list(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare me aoj_users;
begin
  select * into me from aoj_users where nick = aoj_me(p_token);
  if me.grade not in ('manager','owner') then raise exception '관리자만 볼 수 있어요.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('nick', nick, 'id', login_id, 'name', real_name, 'kind', kind, 'roles', to_jsonb(roles), 'sex', sex, 'pay', pay, 'bio', bio,
      'video', video, 'links', links, 't', aoj_ms(created_at)) order by created_at) from aoj_users where not approved), '[]'::jsonb);
end $function$;

-- 승인한 뒤에도 관리자가 회원 목록에서 본명을 볼 수 있게 한다.
create function public.aoj_real_names(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare me aoj_users;
begin
  select * into me from aoj_users where nick = aoj_me(p_token);
  if me.grade not in ('manager','owner') then raise exception '관리자만 볼 수 있어요.'; end if;
  return coalesce((select jsonb_object_agg(nick, real_name) from aoj_users where approved and real_name is not null), '{}'::jsonb);
end $function$;
revoke all on function public.aoj_real_names(uuid) from public;
grant execute on function public.aoj_real_names(uuid) to anon, authenticated;
commit;
