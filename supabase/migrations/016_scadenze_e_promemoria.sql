-- =====================================================================
-- Migrazione 016 - Scadenza delle multe e promemoria automatici
--   * fines.due_date: scadenza del pagamento (default: 3 mesi dalla multa)
--   * promemoria (notifica + push), controllati ogni ora dal database:
--       - 48 ore prima di un evento senza convocati -> admin e mister
--         (non per gli eventi solo "Sociale")
--       - 48 ore prima della scadenza di una multa non pagata -> chi l'ha ricevuta
--   Ogni promemoria parte una sola volta.
-- Esegui una volta nel SQL Editor (dopo la 015). Non cancella dati.
-- =====================================================================

alter table public.fines add column if not exists due_date date;
alter table public.fines add column if not exists reminder_sent_at timestamptz;
alter table public.events add column if not exists convocation_reminder_sent_at timestamptz;

-- scadenza di default per le multe esistenti e per le nuove senza scadenza
update public.fines set due_date = (fine_date + interval '3 months')::date where due_date is null;

create or replace function public.set_fine_due_date()
returns trigger language plpgsql as $$
begin
  if new.due_date is null then new.due_date := (new.fine_date + interval '3 months')::date; end if;
  -- se cambia la scadenza, il promemoria potra' ripartire
  if tg_op = 'UPDATE' and new.due_date is distinct from old.due_date then new.reminder_sent_at := null; end if;
  return new;
end;
$$;

drop trigger if exists fines_due_date on public.fines;
create trigger fines_due_date before insert or update on public.fines
  for each row execute function public.set_fine_due_date();

alter table public.fines alter column due_date set not null;
alter table public.fines drop constraint if exists fines_due_after_date;
alter table public.fines add constraint fines_due_after_date check (due_date >= fine_date);

-- se l'evento viene spostato, il promemoria delle convocazioni potra' ripartire
create or replace function public.reset_convocation_reminder()
returns trigger language plpgsql as $$
begin
  if new.starts_at is distinct from old.starts_at then new.convocation_reminder_sent_at := null; end if;
  return new;
end;
$$;

drop trigger if exists events_reset_reminder on public.events;
create trigger events_reset_reminder before update on public.events
  for each row execute function public.reset_convocation_reminder();

-- ---------------------------------------------------------------------
-- Invio dei promemoria (chiamato ogni ora)
-- ---------------------------------------------------------------------
create or replace function public.send_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_sent int := 0;
  n int;
begin
  -- 1) eventi entro 48 ore senza nessun convocato
  with due as (
    update events e
       set convocation_reminder_sent_at = now()
     where e.convocation_reminder_sent_at is null
       and e.starts_at > now()
       and e.starts_at <= now() + interval '48 hours'
       and e.types <> array['social']
       and not exists (select 1 from event_attendance a where a.event_id = e.id)
    returning e.id, e.team_id, e.title, e.starts_at
  )
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, d.team_id, 'event', 'Convocazioni da fare',
         d.title || ' - ' || to_char(d.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI')
           || ': mancano meno di 48 ore e non c''è ancora nessun convocato.',
         jsonb_build_object('event_id', d.id)
  from due d
  join team_members tm on tm.team_id = d.team_id
  where tm.status = 'active' and (tm.is_admin or tm.is_mister);
  get diagnostics n = row_count; v_sent := v_sent + n;

  -- 2) multe non pagate in scadenza entro 48 ore
  with due as (
    update fines f
       set reminder_sent_at = now()
     where f.reminder_sent_at is null
       and not f.paid
       and f.user_id is not null
       and f.due_date >= current_date
       and f.due_date <= (now() + interval '48 hours')::date
    returning f.id, f.team_id, f.user_id, f.reason, f.amount, f.due_date
  )
  insert into notifications (user_id, team_id, type, title, body, data)
  select d.user_id, d.team_id, 'fine', 'Multa in scadenza',
         'Non hai ancora pagato: ' || d.reason || ' - ' || to_char(d.amount, 'FM999990.00') || ' €, scade il '
           || to_char(d.due_date, 'DD/MM/YYYY') || '.',
         jsonb_build_object('fine_id', d.id)
  from due d;
  get diagnostics n = row_count; v_sent := v_sent + n;

  return v_sent;
end;
$$;

revoke execute on function public.send_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Pianificazione ogni ora (pg_cron, incluso in Supabase)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mambapp-promemoria';
    perform cron.schedule('mambapp-promemoria', '5 * * * *', 'select public.send_reminders()');
  end if;
end $$;
