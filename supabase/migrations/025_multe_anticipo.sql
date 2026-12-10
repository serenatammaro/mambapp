-- =====================================================================
-- Migrazione 025 - Multe: anticipo (credito) che scala le multe
--   * l'esattore registra un anticipo (es. 10 €) per una persona;
--     puo' anche restituirne una parte (importo negativo)
--   * le multe nuove si pagano da sole con il credito; se non basta,
--     la parte coperta e' scalata e il resto resta da pagare
--   * un anticipo copre subito anche le multe gia' da pagare (dalla piu' vecchia)
--   * il credito non e' salvato: e' anticipi - quanto gia' scalato dalle multe,
--     quindi eliminare una multa o segnarla "da pagare" restituisce il credito
-- Esegui una volta nel SQL Editor (dopo la 024). Non cancella dati.
-- =====================================================================

-- quanto di ogni multa e' stato pagato con l'anticipo
alter table public.fines add column if not exists prepaid_amount numeric(8, 2) not null default 0;
alter table public.fines drop constraint if exists fines_prepaid_range;
alter table public.fines add constraint fines_prepaid_range check (prepaid_amount >= 0 and prepaid_amount <= amount);

create table if not exists public.fine_advances (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(8, 2) not null check (amount <> 0 and abs(amount) <= 10000),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fine_advances_team_user on public.fine_advances (team_id, user_id);

-- ognuno vede i propri anticipi, l'esattore quelli di tutti; si scrive solo con le funzioni sotto
alter table public.fine_advances enable row level security;
drop policy if exists "fine_advances_select" on public.fine_advances;
create policy "fine_advances_select" on public.fine_advances for select to authenticated
  using (user_id = auth.uid() or public.has_team_role(team_id, 'esattore'));
revoke insert, update, delete on public.fine_advances from anon, authenticated;

-- credito disponibile = anticipi - quanto gia' scalato dalle multe
create or replace function public.fine_credit(p_team uuid, p_user uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(amount) from fine_advances where team_id = p_team and user_id = p_user), 0)
       - coalesce((select sum(prepaid_amount) from fines where team_id = p_team and user_id = p_user), 0);
$$;

-- usa il credito per le multe ancora da pagare, dalla piu' vecchia
create or replace function public.fine_apply_credit(p_team uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_credit numeric := public.fine_credit(p_team, p_user);
  f record;
  v_take numeric;
begin
  for f in
    select id, amount, prepaid_amount from fines
    where team_id = p_team and user_id = p_user and not paid and amount > prepaid_amount
    order by fine_date, created_at
  loop
    exit when v_credit <= 0;
    v_take := least(v_credit, f.amount - f.prepaid_amount);
    update fines
       set prepaid_amount = prepaid_amount + v_take,
           paid = (prepaid_amount + v_take >= amount),
           paid_at = case when prepaid_amount + v_take >= amount then now() else paid_at end
     where id = f.id;
    v_credit := v_credit - v_take;
  end loop;
end;
$$;

-- multa nuova: si paga con il credito, se c'e'
create or replace function public.fine_use_credit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_credit numeric;
begin
  if tg_op = 'INSERT' then
    new.prepaid_amount := 0;
    if not new.paid and new.user_id is not null and new.amount > 0 then
      v_credit := public.fine_credit(new.team_id, new.user_id);
      if v_credit > 0 then
        new.prepaid_amount := least(v_credit, new.amount);
        if new.prepaid_amount >= new.amount then
          new.paid := true;
          new.paid_at := now();
        end if;
      end if;
    end if;
  else
    -- "segna da pagare": quanto era stato scalato torna nel credito
    if old.paid and not new.paid then
      new.prepaid_amount := 0;
    end if;
    -- importo ridotto: lo scalato non puo' superarlo (il resto torna nel credito)
    if new.prepaid_amount > new.amount then
      new.prepaid_amount := new.amount;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fines_use_credit on public.fines;
create trigger fines_use_credit before insert or update on public.fines
  for each row execute function public.fine_use_credit();

-- l'esattore registra un anticipo (o ne restituisce una parte, con importo negativo)
create or replace function public.fine_add_advance(p_team uuid, p_user uuid, p_amount numeric, p_note text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_credit numeric;
  v_amount numeric := round(p_amount, 2);
begin
  if not public.has_team_role(p_team, 'esattore') then
    raise exception 'Solo l''esattore può registrare gli anticipi';
  end if;
  if not public.is_active_member_of(p_team, p_user) then
    raise exception 'Questa persona non fa parte della squadra';
  end if;
  if v_amount is null or v_amount = 0 then
    raise exception 'Inserisci un importo';
  end if;
  if abs(v_amount) > 10000 then
    raise exception 'Importo troppo alto';
  end if;
  v_credit := public.fine_credit(p_team, p_user);
  if v_credit + v_amount < 0 then
    raise exception 'Si possono restituire al massimo % € (il credito disponibile)', replace(to_char(v_credit, 'FM999990.00'), '.', ',');
  end if;

  insert into fine_advances (team_id, user_id, amount, note, created_by)
  values (p_team, p_user, v_amount, nullif(btrim(coalesce(p_note, '')), ''), auth.uid());

  perform public.fine_apply_credit(p_team, p_user);
  v_credit := public.fine_credit(p_team, p_user);

  insert into notifications (user_id, team_id, type, title, body, data)
  values (p_user, p_team, 'fine', 'Anticipo multe',
          case when v_amount > 0
               then 'Registrato un anticipo di ' || replace(to_char(v_amount, 'FM999990.00'), '.', ',') || ' €.'
               else 'Restituiti ' || replace(to_char(-v_amount, 'FM999990.00'), '.', ',') || ' € dell''anticipo.' end
            || ' Credito disponibile: ' || replace(to_char(v_credit, 'FM999990.00'), '.', ',') || ' €.',
          jsonb_build_object('team_id', p_team));
  return v_credit;
end;
$$;

-- crediti della squadra: l'esattore li vede tutti, gli altri solo il proprio
create or replace function public.fine_credits(p_team uuid)
returns table (user_id uuid, username text, credit numeric, advanced numeric)
language sql stable security definer set search_path = public as $$
  select a.user_id, p.username, public.fine_credit(p_team, a.user_id), sum(a.amount)
  from fine_advances a
  join profiles p on p.id = a.user_id
  where a.team_id = p_team
    and (a.user_id = auth.uid() or public.has_team_role(p_team, 'esattore'))
  group by a.user_id, p.username;
$$;

-- notifica della multa: dice se e' stata pagata con l'anticipo
create or replace function public.notify_fine()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, team_id, type, title, body, data)
  values (new.user_id, new.team_id, 'fine', 'Hai ricevuto una multa',
          new.reason || ' - ' || to_char(new.amount, 'FM999990.00') || ' €'
            || case when new.prepaid_amount > 0 and new.prepaid_amount >= new.amount then ' (pagata con il tuo anticipo)'
                    when new.prepaid_amount > 0 then ' (' || to_char(new.prepaid_amount, 'FM999990.00') || ' € scalati dal tuo anticipo)'
                    else '' end,
          jsonb_build_object('fine_id', new.id));
  return new;
end;
$$;

-- promemoria: per le multe pagate in parte con l'anticipo si ricorda solo il resto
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
    returning f.id, f.team_id, f.user_id, f.reason, f.amount - f.prepaid_amount as amount, f.due_date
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

-- permessi: le funzioni interne non si chiamano dall'app
revoke execute on function public.fine_credit(uuid, uuid), public.fine_apply_credit(uuid, uuid), public.fine_use_credit()
  from public, anon, authenticated;
revoke execute on function public.fine_add_advance(uuid, uuid, numeric, text), public.fine_credits(uuid) from public, anon;
grant execute on function public.fine_add_advance(uuid, uuid, numeric, text), public.fine_credits(uuid) to authenticated;
grant select on public.fine_advances to authenticated;
