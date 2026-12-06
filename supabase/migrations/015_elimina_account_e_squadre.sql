-- =====================================================================
-- Migrazione 015 - Eliminazione dell'account (da parte dell'utente o del
-- super admin) con gestione delle squadre di cui e' l'unico admin.
--   * delete_my_account(elimina_squadre): ognuno puo' eliminare il proprio
--     account. Le squadre dove e' l'UNICO MEMBRO vengono eliminate solo con
--     conferma esplicita. Se e' l'unico admin di una squadra con altri membri,
--     l'eliminazione e' bloccata (prima va nominato un altro admin).
--   * admin_delete_user(utente, elimina_squadre): il super admin puo'
--     eliminare anche le squadre di cui l'utente e' l'unico admin, con conferma.
--   Le risposte "da confermare" usano hint = 'CONFERMA_SQUADRE'.
-- Esegui una volta nel SQL Editor (dopo la 014). Non cancella dati da sola.
-- =====================================================================

-- Squadre in cui l'utente e' l'unico admin attivo, con il numero di altri membri
create or replace function public.sole_admin_teams(p_user uuid)
returns table (team_id uuid, name text, other_members int)
language sql stable security definer set search_path = public as $$
  select t.id, t.name,
         (select count(*)::int from team_members o where o.team_id = t.id and o.user_id <> p_user)
  from team_members tm join teams t on t.id = tm.team_id
  where tm.user_id = p_user and tm.is_admin and tm.status = 'active'
    and not exists (
      select 1 from team_members o
      where o.team_id = tm.team_id and o.user_id <> p_user and o.is_admin and o.status = 'active'
    );
$$;
revoke execute on function public.sole_admin_teams(uuid) from public, anon, authenticated;

-- Cancella account e dati (le multe pagate restano in cassa come "Ex membro")
create or replace function public.delete_user_data(p_user uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  delete from fines where user_id = p_user and not paid;
  delete from auth.users where id = p_user;
end;
$$;
revoke execute on function public.delete_user_data(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- L'utente elimina il proprio account
-- ---------------------------------------------------------------------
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

-- ---------------------------------------------------------------------
-- Il super admin elimina un utente (ed eventualmente le sue squadre)
-- ---------------------------------------------------------------------
drop function if exists public.admin_delete_user(uuid);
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

revoke execute on function public.delete_my_account(boolean), public.admin_delete_user(uuid, boolean) from public, anon;
grant execute on function public.delete_my_account(boolean), public.admin_delete_user(uuid, boolean) to authenticated;
