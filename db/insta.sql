-- 인스타그램 계정 분석: 표는 잠그고 aoj-insta 함수(서비스 권한)로만 읽고 쓴다.
create table public.aoj_ig(
  nick text primary key references public.aoj_users(nick) on update cascade on delete cascade,
  username text, last_run_at timestamptz, next_at timestamptz,
  busy_until timestamptz not null default 'epoch', err text,
  created_at timestamptz not null default now()
);
create table public.aoj_ig_runs(
  id bigint generated always as identity primary key,
  nick text not null references public.aoj_users(nick) on update cascade on delete cascade,
  username text not null, ran_at timestamptz not null default now(),
  stats jsonb not null, media jsonb not null, advice jsonb not null, reach jsonb
);
create index on public.aoj_ig_runs(nick, username, ran_at desc);
alter table public.aoj_ig enable row level security;
alter table public.aoj_ig_runs enable row level security;
revoke all on public.aoj_ig, public.aoj_ig_runs from anon, authenticated;
grant all on public.aoj_ig, public.aoj_ig_runs to service_role;
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
insert into public.aoj_config(key, value) select 'ig_cron_key', encode(extensions.gen_random_bytes(24), 'hex')
  where not exists (select 1 from public.aoj_config where key = 'ig_cron_key');
-- 월요일 아침 6시~7시 55분(한국 시간) 5분마다, 차례가 된 회원 4명씩
select cron.schedule('aoj-insta-weekly', '*/5 21-22 * * 0', $c$
  select net.http_post(url := 'https://xjteuuudirzoweqchjwb.supabase.co/functions/v1/aoj-insta',
    headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 120000,
    body := jsonb_build_object('action', 'weekly', 'key', (select value from public.aoj_config where key = 'ig_cron_key')))
  where exists (select 1 from public.aoj_ig where username is not null and next_at <= now())
$c$);
