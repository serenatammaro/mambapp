-- =====================================================================
-- Migrazione 026 - Bacheca: reazioni ai messaggi
--   Ogni membro puo' mettere (e togliere) una o piu' reazioni a un messaggio:
--   👍 ❤️ 😂 ❌. Le vedono tutti i membri della squadra. Nessuna notifica.
-- Esegui una volta nel SQL Editor (dopo la 025). Non cancella dati.
-- =====================================================================

create table if not exists public.announcement_reactions (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '❌')),
  created_at timestamptz not null default now(),
  primary key (announcement_id, user_id, emoji)
);
create index if not exists announcement_reactions_announcement on public.announcement_reactions (announcement_id);

-- squadra del messaggio (per i permessi)
create or replace function public.announcement_team(p_announcement uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select team_id from announcements where id = p_announcement;
$$;

alter table public.announcement_reactions enable row level security;
drop policy if exists "reactions_select" on public.announcement_reactions;
drop policy if exists "reactions_insert" on public.announcement_reactions;
drop policy if exists "reactions_delete" on public.announcement_reactions;
create policy "reactions_select" on public.announcement_reactions for select to authenticated
  using (public.is_team_member(public.announcement_team(announcement_id)));
create policy "reactions_insert" on public.announcement_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_member_of(public.announcement_team(announcement_id), auth.uid()));
create policy "reactions_delete" on public.announcement_reactions for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.announcement_reactions from anon;
grant select, insert, delete on public.announcement_reactions to authenticated;
revoke execute on function public.announcement_team(uuid) from public, anon;
grant execute on function public.announcement_team(uuid) to authenticated;
