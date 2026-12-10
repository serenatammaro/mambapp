-- =====================================================================
-- Migrazione 030 - Statistiche presenze (allenamenti e partite)
--   * il mister o l'admin correggono la presenza effettiva di un convocato:
--       present  = presente
--       absent   = assente (es. aveva confermato ma non si e' presentato)
--       withdrew = ritiro all'ultimo
--     con una nota facoltativa; si salva chi l'ha corretta e quando
--   * il convocato riceve una notifica quando viene segnato assente/ritirato
--   * dopo l'inizio dell'evento il giocatore non cambia piu' la sua risposta
--   * attendance_stats: riepilogo per persona su un periodo e tipi di evento.
--     Admin e mister vedono tutti, gli altri solo se stessi.
--     Pronta per diventare a pagamento (funzione 'stats' in premium_features).
-- Esegui una volta nel SQL Editor (dopo la 029). Non cancella dati.
-- =====================================================================

alter table public.event_attendance
  add column if not exists outcome text check (outcome in ('present', 'absent', 'withdrew')),
  add column if not exists outcome_note text check (char_length(outcome_note) <= 200),
  -- niente foreign key verso profiles: renderebbe ambiguo "profiles(username)" nelle app gia' installate
  add column if not exists outcome_by uuid,
  add column if not exists outcome_at timestamptz;

-- i giocatori modificano solo risposta e nota; la presenza effettiva solo tramite funzione
revoke update on public.event_attendance from authenticated;
grant update (response, note, responded_at) on public.event_attendance to authenticated;

-- dopo l'inizio dell'evento la risposta del giocatore resta quella data
create or replace function public.attendance_lock_after_start()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  if new.response is distinct from old.response and auth.uid() is not null then
    select team_id, starts_at into e from events where id = new.event_id;
    if e.starts_at <= now() and not public.can_manage_team(e.team_id) then
      raise exception 'L''evento è già iniziato: chiedi al mister di correggere la presenza';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists attendance_lock_after_start on public.event_attendance;
create trigger attendance_lock_after_start
  before update on public.event_attendance
  for each row execute function public.attendance_lock_after_start();

-- Mister o admin: presenza effettiva di un convocato (p_outcome null = torna alla risposta del giocatore)
create or replace function public.set_attendance_outcome(p_event uuid, p_user uuid, p_outcome text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e record;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_old text;
  v_by text;
begin
  select id, team_id, title, starts_at into e from events where id = p_event;
  if not found then raise exception 'Evento non trovato'; end if;
  if not public.can_manage_team(e.team_id) then raise exception 'Solo admin e mister correggono le presenze'; end if;
  if p_outcome is not null and p_outcome not in ('present', 'absent', 'withdrew') then raise exception 'Presenza non valida'; end if;
  if char_length(v_note) > 200 then raise exception 'Nota troppo lunga (max 200 caratteri)'; end if;
  if p_outcome is not null and e.starts_at > now() + interval '24 hours' then
    raise exception 'La presenza si segna dal giorno prima dell''evento in poi';
  end if;

  select outcome into v_old from event_attendance where event_id = p_event and user_id = p_user;
  if not found then raise exception 'Non è tra i convocati'; end if;

  update event_attendance
     set outcome = p_outcome,
         outcome_note = case when p_outcome is null then null else v_note end,
         outcome_by = case when p_outcome is null then null else auth.uid() end,
         outcome_at = case when p_outcome is null then null else now() end
   where event_id = p_event and user_id = p_user;

  if p_outcome in ('absent', 'withdrew') and v_old is distinct from p_outcome and p_user is distinct from auth.uid() then
    v_by := coalesce((select username from profiles where id = auth.uid()), 'Il mister');
    insert into notifications (user_id, team_id, type, title, body, data)
    values (p_user, e.team_id, 'event', 'Presenza aggiornata',
            v_by || ' ti ha segnato ' || case p_outcome when 'absent' then 'assente' else 'ritiro all''ultimo' end
              || ': ' || e.title || ' - ' || to_char(e.starts_at at time zone 'Europe/Rome', 'DD/MM')
              || coalesce(' (' || v_note || ')', ''),
            jsonb_build_object('event_id', e.id));
  end if;
end;
$$;

-- Riepilogo presenze per persona sugli eventi gia' iniziati.
--   p_types: tipi di evento da contare (null = tutti); p_from/p_to: periodo (null = senza limite)
--   Ogni convocazione finisce in una sola voce:
--     present    presente (corretta dal mister, oppure aveva detto "ci sono")
--     declined   aveva detto "non ci sono"
--     absent     segnato assente dal mister
--     withdrew   ritiro all'ultimo
--     no_answer  non ha mai risposto
create or replace function public.attendance_stats(p_team uuid, p_types text[] default null,
                                                   p_from timestamptz default null, p_to timestamptz default null)
returns table (user_id uuid, username text, convocations int, present int, declined int,
               absent int, withdrew int, no_answer int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_all boolean;
begin
  if not public.is_team_member(p_team) then raise exception 'Non fai parte della squadra'; end if;
  if not public.team_has_feature(p_team, 'stats') then raise exception 'Le statistiche sono incluse nel piano Pro'; end if;
  v_all := public.can_manage_team(p_team);
  return query
  with rows as (
    select a.user_id,
           case
             when a.outcome is not null then a.outcome
             when a.response = 'yes' then 'present'
             when a.response = 'no' then 'declined'
             else 'no_answer'
           end as status
      from event_attendance a
      join events e on e.id = a.event_id
     where e.team_id = p_team
       and e.starts_at <= now()
       and (p_types is null or e.types && p_types)
       and (p_from is null or e.starts_at >= p_from)
       and (p_to is null or e.starts_at < p_to)
       and (v_all or a.user_id = auth.uid())
  )
  select r.user_id, coalesce(p.username, 'Account eliminato')::text,
         count(*)::int,
         count(*) filter (where r.status = 'present')::int,
         count(*) filter (where r.status = 'declined')::int,
         count(*) filter (where r.status = 'absent')::int,
         count(*) filter (where r.status = 'withdrew')::int,
         count(*) filter (where r.status = 'no_answer')::int
    from rows r
    left join profiles p on p.id = r.user_id
   group by r.user_id, p.username
   order by lower(coalesce(p.username, ''));
end;
$$;

revoke execute on function public.set_attendance_outcome(uuid, uuid, text, text) from public, anon;
revoke execute on function public.attendance_stats(uuid, text[], timestamptz, timestamptz) from public, anon;
grant execute on function public.set_attendance_outcome(uuid, uuid, text, text) to authenticated;
grant execute on function public.attendance_stats(uuid, text[], timestamptz, timestamptz) to authenticated;
