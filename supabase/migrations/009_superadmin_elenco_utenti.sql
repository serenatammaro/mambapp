-- =====================================================================
-- Migrazione 009 - Elenco utenti per il super admin, con le loro squadre
--   admin_find_users ora restituisce anche le squadre di ogni utente
--   (nome, stato, ruoli) e fino a 500 risultati. Solo super admin.
-- Esegui una volta nel SQL Editor (dopo la 008). Non cancella dati.
-- =====================================================================

drop function if exists public.admin_find_users(text);

create function public.admin_find_users(p_search text default '')
returns table (
  id uuid,
  username text,
  email text,
  avatar_url text,
  is_super_admin boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  teams jsonb
)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  return query
    select p.id, p.username, u.email::text, p.avatar_url, p.is_super_admin, u.created_at, u.last_sign_in_at,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'team_id', t.id, 'name', t.name, 'status', tm.status,
                      'is_admin', tm.is_admin, 'is_mister', tm.is_mister, 'is_esattore', tm.is_esattore)
                    order by t.name)
             from team_members tm join teams t on t.id = tm.team_id
             where tm.user_id = p.id
           ), '[]'::jsonb) as teams
    from profiles p
    join auth.users u on u.id = p.id
    where coalesce(trim(p_search), '') = ''
       or p.username ilike '%' || trim(p_search) || '%'
       or u.email ilike '%' || trim(p_search) || '%'
    order by u.created_at desc
    limit 500;
end;
$$;

revoke execute on function public.admin_find_users(text) from public, anon;
grant execute on function public.admin_find_users(text) to authenticated;
