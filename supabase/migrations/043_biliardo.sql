-- 043: Biliardo tra i Giochi, come le carte, e il burraco tra le carte.
--
-- 1) Lo "sport" di un gruppo può essere il biliardo: un tipo solo (pool, all'italiana a 5 birilli,
--    goriziana, carambola, snooker) oppure 'biliardo' (si gioca a più tipi e si sceglie a ogni partita).
-- 2) Le partite di biliardo si segnano come quelle di carte (tabelle card_matches): uno contro uno o
--    in coppia, vince chi fa più punti (o più partite vinte, nel pool); a pari punti è pareggio.
-- 3) Burraco: nuovo gioco di carte (gruppo di burraco o partite nei gruppi a più giochi), come la briscola.
-- Si può rieseguire senza problemi.

alter table public.teams drop constraint if exists teams_sport_check;
alter table public.teams add constraint teams_sport_check
  check (sport in ('calcio5', 'calcio7', 'calcio8', 'calcio11', 'basket5', 'basket3',
                   'carte', 'briscola', 'scopa', 'scala40', 'burraco',
                   'biliardo', 'pool', 'birilli5', 'goriziana', 'carambola', 'snooker'));

alter table public.card_matches drop constraint if exists card_matches_game_check;
alter table public.card_matches add constraint card_matches_game_check
  check (game in ('briscola', 'scopa', 'scala40', 'burraco', 'pool', 'birilli5', 'goriziana', 'carambola', 'snooker'));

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
  if p_game not in ('briscola', 'scopa', 'scala40', 'burraco', 'pool', 'birilli5', 'goriziana', 'carambola', 'snooker') then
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

  -- vincitore: piu' punti (briscola, scopa, biliardo) o meno punti (scala 40); a pari merito nessuno vince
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
