-- =====================================================================
-- Migrazione 033 - Presenze passate (inizio stagione, import da Excel)
--   * record_past_attendance: admin o mister registrano le presenze di
--     un allenamento / partita / amichevole gia' passato.
--     Se quel giorno c'e' gia' un evento di quel tipo si usa quello,
--     altrimenti viene creato (visibile nel calendario tra i passati).
--   * stati: present (presente), declined (assente giustificato),
--            absent (assente non giustificato), withdrew (ritiro all'ultimo),
--            remove (toglie la persona dall'evento)
--   * niente notifiche di convocazione per gli eventi gia' passati
--   * solo per le squadre con le statistiche (Base, Pro, Fondatori)
-- Esegui una volta nel SQL Editor (dopo la 032). Non cancella dati.
-- =====================================================================

-- convocazione a un evento gia' iniziato: nessuna notifica
create or replace function public.notify_convocation()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  select * into e from events where id = new.event_id;
  if e.starts_at < now() then return new; end if;
  insert into notifications (user_id, team_id, type, title, body, data)
  values (new.user_id, e.team_id, 'event', 'Nuova convocazione',
          e.title || ' - ' || to_char(e.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI'),
          jsonb_build_object('event_id', e.id));
  return new;
end;
$$;

create or replace function public.record_past_attendance(p_team uuid, p_type text, p_date date, p_entries jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_today date := (now() at time zone 'Europe/Rome')::date;
  v_item jsonb;
  v_user uuid;
  v_status text;
  v_note text;
begin
  if not public.can_manage_team(p_team) then raise exception 'Solo admin e mister registrano le presenze'; end if;
  if not public.team_has_feature(p_team, 'stats') then
    raise exception 'Le statistiche sono incluse nei piani Base, Pro e Fondatori';
  end if;
  if p_type not in ('training', 'match', 'friendly') then raise exception 'Tipo di evento non valido'; end if;
  if p_date is null or p_date >= v_today then raise exception 'La data deve essere passata (da ieri indietro)'; end if;
  if p_date < v_today - 730 then raise exception 'Data troppo vecchia (massimo 2 anni fa)'; end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then raise exception 'Nessuna presenza da salvare'; end if;
  if jsonb_array_length(p_entries) > 80 then raise exception 'Troppe persone in un solo evento (massimo 80)'; end if;

  -- evento gia' esistente quel giorno, oppure nuovo
  select e.id into v_event
    from events e
   where e.team_id = p_team and p_type = any (e.types)
     and (e.starts_at at time zone 'Europe/Rome')::date = p_date
   order by e.starts_at
   limit 1;
  if v_event is null then
    insert into events (team_id, type, types, title, starts_at, is_public, notes, created_by)
    values (p_team, p_type, array[p_type],
            case p_type when 'training' then 'Allenamento' when 'match' then 'Partita' else 'Amichevole' end,
            (p_date + time '20:00') at time zone 'Europe/Rome', false,
            'Inserito a posteriori per le statistiche', auth.uid())
    returning id into v_event;
  end if;

  for v_item in select * from jsonb_array_elements(p_entries) loop
    v_user := (v_item ->> 'user_id')::uuid;
    v_status := v_item ->> 'status';
    v_note := nullif(btrim(coalesce(v_item ->> 'note', '')), '');
    if char_length(v_note) > 200 then raise exception 'Nota troppo lunga (max 200 caratteri)'; end if;
    if v_status not in ('present', 'declined', 'absent', 'withdrew', 'remove') then raise exception 'Presenza non valida: %', v_status; end if;

    if v_status = 'remove' then
      delete from event_attendance where event_id = v_event and user_id = v_user;
      continue;
    end if;
    if not exists (select 1 from team_members where team_id = p_team and user_id = v_user) then
      raise exception 'Persona non trovata nella squadra';
    end if;

    insert into event_attendance (event_id, user_id, response, note, responded_at, outcome, outcome_note, outcome_by, outcome_at)
    values (v_event, v_user,
            case v_status when 'present' then 'yes' when 'declined' then 'no' when 'withdrew' then 'yes' else 'pending' end,
            case when v_status in ('present', 'declined') then v_note end,
            now(),
            case when v_status in ('absent', 'withdrew') then v_status end,
            case when v_status in ('absent', 'withdrew') then v_note end,
            case when v_status in ('absent', 'withdrew') then auth.uid() end,
            case when v_status in ('absent', 'withdrew') then now() end)
    on conflict (event_id, user_id) do update
      set response = excluded.response, note = excluded.note, responded_at = excluded.responded_at,
          outcome = excluded.outcome, outcome_note = excluded.outcome_note,
          outcome_by = excluded.outcome_by, outcome_at = excluded.outcome_at;
  end loop;
  return v_event;
end;
$$;

revoke execute on function public.record_past_attendance(uuid, text, date, jsonb) from public, anon;
grant execute on function public.record_past_attendance(uuid, text, date, jsonb) to authenticated;
