-- 마감을 피하라: 방을 만들 때 고를 수 있는 맵을 8개에서 13개로 늘림 (0은 아무 맵이나).
-- 홈페이지에 새 맵을 올리기 전에 먼저 실행해야 함. 함수의 나머지는 그대로 둠.
do $$
declare v_def text := pg_get_functiondef('public.aoj_tag_make(uuid,uuid,text,integer,integer,integer,boolean)'::regprocedure);
begin
  if position('p_map not between 0 and 13' in v_def) > 0 then return; end if;
  if position('p_map not between 0 and 8' in v_def) = 0 then raise exception 'aoj_tag_make의 맵 조건을 찾지 못했어요.'; end if;
  execute replace(v_def, 'p_map not between 0 and 8', 'p_map not between 0 and 13');
end $$;
