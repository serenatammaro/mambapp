-- =====================================================================
-- Migrazione 032 - Statistiche: media della squadra
--   * attendance_team_summary: totali di tutta la squadra (senza nomi),
--     cosi' ogni giocatrice puo' confrontarsi con la media
--   * stessi filtri e stesse regole di attendance_stats
--   * solo per le squadre con la funzione 'stats' (Base, Pro, Fondatori)
-- Esegui una volta nel SQL Editor (dopo la 031). Non cancella dati.
-- =====================================================================

create or replace function public.attendance_team_summary(p_team uuid, p_types text[] default null,
                                                          p_from timestamptz default null, p_to timestamptz default null)
returns table (players int, convocations int, present int, declined int, absent int, withdrew int, no_answer int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_team_member(p_team) then raise exception 'Non fai parte della squadra'; end if;
  if not public.team_has_feature(p_team, 'stats') then
    raise exception 'Le statistiche sono incluse nei piani Base, Pro e Fondatori';
  end if;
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
  )
  select count(distinct r.user_id)::int,
         count(*)::int,
         count(*) filter (where r.status = 'present')::int,
         count(*) filter (where r.status = 'declined')::int,
         count(*) filter (where r.status = 'absent')::int,
         count(*) filter (where r.status = 'withdrew')::int,
         count(*) filter (where r.status = 'no_answer')::int
    from rows r;
end;
$$;

revoke execute on function public.attendance_team_summary(uuid, text[], timestamptz, timestamptz) from public, anon;
grant execute on function public.attendance_team_summary(uuid, text[], timestamptz, timestamptz) to authenticated;
