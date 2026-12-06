-- =====================================================================
-- Migrazione 018 - Correzione dei caratteri speciali (accenti, «», €, ’)
--   Le migrazioni precedenti erano state copiate negli appunti con una
--   codifica sbagliata: i testi scritti dal database (notifiche, messaggi
--   di errore) contenevano caratteri rovinati, es. "√®" invece di "è".
--   Qui si ridefiniscono le funzioni con i testi giusti e si riparano le
--   notifiche gia' salvate. Non cancella dati.
-- CONTROLLO: questa riga deve mostrare « è à ò ù € ’ » correttamente.
-- =====================================================================

-- create_team (da 006_codici_creazione_squadra.sql)
create or replace function public.create_team(p_name text, p_sport text, p_colors text[] default '{}', p_creation_code text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_code text := upper(trim(coalesce(p_creation_code, '')));
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;

  if not public.is_super_admin() then
    if v_code = '' then raise exception 'Serve un codice di creazione squadra'; end if;
    -- blocca la riga del codice: due persone non possono usarlo nello stesso istante
    perform 1 from team_creation_codes where code = v_code and used_at is null for update;
    if not found then raise exception 'Codice di creazione non valido o già usato'; end if;
  end if;

  insert into teams (name, sport, colors, invite_code, created_by)
  values (p_name, p_sport, coalesce(p_colors, '{}'),
          upper(encode(extensions.gen_random_bytes(4), 'hex')), auth.uid())
  returning id into v_team;
  insert into team_members (team_id, user_id, status, is_admin, is_mister, is_esattore)
  values (v_team, auth.uid(), 'active', true, true, true);

  if v_code <> '' then
    update team_creation_codes
       set used_by = auth.uid(), used_team = v_team, used_at = now()
     where code = v_code and used_at is null;
  end if;
  return v_team;
end;
$$;

-- join_team (da 010_inviti_personali.sql)
create or replace function public.join_team(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(trim(p_code));
  v_team uuid;
  v_name text;
  v_invite text;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;

  select id, name into v_team, v_name from teams where invite_code = v_code;

  if v_team is null then
    -- invito personale: valido una sola volta (la riga viene bloccata per evitare usi doppi)
    select i.code, t.id, t.name into v_invite, v_team, v_name
      from team_invites i join teams t on t.id = i.team_id
     where i.code = v_code and i.used_at is null
     for update of i;
    if v_team is null then raise exception 'Codice squadra non valido o già usato'; end if;
    update team_invites set used_by = auth.uid(), used_at = now() where code = v_invite;
  end if;

  insert into team_members (team_id, user_id, status)
  values (v_team, auth.uid(), 'pending')
  on conflict (team_id, user_id) do nothing;

  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, v_team, 'membership', 'Nuova richiesta di ingresso',
         (select username from profiles where id = auth.uid()) || ' vuole entrare in ' || v_name
           || coalesce(' (invito ' || v_invite || ')', ''),
         jsonb_build_object('team_id', v_team)
  from team_members tm
  where tm.team_id = v_team and tm.status = 'active' and (tm.is_admin or tm.is_mister);
  return v_team;
end;
$$;

-- notify_fine (da 001_schema_iniziale.sql)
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

-- check_member_change (da 002_ruoli_mister_esattore.sql)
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

-- admin_update_user_email (da 005_superadmin_email.sql)
create or replace function public.admin_update_user_email(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email non valida'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email and id <> p_user) then
    raise exception 'Questa email è già usata da un altro account';
  end if;

  update auth.users
     set email = v_email,
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         email_change = '',
         email_change_token_new = '',
         updated_at = now()
   where id = p_user;
  if not found then raise exception 'Utente non trovato'; end if;

  -- l'identita' "email" usata per il login deve avere lo stesso indirizzo
  update auth.identities
     set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_email)),
         updated_at = now()
   where user_id = p_user and provider = 'email';
end;
$$;

-- admin_delete_user (da 015_elimina_account_e_squadre.sql)
create or replace function public.admin_delete_user(p_user uuid, p_delete_teams boolean default false)
returns text language plpgsql security definer set search_path = public, auth as $$
declare
  v_username text;
  v_teams text;
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  if p_user = auth.uid() then raise exception 'Non puoi eliminare il tuo stesso account'; end if;

  select username into v_username from profiles where id = p_user;
  if v_username is null then raise exception 'Utente non trovato'; end if;

  select string_agg(format('%s (%s altri membri)', name, other_members), ', ' order by name) into v_teams
  from public.sole_admin_teams(p_user);
  if v_teams is not null and not p_delete_teams then
    raise exception using
      message = format('%s è l''unico admin di: %s. Vuoi eliminare anche queste squadre con tutti i loro dati?', v_username, v_teams),
      hint = 'CONFERMA_SQUADRE';
  end if;

  delete from teams where id in (select team_id from public.sole_admin_teams(p_user));
  perform public.delete_user_data(p_user);
  return v_username;
end;
$$;

-- delete_my_account (da 015_elimina_account_e_squadre.sql)
create or replace function public.delete_my_account(p_delete_teams boolean default false)
returns void language plpgsql security definer set search_path = public, auth as $$
declare
  v_me uuid := auth.uid();
  v_blocked text;
  v_alone text;
begin
  if v_me is null then raise exception 'Non autenticato'; end if;
  if public.is_super_admin() then
    raise exception 'Il super admin non può eliminare il proprio account dall''app';
  end if;

  -- unico admin di squadre con altri membri: serve prima un altro admin
  select string_agg(name, ', ' order by name) into v_blocked
  from public.sole_admin_teams(v_me) where other_members > 0;
  if v_blocked is not null then
    raise exception 'Sei l''unico admin di: %. Prima nomina un altro admin (Rosa → nome → Admin) oppure elimina la squadra da Impostazioni squadra.', v_blocked;
  end if;

  -- squadre dove e' l'unico membro: si eliminano solo con conferma
  select string_agg(name, ', ' order by name) into v_alone
  from public.sole_admin_teams(v_me) where other_members = 0;
  if v_alone is not null and not p_delete_teams then
    raise exception using
      message = format('Sei l''unico membro di: %s. Eliminando l''account verrà eliminata anche la squadra con tutti i suoi dati.', v_alone),
      hint = 'CONFERMA_SQUADRE';
  end if;

  delete from teams where id in (select team_id from public.sole_admin_teams(v_me) where other_members = 0);
  perform public.delete_user_data(v_me);
end;
$$;

-- send_reminders (da 016_scadenze_e_promemoria.sql)
create or replace function public.send_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_sent int := 0;
  n int;
begin
  -- 1) eventi entro 48 ore senza nessun convocato
  with due as (
    update events e
       set convocation_reminder_sent_at = now()
     where e.convocation_reminder_sent_at is null
       and e.starts_at > now()
       and e.starts_at <= now() + interval '48 hours'
       and e.types <> array['social']
       and not exists (select 1 from event_attendance a where a.event_id = e.id)
    returning e.id, e.team_id, e.title, e.starts_at
  )
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, d.team_id, 'event', 'Convocazioni da fare',
         d.title || ' - ' || to_char(d.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI')
           || ': mancano meno di 48 ore e non c''è ancora nessun convocato.',
         jsonb_build_object('event_id', d.id)
  from due d
  join team_members tm on tm.team_id = d.team_id
  where tm.status = 'active' and (tm.is_admin or tm.is_mister);
  get diagnostics n = row_count; v_sent := v_sent + n;

  -- 2) multe non pagate in scadenza entro 48 ore
  with due as (
    update fines f
       set reminder_sent_at = now()
     where f.reminder_sent_at is null
       and not f.paid
       and f.user_id is not null
       and f.due_date >= current_date
       and f.due_date <= (now() + interval '48 hours')::date
    returning f.id, f.team_id, f.user_id, f.reason, f.amount, f.due_date
  )
  insert into notifications (user_id, team_id, type, title, body, data)
  select d.user_id, d.team_id, 'fine', 'Multa in scadenza',
         'Non hai ancora pagato: ' || d.reason || ' - ' || to_char(d.amount, 'FM999990.00') || ' €, scade il '
           || to_char(d.due_date, 'DD/MM/YYYY') || '.',
         jsonb_build_object('fine_id', d.id)
  from due d;
  get diagnostics n = row_count; v_sent := v_sent + n;

  return v_sent;
end;
$$;

-- request_creation_code (da 017_richieste_codice_squadra.sql)
create or replace function public.request_creation_code(p_team_name text, p_message text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_username text;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  select username into v_username from profiles where id = auth.uid();

  update team_creation_requests
     set team_name = trim(p_team_name), message = nullif(trim(p_message), '')
   where user_id = auth.uid() and handled_at is null
  returning id into v_id;

  if v_id is null then
    insert into team_creation_requests (user_id, team_name, message)
    values (auth.uid(), trim(p_team_name), nullif(trim(p_message), ''))
    returning id into v_id;

    -- avvisa i super admin
    insert into notifications (user_id, type, title, body, data)
    select p.id, 'membership', 'Richiesta codice squadra',
           v_username || ' vuole creare «' || trim(p_team_name) || '»'
             || coalesce(': ' || nullif(trim(p_message), ''), ''),
           jsonb_build_object('request_id', v_id)
    from profiles p where p.is_super_admin;
  end if;
  return v_id;
end;
$$;

-- admin_answer_creation_request (da 017_richieste_codice_squadra.sql)
create or replace function public.admin_answer_creation_request(p_request uuid, p_approve boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_code text;
  v_username text;
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  select * into r from team_creation_requests where id = p_request and handled_at is null for update;
  if r.id is null then raise exception 'Richiesta non trovata o già gestita'; end if;
  select username into v_username from profiles where id = r.user_id;

  if not p_approve then
    update team_creation_requests set handled_at = now() where id = p_request;
    insert into notifications (user_id, type, title, body, data)
    values (r.user_id, 'membership', 'Richiesta non accolta',
            'La richiesta per creare «' || r.team_name || '» non è stata accolta. Per informazioni scrivi a chi gestisce MambApp.',
            '{}'::jsonb);
    return null;
  end if;

  v_code := public.admin_create_team_code(v_username || ' – ' || r.team_name);
  update team_creation_requests set handled_at = now(), code = v_code where id = p_request;
  insert into notifications (user_id, type, title, body, data)
  values (r.user_id, 'membership', 'Codice per creare la squadra',
          'Ecco il tuo codice per creare «' || r.team_name || '»: ' || v_code
            || '. Lo trovi già inserito in “Crea una nuova squadra”.',
          jsonb_build_object('creation_code', v_code));
  return v_code;
end;
$$;

-- Riparazione delle notifiche gia' salvate
update public.notifications
   set title = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(title, '¬´', '«'), '¬ª', '»'), '√®', 'è'), '√©', 'é'), '√†', 'à'), '√≤', 'ò'), '√π', 'ù'), '√¨', 'ì'), '‚Ç¨', '€'), '‚Äô', '’'), '‚Äò', '‘'), '‚Äú', '“'), '‚Äù', '”'), '‚Äì', '–'), '‚Äî', '—'), '‚Ä¶', '…'), '√à', 'È'), '√Ä', 'À'),
       body = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(body, '¬´', '«'), '¬ª', '»'), '√®', 'è'), '√©', 'é'), '√†', 'à'), '√≤', 'ò'), '√π', 'ù'), '√¨', 'ì'), '‚Ç¨', '€'), '‚Äô', '’'), '‚Äò', '‘'), '‚Äú', '“'), '‚Äù', '”'), '‚Äì', '–'), '‚Äî', '—'), '‚Ä¶', '…'), '√à', 'È'), '√Ä', 'À')
 where title ~ '[√‚¬]' or body ~ '[√‚¬]';
