-- =====================================================================
-- 039 - Basket: nuovi sport, ruoli del basket e punteggi piu' alti
--   * sport: basket (5 contro 5) e basket 3x3
--   * ruoli: playmaker, guardia, ala, ala grande, centro
--   * risultato fino a 250 per squadra, fino a 100 punti a persona
--   (gol_for / goals restano i nomi delle colonne: per il basket sono i punti)
-- =====================================================================

alter table public.teams drop constraint if exists teams_sport_check;
alter table public.teams add constraint teams_sport_check
  check (sport in ('calcio5', 'calcio7', 'calcio8', 'calcio11', 'basket5', 'basket3'));

alter table public.team_members drop constraint if exists team_members_position_check;
alter table public.team_members add constraint team_members_position_check
  check (position in ('portiere', 'difensore', 'centrocampista', 'attaccante', 'universale',
                      'playmaker', 'guardia', 'ala', 'ala_grande', 'centro'));

alter table public.events drop constraint if exists events_goals_check;
alter table public.events add constraint events_goals_check check (
  (goals_for is null and goals_against is null)
  or (goals_for between 0 and 250 and goals_against between 0 and 250)
);

alter table public.event_goals drop constraint if exists event_goals_goals_check;
alter table public.event_goals add constraint event_goals_goals_check check (goals between 1 and 100);

-- stesso funzionamento della 038, con i limiti del basket e messaggi validi per gol e punti
create or replace function public.set_event_result(p_event uuid, p_for int, p_against int, p_scorers jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_item jsonb;
  v_user uuid;
  v_goals int;
  v_total int := 0;
begin
  select id, team_id, types, starts_at into e from events where id = p_event;
  if not found then raise exception 'Evento non trovato'; end if;
  if not public.can_manage_team(e.team_id) then raise exception 'Solo admin e mister inseriscono il risultato'; end if;
  if not (e.types && array['match', 'friendly']) then raise exception 'Il risultato si inserisce solo per partite e amichevoli'; end if;
  if e.starts_at > now() + interval '24 hours' then raise exception 'Il risultato si inserisce dal giorno della partita in poi'; end if;
  if (p_for is null) <> (p_against is null) then raise exception 'Inserisci sia il punteggio della squadra sia quello degli avversari'; end if;
  if p_for is not null and (p_for not between 0 and 250 or p_against not between 0 and 250) then raise exception 'Risultato non valido'; end if;
  p_scorers := coalesce(p_scorers, '[]'::jsonb);
  if jsonb_typeof(p_scorers) <> 'array' then raise exception 'Marcatori non validi'; end if;

  update events set goals_for = p_for, goals_against = p_against where id = p_event;
  delete from event_goals where event_id = p_event;
  if p_for is null then return; end if;

  for v_item in select * from jsonb_array_elements(p_scorers) loop
    v_user := (v_item ->> 'user_id')::uuid;
    v_goals := coalesce((v_item ->> 'goals')::int, 0);
    if v_goals = 0 then continue; end if;
    if v_goals not between 1 and 100 then raise exception 'Numero di gol o punti non valido'; end if;
    if not exists (select 1 from team_members where team_id = e.team_id and user_id = v_user) then
      raise exception 'Persona non trovata nella squadra';
    end if;
    insert into event_goals (event_id, user_id, team_id, goals) values (p_event, v_user, e.team_id, v_goals)
    on conflict (event_id, user_id) do update set goals = excluded.goals;
    v_total := v_total + v_goals;
  end loop;
  if v_total > p_for then
    raise exception 'I gol o punti assegnati (%) sono più del punteggio della squadra (%)', v_total, p_for;
  end if;
end;
$$;

revoke execute on function public.set_event_result(uuid, int, int, jsonb) from public, anon;
grant execute on function public.set_event_result(uuid, int, int, jsonb) to authenticated;
