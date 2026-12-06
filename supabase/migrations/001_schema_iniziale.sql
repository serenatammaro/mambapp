-- =====================================================================
-- MambApp - schema database Supabase (MVP)
-- Migrazione 001 (gia' applicata). Esegui le migrazioni in ordine nel SQL Editor.
-- Lo script e' idempotente sulle funzioni/policy, ma le tabelle vanno
-- create una sola volta (su un progetto vuoto).
-- =====================================================================

create extension if not exists pg_net;      -- chiamate HTTP (notifiche push)
create extension if not exists pgcrypto;    -- gen_random_bytes per i codici invito

-- ---------------------------------------------------------------------
-- TABELLE
-- ---------------------------------------------------------------------

-- Profilo pubblico: solo username (nessun dato personale)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-zA-Z0-9_.]{3,20}$'),
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 50),
  sport text not null default 'calcio5'
    check (sport in ('calcio5', 'calcio7', 'calcio8', 'calcio11')),
  invite_code text not null unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'player' check (role in ('admin', 'player')),
  status text not null default 'pending' check (status in ('pending', 'active')),
  jersey_number int check (jersey_number between 0 and 99),
  position text check (position in ('portiere', 'difensore', 'centrocampista', 'attaccante', 'universale')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

-- Tariffario multe della squadra (motivi predefiniti)
create table public.fine_rules (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  reason text not null check (char_length(reason) between 2 and 100),
  amount numeric(8, 2) not null check (amount >= 0),
  created_at timestamptz not null default now()
);

create table public.fines (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 2 and 200),
  amount numeric(8, 2) not null check (amount >= 0),
  fine_date date not null default current_date,
  paid boolean not null default false,
  paid_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  type text not null check (type in ('training', 'match', 'other')),
  title text not null check (char_length(title) between 2 and 100),
  starts_at timestamptz not null,
  location text,
  opponent text,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Convocazioni + risposta del giocatore
create table public.event_attendance (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  response text not null default 'pending' check (response in ('pending', 'yes', 'no')),
  note text check (char_length(note) <= 200),
  responded_at timestamptz,
  primary key (event_id, user_id)
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 100),
  body text not null check (char_length(body) between 1 and 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Notifiche in-app (alimentate solo da trigger)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid references public.teams (id) on delete cascade,
  type text not null check (type in ('fine', 'announcement', 'event', 'membership')),
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text,
  updated_at timestamptz not null default now()
);

create index on public.team_members (user_id);
create index on public.fines (team_id, user_id);
create index on public.events (team_id, starts_at);
create index on public.event_attendance (user_id);
create index on public.announcements (team_id, created_at desc);
create index on public.notifications (user_id, created_at desc);
create index on public.push_tokens (user_id);

-- ---------------------------------------------------------------------
-- FUNZIONI DI SUPPORTO PER I PERMESSI (security definer = niente ricorsione RLS)
-- ---------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_super_admin from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_team_member(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = p_team and user_id = auth.uid() and status = 'active'
  ) or public.is_super_admin();
$$;

create or replace function public.is_team_admin(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = p_team and user_id = auth.uid() and status = 'active' and role = 'admin'
  ) or public.is_super_admin();
$$;

create or replace function public.shares_team_with(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members a
    join team_members b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

create or replace function public.is_active_member_of(p_team uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = p_team and user_id = p_user and status = 'active'
  );
$$;

-- ---------------------------------------------------------------------
-- PROFILO AUTOMATICO ALLA REGISTRAZIONE
-- ---------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Verifica disponibilita' username (chiamabile anche da utenti non loggati)
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from profiles where lower(username) = lower(p_username));
$$;

-- ---------------------------------------------------------------------
-- RPC: SQUADRE
-- ---------------------------------------------------------------------

create or replace function public.create_team(p_name text, p_sport text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  insert into teams (name, sport, invite_code, created_by)
  values (p_name, p_sport, upper(encode(extensions.gen_random_bytes(4), 'hex')), auth.uid())
  returning id into v_team;
  insert into team_members (team_id, user_id, role, status)
  values (v_team, auth.uid(), 'admin', 'active');
  return v_team;
end;
$$;

create or replace function public.join_team(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_name text;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  select id, name into v_team, v_name from teams where invite_code = upper(trim(p_code));
  if v_team is null then raise exception 'Codice squadra non valido'; end if;
  insert into team_members (team_id, user_id, role, status)
  values (v_team, auth.uid(), 'player', 'pending')
  on conflict (team_id, user_id) do nothing;
  -- avvisa gli admin della richiesta
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, v_team, 'membership', 'Nuova richiesta di ingresso',
         (select username from profiles where id = auth.uid()) || ' vuole entrare in ' || v_name,
         jsonb_build_object('team_id', v_team)
  from team_members tm
  where tm.team_id = v_team and tm.role = 'admin' and tm.status = 'active';
  return v_team;
end;
$$;

create or replace function public.regenerate_invite_code(p_team uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(encode(extensions.gen_random_bytes(4), 'hex'));
begin
  if not is_team_admin(p_team) then raise exception 'Permesso negato'; end if;
  update teams set invite_code = v_code where id = p_team;
  return v_code;
end;
$$;

-- Impedisce di lasciare una squadra senza amministratori
create or replace function public.protect_last_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.status <> 'active')
     and (select count(*) from team_members
          where team_id = old.team_id and role = 'admin' and status = 'active') <= 1
     and exists (select 1 from teams where id = old.team_id) then
    raise exception 'La squadra deve avere almeno un amministratore';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists team_members_last_admin on public.team_members;
create trigger team_members_last_admin
  before update or delete on public.team_members
  for each row execute function public.protect_last_admin();

-- ---------------------------------------------------------------------
-- NOTIFICHE AUTOMATICHE (trigger)
-- ---------------------------------------------------------------------

create or replace function public.notify_fine()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, team_id, type, title, body, data)
  values (new.user_id, new.team_id, 'fine', 'Hai ricevuto una multa',
          new.reason || ' - ' || to_char(new.amount, 'FM999990.00') || ' €',
          jsonb_build_object('fine_id', new.id));
  return new;
end;
$$;

drop trigger if exists fines_notify on public.fines;
create trigger fines_notify after insert on public.fines
  for each row execute function public.notify_fine();

create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, new.team_id, 'announcement', new.title, left(new.body, 140),
         jsonb_build_object('announcement_id', new.id)
  from team_members tm
  where tm.team_id = new.team_id and tm.status = 'active' and tm.user_id <> new.created_by;
  return new;
end;
$$;

drop trigger if exists announcements_notify on public.announcements;
create trigger announcements_notify after insert on public.announcements
  for each row execute function public.notify_announcement();

create or replace function public.notify_convocation()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  select * into e from events where id = new.event_id;
  insert into notifications (user_id, team_id, type, title, body, data)
  values (new.user_id, e.team_id, 'event', 'Sei stato convocato',
          e.title || ' - ' || to_char(e.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI'),
          jsonb_build_object('event_id', e.id));
  return new;
end;
$$;

drop trigger if exists attendance_notify on public.event_attendance;
create trigger attendance_notify after insert on public.event_attendance
  for each row execute function public.notify_convocation();

create or replace function public.notify_membership_approved()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'pending' and new.status = 'active' then
    insert into notifications (user_id, team_id, type, title, body, data)
    values (new.user_id, new.team_id, 'membership', 'Richiesta approvata',
            'Ora fai parte di ' || (select name from teams where id = new.team_id),
            jsonb_build_object('team_id', new.team_id));
  end if;
  return new;
end;
$$;

drop trigger if exists team_members_approved on public.team_members;
create trigger team_members_approved after update on public.team_members
  for each row execute function public.notify_membership_approved();

-- Invio push tramite Expo Push Service (gratuito) per ogni notifica creata
create or replace function public.send_push()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_messages jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', token, 'title', new.title, 'body', new.body,
           'sound', 'default', 'channelId', 'default',
           'data', new.data || jsonb_build_object('type', new.type)))
    into v_messages
  from push_tokens where user_id = new.user_id;

  if v_messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_messages,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
    );
  end if;
  return new;
exception when others then
  -- un errore di invio push non deve mai bloccare l'operazione principale
  return new;
end;
$$;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row execute function public.send_push();

-- ---------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- ---------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.fine_rules enable row level security;
alter table public.fines enable row level security;
alter table public.events enable row level security;
alter table public.event_attendance enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;

-- Permessi di base espliciti (funziona anche se "Grant API access to new tables
-- automatically" e' disattivato nel progetto). Le policy RLS sotto decidono COSA
-- ogni utente vede o modifica.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Permessi a livello di colonna: limitano COSA si puo' modificare
revoke insert, update on public.profiles from anon, authenticated;
grant update (username) on public.profiles to authenticated;

revoke insert, update on public.teams from anon, authenticated;
grant update (name, sport) on public.teams to authenticated;

revoke insert, update on public.team_members from anon, authenticated;
grant update (role, status, jersey_number, position) on public.team_members to authenticated;

revoke update on public.event_attendance from anon, authenticated;
grant update (response, note, responded_at) on public.event_attendance to authenticated;

revoke insert, update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on public.fines, public.fine_rules, public.events, public.announcements,
              public.event_attendance, public.push_tokens from anon;

-- profiles
create policy "profiles_select" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_team_with(id) or public.is_super_admin());
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- teams
create policy "teams_select" on public.teams for select to authenticated
  using (public.is_team_member(id)
         or exists (select 1 from public.team_members where team_members.team_id = teams.id and team_members.user_id = auth.uid()));
create policy "teams_update_admin" on public.teams for update to authenticated
  using (public.is_team_admin(id)) with check (public.is_team_admin(id));
create policy "teams_delete_admin" on public.teams for delete to authenticated
  using (public.is_team_admin(id));

-- team_members
create policy "members_select" on public.team_members for select to authenticated
  using (user_id = auth.uid() or public.is_team_member(team_id));
create policy "members_update_admin" on public.team_members for update to authenticated
  using (public.is_team_admin(team_id)) with check (public.is_team_admin(team_id));
create policy "members_delete" on public.team_members for delete to authenticated
  using (user_id = auth.uid() or public.is_team_admin(team_id));

-- fine_rules
create policy "fine_rules_select" on public.fine_rules for select to authenticated
  using (public.is_team_member(team_id));
create policy "fine_rules_admin" on public.fine_rules for all to authenticated
  using (public.is_team_admin(team_id)) with check (public.is_team_admin(team_id));

-- fines: tutti i membri vedono la cassa multe; solo gli admin la gestiscono
create policy "fines_select" on public.fines for select to authenticated
  using (public.is_team_member(team_id));
create policy "fines_insert_admin" on public.fines for insert to authenticated
  with check (public.is_team_admin(team_id) and created_by = auth.uid()
              and public.is_active_member_of(team_id, user_id));
create policy "fines_update_admin" on public.fines for update to authenticated
  using (public.is_team_admin(team_id)) with check (public.is_team_admin(team_id));
create policy "fines_delete_admin" on public.fines for delete to authenticated
  using (public.is_team_admin(team_id));

-- events
create policy "events_select" on public.events for select to authenticated
  using (public.is_team_member(team_id));
create policy "events_insert_admin" on public.events for insert to authenticated
  with check (public.is_team_admin(team_id) and created_by = auth.uid());
create policy "events_update_admin" on public.events for update to authenticated
  using (public.is_team_admin(team_id)) with check (public.is_team_admin(team_id));
create policy "events_delete_admin" on public.events for delete to authenticated
  using (public.is_team_admin(team_id));

-- event_attendance
create policy "attendance_select" on public.event_attendance for select to authenticated
  using (public.is_team_member((select team_id from public.events where id = event_id)));
create policy "attendance_insert_admin" on public.event_attendance for insert to authenticated
  with check (public.is_team_admin((select team_id from public.events where id = event_id))
              and public.is_active_member_of((select team_id from public.events where id = event_id), user_id));
create policy "attendance_update" on public.event_attendance for update to authenticated
  using (user_id = auth.uid() or public.is_team_admin((select team_id from public.events where id = event_id)))
  with check (user_id = auth.uid() or public.is_team_admin((select team_id from public.events where id = event_id)));
create policy "attendance_delete_admin" on public.event_attendance for delete to authenticated
  using (public.is_team_admin((select team_id from public.events where id = event_id)));

-- announcements
create policy "announcements_select" on public.announcements for select to authenticated
  using (public.is_team_member(team_id));
create policy "announcements_insert_admin" on public.announcements for insert to authenticated
  with check (public.is_team_admin(team_id) and created_by = auth.uid());
create policy "announcements_delete_admin" on public.announcements for delete to authenticated
  using (public.is_team_admin(team_id));

-- notifications: solo le proprie
create policy "notifications_select_own" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_delete_own" on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- push_tokens: solo i propri
create policy "push_tokens_own" on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RPC eseguibili solo da utenti autenticati (username_available anche da anon)
revoke execute on function public.create_team(text, text), public.join_team(text),
  public.regenerate_invite_code(uuid) from public, anon;
grant execute on function public.create_team(text, text), public.join_team(text),
  public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- SUPER ADMIN: dopo esserti registrato nell'app, esegui (con il tuo username):
--   update public.profiles set is_super_admin = true where username = 'TUO_USERNAME';
-- ---------------------------------------------------------------------
