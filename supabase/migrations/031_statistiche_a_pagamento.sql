-- =====================================================================
-- Migrazione 031 - Piano Base e statistiche presenze a pagamento
--   * nuovo piano 'base' tra Gratuito e Pro:
--       free (Gratuito) < base (Base) < pro (Pro) < founder (Fondatori)
--   * una funzione a pagamento indica il piano minimo (base o pro):
--     la hanno quel piano e quelli sopra; i Fondatori hanno sempre tutto
--   * 'stats' (statistiche presenze e correzione delle presenze) da Base in su
--   * le correzioni gia' salvate restano nel database
-- Esegui una volta nel SQL Editor (dopo la 030). Non cancella dati.
-- =====================================================================

alter table public.teams drop constraint if exists teams_plan_check;
alter table public.teams add constraint teams_plan_check check (plan in ('free', 'base', 'pro', 'founder'));

alter table public.premium_features drop constraint if exists premium_features_min_plan_check;
alter table public.premium_features add constraint premium_features_min_plan_check check (min_plan in ('base', 'pro'));

-- livello di un piano, per i confronti
create or replace function public.plan_rank(p_plan text)
returns int language sql immutable set search_path = public as $$
  select case p_plan when 'free' then 0 when 'base' then 1 when 'pro' then 2 when 'founder' then 3 else 0 end;
$$;

-- Unico punto di controllo: la squadra puo' usare questa funzione?
--   Fondatori: sempre si'. Funzione non in elenco: gratuita per tutti.
--   Altrimenti serve almeno il piano indicato.
create or replace function public.team_has_feature(p_team uuid, p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when t.plan = 'founder' then true
    when f.feature is null then true
    else public.plan_rank(t.plan) >= public.plan_rank(f.min_plan)
  end
  from teams t
  left join premium_features f on f.feature = p_feature
  where t.id = p_team;
$$;

-- Il super admin cambia il piano di una squadra
create or replace function public.admin_set_team_plan(p_team uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  if p_plan not in ('free', 'base', 'pro', 'founder') then raise exception 'Piano non valido'; end if;
  update teams set plan = p_plan, plan_changed_at = now() where id = p_team;
  if not found then raise exception 'Squadra non trovata'; end if;
end;
$$;

insert into public.premium_features (feature, min_plan, description)
values ('stats', 'base', 'Statistiche presenze')
on conflict (feature) do update set min_plan = excluded.min_plan, description = excluded.description;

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
  if not public.team_has_feature(e.team_id, 'stats') then raise exception 'Le statistiche sono incluse nei piani Base, Pro e Fondatori'; end if;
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

create or replace function public.attendance_stats(p_team uuid, p_types text[] default null,
                                                   p_from timestamptz default null, p_to timestamptz default null)
returns table (user_id uuid, username text, convocations int, present int, declined int,
               absent int, withdrew int, no_answer int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_all boolean;
begin
  if not public.is_team_member(p_team) then raise exception 'Non fai parte della squadra'; end if;
  if not public.team_has_feature(p_team, 'stats') then raise exception 'Le statistiche sono incluse nei piani Base, Pro e Fondatori'; end if;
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
