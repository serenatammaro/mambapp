-- =====================================================================
-- Migrazione 003 - Colori della squadra (fino a 3, in ordine: il primo e' il principale)
-- L'app usa questi colori per pulsanti, barre e dettagli grafici.
-- Esegui una volta nel SQL Editor (dopo la 002). Non cancella dati.
-- =====================================================================

alter table public.teams
  add column if not exists colors text[] not null default '{}';

alter table public.teams drop constraint if exists teams_colors_check;
alter table public.teams add constraint teams_colors_check check (
  cardinality(colors) <= 3
  and array_to_string(colors, ',') ~ '^(#[0-9A-Fa-f]{6}(,#[0-9A-Fa-f]{6})*)?$'
);

-- solo l'admin modifica nome, tipo di calcio e colori (policy teams_update_admin)
grant update (name, sport, colors) on public.teams to authenticated;

-- create_team ora accetta anche i colori
drop function if exists public.create_team(text, text);
create or replace function public.create_team(p_name text, p_sport text, p_colors text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  insert into teams (name, sport, colors, invite_code, created_by)
  values (p_name, p_sport, coalesce(p_colors, '{}'),
          upper(encode(extensions.gen_random_bytes(4), 'hex')), auth.uid())
  returning id into v_team;
  insert into team_members (team_id, user_id, status, is_admin, is_mister, is_esattore)
  values (v_team, auth.uid(), 'active', true, true, true);
  return v_team;
end;
$$;

revoke execute on function public.create_team(text, text, text[]) from public, anon;
grant execute on function public.create_team(text, text, text[]) to authenticated;
