-- 올라간 의뢰의 가이드 음원은 로그인한 회원이면 누구나 바로 들을 수 있게 한다.
-- 멀티·스템과 작업 파일은 전과 같이 의뢰를 올린 사람(과 운영자)만 불러온다.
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
  select coalesce(is_admin,false) into adm from aoj_users where nick=me;
  if p.author<>me and not coalesce(adm,false) then raise exception '의뢰를 올린 사람만 멀티를 불러올 수 있어요.'; end if;
  if f is null then
    select x into f from jsonb_array_elements(coalesce(p.parts,'[]'::jsonb)) pt, jsonb_array_elements(coalesce(pt->'files','[]'::jsonb)) x where x->>'fid'=p_fid limit 1;
  end if;
  if f is null then raise exception '이 의뢰에 올라온 파일이 아니에요.'; end if;
  return f;
end $function$;
