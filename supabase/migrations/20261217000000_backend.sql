-- Altitude backend scaffold. No secrets in SQL. RLS: owner-only.
create extension if not exists pgcrypto;
create table public.profiles(id uuid primary key references auth.users on delete cascade, display_name text, created_at timestamptz default now());
create table public.connections(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, provider text check(provider in('strava','garmin')), status text default 'connected', external_id text, -- tokens/keys: store ONLY encrypted (Vault/pgcrypto) via Edge Function service role; never expose via RLS
  secret_ciphertext text, refresh_ciphertext text, expires_at timestamptz, last_sync_at timestamptz, created_at timestamptz default now(), unique(user_id,provider));
create table public.daily_health(user_id uuid references auth.users on delete cascade, day date, source text, hrv_ms numeric, resting_hr int, body_battery int, stress int, sleep_score int, spo2 numeric, recovery_hours numeric, training_status text, training_load numeric, altitude_acclimation_ft int, raw jsonb, primary key(user_id,day,source));
create table public.activities(id text, user_id uuid references auth.users on delete cascade, provider text, started_at timestamptz, name text, max_altitude_m numeric, distance_m numeric, moving_s int, avg_hr int, raw jsonb, primary key(user_id,provider,id));
create table public.checkins(id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, day date, context text, payload jsonb, updated_at timestamptz default now(), unique(user_id,day,context));
alter table public.profiles enable row level security;
alter table public.connections enable row level security;
alter table public.daily_health enable row level security;
alter table public.activities enable row level security;
alter table public.checkins enable row level security;
create policy own on public.profiles for all using(auth.uid()=id) with check(auth.uid()=id);
-- connections: no client access at all (service role only in Edge Functions)
create policy own on public.daily_health for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy own on public.activities for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy own on public.checkins for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
