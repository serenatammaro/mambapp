-- =====================================================================
-- Migrazione 038 - Risultati delle partite e marcatori
--   * events.goals_for / goals_against: risultato di partite e amichevoli
--     (gol fatti da noi / gol subiti); null = risultato non inserito
--   * event_goals: chi ha segnato e quanti gol, partita per partita
--     (i gol di chi non e' in app contano solo nel risultato)
--   * set_event_result: admin e mister inseriscono risultato e marcatori
--   * record_past_match: import di una partita/amichevole gia' giocata
--     (presenze, titolo, avversario, risultato e marcatori) dal file Excel
--   * tutta la squadra vede risultati e marcatori
-- Esegui una volta nel SQL Editor (dopo la 037). Non cancella dati.
-- =====================================================================

alter table public.events add column if not exists goals_for int;
alter table public.events add column if not exists goals_against int;
alter table public.events drop constraint if exists events_goals_check;
alter table public.events add constraint events_goals_check check (
  (goals_for is null and goals_against is null)
  or (goals_for between 0 and 99 and goals_against between 0 and 99)
);

create table if not exists public.event_goals (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  goals int not null check (goals between 1 and 30),
  primary key (event_id, user_id)
);
create index if not exists event_goals_team on public.event_goals (team_id);

alter table public.event_goals enable row level security;
revoke all on public.event_goals from anon, authenticated;
grant select on public.event_goals to authenticated;
drop policy if exists "event_goals_select" on public.event_goals;
create policy "event_goals_select" on public.event_goals for select to authenticated
  using (public.is_active_member_of(team_id, auth.uid()));

-- ---------------------------------------------------------------------
-- Risultato e marcatori di una partita o amichevole
--   p_for / p_against: entrambi null = toglie il risultato (e i marcatori)
--   p_scorers: [{ "user_id": "...", "goals": 2 }, ...] sostituisce i marcatori
-- ---------------------------------------------------------------------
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
  if (p_for is null) <> (p_against is null) then raise exception 'Inserisci sia i gol fatti sia quelli subiti'; end if;
  if p_for is not null and (p_for not between 0 and 99 or p_against not between 0 and 99) then raise exception 'Risultato non valido'; end if;
  p_scorers := coalesce(p_scorers, '[]'::jsonb);
  if jsonb_typeof(p_scorers) <> 'array' then raise exception 'Marcatori non validi'; end if;

  update events set goals_for = p_for, goals_against = p_against where id = p_event;
  delete from event_goals where event_id = p_event;
  if p_for is null then return; end if;

  for v_item in select * from jsonb_array_elements(p_scorers) loop
    v_user := (v_item ->> 'user_id')::uuid;
    v_goals := coalesce((v_item ->> 'goals')::int, 0);
    if v_goals = 0 then continue; end if;
    if v_goals not between 1 and 30 then raise exception 'Numero di gol non valido'; end if;
    if not exists (select 1 from team_members where team_id = e.team_id and user_id = v_user) then
      raise exception 'Marcatore non trovato nella squadra';
    end if;
    insert into event_goals (event_id, user_id, team_id, goals) values (p_event, v_user, e.team_id, v_goals)
    on conflict (event_id, user_id) do update set goals = excluded.goals;
    v_total := v_total + v_goals;
  end loop;
  if v_total > p_for then
    raise exception 'I gol delle marcatrici (%) sono più dei gol fatti (%)', v_total, p_for;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Import di una partita/amichevole gia' giocata (file Excel della stagione)
--   usa l'evento di quel giorno se c'e' gia', altrimenti lo crea
-- ---------------------------------------------------------------------
create or replace function public.record_past_match(p_team uuid, p_type text, p_date date, p_title text, p_opponent text,
                                                    p_for int, p_against int, p_entries jsonb, p_scorers jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_today date := (now() at time zone 'Europe/Rome')::date;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_opp text := nullif(btrim(coalesce(p_opponent, '')), '');
begin
  if not public.can_manage_team(p_team) then raise exception 'Solo admin e mister registrano le partite'; end if;
  if not public.team_has_feature(p_team, 'stats') then
    raise exception 'Le statistiche sono incluse nei piani Base, Pro e Fondatori';
  end if;
  if p_type not in ('match', 'friendly') then raise exception 'Tipo di partita non valido'; end if;
  if p_date is null or p_date >= v_today then raise exception 'La data deve essere passata (da ieri indietro)'; end if;
  if p_date < v_today - 730 then raise exception 'Data troppo vecchia (massimo 2 anni fa)'; end if;
  if char_length(v_title) > 100 then v_title := left(v_title, 100); end if;
  if char_length(v_opp) > 100 then v_opp := left(v_opp, 100); end if;

  if p_entries is not null and jsonb_typeof(p_entries) = 'array' and jsonb_array_length(p_entries) > 0 then
    v_event := public.record_past_attendance(p_team, p_type, p_date, p_entries);
  else
    select e.id into v_event
      from events e
     where e.team_id = p_team and p_type = any (e.types)
       and (e.starts_at at time zone 'Europe/Rome')::date = p_date
     order by e.starts_at
     limit 1;
    if v_event is null then
      insert into events (team_id, type, types, title, starts_at, is_public, notes, created_by)
      values (p_team, p_type, array[p_type], case p_type when 'match' then 'Partita' else 'Amichevole' end,
              (p_date + time '20:00') at time zone 'Europe/Rome', false,
              'Inserito a posteriori per le statistiche', auth.uid())
      returning id into v_event;
    end if;
  end if;

  -- titolo e avversario: solo se mancano o se l'evento ha ancora il titolo generico
  update events
     set title = case when v_title is not null and char_length(v_title) >= 2 and title in ('Partita', 'Amichevole') then v_title else title end,
         opponent = coalesce(opponent, v_opp)
   where id = v_event;

  if p_for is not null then
    perform public.set_event_result(v_event, p_for, p_against, coalesce(p_scorers, '[]'::jsonb));
  end if;
  return v_event;
end;
$$;

revoke execute on function public.set_event_result(uuid, int, int, jsonb) from public, anon;
grant execute on function public.set_event_result(uuid, int, int, jsonb) to authenticated;
revoke execute on function public.record_past_match(uuid, text, date, text, text, int, int, jsonb, jsonb) from public, anon;
grant execute on function public.record_past_match(uuid, text, date, text, text, int, int, jsonb, jsonb) to authenticated;
