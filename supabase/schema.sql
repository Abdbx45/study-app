-- Classement entre amis pour l'app de révision.
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.
-- Puis activer la connexion anonyme : Authentication > Sign In / Providers > "Allow anonymous sign-ins".

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 3 and 32),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Anonyme' check (char_length(display_name) between 1 and 32),
  group_id uuid references public.groups (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  xp integer not null default 0 check (xp >= 0 and xp < 100000),
  answered integer not null default 0 check (answered >= 0),
  correct integer not null default 0 check (correct >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.groups enable row level security;
alter table public.profiles enable row level security;
alter table public.scores enable row level security;

-- Chacun lit et écrit uniquement ses propres lignes ; le classement passe par la fonction ci-dessous.
drop policy if exists "profil: lecture perso" on public.profiles;
create policy "profil: lecture perso" on public.profiles for select using (auth.uid() = id);

drop policy if exists "scores: lecture perso" on public.scores;
create policy "scores: lecture perso" on public.scores for select using (auth.uid() = user_id);
drop policy if exists "scores: ajout perso" on public.scores;
create policy "scores: ajout perso" on public.scores for insert with check (auth.uid() = user_id);
drop policy if exists "scores: maj perso" on public.scores;
create policy "scores: maj perso" on public.scores for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Rejoindre (ou créer) un groupe par code, et enregistrer son pseudo.
create or replace function public.join_group(p_code text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  gid uuid;
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  insert into groups (code) values (upper(trim(p_code)))
    on conflict (code) do nothing;
  select id into gid from groups where code = upper(trim(p_code));
  insert into profiles (id, display_name, group_id, updated_at)
    values (auth.uid(), coalesce(nullif(trim(p_display_name), ''), 'Anonyme'), gid, now())
    on conflict (id) do update
      set display_name = excluded.display_name, group_id = excluded.group_id, updated_at = now();
end;
$$;

-- Classement d'un groupe : XP des 7 derniers jours et XP total.
-- Il faut être membre du groupe pour le voir.
create or replace function public.group_leaderboard(p_code text)
returns table (user_id uuid, display_name text, xp_week bigint, xp_total bigint, is_me boolean)
language sql
security definer
set search_path = public
stable
as $$
  select p.id,
         p.display_name,
         coalesce(sum(s.xp) filter (where s.day >= current_date - 6), 0) as xp_week,
         coalesce(sum(s.xp), 0) as xp_total,
         p.id = auth.uid() as is_me
  from profiles p
  join groups g on g.id = p.group_id
  left join scores s on s.user_id = p.id
  where g.code = upper(trim(p_code))
    and exists (select 1 from profiles me where me.id = auth.uid() and me.group_id = g.id)
  group by p.id, p.display_name
  order by xp_week desc, xp_total desc
  limit 100;
$$;

revoke all on function public.join_group(text, text) from public, anon;
revoke all on function public.group_leaderboard(text) from public, anon;
grant execute on function public.join_group(text, text) to authenticated;
grant execute on function public.group_leaderboard(text) to authenticated;
