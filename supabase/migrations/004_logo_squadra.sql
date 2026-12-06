-- =====================================================================
-- Migrazione 004 - Logo della squadra
-- I loghi sono salvati in Supabase Storage (bucket pubblico "team-logos",
-- percorso: <id squadra>/logo.jpg). Leggibili da tutti, modificabili solo dall'admin.
-- Esegui una volta nel SQL Editor (dopo la 003). Non cancella dati.
-- =====================================================================

alter table public.teams add column if not exists logo_url text;
alter table public.teams drop constraint if exists teams_logo_url_check;
alter table public.teams add constraint teams_logo_url_check
  check (logo_url is null or logo_url ~ '^https://');

-- solo l'admin modifica i dati della squadra (policy teams_update_admin)
grant update (name, sport, colors, logo_url) on public.teams to authenticated;

-- Bucket pubblico: max 1 MB, solo immagini
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-logos', 'team-logos', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Id squadra dalla prima cartella del percorso (null se non e' un uuid valido)
create or replace function public.logo_team_id(p_name text)
returns uuid language plpgsql immutable as $$
begin
  return (storage.foldername(p_name))[1]::uuid;
exception when others then
  return null;
end;
$$;

-- Scrittura: solo l'admin della squadra, solo nella cartella della propria squadra
drop policy if exists "team_logos_insert" on storage.objects;
drop policy if exists "team_logos_update" on storage.objects;
drop policy if exists "team_logos_delete" on storage.objects;
drop policy if exists "team_logos_select" on storage.objects;

create policy "team_logos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-logos' and public.is_team_admin(public.logo_team_id(name)));
create policy "team_logos_update" on storage.objects for update to authenticated
  using (bucket_id = 'team-logos' and public.is_team_admin(public.logo_team_id(name)))
  with check (bucket_id = 'team-logos' and public.is_team_admin(public.logo_team_id(name)));
create policy "team_logos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'team-logos' and public.is_team_admin(public.logo_team_id(name)));
-- lettura dei metadati (serve a upsert); i file sono comunque pubblici via URL
create policy "team_logos_select" on storage.objects for select to authenticated
  using (bucket_id = 'team-logos' and public.is_team_member(public.logo_team_id(name)));

grant execute on function public.logo_team_id(text) to authenticated;
