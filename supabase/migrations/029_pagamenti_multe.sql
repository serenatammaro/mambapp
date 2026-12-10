-- =====================================================================
-- Migrazione 029 - Multe: pagamento elettronico all'esattore
--   * l'esattore salva i suoi dati di pagamento per la squadra
--     (PayPal.me, Revolut.me, IBAN, un altro link a scelta, es. TipJar)
--   * chi deve pagare apre il link, paga e tocca "Ho pagato":
--     nasce una richiesta "in attesa di conferma" e l'esattore riceve una notifica
--   * l'esattore conferma quando vede arrivare i soldi: l'importo entra
--     come anticipo e paga da solo le multe da pagare (dalla piu' vecchia);
--     quello che avanza resta come credito. Oppure rifiuta la richiesta.
--   * i soldi non passano dall'app: vanno direttamente all'esattore
-- Esegui una volta nel SQL Editor (dopo la 028). Non cancella dati.
-- =====================================================================

-- dati di pagamento della squadra (uno per squadra)
create table if not exists public.fine_payment_info (
  team_id uuid primary key references public.teams (id) on delete cascade,
  paypal_me text check (paypal_me is null or paypal_me ~ '^[A-Za-z0-9._-]{1,64}$'),
  revolut_me text check (revolut_me is null or revolut_me ~ '^[A-Za-z0-9._-]{1,64}$'),
  iban text check (iban is null or iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$'),
  iban_holder text check (iban_holder is null or char_length(iban_holder) <= 100),
  other_url text check (other_url is null or (other_url ~ '^https://' and char_length(other_url) <= 300)),
  other_label text check (other_label is null or char_length(other_label) <= 40),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- tutti i membri li vedono (servono per pagare); solo l'esattore li modifica
alter table public.fine_payment_info enable row level security;
drop policy if exists "fine_payment_info_select" on public.fine_payment_info;
create policy "fine_payment_info_select" on public.fine_payment_info for select to authenticated
  using (public.is_team_member(team_id));
drop policy if exists "fine_payment_info_insert" on public.fine_payment_info;
create policy "fine_payment_info_insert" on public.fine_payment_info for insert to authenticated
  with check (public.has_team_role(team_id, 'esattore'));
drop policy if exists "fine_payment_info_update" on public.fine_payment_info;
create policy "fine_payment_info_update" on public.fine_payment_info for update to authenticated
  using (public.has_team_role(team_id, 'esattore')) with check (public.has_team_role(team_id, 'esattore'));
drop policy if exists "fine_payment_info_delete" on public.fine_payment_info;
create policy "fine_payment_info_delete" on public.fine_payment_info for delete to authenticated
  using (public.has_team_role(team_id, 'esattore'));
revoke all on public.fine_payment_info from anon;
grant select, insert, update, delete on public.fine_payment_info to authenticated;

-- "Ho pagato": pagamenti dichiarati, da confermare
create table if not exists public.fine_payment_claims (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(8, 2) not null check (amount > 0 and amount <= 10000),
  method text not null check (char_length(method) between 1 and 40),
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists fine_payment_claims_team on public.fine_payment_claims (team_id, status);
-- quando ha pagato (es. contanti lasciati all'allenamento di martedi')
alter table public.fine_payment_claims add column if not exists paid_on date not null default current_date;

-- ognuno vede le proprie, l'esattore quelle di tutti; si scrive solo con le funzioni sotto
alter table public.fine_payment_claims enable row level security;
drop policy if exists "fine_payment_claims_select" on public.fine_payment_claims;
create policy "fine_payment_claims_select" on public.fine_payment_claims for select to authenticated
  using (user_id = auth.uid() or public.has_team_role(team_id, 'esattore'));
revoke all on public.fine_payment_claims from anon;
revoke insert, update, delete on public.fine_payment_claims from authenticated;
grant select on public.fine_payment_claims to authenticated;

create or replace function public.euro_text(p numeric)
returns text language sql immutable set search_path = public as $$
  select replace(to_char(p, 'FM999990.00'), '.', ',') || ' €';
$$;

-- chi ha pagato tocca "Ho pagato" (o "Ho pagato in contanti", con data e note): avvisa gli esattori
drop function if exists public.fine_claim_payment(uuid, numeric, text, text);
create or replace function public.fine_claim_payment(p_team uuid, p_amount numeric, p_method text, p_note text default null,
                                                     p_paid_on date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_amount numeric := round(p_amount, 2);
  v_paid_on date := coalesce(p_paid_on, current_date);
  v_id uuid;
  v_name text;
begin
  if not exists (select 1 from team_members where team_id = p_team and user_id = auth.uid() and status = 'active') then
    raise exception 'Non fai parte di questa squadra';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Inserisci l''importo che hai pagato';
  end if;
  if v_amount > 10000 then
    raise exception 'Importo troppo alto';
  end if;
  if v_paid_on > current_date + 1 or v_paid_on < current_date - 365 then
    raise exception 'Controlla la data del pagamento';
  end if;
  if (select count(*) from fine_payment_claims where team_id = p_team and user_id = auth.uid() and status = 'pending') >= 5 then
    raise exception 'Hai già 5 pagamenti in attesa: aspetta che l''esattore li confermi';
  end if;

  insert into fine_payment_claims (team_id, user_id, amount, method, note, paid_on)
  values (p_team, auth.uid(), v_amount, left(btrim(coalesce(nullif(btrim(p_method), ''), 'Altro')), 40),
          nullif(left(btrim(coalesce(p_note, '')), 200), ''), v_paid_on)
  returning id into v_id;

  select username into v_name from profiles where id = auth.uid();
  insert into notifications (user_id, team_id, type, title, body, data)
  select tm.user_id, p_team, 'fine', 'Pagamento da confermare',
         coalesce(v_name, 'Qualcuno') || ' dice di aver pagato ' || public.euro_text(v_amount)
           || ' (' || left(btrim(coalesce(nullif(btrim(p_method), ''), 'Altro')), 40) || ', ' || to_char(v_paid_on, 'DD/MM') || ')'
           || coalesce(': «' || nullif(left(btrim(coalesce(p_note, '')), 80), '') || '»', '') || '. Controlla e conferma.',
         jsonb_build_object('team_id', p_team, 'claim_id', v_id)
  from team_members tm
  where tm.team_id = p_team and tm.status = 'active' and tm.is_esattore and tm.user_id <> auth.uid();
  return v_id;
end;
$$;

-- chi l'ha dichiarato puo' annullarlo finche' e' in attesa
create or replace function public.fine_cancel_claim(p_claim uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from fine_payment_claims where id = p_claim and user_id = auth.uid() and status = 'pending';
  if not found then
    raise exception 'Pagamento non trovato o già confermato';
  end if;
end;
$$;

-- l'esattore conferma (l'importo diventa anticipo e paga le multe) o rifiuta
create or replace function public.fine_resolve_claim(p_claim uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  c fine_payment_claims%rowtype;
  v_credit numeric;
begin
  select * into c from fine_payment_claims where id = p_claim for update;
  if not found then
    raise exception 'Pagamento non trovato';
  end if;
  if not public.has_team_role(c.team_id, 'esattore') then
    raise exception 'Solo l''esattore può confermare i pagamenti';
  end if;
  if c.status <> 'pending' then
    raise exception 'Questo pagamento è già stato gestito';
  end if;

  update fine_payment_claims
     set status = case when p_accept then 'confirmed' else 'rejected' end, resolved_by = auth.uid(), resolved_at = now()
   where id = c.id;

  if p_accept then
    insert into fine_advances (team_id, user_id, amount, note, created_by)
    values (c.team_id, c.user_id, c.amount, 'Pagamento ' || c.method, auth.uid());
    perform public.fine_apply_credit(c.team_id, c.user_id);
    v_credit := public.fine_credit(c.team_id, c.user_id);
  end if;

  insert into notifications (user_id, team_id, type, title, body, data)
  values (c.user_id, c.team_id, 'fine',
          case when p_accept then 'Pagamento confermato' else 'Pagamento non confermato' end,
          case when p_accept
               then 'L''esattore ha ricevuto ' || public.euro_text(c.amount) || ' (' || c.method || ').'
                    || case when v_credit > 0 then ' Ti restano ' || public.euro_text(v_credit) || ' di anticipo per le prossime multe.' else '' end
               else 'L''esattore non ha trovato il pagamento di ' || public.euro_text(c.amount) || ' (' || c.method || '). Se hai pagato, parlane con l''esattore.' end,
          jsonb_build_object('team_id', c.team_id, 'claim_id', c.id));
end;
$$;

revoke execute on function public.fine_claim_payment(uuid, numeric, text, text, date), public.fine_cancel_claim(uuid),
  public.fine_resolve_claim(uuid, boolean) from public, anon;
grant execute on function public.fine_claim_payment(uuid, numeric, text, text, date), public.fine_cancel_claim(uuid),
  public.fine_resolve_claim(uuid, boolean) to authenticated;
