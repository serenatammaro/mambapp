-- =====================================================================
-- Migrazione 005 - Strumenti del super admin per l'assistenza agli utenti
--   * admin_find_users(testo): cerca utenti per username o email
--   * admin_update_user_email(utente, email): corregge l'email di accesso
-- Entrambe funzionano SOLO per il super admin (profiles.is_super_admin).
-- Esegui una volta nel SQL Editor (dopo la 004). Non cancella dati.
-- =====================================================================

-- Verifica preliminare: se il database non permette di aggiornare gli account,
-- la migrazione si ferma qui con un errore chiaro (non modifica nulla).
update auth.users set email = email where false;

create or replace function public.admin_find_users(p_search text)
returns table (id uuid, username text, email text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  return query
    select p.id, p.username, u.email::text, u.created_at, u.last_sign_in_at
    from profiles p
    join auth.users u on u.id = p.id
    where coalesce(trim(p_search), '') = ''
       or p.username ilike '%' || trim(p_search) || '%'
       or u.email ilike '%' || trim(p_search) || '%'
    order by p.username
    limit 50;
end;
$$;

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

revoke execute on function public.admin_find_users(text), public.admin_update_user_email(uuid, text) from public, anon;
grant execute on function public.admin_find_users(text), public.admin_update_user_email(uuid, text) to authenticated;
