-- 가입 거절 사유: 거절할 때 사유를 함께 남기고, 그 아이디와 비밀번호로 로그인하면 사유를 보여준다.
-- 신청 정보(본명, 주소 등)는 전처럼 지우고, 사유를 보여주는 데 필요한 것만 90일 동안 둔다. db/signup-realname.sql 다음에 실행한다.
begin;
create table public.aoj_rejected(
  login_id text primary key,
  pw_hash text not null,
  reason text not null check (length(reason) between 1 and 300),
  created_at timestamptz not null default now()
);
alter table public.aoj_rejected enable row level security;
revoke all on public.aoj_rejected from public, anon, authenticated;

drop function public.aoj_pending_decide(uuid, text, boolean);
create function public.aoj_pending_decide(p_token uuid, p_nick text, p_ok boolean, p_reason text default null)
returns boolean language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare me aoj_users; v_reason text := trim(coalesce(p_reason, ''));
begin
  select * into me from aoj_users where nick = aoj_me(p_token);
  if me.grade not in ('manager','owner') then raise exception '관리자만 할 수 있어요.'; end if;
  if not exists(select 1 from aoj_users where nick = p_nick and not approved) then raise exception '승인을 기다리는 회원이 아니에요.'; end if;
  if p_ok then update aoj_users set approved = true where nick = p_nick; return true; end if;
  if v_reason = '' then raise exception '거절 사유를 적어주세요. 사유 칸이 안 보이면 화면을 새로고침해 주세요.'; end if;
  if length(v_reason) > 300 then raise exception '거절 사유는 300자까지 쓸 수 있어요.'; end if;
  delete from aoj_rejected where created_at < now() - interval '90 days';
  insert into aoj_rejected(login_id, pw_hash, reason) select login_id, pw_hash, v_reason from aoj_users where nick = p_nick and not approved
    on conflict (login_id) do update set pw_hash = excluded.pw_hash, reason = excluded.reason, created_at = now();
  delete from aoj_users where nick = p_nick and not approved;
  return true;
end $function$;
revoke all on function public.aoj_pending_decide(uuid, text, boolean, text) from public;
grant execute on function public.aoj_pending_decide(uuid, text, boolean, text) to anon, authenticated;

create or replace function public.aoj_login(p_id text, p_pw text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare u aoj_users; v_tok uuid; v_reason text;
begin
  select * into u from aoj_users where login_id = lower(trim(p_id));
  if u.nick is null then
    select reason into v_reason from aoj_rejected where login_id = lower(trim(p_id)) and pw_hash = crypt(p_pw, pw_hash) and created_at > now() - interval '90 days';
    if v_reason is not null then raise exception '%', E'가입 신청이 승인되지 않았어요.\n' || v_reason; end if;
    raise exception '가입한 아이디가 아니에요. 회원가입을 먼저 해주세요.'; end if;
  if u.pw_hash <> crypt(p_pw, u.pw_hash) then raise exception '비밀번호가 맞지 않아요.'; end if;
  if not u.approved then raise exception '가입 신청이 접수됐어요. 관리자 승인이 끝나면 로그인할 수 있어요.'; end if;
  delete from aoj_sessions where nick = u.nick and created_at < now() - interval '60 days';
  insert into aoj_sessions(nick) values (u.nick) returning token into v_tok;
  return jsonb_build_object('token', v_tok, 'nick', u.nick);
end $function$;
commit;
