-- Migration 002 : comptes par pseudo + PIN à 4 chiffres, progression sauvegardée en ligne.
-- À exécuter après schema.sql (SQL Editor > New query > coller > Run). Ne supprime aucune donnée.
--
-- Principe :
--  - un joueur = (groupe, pseudo unique sans tenir compte des majuscules, PIN haché avec bcrypt) ;
--  - chaque appareil (utilisateur anonyme Supabase) est relié à un joueur via `devices` ;
--  - la progression complète (profil, cartes de révision, jours) est stockée en JSON dans `players.progress` ;
--  - 5 PIN faux d'affilée bloquent le compte 10 minutes ;
--  - aucun accès direct aux tables : tout passe par les fonctions ci-dessous.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  pseudo text not null check (char_length(pseudo) between 2 and 24),
  pin_hash text not null,
  progress jsonb,
  progress_updated_at timestamptz,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists players_group_pseudo_uniq on public.players (group_id, lower(pseudo));

create table if not exists public.devices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  linked_at timestamptz not null default now()
);

create table if not exists public.player_scores (
  player_id uuid not null references public.players (id) on delete cascade,
  day date not null,
  xp integer not null default 0 check (xp >= 0 and xp < 100000),
  answered integer not null default 0 check (answered >= 0),
  correct integer not null default 0 check (correct >= 0),
  updated_at timestamptz not null default now(),
  primary key (player_id, day)
);

alter table public.players enable row level security;
alter table public.devices enable row level security;
alter table public.player_scores enable row level security;
-- (aucune policy : lecture/écriture uniquement via les fonctions security definer)

create or replace function public.current_player()
returns uuid language sql stable security definer set search_path = public as $$
  select player_id from devices where user_id = auth.uid();
$$;

-- Créer un compte. Renvoie {ok, player_id, pseudo} ou {error}.
create or replace function public.register_player(p_code text, p_pseudo text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  gid uuid;
  pid uuid;
  ps text := trim(p_pseudo);
begin
  if auth.uid() is null then return jsonb_build_object('error', 'non_connecte'); end if;
  if p_pin !~ '^[0-9]{4}$' then return jsonb_build_object('error', 'pin_invalide'); end if;
  if char_length(ps) < 2 or char_length(ps) > 24 then return jsonb_build_object('error', 'pseudo_invalide'); end if;
  if char_length(trim(p_code)) < 3 or char_length(trim(p_code)) > 32 then return jsonb_build_object('error', 'code_invalide'); end if;

  insert into groups (code) values (upper(trim(p_code))) on conflict (code) do nothing;
  select id into gid from groups where code = upper(trim(p_code));

  if exists (select 1 from players where group_id = gid and lower(pseudo) = lower(ps)) then
    return jsonb_build_object('error', 'pseudo_pris');
  end if;

  insert into players (group_id, pseudo, pin_hash) values (gid, ps, crypt(p_pin, gen_salt('bf', 8)))
    returning id into pid;
  insert into devices (user_id, player_id) values (auth.uid(), pid)
    on conflict (user_id) do update set player_id = excluded.player_id, linked_at = now();
  return jsonb_build_object('ok', true, 'player_id', pid, 'pseudo', ps);
end;
$$;

-- Se reconnecter (autre appareil, cache vidé…). Renvoie {ok, player_id, pseudo, progress} ou {error, remaining}.
create or replace function public.login_player(p_code text, p_pseudo text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  pl players%rowtype;
begin
  if auth.uid() is null then return jsonb_build_object('error', 'non_connecte'); end if;
  select p.* into pl from players p join groups g on g.id = p.group_id
    where g.code = upper(trim(p_code)) and lower(p.pseudo) = lower(trim(p_pseudo));
  if not found then return jsonb_build_object('error', 'inconnu'); end if;
  if pl.locked_until is not null and pl.locked_until > now() then
    return jsonb_build_object('error', 'bloque', 'until', pl.locked_until);
  end if;
  if p_pin !~ '^[0-9]{4}$' or pl.pin_hash <> crypt(p_pin, pl.pin_hash) then
    if pl.failed_attempts + 1 >= 5 then
      update players set failed_attempts = 0, locked_until = now() + interval '10 minutes' where id = pl.id;
      return jsonb_build_object('error', 'bloque');
    end if;
    update players set failed_attempts = failed_attempts + 1 where id = pl.id;
    return jsonb_build_object('error', 'pin_faux', 'remaining', 4 - pl.failed_attempts);
  end if;
  update players set failed_attempts = 0, locked_until = null where id = pl.id;
  insert into devices (user_id, player_id) values (auth.uid(), pl.id)
    on conflict (user_id) do update set player_id = excluded.player_id, linked_at = now();
  return jsonb_build_object('ok', true, 'player_id', pl.id, 'pseudo', pl.pseudo, 'progress', pl.progress);
end;
$$;

-- Sauvegarder la progression de l'appareil et ses scores journaliers.
-- p_scores : [{"day":"2026-12-09","xp":120,"answered":30,"correct":25}, ...]
create or replace function public.save_progress(p_progress jsonb, p_scores jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pid uuid := current_player();
begin
  if pid is null then return jsonb_build_object('error', 'pas_de_compte'); end if;
  if pg_column_size(p_progress) > 2000000 then return jsonb_build_object('error', 'trop_gros'); end if;
  update players set progress = p_progress, progress_updated_at = now() where id = pid;
  insert into player_scores (player_id, day, xp, answered, correct, updated_at)
    select pid, s.day, least(greatest(s.xp, 0), 99999), greatest(s.answered, 0), greatest(s.correct, 0), now()
    from jsonb_to_recordset(coalesce(p_scores, '[]'::jsonb)) as s(day date, xp int, answered int, correct int)
    where s.day is not null
  on conflict (player_id, day) do update
    set xp = excluded.xp, answered = excluded.answered, correct = excluded.correct, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

-- Lire la progression en ligne (pour fusionner avant d'enregistrer, si on joue sur deux appareils).
create or replace function public.load_progress()
returns jsonb language sql stable security definer set search_path = public as $$
  select progress from players where id = current_player();
$$;

-- Classement d'un groupe (XP des 7 derniers jours + total). Réservé aux membres du groupe.
-- Remplace la version de schema.sql (mêmes colonnes ; user_id contient l'id du joueur).
create or replace function public.group_leaderboard(p_code text)
returns table (user_id uuid, display_name text, xp_week bigint, xp_total bigint, is_me boolean)
language sql security definer set search_path = public stable as $$
  select pl.id,
         pl.pseudo,
         coalesce(sum(s.xp) filter (where s.day >= current_date - 6), 0),
         coalesce(sum(s.xp), 0),
         pl.id = current_player()
  from players pl
  join groups g on g.id = pl.group_id
  left join player_scores s on s.player_id = pl.id
  where g.code = upper(trim(p_code))
    and exists (select 1 from players me where me.id = current_player() and me.group_id = g.id)
  group by pl.id, pl.pseudo
  order by 3 desc, 4 desc
  limit 100;
$$;

revoke all on function public.current_player() from public, anon;
revoke all on function public.register_player(text, text, text) from public, anon;
revoke all on function public.login_player(text, text, text) from public, anon;
revoke all on function public.save_progress(jsonb, jsonb) from public, anon;
revoke all on function public.group_leaderboard(text) from public, anon;
revoke all on function public.load_progress() from public, anon;
grant execute on function public.load_progress() to authenticated;
grant execute on function public.current_player() to authenticated;
grant execute on function public.register_player(text, text, text) to authenticated;
grant execute on function public.login_player(text, text, text) to authenticated;
grant execute on function public.save_progress(jsonb, jsonb) to authenticated;
grant execute on function public.group_leaderboard(text) to authenticated;

-- L'ancienne fonction join_group (sans PIN) n'est plus utilisée par l'app.
revoke all on function public.join_group(text, text) from authenticated;
