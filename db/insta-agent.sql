-- 인스타그램 분석 2: 회원은 신청만, 숫자는 aoj-insta 함수가, 조언은 매일 아침 도는 에이전트가 쓴다. 비슷한 계정 비교 추가.
select cron.unschedule('aoj-insta-weekly');
alter table public.aoj_ig add column peers text[] not null default '{}', add column peers_no text[] not null default '{}';
alter table public.aoj_ig_runs alter column advice drop not null, add column peers jsonb not null default '[]', add column best jsonb not null default '[]';

-- 아래 다섯 개는 에이전트(서버 권한)만 부른다.
-- 1) 이번에 분석할 회원 (한 번에 30명까지, 나머지는 다음 날)
create function public.aoj_ig_work() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
    select i.nick, i.username, u.kind, u.roles, i.peers, i.peers_no from aoj_ig i join aoj_users u using (nick)
    where i.username is not null and i.next_at <= now() and u.approved
      and not exists(select 1 from aoj_ig_runs r where r.nick = i.nick and r.username = i.username and r.advice is null)
    order by i.next_at limit 30) q $f$;
-- 2) 비교 계정 넣기 (회원이 뺀 계정과 본인은 제외, 모두 10개까지)
create function public.aoj_ig_peers_add(p_nick text, p_names text[]) returns text[] language sql security definer set search_path to 'public' as $f$
  update aoj_ig i set peers = (select coalesce(array_agg(n order by o), '{}') from (
      select n, min(o) o from unnest(i.peers || p_names) with ordinality as t(x, o), lower(trim(leading '@' from trim(x))) n
      where n ~ '^[a-z0-9_.]{1,30}$' and n <> i.username and n <> all(i.peers_no) group by n order by 2 limit 10) q)
  where nick = p_nick returning peers $f$;
-- 3) 숫자 모으기 시작 (3명씩 나눠 부른다)
create function public.aoj_ig_collect() returns int language plpgsql security definer set search_path to 'public' as $f$
declare a text[]; i int := 1; c int := 0;
begin
  select array_agg(x->>'nick') into a from jsonb_array_elements(aoj_ig_work()) x;
  while i <= coalesce(array_length(a, 1), 0) loop
    perform net.http_post(url := 'https://xjteuuudirzoweqchjwb.supabase.co/functions/v1/aoj-insta', headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 120000,
      body := jsonb_build_object('action', 'collect', 'key', (select value from aoj_config where key = 'ig_cron_key'), 'nicks', to_jsonb(a[i:i+2])));
    i := i + 3; c := c + 1;
  end loop;
  return c;
end $f$;
-- 4) 조언을 기다리는 분석
create function public.aoj_ig_todo() returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'roles', u.roles, 'stats', r.stats, 'posts', r.media, 'best_posts', r.best, 'peers', r.peers,
    'last_week', (select p.stats - 'weeks' from aoj_ig_runs p where p.nick = r.nick and p.username = r.username and p.advice is not null order by p.ran_at desc limit 1)) order by r.id), '[]')
  from aoj_ig_runs r join aoj_ig i on i.nick = r.nick and i.username = r.username join aoj_users u on u.nick = r.nick where r.advice is null $f$;
-- 5) 조언 저장. 다음 차례는 6일 뒤 이후 첫 월요일 아침 6시
create function public.aoj_ig_advise(p_id bigint, p jsonb) returns text language plpgsql security definer set search_path to 'public' as $f$
declare r aoj_ig_runs; a jsonb := '{}'; k text; v jsonb;
begin
  select * into r from aoj_ig_runs where id = p_id and advice is null for update;
  if r.id is null then raise exception '조언을 기다리는 분석이 아니에요.'; end if;
  if length(trim(coalesce(p->>'summary', ''))) < 5 then raise exception 'summary 가 비었어요.'; end if;
  foreach k in array array['problems', 'fixes', 'diff', 'strong'] loop
    if jsonb_typeof(p->k) is distinct from 'array' then raise exception '% 는 목록이어야 해요.', k; end if;
    select coalesce(jsonb_agg(jsonb_build_object('title', left(x->>'title', 80), 'text', left(x->>'text', 400))), '[]') into v
      from (select x from jsonb_array_elements(p->k) with ordinality as t(x, o) where length(coalesce(x->>'title', '')) > 0 and length(coalesce(x->>'text', '')) > 0 order by o limit 3) q;
    if k in ('problems', 'fixes') and jsonb_array_length(v) = 0 then raise exception '% 가 비었어요.', k; end if;
    a := a || jsonb_build_object(k, v);
  end loop;
  select coalesce(jsonb_agg(left(x, 200)), '[]') into v from (select x from jsonb_array_elements_text(case when jsonb_typeof(p->'best') = 'array' then p->'best' else '[]' end) x limit jsonb_array_length(r.best)) q;
  update aoj_ig_runs set advice = a || jsonb_build_object('summary', left(p->>'summary', 300), 'best', v, 'posts', r.best) where id = r.id;
  update aoj_ig set last_run_at = now(), err = null,
    next_at = (date_trunc('week', (now() + interval '6 days') at time zone 'Asia/Seoul' - interval '6 hours') + interval '7 days 6 hours') at time zone 'Asia/Seoul'
    where nick = r.nick and username = r.username;
  return 'ok';
end $f$;
revoke all on function public.aoj_ig_work(), public.aoj_ig_peers_add(text, text[]), public.aoj_ig_collect(), public.aoj_ig_todo(), public.aoj_ig_advise(bigint, jsonb) from public, anon, authenticated;
