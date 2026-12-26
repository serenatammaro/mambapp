-- Migrazione 041 - Carte: nuovo "sport" per i gruppi che giocano a carte (segnapunti e tornei)
-- Nelle serate (eventi "partita") e nei tornei (eventi "amichevole") si segnano le partite giocate:
-- gioco (briscola, scopa, scala 40), chi contro chi (singoli o coppie, anche persone senza app) e punti.
-- Briscola e scopa: vince chi fa piu' punti (pari = pareggio). Scala 40: i punti sono di penalita',
-- vince chi ne ha meno.

alter table public.teams drop constraint if exists teams_sport_check;
alter table public.teams add constraint teams_sport_check
  check (sport in ('calcio5', 'calcio7', 'calcio8', 'calcio11', 'basket5', 'basket3', 'carte'));

create table if not exists public.card_matches (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  game text not null check (game in ('briscola', 'scopa', 'scala40')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists card_matches_event on public.card_matches (event_id);
create index if not exists card_matches_team on public.card_matches (team_id, created_at);

-- una riga per persona; "side" = la squadra/coppia (1, 2...); nella scala 40 ognuno ha la sua
create table if not exists public.card_match_players (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.card_matches (id) on delete cascade,
  side smallint not null check (side between 1 and 6),
  -- null = persona senza app (o account eliminato)
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  points int not null check (points between 0 and 9999),
  winner boolean not null default false
);
create index if not exists card_match_players_match on public.card_match_players (match_id);
create index if not exists card_match_players_user on public.card_match_players (user_id);

-- chi elimina l'account resta nelle partite solo come "Ex membro"
create or replace function public.card_player_account_deleted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.display_name := 'Ex membro';
  end if;
  return new;
end;
$$;
drop trigger if exists card_match_players_account_deleted on public.card_match_players;
create trigger card_match_players_account_deleted before update on public.card_match_players
  for each row execute function public.card_player_account_deleted();

-- solo lettura per i membri della squadra: le modifiche passano dalle funzioni
alter table public.card_matches enable row level security;
alter table public.card_match_players enable row level security;
revoke all on public.card_matches, public.card_match_players from anon, authenticated;
grant select on public.card_matches, public.card_match_players to authenticated;

drop policy if exists "card_matches_select" on public.card_matches;
create policy "card_matches_select" on public.card_matches for select to authenticated
  using (public.is_team_member(team_id));

create or replace function public.card_match_visible(p_match uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from card_matches m where m.id = p_match and public.is_team_member(m.team_id));
$$;

drop policy if exists "card_match_players_select" on public.card_match_players;
create policy "card_match_players_select" on public.card_match_players for select to authenticated
  using (public.card_match_visible(match_id));

/**
 * Salva una partita (nuova se p_match e' null, altrimenti la modifica).
 * p_sides: [{ "points": 85, "players": [{ "user_id": "..." } | { "name": "Nonno Bepi" }] }, ...]
 * Puo' segnare una partita chiunque sia membro attivo; modificarla chi l'ha segnata, l'admin o il mister.
 */
create or replace function public.card_match_save(p_match uuid, p_event uuid, p_game text, p_sides jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_id uuid := p_match;
  v_nsides int := coalesce(jsonb_array_length(p_sides), 0);
  v_side jsonb;
  v_player jsonb;
  v_i int := 0;
  v_size int;
  v_first_size int;
  v_points int;
  v_best int;
  v_count_best int;
  v_user uuid;
  v_name text;
  v_seen uuid[] := '{}';
  v_names text[] := '{}';
begin
  select team_id into v_team from events where id = p_event;
  if v_team is null or not public.is_active_member_of(v_team, auth.uid()) then
    raise exception 'Evento non trovato';
  end if;
  if p_game not in ('briscola', 'scopa', 'scala40') then
    raise exception 'Gioco non valido';
  end if;

  if p_match is not null then
    if not exists (
      select 1 from card_matches
      where id = p_match and event_id = p_event
        and (created_by = auth.uid() or public.can_manage_team(team_id))
    ) then
      raise exception 'Puoi modificare solo le partite che hai segnato tu';
    end if;
  end if;

  -- numero di squadre/persone al tavolo
  if p_game = 'scala40' then
    if v_nsides < 2 or v_nsides > 6 then raise exception 'Nella scala 40 si gioca da 2 a 6 persone'; end if;
  elsif v_nsides <> 2 then
    raise exception 'Servono due squadre (o due persone)';
  end if;

  -- controlli su ogni squadra e persona
  for v_side in select * from jsonb_array_elements(p_sides) loop
    v_size := coalesce(jsonb_array_length(v_side -> 'players'), 0);
    v_points := (v_side ->> 'points')::int;
    if v_points is null or v_points < 0 or v_points > 9999 then raise exception 'Punti non validi'; end if;
    if p_game = 'scala40' then
      if v_size <> 1 then raise exception 'Nella scala 40 ognuno gioca per sé'; end if;
    else
      if v_size not in (1, 2) then raise exception 'Si gioca uno contro uno o in coppia'; end if;
      if v_first_size is null then v_first_size := v_size;
      elsif v_size <> v_first_size then raise exception 'Le due squadre devono avere lo stesso numero di persone';
      end if;
    end if;
    for v_player in select * from jsonb_array_elements(v_side -> 'players') loop
      v_user := nullif(v_player ->> 'user_id', '')::uuid;
      if v_user is not null then
        if not public.is_active_member_of(v_team, v_user) then raise exception 'Persona non trovata nella squadra'; end if;
        if v_user = any(v_seen) then raise exception 'La stessa persona compare due volte'; end if;
        v_seen := v_seen || v_user;
      else
        v_name := btrim(coalesce(v_player ->> 'name', ''));
        if length(v_name) < 1 or length(v_name) > 60 then raise exception 'Scrivi il nome di chi non ha l''app'; end if;
        if lower(v_name) = any(v_names) then raise exception 'La stessa persona compare due volte'; end if;
        v_names := v_names || lower(v_name);
      end if;
    end loop;
  end loop;

  -- vincitore: piu' punti (briscola, scopa) o meno punti (scala 40); a pari merito nessuno vince
  if p_game = 'scala40' then
    select min((s ->> 'points')::int) into v_best from jsonb_array_elements(p_sides) s;
  else
    select max((s ->> 'points')::int) into v_best from jsonb_array_elements(p_sides) s;
  end if;
  select count(*) into v_count_best from jsonb_array_elements(p_sides) s where (s ->> 'points')::int = v_best;

  if v_id is null then
    insert into card_matches (team_id, event_id, game, created_by) values (v_team, p_event, p_game, auth.uid())
    returning id into v_id;
  else
    update card_matches set game = p_game where id = v_id;
    delete from card_match_players where match_id = v_id;
  end if;

  for v_side in select * from jsonb_array_elements(p_sides) loop
    v_i := v_i + 1;
    v_points := (v_side ->> 'points')::int;
    for v_player in select * from jsonb_array_elements(v_side -> 'players') loop
      v_user := nullif(v_player ->> 'user_id', '')::uuid;
      insert into card_match_players (match_id, side, user_id, display_name, points, winner)
      values (v_id, v_i, v_user,
              coalesce((select username from profiles where id = v_user), btrim(v_player ->> 'name')),
              v_points, v_count_best = 1 and v_points = v_best);
    end loop;
  end loop;
  return v_id;
end;
$$;

create or replace function public.card_match_delete(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from card_matches
  where id = p_match
    and public.is_active_member_of(team_id, auth.uid())
    and (created_by = auth.uid() or public.can_manage_team(team_id));
  if not found then raise exception 'Puoi eliminare solo le partite che hai segnato tu'; end if;
end;
$$;

revoke execute on function public.card_player_account_deleted(), public.card_match_visible(uuid) from public, anon;
revoke execute on function public.card_match_save(uuid, uuid, text, jsonb), public.card_match_delete(uuid) from public, anon;
grant execute on function public.card_match_visible(uuid) to authenticated;
grant execute on function public.card_match_save(uuid, uuid, text, jsonb), public.card_match_delete(uuid) to authenticated;
