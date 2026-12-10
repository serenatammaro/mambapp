-- =====================================================================
-- Migrazione 024 - Secret Santa: nome della squadra nelle notifiche
--   Chi e' in piu' squadre capisce subito di quale Secret Santa si parla:
--   il titolo diventa "Secret Santa · <nome squadra>" (anche nelle push).
-- Esegui una volta nel SQL Editor (dopo la 023). Non cancella dati.
-- =====================================================================

create or replace function public.santa_notification_title()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if new.type = 'santa' and new.team_id is not null and new.title = 'Secret Santa' then
    select name into v_name from teams where id = new.team_id;
    if v_name is not null then
      new.title := 'Secret Santa · ' || v_name;
    end if;
  end if;
  return new;
end;
$$;

-- "before insert": il titolo e' gia' cambiato quando parte la notifica push (trigger "after insert")
drop trigger if exists notifications_santa_title on public.notifications;
create trigger notifications_santa_title before insert on public.notifications
  for each row execute function public.santa_notification_title();
