-- =====================================================================
-- Migrazione 035 - Lavandaia della squadra
--   Admin e mister attivano la lavandaia e scelgono tre giorni della
--   settimana: estrazione (predefinito giovedi'), ritiro delle divise
--   (venerdi') e riconsegna (martedi'). Nel giorno dell'estrazione l'app
--   sceglie a caso un giocatore e gli manda una notifica.
--   Rotazione: si estrae tra chi non e' ancora stato estratto nel giro
--   attuale; quando sono stati estratti tutti, ricomincia un nuovo giro.
--   Chi e' escluso (anche solo fino a una data) viene saltato ma non perde
--   il turno: se salta un giro intero, nel giro dopo ha la precedenza.
-- Esegui una volta nel SQL Editor (dopo la 034). Non cancella dati.
-- =====================================================================

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('fine', 'announcement', 'event', 'membership', 'support', 'santa', 'laundry'));

-- ---------------------------------------------------------------------
-- Tabelle (giorni: 0 = domenica ... 6 = sabato, come extract(dow))
-- ---------------------------------------------------------------------
create table if not exists public.laundry_settings (
  team_id uuid primary key references public.teams (id) on delete cascade,
  enabled boolean not null default false,
  draw_dow int not null default 4 check (draw_dow between 0 and 6),
  pickup_dow int not null default 5 check (pickup_dow between 0 and 6),
  return_dow int not null default 2 check (return_dow between 0 and 6),
  note text check (note is null or length(note) <= 200),
  -- giro attuale della rotazione
  round int not null default 1,
  updated_at timestamptz not null default now()
);

-- chi non va estratto: fino a una data (compresa) o finche' non viene tolto (until = null)
create table if not exists public.laundry_exclusions (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  until date,
  primary key (team_id, user_id)
);

create table if not exists public.laundry_draws (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  round int not null,
  draw_date date not null,
  pickup_date date not null,
  return_date date not null,
  -- true = estrazione automatica del giorno stabilito, false = fatta a mano da admin/mister
  auto boolean not null default true,
  -- estrazione annullata (rifatta): non conta nel giro
  canceled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists laundry_draws_team on public.laundry_draws (team_id, created_at desc);

alter table public.laundry_settings enable row level security;
alter table public.laundry_exclusions enable row level security;
alter table public.laundry_draws enable row level security;

revoke all on public.laundry_settings, public.laundry_exclusions, public.laundry_draws from anon, authenticated;
grant select on public.laundry_settings, public.laundry_exclusions, public.laundry_draws to authenticated;

drop policy if exists "laundry_settings_select" on public.laundry_settings;
create policy "laundry_settings_select" on public.laundry_settings for select to authenticated
  using (public.is_active_member_of(team_id, auth.uid()));
drop policy if exists "laundry_exclusions_select" on public.laundry_exclusions;
create policy "laundry_exclusions_select" on public.laundry_exclusions for select to authenticated
  using (public.is_active_member_of(team_id, auth.uid()));
drop policy if exists "laundry_draws_select" on public.laundry_draws;
create policy "laundry_draws_select" on public.laundry_draws for select to authenticated
  using (public.is_active_member_of(team_id, auth.uid()));

-- ---------------------------------------------------------------------
-- Funzioni interne
-- ---------------------------------------------------------------------

-- primo giorno >= p_from (o > p_from se p_strict) che cade nel giorno della settimana p_dow
create or replace function public.laundry_next_day(p_from date, p_dow int, p_strict boolean)
returns date language sql immutable as $$
  select p_from + (case when d = 0 and p_strict then 7 else d end)
  from (select ((p_dow - extract(dow from p_from)::int + 7) % 7) as d) x;
$$;

-- "venerdì 18/12"
create or replace function public.laundry_day_label(p_day date)
returns text language sql immutable as $$
  select (array['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'])[extract(dow from p_day)::int + 1]
         || ' ' || to_char(p_day, 'DD/MM');
$$;

-- estrazione: sceglie a caso tra chi e' disponibile e non e' ancora stato estratto nel giro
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
  v_note := coalesce(nullif(btrim(s.note), ''), 'Ricordati di usare l''ammorbidente prezioso all''ibisco!');
  insert into notifications (user_id, team_id, type, title, body, data)
  values (v_user, p_team, 'laundry', 'Lavandaia · ' || coalesce(v_team_name, 'squadra'),
          'Tocca a te il bucato della squadra! Ritira le divise ' || public.laundry_day_label(v_pickup)
            || ' e riconsegnale ' || public.laundry_day_label(v_return) || '. ' || v_note,
          jsonb_build_object('laundry_id', v_id, 'team_id', p_team));
  return v_id;
end;
$$;

-- lavandaia in carica: l'ultima estrazione valida non ancora riconsegnata
create or replace function public.laundry_current(p_team uuid, p_today date)
returns uuid language sql stable security definer set search_path = public as $$
  select id from laundry_draws
  where team_id = p_team and canceled_at is null and return_date >= p_today
  order by created_at desc limit 1;
$$;

-- giorno di oggi in Italia (in prova si puo' spostare con mambapp.now, come per il Secret Santa)
create or replace function public.laundry_today()
returns date language sql stable as $$
  select (public.santa_now() at time zone 'Europe/Rome')::date;
$$;

-- ---------------------------------------------------------------------
-- Funzioni per l'app (solo admin e mister)
-- ---------------------------------------------------------------------
create or replace function public.laundry_save_settings(p_team uuid, p_enabled boolean, p_draw_dow int, p_pickup_dow int,
                                                        p_return_dow int, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_team(p_team) then
    raise exception 'Solo admin e mister possono gestire la lavandaia';
  end if;
  insert into laundry_settings (team_id, enabled, draw_dow, pickup_dow, return_dow, note, updated_at)
  values (p_team, p_enabled, p_draw_dow, p_pickup_dow, p_return_dow, nullif(btrim(p_note), ''), now())
  on conflict (team_id) do update
    set enabled = excluded.enabled, draw_dow = excluded.draw_dow, pickup_dow = excluded.pickup_dow,
        return_dow = excluded.return_dow, note = excluded.note, updated_at = now();
end;
$$;

create or replace function public.laundry_set_exclusion(p_team uuid, p_user uuid, p_excluded boolean, p_until date default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_team(p_team) then
    raise exception 'Solo admin e mister possono gestire la lavandaia';
  end if;
  if not p_excluded then
    delete from laundry_exclusions where team_id = p_team and user_id = p_user;
    return;
  end if;
  if not public.is_active_member_of(p_team, p_user) then raise exception 'La persona non è nella squadra'; end if;
  if p_until is not null and p_until < public.laundry_today() then raise exception 'Scegli una data da oggi in poi'; end if;
  insert into laundry_exclusions (team_id, user_id, until) values (p_team, p_user, p_until)
  on conflict (team_id, user_id) do update set until = excluded.until;
end;
$$;

-- estrazione a mano: se c'e' gia' una lavandaia in carica l'estrazione viene rifatta
-- (chi era stato estratto non perde il turno: rientra tra chi deve ancora farlo)
create or replace function public.laundry_draw_now(p_team uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.laundry_today();
  v_old uuid;
  v_old_user uuid;
begin
  if not public.can_manage_team(p_team) then
    raise exception 'Solo admin e mister possono gestire la lavandaia';
  end if;
  if not exists (select 1 from laundry_settings where team_id = p_team and enabled) then
    raise exception 'Prima attiva la lavandaia';
  end if;
  v_old := public.laundry_current(p_team, v_today);
  if v_old is not null then
    update laundry_draws set canceled_at = now() where id = v_old returning user_id into v_old_user;
    insert into notifications (user_id, team_id, type, title, body, data)
    select v_old_user, p_team, 'laundry', 'Lavandaia · ' || t.name,
           'Cambio di programma: questa volta il bucato lo fa qualcun altro. Il tuo turno arriverà più avanti.',
           jsonb_build_object('team_id', p_team)
    from teams t where t.id = p_team and v_old_user is not null;
  end if;
  return public.laundry_pick(p_team, v_today, false, v_old_user);
end;
$$;

-- ---------------------------------------------------------------------
-- Estrazione automatica: ogni ora; nel giorno stabilito, dalle 9 (ora italiana)
-- ---------------------------------------------------------------------
create or replace function public.laundry_run_due()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := public.santa_now() at time zone 'Europe/Rome';
  v_today date := v_local::date;
  r record;
  n int := 0;
begin
  if extract(hour from v_local) < 9 then return 0; end if;
  for r in
    select s.team_id from laundry_settings s
    where s.enabled and s.draw_dow = extract(dow from v_today)::int
      and not exists (select 1 from laundry_draws d where d.team_id = s.team_id and d.draw_date = v_today)
  loop
    begin
      perform public.laundry_pick(r.team_id, v_today, true);
      n := n + 1;
    exception when others then
      -- una squadra senza giocatori disponibili non blocca le altre
      null;
    end;
  end loop;
  return n;
end;
$$;

revoke execute on function public.laundry_pick(uuid, date, boolean, uuid), public.laundry_current(uuid, date),
  public.laundry_run_due() from public, anon, authenticated;
revoke execute on function public.laundry_save_settings(uuid, boolean, int, int, int, text),
  public.laundry_set_exclusion(uuid, uuid, boolean, date), public.laundry_draw_now(uuid) from public, anon;
grant execute on function public.laundry_save_settings(uuid, boolean, int, int, int, text),
  public.laundry_set_exclusion(uuid, uuid, boolean, date), public.laundry_draw_now(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mambapp-lavandaia';
    perform cron.schedule('mambapp-lavandaia', '10 * * * *', 'select public.laundry_run_due()');
  end if;
end $$;
