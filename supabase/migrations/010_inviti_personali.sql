-- =====================================================================
-- Migrazione 010 - Inviti personali tracciati
--   Admin e mister generano inviti monouso ("IN-XXXXXXXX") con una nota
--   (per chi e'), e vedono se e da chi sono stati usati.
--   Il codice generico della squadra continua a funzionare.
-- Esegui una volta nel SQL Editor (dopo la 009). Non cancella dati.
-- =====================================================================

create table if not exists public.team_invites (
  code text primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  note text check (char_length(note) <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  used_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz
);
create index if not exists team_invites_team_idx on public.team_invites (team_id, created_at desc);

alter table public.team_invites enable row level security;
revoke all on public.team_invites from anon, authenticated;
grant select, delete on public.team_invites to authenticated;

-- admin e mister della squadra vedono gli inviti e revocano quelli non usati
drop policy if exists "team_invites_select" on public.team_invites;
drop policy if exists "team_invites_delete" on public.team_invites;
create policy "team_invites_select" on public.team_invites for select to authenticated
  using (public.can_manage_team(team_id));
create policy "team_invites_delete" on public.team_invites for delete to authenticated
  using (public.can_manage_team(team_id) and used_at is null);

-- Genera un invito personale
create or replace function public.create_team_invite(p_team uuid, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text := 'IN-' || upper(encode(extensions.gen_random_bytes(4), 'hex'));
begin
  if not public.can_manage_team(p_team) then raise exception 'Solo admin e mister possono invitare'; end if;
  insert into team_invites (code, team_id, note, created_by) values (v_code, p_team, nullif(trim(p_note), ''), auth.uid());
  return v_code;
end;
$$;

-- Entrare in squadra: accetta sia il codice della squadra sia un invito personale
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

revoke execute on function public.create_team_invite(uuid, text) from public, anon;
grant execute on function public.create_team_invite(uuid, text) to authenticated;
