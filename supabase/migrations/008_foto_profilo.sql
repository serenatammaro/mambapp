-- =====================================================================
-- Migrazione 008 - Foto profilo (facoltativa)
--   Bucket pubblico "avatars", percorso: <id utente>/avatar.jpg
--   Ognuno carica, sostituisce o cancella solo la propria foto.
-- Esegui una volta nel SQL Editor (dopo la 007). Non cancella dati.
-- =====================================================================

alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles add constraint profiles_avatar_url_check
  check (avatar_url is null or avatar_url ~ '^https://');

grant update (username, avatar_url) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- la prima cartella del percorso deve essere l'id di chi carica
create or replace function public.is_own_avatar_path(p_name text)
returns boolean language plpgsql stable as $$
begin
  return (storage.foldername(p_name))[1]::uuid = auth.uid();
exception when others then
  return false;
end;
$$;

drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;
drop policy if exists "avatars_select_own" on storage.objects;

create policy "avatars_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and public.is_own_avatar_path(name));
create policy "avatars_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and public.is_own_avatar_path(name))
  with check (bucket_id = 'avatars' and public.is_own_avatar_path(name));
create policy "avatars_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_own_avatar_path(name));
create policy "avatars_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.is_own_avatar_path(name));

grant execute on function public.is_own_avatar_path(text) to authenticated;
