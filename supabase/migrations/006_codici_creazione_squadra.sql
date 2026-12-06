-- =====================================================================
-- Migrazione 006 - Creazione squadre solo con codice del super admin
--   Il super admin genera codici monouso; chi vuole creare una squadra
--   deve inserirne uno valido. Il super admin non ha bisogno del codice.
-- Esegui una volta nel SQL Editor (dopo la 005). Non cancella dati.
-- =====================================================================

create table if not exists public.team_creation_codes (
  code text primary key,
  note text check (char_length(note) <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  used_by uuid references public.profiles (id) on delete set null,
  used_team uuid references public.teams (id) on delete set null,
  used_at timestamptz
);

alter table public.team_creation_codes enable row level security;
revoke all on public.team_creation_codes from anon, authenticated;
grant select, delete on public.team_creation_codes to authenticated;

-- solo il super admin vede e revoca i codici (la creazione passa dalla funzione sotto)
drop policy if exists "creation_codes_superadmin_select" on public.team_creation_codes;
drop policy if exists "creation_codes_superadmin_delete" on public.team_creation_codes;
create policy "creation_codes_superadmin_select" on public.team_creation_codes for select to authenticated
  using (public.is_super_admin());
create policy "creation_codes_superadmin_delete" on public.team_creation_codes for delete to authenticated
  using (public.is_super_admin() and used_at is null);

-- Il super admin genera un codice (es. "SQ-4F7A2C9B")
create or replace function public.admin_create_team_code(p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := 'SQ-' || upper(encode(extensions.gen_random_bytes(4), 'hex'));
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  insert into team_creation_codes (code, note, created_by) values (v_code, nullif(trim(p_note), ''), auth.uid());
  return v_code;
end;
$$;

-- create_team ora richiede un codice valido e non ancora usato
drop function if exists public.create_team(text, text, text[]);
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

revoke execute on function public.create_team(text, text, text[], text), public.admin_create_team_code(text) from public, anon;
grant execute on function public.create_team(text, text, text[], text), public.admin_create_team_code(text) to authenticated;
