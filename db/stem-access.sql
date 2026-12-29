-- 멀티·스템은 그 의뢰를 올린 사람, 그 의뢰에 수락된 연주자, 운영자만 받을 수 있게 한다. 가이드 음원은 전과 같이 로그인한 회원 누구나.
-- 구글드라이브 파일은 주소를 아는 사람이 받을 수 있으므로, 권한이 없는 회원에게는 화면에서 숨기는 것이 아니라 주소(url, fid)를 아예 보내지 않는다.
-- 이름과 크기는 그대로 보이고, 주소를 뺀 파일에는 lock 표시가 붙는다.
create or replace function public.aoj_files_view(p_files jsonb, p_parts jsonb, p_author text, p_me text, p_admin boolean)
 returns jsonb
 language sql
 immutable
 set search_path to 'public'
as $function$
  select case when p_me is null then '[]'::jsonb
    when p_author = p_me or coalesce(p_admin, false)
      or exists(select 1 from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) e where e->>'taker' = p_me) then coalesce(p_files, '[]'::jsonb)
    else coalesce((select jsonb_agg(case when f->>'kind' = 'guide' or not (f ? 'fid' or f ? 'url') then f
        else f - 'url' - 'fid' || '{"lock":true}'::jsonb end order by n)
      from jsonb_array_elements(p_files) with ordinality t(f, n)), '[]'::jsonb) end $function$;
revoke all on function public.aoj_files_view(jsonb, jsonb, text, text, boolean) from public, anon, authenticated;

-- 화면에 의뢰 목록을 보내는 aoj_snapshot에서 파일 한 줄만 바꾼다. 그 줄이 예상과 다르면 아무것도 바꾸지 않고 멈춘다.
do $do$
declare d text := pg_get_functiondef('public.aoj_snapshot(uuid)'::regprocedure);
  a constant text := $a$'files', case when v_me is null then '[]'::jsonb else p.files end$a$;
  b constant text := $b$'files', aoj_files_view(p.files, p.parts, p.author, v_me, (select u.is_admin from aoj_users u where u.nick = v_me))$b$;
begin
  if position(b in d) > 0 then return; end if;
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception 'aoj_snapshot의 파일 줄이 예상과 달라요.'; end if;
  execute replace(d, a, b);
end $do$;
