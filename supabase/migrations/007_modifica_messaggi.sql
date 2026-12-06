-- =====================================================================
-- Migrazione 007 - Modifica dei messaggi in bacheca
--   Solo chi ha scritto il messaggio puo' modificarlo (titolo e testo).
--   Viene registrata la data dell'ultima modifica ("modificato").
-- Esegui una volta nel SQL Editor (dopo la 006). Non cancella dati.
-- =====================================================================

alter table public.announcements add column if not exists edited_at timestamptz;

-- si possono modificare solo titolo e testo (non autore, squadra o data)
grant update (title, body) on public.announcements to authenticated;

drop policy if exists "announcements_update_own" on public.announcements;
create policy "announcements_update_own" on public.announcements for update to authenticated
  using (created_by = auth.uid() and public.is_team_member(team_id))
  with check (created_by = auth.uid() and public.is_team_member(team_id));

-- data di modifica impostata dal database (non falsificabile dall'app)
create or replace function public.set_announcement_edited_at()
returns trigger language plpgsql as $$
begin
  if new.title is distinct from old.title or new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists announcements_edited_at on public.announcements;
create trigger announcements_edited_at before update on public.announcements
  for each row execute function public.set_announcement_edited_at();
