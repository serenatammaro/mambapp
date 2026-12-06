-- =====================================================================
-- Migrazione 002 - Ruoli combinabili: Admin, Mister, Esattore
--   Admin    : squadra (nome, codice invito), assegna i ruoli, rosa, calendario
--   Mister   : rosa, calendario, UNICO che fa le convocazioni
--   Esattore : UNICO che gestisce le multe e il tariffario
--   Tutti    : pubblicano in bacheca, rispondono alle convocazioni
-- Esegui una volta nel SQL Editor (dopo la 001). Non cancella dati.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Ruoli come flag combinabili (sostituiscono la colonna "role")
-- ---------------------------------------------------------------------
alter table public.team_members
  add column if not exists is_admin boolean not null default false,
  add column if not exists is_mister boolean not null default false,
  add column if not exists is_esattore boolean not null default false;

-- Chi era admin mantiene tutti i poteri che aveva prima (admin + mister + esattore)
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'team_members' and column_name = 'role') then
    update public.team_members
      set is_admin = true, is_mister = true, is_esattore = true
      where role = 'admin';
  end if;
end $$;

drop trigger if exists team_members_last_admin on public.team_members;
alter table public.team_members drop column if exists role;

-- ---------------------------------------------------------------------
-- 2. Funzioni di permesso
-- ---------------------------------------------------------------------
create or replace function public.has_team_role(p_team uuid, p_role text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from team_members
    where team_id = p_team and user_id = auth.uid() and status = 'active'
      and case p_role
            when 'admin' then is_admin
            when 'mister' then is_mister
            when 'esattore' then is_esattore
            else false
          end
  ) or public.is_super_admin();
$$;

create or replace function public.is_team_admin(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_team_role(p_team, 'admin');
$$;

-- rosa e calendario: admin o mister
create or replace function public.can_manage_team(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_team_role(p_team, 'admin') or public.has_team_role(p_team, 'mister');
$$;

create or replace function public.event_team(p_event uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select team_id from events where id = p_event;
$$;

-- ---------------------------------------------------------------------
-- 3. RPC e trigger aggiornati
-- ---------------------------------------------------------------------

-- Chi crea la squadra parte con tutti i ruoli (potra' poi cederli)
create or replace function public.create_team(p_name text, p_sport text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  insert into teams (name, sport, invite_code, created_by)
  values (p_name, p_sport, upper(encode(extensions.gen_random_bytes(4), 'hex')), auth.uid())
  returning id into v_team;
  insert into team_members (team_id, user_id, status, is_admin, is_mister, is_esattore)
  values (v_team, auth.uid(), 'active', true, true, true);
  return v_team;
end;
$$;

-- Le richieste di ingresso vengono notificate ad admin e mister
create or replace function public.join_team(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_name text;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  select id, name into v_team, v_name from teams where invite_code = upper(trim(p_code));
  if v_team is null then raise exception 'Codice squadra non valido'; end if;
  insert into team_members (team_id, user_id, status)
  values (v_team, auth.uid(), 'pending')
  on conflict (team_id, user_id) do nothing;
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, v_team, 'membership', 'Nuova richiesta di ingresso',
         (select username from profiles where id = auth.uid()) || ' vuole entrare in ' || v_name,
         jsonb_build_object('team_id', v_team)
  from team_members tm
  where tm.team_id = v_team and tm.status = 'active' and (tm.is_admin or tm.is_mister);
  return v_team;
end;
$$;

-- Controlli sulle modifiche ai membri:
--  * solo l'admin cambia i ruoli
--  * la squadra deve avere sempre almeno un admin
create or replace function public.check_member_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and (new.is_admin, new.is_mister, new.is_esattore) is distinct from (old.is_admin, old.is_mister, old.is_esattore)
     and not public.is_team_admin(new.team_id)
     and auth.uid() is not null then
    raise exception 'Solo un amministratore può assegnare i ruoli';
  end if;

  if tg_op = 'DELETE' and old.is_admin and old.user_id <> auth.uid()
     and not public.is_team_admin(old.team_id) and auth.uid() is not null
     and exists (select 1 from teams where id = old.team_id) then
    raise exception 'Solo un amministratore può rimuovere un altro amministratore';
  end if;

  if old.is_admin and old.status = 'active'
     and (tg_op = 'DELETE' or not new.is_admin or new.status <> 'active')
     and (select count(*) from team_members
          where team_id = old.team_id and is_admin and status = 'active') <= 1
     and exists (select 1 from teams where id = old.team_id) then
    raise exception 'La squadra deve avere almeno un amministratore';
  end if;
  return coalesce(new, old);
end;
$$;

drop function if exists public.protect_last_admin();

drop trigger if exists team_members_check on public.team_members;
create trigger team_members_check
  before update or delete on public.team_members
  for each row execute function public.check_member_change();

-- Testo neutro per la notifica di convocazione
create or replace function public.notify_convocation()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  select * into e from events where id = new.event_id;
  insert into notifications (user_id, team_id, type, title, body, data)
  values (new.user_id, e.team_id, 'event', 'Nuova convocazione',
          e.title || ' - ' || to_char(e.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI'),
          jsonb_build_object('event_id', e.id));
  return new;
end;
$$;

-- Comunicazioni: il titolo della notifica indica chi scrive
create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_author text := (select username from profiles where id = new.created_by);
begin
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, new.team_id, 'announcement', coalesce(v_author, 'Squadra') || ': ' || new.title,
         left(new.body, 140), jsonb_build_object('announcement_id', new.id)
  from team_members tm
  where tm.team_id = new.team_id and tm.status = 'active' and tm.user_id <> new.created_by;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Permessi di colonna e policy
-- ---------------------------------------------------------------------
revoke update on public.team_members from authenticated;
grant update (status, jersey_number, position, is_admin, is_mister, is_esattore)
  on public.team_members to authenticated;
grant execute on all functions in schema public to authenticated;

-- rosa: admin o mister (i ruoli li cambia solo l'admin, vedi trigger)
drop policy if exists "members_update_admin" on public.team_members;
drop policy if exists "members_update" on public.team_members;
create policy "members_update" on public.team_members for update to authenticated
  using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
drop policy if exists "members_delete" on public.team_members;
create policy "members_delete" on public.team_members for delete to authenticated
  using (user_id = auth.uid() or public.can_manage_team(team_id));

-- multe e tariffario: solo esattore
drop policy if exists "fine_rules_admin" on public.fine_rules;
drop policy if exists "fine_rules_esattore" on public.fine_rules;
create policy "fine_rules_esattore" on public.fine_rules for all to authenticated
  using (public.has_team_role(team_id, 'esattore')) with check (public.has_team_role(team_id, 'esattore'));

drop policy if exists "fines_insert_admin" on public.fines;
drop policy if exists "fines_update_admin" on public.fines;
drop policy if exists "fines_delete_admin" on public.fines;
drop policy if exists "fines_insert" on public.fines;
drop policy if exists "fines_update" on public.fines;
drop policy if exists "fines_delete" on public.fines;
create policy "fines_insert" on public.fines for insert to authenticated
  with check (public.has_team_role(team_id, 'esattore') and created_by = auth.uid()
              and public.is_active_member_of(team_id, user_id));
create policy "fines_update" on public.fines for update to authenticated
  using (public.has_team_role(team_id, 'esattore')) with check (public.has_team_role(team_id, 'esattore'));
create policy "fines_delete" on public.fines for delete to authenticated
  using (public.has_team_role(team_id, 'esattore'));

-- calendario: admin o mister
drop policy if exists "events_insert_admin" on public.events;
drop policy if exists "events_update_admin" on public.events;
drop policy if exists "events_delete_admin" on public.events;
drop policy if exists "events_insert" on public.events;
drop policy if exists "events_update" on public.events;
drop policy if exists "events_delete" on public.events;
create policy "events_insert" on public.events for insert to authenticated
  with check (public.can_manage_team(team_id) and created_by = auth.uid());
create policy "events_update" on public.events for update to authenticated
  using (public.can_manage_team(team_id)) with check (public.can_manage_team(team_id));
create policy "events_delete" on public.events for delete to authenticated
  using (public.can_manage_team(team_id));

-- convocazioni: solo il mister convoca; ognuno risponde per se'
drop policy if exists "attendance_insert_admin" on public.event_attendance;
drop policy if exists "attendance_update" on public.event_attendance;
drop policy if exists "attendance_delete_admin" on public.event_attendance;
drop policy if exists "attendance_insert" on public.event_attendance;
drop policy if exists "attendance_delete" on public.event_attendance;
create policy "attendance_insert" on public.event_attendance for insert to authenticated
  with check (public.has_team_role(public.event_team(event_id), 'mister')
              and public.is_active_member_of(public.event_team(event_id), user_id));
create policy "attendance_update" on public.event_attendance for update to authenticated
  using (user_id = auth.uid() or public.has_team_role(public.event_team(event_id), 'mister'))
  with check (user_id = auth.uid() or public.has_team_role(public.event_team(event_id), 'mister'));
create policy "attendance_delete" on public.event_attendance for delete to authenticated
  using (public.has_team_role(public.event_team(event_id), 'mister'));

-- bacheca: scrivono tutti i membri; si cancellano i propri messaggi (admin tutti)
drop policy if exists "announcements_insert_admin" on public.announcements;
drop policy if exists "announcements_delete_admin" on public.announcements;
drop policy if exists "announcements_insert" on public.announcements;
drop policy if exists "announcements_delete" on public.announcements;
create policy "announcements_insert" on public.announcements for insert to authenticated
  with check (public.is_team_member(team_id) and created_by = auth.uid());
create policy "announcements_delete" on public.announcements for delete to authenticated
  using (created_by = auth.uid() or public.is_team_admin(team_id));
