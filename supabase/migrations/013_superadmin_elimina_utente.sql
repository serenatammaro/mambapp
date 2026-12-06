-- =====================================================================
-- Migrazione 013 - Eliminazione definitiva di un utente (solo super admin)
--   Cancella account (email, password), profilo e tutti i dati collegati:
--   appartenenze, multe, convocazioni, notifiche, token push.
--   Messaggi in bacheca ed eventi creati restano, senza autore.
--   Bloccata se l'utente e' l'unico admin di una squadra, o se e' se' stessi.
-- Esegui una volta nel SQL Editor (dopo la 012). Non cancella dati da sola.
-- =====================================================================

-- Verifica preliminare: il database deve permettere di cancellare account
delete from auth.users where false;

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

  -- squadre in cui e' l'unico admin attivo: prima va nominato un altro admin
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

  -- l'account e' collegato a tutto il resto con "on delete cascade"
  delete from auth.users where id = p_user;
  return v_username;
end;
$$;

revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- il super admin puo' cancellare la foto profilo di un utente eliminato
drop policy if exists "avatars_delete_superadmin" on storage.objects;
create policy "avatars_delete_superadmin" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_super_admin());
drop policy if exists "avatars_select_superadmin" on storage.objects;
create policy "avatars_select_superadmin" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.is_super_admin());
