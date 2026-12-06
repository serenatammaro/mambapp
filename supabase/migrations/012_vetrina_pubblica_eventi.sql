-- =====================================================================
-- Migrazione 012 - Vetrina pubblica delle squadre + nuovi tipi di evento
--   * teams.is_public: l'admin decide se la squadra compare nella vetrina
--   * team_members.hide_public: ogni persona puo' non comparire in pubblico
--   * events.types: tipi multipli (partita, allenamento, amichevole, ritiro, sociale)
--   * events.ends_at: data di fine (es. ritiro di piu' giorni)
--   * events.is_public: privato di default; le partite sono sempre pubbliche
--   * funzioni public_*: le uniche che espongono dati a chi non e' registrato,
--     e solo campi sicuri (mai codice invito, email, multe, bacheca, foto)
-- Esegui una volta nel SQL Editor (dopo la 011). Non cancella dati.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Colonne
-- ---------------------------------------------------------------------
alter table public.teams add column if not exists is_public boolean not null default false;
alter table public.team_members add column if not exists hide_public boolean not null default false;

alter table public.events add column if not exists types text[];
alter table public.events add column if not exists ends_at timestamptz;
alter table public.events add column if not exists is_public boolean not null default false;

-- tipi esistenti -> nuovo elenco ("altro" diventa "sociale")
update public.events
   set types = array[case type when 'other' then 'social' else type end]
 where types is null;

alter table public.events alter column types set default '{}';
alter table public.events alter column types set not null;

alter table public.events drop constraint if exists events_type_check;
alter table public.events add constraint events_type_check
  check (type in ('match', 'training', 'friendly', 'retreat', 'social', 'other'));
alter table public.events drop constraint if exists events_types_check;
alter table public.events add constraint events_types_check
  check (cardinality(types) between 1 and 5
         and types <@ array['match', 'training', 'friendly', 'retreat', 'social']::text[]);
alter table public.events drop constraint if exists events_ends_after_start;
alter table public.events add constraint events_ends_after_start
  check (ends_at is null or ends_at >= starts_at);

-- le partite sono sempre pubbliche; "type" resta come tipo principale (compatibilita')
create or replace function public.normalize_event()
returns trigger language plpgsql as $$
begin
  -- versioni precedenti dell'app inviano solo "type": lo convertiamo
  if new.types is null or cardinality(new.types) = 0 then
    new.types := array[case coalesce(new.type, 'other') when 'other' then 'social' else new.type end];
  end if;
  new.type := new.types[1];
  if 'match' = any (new.types) then new.is_public := true; end if;
  return new;
end;
$$;

drop trigger if exists events_normalize on public.events;
create trigger events_normalize before insert or update on public.events
  for each row execute function public.normalize_event();

update public.events set types = types;  -- applica la regola agli eventi esistenti

-- ---------------------------------------------------------------------
-- Permessi di colonna
-- ---------------------------------------------------------------------
grant update (name, sport, colors, logo_url, is_public) on public.teams to authenticated;

-- ognuno decide solo per se' se comparire nella vetrina
create or replace function public.set_my_public_visibility(p_team uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update team_members set hide_public = p_hidden
   where team_id = p_team and user_id = auth.uid();
  if not found then raise exception 'Non fai parte di questa squadra'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Vetrina pubblica (accessibile anche senza account)
-- ---------------------------------------------------------------------
create or replace function public.public_list_teams(p_search text default '')
returns table (id uuid, name text, sport text, logo_url text, colors text[], players int, misters text[])
language sql stable security definer set search_path = public as $$
  select t.id, t.name, t.sport, t.logo_url, t.colors,
         (select count(*)::int from team_members m
           where m.team_id = t.id and m.status = 'active' and m.is_player and not m.hide_public),
         coalesce((select array_agg(p.username order by p.username) from team_members m join profiles p on p.id = m.user_id
           where m.team_id = t.id and m.status = 'active' and m.is_mister and not m.hide_public), '{}')
  from teams t
  where t.is_public
    and (coalesce(trim(p_search), '') = '' or t.name ilike '%' || trim(p_search) || '%')
  order by lower(t.name)
  limit 200;
$$;

create or replace function public.public_team_roster(p_team uuid)
returns table (username text, jersey_number int, "position" text, is_player boolean, is_mister boolean)
language sql stable security definer set search_path = public as $$
  select p.username, m.jersey_number, m.position, m.is_player, m.is_mister
  from team_members m
  join profiles p on p.id = m.user_id
  join teams t on t.id = m.team_id
  where m.team_id = p_team and t.is_public and m.status = 'active'
    and not m.hide_public and (m.is_player or m.is_mister)
  order by m.jersey_number nulls last, lower(p.username);
$$;

create or replace function public.public_team_events(p_team uuid)
returns table (id uuid, title text, types text[], starts_at timestamptz, ends_at timestamptz, location text, opponent text)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.types, e.starts_at, e.ends_at, e.location, e.opponent
  from events e
  join teams t on t.id = e.team_id
  where e.team_id = p_team and t.is_public and e.is_public
    and coalesce(e.ends_at, e.starts_at) >= now() - interval '1 day'
  order by e.starts_at
  limit 30;
$$;

revoke execute on function public.set_my_public_visibility(uuid, boolean) from public, anon;
grant execute on function public.set_my_public_visibility(uuid, boolean) to authenticated;
grant execute on function public.public_list_teams(text), public.public_team_roster(uuid), public.public_team_events(uuid)
  to anon, authenticated;
