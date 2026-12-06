-- =====================================================================
-- Migrazione 014 - Le multe pagate restano in cassa anche se l'utente
-- viene eliminato (risultano a nome di "Ex membro", senza dati personali).
-- Le multe non pagate dell'utente eliminato vengono cancellate.
-- Esegui una volta nel SQL Editor (dopo la 013). Non cancella dati.
-- =====================================================================

-- user_id diventa facoltativo e, se l'utente viene eliminato, si svuota
alter table public.fines alter column user_id drop not null;
alter table public.fines drop constraint if exists fines_user_id_fkey;
alter table public.fines add constraint fines_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete set null;

create or replace function public.admin_delete_user(p_user uuid)
returns text language plpgsql security definer set search_path = public, auth as $$
declare
  v_username text;
  v_teams text;
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  if p_user = auth.uid() then raise exception 'Non puoi eliminare il tuo stesso account'; end if;

  select username into v_username from profiles where id = p_user;
  if v_username is null then raise exception 'Utente non trovato'; end if;

  select string_agg(t.name, ', ' order by t.name) into v_teams
  from team_members tm join teams t on t.id = tm.team_id
  where tm.user_id = p_user and tm.is_admin and tm.status = 'active'
    and not exists (
      select 1 from team_members o
      where o.team_id = tm.team_id and o.user_id <> p_user and o.is_admin and o.status = 'active'
    );
  if v_teams is not null then
    raise exception '% è l''unico admin di: %. Nomina prima un altro admin.', v_username, v_teams;
  end if;

  -- multe non pagate: cancellate. Multe pagate: restano in cassa come "Ex membro"
  delete from fines where user_id = p_user and not paid;

  delete from auth.users where id = p_user;
  return v_username;
end;
$$;

revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
