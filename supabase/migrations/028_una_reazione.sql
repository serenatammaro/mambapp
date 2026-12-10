-- =====================================================================
-- Migrazione 028 - Bacheca: una sola reazione a persona per messaggio
--   Se si sceglie un'altra emoji, la reazione cambia (non se ne aggiunge una).
--   Chi ne aveva gia' messe piu' di una tiene solo l'ultima.
--   In piu': l'autore del messaggio riceve una notifica con nome ed emoji.
-- Esegui una volta nel SQL Editor (dopo la 027). Non tocca i messaggi.
-- =====================================================================

-- tiene solo la reazione piu' recente di ognuno su ogni messaggio
delete from public.announcement_reactions r
using public.announcement_reactions newer
where newer.announcement_id = r.announcement_id
  and newer.user_id = r.user_id
  and (newer.created_at, newer.emoji) > (r.created_at, r.emoji);

alter table public.announcement_reactions drop constraint if exists announcement_reactions_pkey;
alter table public.announcement_reactions add primary key (announcement_id, user_id);

-- cambiare la propria reazione
drop policy if exists "reactions_update" on public.announcement_reactions;
create policy "reactions_update" on public.announcement_reactions for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_active_member_of(public.announcement_team(announcement_id), auth.uid()));
grant update (emoji, created_at) on public.announcement_reactions to authenticated;

-- notifica all'autore: "Giulia ha reagito con 👍 a «Titolo»"
create or replace function public.notify_reaction()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a record;
  v_name text;
begin
  if tg_op = 'UPDATE' and new.emoji = old.emoji then
    return new;
  end if;
  select id, team_id, title, created_by into a from announcements where id = new.announcement_id;
  if a.created_by is null or a.created_by = new.user_id then
    return new;
  end if;
  select username into v_name from profiles where id = new.user_id;
  -- se la stessa persona cambia reazione, la notifica non ancora letta viene sostituita
  delete from notifications
   where user_id = a.created_by and type = 'announcement' and read_at is null
     and data ->> 'announcement_id' = a.id::text and data ->> 'reaction_from' = new.user_id::text;
  insert into notifications (user_id, team_id, type, title, body, data)
  values (a.created_by, a.team_id, 'announcement', 'Nuova reazione',
          coalesce(v_name, 'Qualcuno') || ' ha reagito con ' || new.emoji || ' a «' || a.title || '»',
          jsonb_build_object('announcement_id', a.id, 'reaction_from', new.user_id));
  return new;
end;
$$;
revoke execute on function public.notify_reaction() from public, anon, authenticated;

drop trigger if exists announcement_reactions_notify on public.announcement_reactions;
create trigger announcement_reactions_notify after insert or update of emoji on public.announcement_reactions
  for each row execute function public.notify_reaction();

notify pgrst, 'reload schema';
