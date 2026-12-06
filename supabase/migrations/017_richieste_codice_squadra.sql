-- =====================================================================
-- Migrazione 017 - Richieste di codice per creare una squadra
--   * l'utente chiede un codice dall'app (nome squadra + messaggio)
--   * il super admin riceve una notifica e, con un tocco, genera il codice:
--     arriva all'utente come notifica e compare gia' nel modulo di creazione
--   * il super admin puo' anche rifiutare la richiesta
-- Esegui una volta nel SQL Editor (dopo la 016). Non cancella dati.
-- =====================================================================

create table if not exists public.team_creation_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_name text not null check (char_length(team_name) between 2 and 50),
  message text check (char_length(message) <= 300),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  code text references public.team_creation_codes (code) on delete set null
);
-- al massimo una richiesta aperta per utente
create unique index if not exists team_creation_requests_open_idx
  on public.team_creation_requests (user_id) where handled_at is null;

alter table public.team_creation_requests enable row level security;
revoke all on public.team_creation_requests from anon, authenticated;
grant select on public.team_creation_requests to authenticated;

drop policy if exists "creation_requests_select" on public.team_creation_requests;
create policy "creation_requests_select" on public.team_creation_requests for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

-- I codici consegnati tramite richiesta sono leggibili da chi li ha richiesti
drop policy if exists "creation_codes_requester_select" on public.team_creation_codes;
create policy "creation_codes_requester_select" on public.team_creation_codes for select to authenticated
  using (exists (select 1 from public.team_creation_requests r where r.code = team_creation_codes.code and r.user_id = auth.uid()));

-- ---------------------------------------------------------------------
-- L'utente chiede un codice (se ne ha gia' una aperta, la aggiorna)
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Il super admin risponde: genera il codice e lo consegna, oppure rifiuta
-- ---------------------------------------------------------------------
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

revoke execute on function public.request_creation_code(text, text), public.admin_answer_creation_request(uuid, boolean) from public, anon;
grant execute on function public.request_creation_code(text, text), public.admin_answer_creation_request(uuid, boolean) to authenticated;
