-- =====================================================================
-- Migrazione 037 - Lavandaia: promemoria fisso + note facoltative
--   La notifica dice sempre "Ricordati l'ammorbidente al prezioso ibisco."
--   e poi, se admin/mister le hanno scritte, le note aggiuntive.
--   Le note uguali al vecchio promemoria predefinito vengono svuotate
--   (altrimenti comparirebbe due volte).
-- Esegui una volta nel SQL Editor (dopo la 036). Non cancella altri dati.
-- =====================================================================

update public.laundry_settings set note = null
where note ilike 'Ricordati di usare l%ammorbidente%ibisco%' and length(note) < 80;

create or replace function public.laundry_pick(p_team uuid, p_today date, p_auto boolean, p_skip uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s laundry_settings;
  v_user uuid;
  v_pickup date;
  v_return date;
  v_id uuid;
  v_team_name text;
  v_note text;
begin
  select * into s from laundry_settings where team_id = p_team for update;
  if s.team_id is null then raise exception 'Lavandaia non attiva'; end if;

  for attempt in 1..2 loop
    select m.user_id into v_user
    from team_members m
    where m.team_id = p_team and m.status = 'active' and m.is_player
      and m.user_id is distinct from p_skip
      and not exists (select 1 from laundry_exclusions e
                      where e.team_id = p_team and e.user_id = m.user_id and (e.until is null or e.until >= p_today))
      and not exists (select 1 from laundry_draws d
                      where d.team_id = p_team and d.user_id = m.user_id and d.round = s.round and d.canceled_at is null)
    -- prima chi ha saltato il giro precedente (ad esempio perche' era escluso), poi a caso
    order by exists (select 1 from laundry_draws d
                     where d.team_id = p_team and d.user_id = m.user_id and d.round = s.round - 1 and d.canceled_at is null),
             random()
    limit 1;
    exit when v_user is not null or attempt = 2;
    -- tutti i disponibili sono gia' stati estratti: si ricomincia il giro
    update laundry_settings set round = round + 1 where team_id = p_team returning * into s;
  end loop;
  if v_user is null then
    raise exception 'Nessun giocatore disponibile per la lavandaia: controlla le esclusioni';
  end if;

  v_pickup := public.laundry_next_day(p_today, s.pickup_dow, false);
  v_return := public.laundry_next_day(v_pickup, s.return_dow, true);
  insert into laundry_draws (team_id, user_id, round, draw_date, pickup_date, return_date, auto)
  values (p_team, v_user, s.round, p_today, v_pickup, v_return, p_auto)
  returning id into v_id;

  select name into v_team_name from teams where id = p_team;
  v_note := nullif(btrim(s.note), '');
  insert into notifications (user_id, team_id, type, title, body, data)
  values (v_user, p_team, 'laundry', 'Lavandaia · ' || coalesce(v_team_name, 'squadra'),
          'Tocca a te, sei di turno per il bucato della squadra! Ricordati l''ammorbidente al prezioso ibisco. '
            || coalesce(v_note || ' ', '') || 'Ritira le divise '
            || public.laundry_day_label(v_pickup) || ' e riconsegnale ' || public.laundry_day_label(v_return) || '.',
          jsonb_build_object('laundry_id', v_id, 'team_id', p_team));
  return v_id;
end;
$$;

revoke execute on function public.laundry_pick(uuid, date, boolean, uuid) from public, anon, authenticated;
