-- =====================================================================
-- Migrazione 021 - Secret Santa (funzione stagionale: 1 dicembre - 6 gennaio)
--   * un Secret Santa per squadra e per stagione, organizzato da "Babbo Natale"
--     (all'inizio l'admin che lo crea; il ruolo si puo' passare a un admin o mister)
--   * partecipanti: membri della squadra + persone aggiunte a mano (solo nome)
--   * extra: budget, data dello scambio, note, lista dei desideri, esclusioni
--   * chi ha l'app riceve una notifica quando entra (invito a scrivere i desideri)
--   * sorteggio sul server: un unico giro (nessuno pesca se stesso, niente
--     coppie "A regala a B e B regala ad A"), evita gli abbinamenti dell'anno prima
--   * ognuno vede solo il proprio abbinamento; Babbo Natale li vede tutti
--     (l'app mostra di default solo quelli da comunicare a chi non ha l'app)
--   * Babbo Natale puo' modificare a mano un abbinamento (scambio tra due persone)
--   * fuori stagione tutto sparisce; ogni notte si cancellano note, desideri,
--     esclusioni e le stagioni vecchie (si tiene solo quella precedente)
-- Esegui una volta nel SQL Editor (dopo la 020). Non cancella dati.
-- =====================================================================

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('fine', 'announcement', 'event', 'membership', 'support', 'santa'));

-- ---------------------------------------------------------------------
-- Stagione: 2026 = dal 1/12/2026 al 6/1/2027 (ora italiana). null fuori stagione
-- ---------------------------------------------------------------------
create or replace function public.santa_now()
returns timestamptz language sql stable as $$
  -- mambapp.now serve solo ai test per simulare una data
  select coalesce(nullif(current_setting('mambapp.now', true), '')::timestamptz, now());
$$;

create or replace function public.santa_season_at(p_ts timestamptz)
returns int language sql stable as $$
  select case
           when extract(month from l) = 12 then extract(year from l)::int
           when extract(month from l) = 1 and extract(day from l) <= 6 then extract(year from l)::int - 1
         end
  from (select p_ts at time zone 'Europe/Rome' as l) x;
$$;

create or replace function public.current_santa_season()
returns int language sql stable as $$
  select public.santa_season_at(public.santa_now());
$$;

-- ---------------------------------------------------------------------
-- Tabelle
-- ---------------------------------------------------------------------
create table if not exists public.secret_santas (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  season int not null,
  santa_user_id uuid references public.profiles (id) on delete set null,
  budget text check (budget is null or length(budget) <= 60),
  exchange_date date,
  notes text check (notes is null or length(notes) <= 500),
  drawn_at timestamptz,
  -- quante volte e' stato fatto il sorteggio (per avvisare che e' stato rifatto)
  draw_count int not null default 0,
  created_at timestamptz not null default now(),
  unique (team_id, season)
);

create table if not exists public.secret_santa_participants (
  id uuid primary key default gen_random_uuid(),
  santa_id uuid not null references public.secret_santas (id) on delete cascade,
  -- null = persona aggiunta a mano (senza app) o account eliminato
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists secret_santa_participants_user
  on public.secret_santa_participants (santa_id, user_id) where user_id is not null;
create index if not exists secret_santa_participants_santa on public.secret_santa_participants (santa_id);

create table if not exists public.secret_santa_wishes (
  participant_id uuid primary key references public.secret_santa_participants (id) on delete cascade,
  wishlist text not null check (length(wishlist) between 1 and 500),
  updated_at timestamptz not null default now()
);

-- coppie che non devono essere abbinate (in nessuna direzione); a < b
create table if not exists public.secret_santa_exclusions (
  santa_id uuid not null references public.secret_santas (id) on delete cascade,
  a uuid not null references public.secret_santa_participants (id) on delete cascade,
  b uuid not null references public.secret_santa_participants (id) on delete cascade,
  primary key (a, b),
  check (a < b)
);

create table if not exists public.secret_santa_assignments (
  giver_id uuid primary key references public.secret_santa_participants (id) on delete cascade,
  santa_id uuid not null references public.secret_santas (id) on delete cascade,
  receiver_id uuid not null references public.secret_santa_participants (id) on delete cascade,
  check (giver_id <> receiver_id)
);
create index if not exists secret_santa_assignments_santa on public.secret_santa_assignments (santa_id);

-- chi elimina l'account resta nel sorteggio in corso solo come "Ex membro"
create or replace function public.santa_participant_account_deleted()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.display_name := 'Ex membro';
    delete from secret_santa_wishes where participant_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists secret_santa_participants_account_deleted on public.secret_santa_participants;
create trigger secret_santa_participants_account_deleted before update on public.secret_santa_participants
  for each row execute function public.santa_participant_account_deleted();

-- ---------------------------------------------------------------------
-- Funzioni di supporto per i permessi
-- ---------------------------------------------------------------------

-- il Secret Santa della stagione in corso, visibile ai membri della squadra
create or replace function public.santa_visible(p_santa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from secret_santas s
    where s.id = p_santa and s.season = public.current_santa_season() and public.is_team_member(s.team_id)
  );
$$;

-- l'utente e' il Babbo Natale (ancora membro attivo) del Secret Santa in corso
create or replace function public.santa_is_babbo(p_santa uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from secret_santas s
    where s.id = p_santa and s.santa_user_id = auth.uid()
      and s.season = public.current_santa_season()
      and public.is_active_member_of(s.team_id, auth.uid())
  );
$$;

create or replace function public.santa_can_see_wish(p_participant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from secret_santa_participants p
    where p.id = p_participant and public.santa_visible(p.santa_id)
      and (
        p.user_id = auth.uid()
        or public.santa_is_babbo(p.santa_id)
        -- chi deve fare il regalo a questa persona
        or exists (
          select 1 from secret_santa_assignments a
          join secret_santa_participants g on g.id = a.giver_id
          where a.receiver_id = p.id and g.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.santa_is_own_participant(p_participant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from secret_santa_participants where id = p_participant and user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Permessi sulle tabelle: solo lettura, le modifiche passano dalle funzioni
-- ---------------------------------------------------------------------
alter table public.secret_santas enable row level security;
alter table public.secret_santa_participants enable row level security;
alter table public.secret_santa_wishes enable row level security;
alter table public.secret_santa_exclusions enable row level security;
alter table public.secret_santa_assignments enable row level security;

revoke all on public.secret_santas, public.secret_santa_participants, public.secret_santa_wishes,
              public.secret_santa_exclusions, public.secret_santa_assignments from anon, authenticated;
grant select on public.secret_santas, public.secret_santa_participants, public.secret_santa_wishes,
                public.secret_santa_exclusions, public.secret_santa_assignments to authenticated;

drop policy if exists "santa_select" on public.secret_santas;
create policy "santa_select" on public.secret_santas for select to authenticated
  using (public.santa_visible(id));

drop policy if exists "santa_participants_select" on public.secret_santa_participants;
create policy "santa_participants_select" on public.secret_santa_participants for select to authenticated
  using (public.santa_visible(santa_id));

drop policy if exists "santa_wishes_select" on public.secret_santa_wishes;
create policy "santa_wishes_select" on public.secret_santa_wishes for select to authenticated
  using (public.santa_can_see_wish(participant_id));

drop policy if exists "santa_exclusions_select" on public.secret_santa_exclusions;
create policy "santa_exclusions_select" on public.secret_santa_exclusions for select to authenticated
  using (public.santa_is_babbo(santa_id));

-- il proprio abbinamento; Babbo Natale li vede tutti
drop policy if exists "santa_assignments_select" on public.secret_santa_assignments;
create policy "santa_assignments_select" on public.secret_santa_assignments for select to authenticated
  using (public.santa_visible(santa_id)
         and (public.santa_is_own_participant(giver_id) or public.santa_is_babbo(santa_id)));

-- ---------------------------------------------------------------------
-- Funzioni interne
-- ---------------------------------------------------------------------

-- controlla che l'utente sia Babbo Natale e restituisce la squadra
create or replace function public.santa_require_babbo(p_santa uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_team uuid;
begin
  if not public.santa_is_babbo(p_santa) then
    raise exception 'Solo Babbo Natale può farlo';
  end if;
  select team_id into v_team from secret_santas where id = p_santa;
  return v_team;
end;
$$;

-- dopo una modifica a partecipanti o esclusioni il sorteggio va rifatto
create or replace function public.santa_reset_draw(p_santa uuid)
returns void language sql security definer set search_path = public as $$
  delete from secret_santa_assignments where santa_id = p_santa;
  update secret_santas set drawn_at = null where id = p_santa and drawn_at is not null;
$$;

create or replace function public.santa_notify(p_participant uuid, p_title text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, team_id, type, title, body, data)
  select p.user_id, s.team_id, 'santa', p_title, p_body, jsonb_build_object('santa_id', s.id)
  from secret_santa_participants p join secret_santas s on s.id = p.santa_id
  where p.id = p_participant and p.user_id is not null;
$$;

-- ---------------------------------------------------------------------
-- Funzioni per l'app
-- ---------------------------------------------------------------------

-- un admin crea il Secret Santa della stagione e ne diventa Babbo Natale;
-- partecipano subito tutti i membri attivi
create or replace function public.santa_create(p_team uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_season int := public.current_santa_season();
  v_id uuid;
begin
  if v_season is null then
    raise exception 'Il Secret Santa si può organizzare dal 1° dicembre al 6 gennaio';
  end if;
  if not exists (select 1 from team_members where team_id = p_team and user_id = auth.uid()
                 and status = 'active' and is_admin) then
    raise exception 'Solo un admin della squadra può organizzare il Secret Santa';
  end if;
  insert into secret_santas (team_id, season, santa_user_id) values (p_team, v_season, auth.uid())
  on conflict (team_id, season) do nothing
  returning id into v_id;
  if v_id is null then raise exception 'Il Secret Santa di quest''anno esiste già'; end if;
  insert into secret_santa_participants (santa_id, user_id, display_name)
  select v_id, tm.user_id, pr.username
  from team_members tm join profiles pr on pr.id = tm.user_id
  where tm.team_id = p_team and tm.status = 'active';
  insert into notifications (user_id, team_id, type, title, body, data)
  select p.user_id, p_team, 'santa', 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedrà solo chi ti fa il regalo.', jsonb_build_object('santa_id', v_id)
  from secret_santa_participants p where p.santa_id = v_id and p.user_id <> auth.uid();
  return v_id;
end;
$$;

create or replace function public.santa_update(p_santa uuid, p_budget text, p_exchange_date date, p_notes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.santa_require_babbo(p_santa);
  update secret_santas
     set budget = nullif(btrim(coalesce(p_budget, '')), ''),
         exchange_date = p_exchange_date,
         notes = nullif(btrim(coalesce(p_notes, '')), '')
   where id = p_santa;
end;
$$;

-- aggiunge un membro della squadra (p_user) o una persona senza app (p_name)
create or replace function public.santa_add_participant(p_santa uuid, p_user uuid default null, p_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := public.santa_require_babbo(p_santa);
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if p_user is not null then
    if not public.is_active_member_of(v_team, p_user) then raise exception 'La persona non è nella squadra'; end if;
    select username into v_name from profiles where id = p_user;
  elsif v_name = '' then
    raise exception 'Scrivi il nome';
  elsif exists (select 1 from secret_santa_participants where santa_id = p_santa and lower(display_name) = lower(v_name)) then
    raise exception 'C''è già un partecipante con questo nome';
  end if;
  begin
    insert into secret_santa_participants (santa_id, user_id, display_name)
    values (p_santa, p_user, left(v_name, 60)) returning id into v_id;
  exception when unique_violation then
    raise exception 'È già tra i partecipanti';
  end;
  perform public.santa_reset_draw(p_santa);
  if p_user is not null and p_user <> auth.uid() then
    perform public.santa_notify(v_id, 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedrà solo chi ti fa il regalo.');
  end if;
  return v_id;
end;
$$;

create or replace function public.santa_remove_participant(p_participant uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_santa uuid;
begin
  select santa_id into v_santa from secret_santa_participants where id = p_participant;
  perform public.santa_require_babbo(v_santa);
  delete from secret_santa_participants where id = p_participant;
  perform public.santa_reset_draw(v_santa);
end;
$$;

-- collega una persona aggiunta a mano al suo account (si e' iscritta all'app)
create or replace function public.santa_link_participant(p_participant uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_santa uuid;
  v_team uuid;
begin
  select santa_id into v_santa from secret_santa_participants where id = p_participant and user_id is null;
  if v_santa is null then raise exception 'Partecipante non trovato'; end if;
  v_team := public.santa_require_babbo(v_santa);
  if not public.is_active_member_of(v_team, p_user) then raise exception 'La persona non è nella squadra'; end if;
  if exists (select 1 from secret_santa_participants where santa_id = v_santa and user_id = p_user) then
    raise exception 'Questa persona partecipa già: rimuovi uno dei due';
  end if;
  update secret_santa_participants
     set user_id = p_user, display_name = (select username from profiles where id = p_user)
   where id = p_participant;
  if exists (select 1 from secret_santa_assignments where giver_id = p_participant) then
    perform public.santa_notify(p_participant, 'Secret Santa',
      'Partecipi al Secret Santa e il tuo abbinamento è pronto: apri MambApp per scoprire a chi fai il regalo e scrivere la tua lista dei desideri.');
  elsif p_user <> auth.uid() then
    perform public.santa_notify(p_participant, 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedrà solo chi ti fa il regalo.');
  end if;
end;
$$;

create or replace function public.santa_set_exclusion(p_a uuid, p_b uuid, p_excluded boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_santa uuid;
  n int;
begin
  if p_a = p_b then raise exception 'Scegli due persone diverse'; end if;
  select santa_id into v_santa from secret_santa_participants where id = p_a;
  if v_santa is null or not exists (select 1 from secret_santa_participants where id = p_b and santa_id = v_santa) then
    raise exception 'Partecipanti non validi';
  end if;
  perform public.santa_require_babbo(v_santa);
  if p_excluded then
    insert into secret_santa_exclusions (santa_id, a, b) values (v_santa, least(p_a, p_b), greatest(p_a, p_b))
    on conflict do nothing;
  else
    delete from secret_santa_exclusions where a = least(p_a, p_b) and b = greatest(p_a, p_b);
  end if;
  get diagnostics n = row_count;
  if n > 0 then perform public.santa_reset_draw(v_santa); end if;
end;
$$;

-- la propria lista dei desideri (Babbo Natale la scrive per chi non ha l'app)
create or replace function public.santa_set_wishlist(p_participant uuid, p_wishlist text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_santa uuid;
  v_user uuid;
  v_text text := left(btrim(coalesce(p_wishlist, '')), 500);
begin
  select santa_id, user_id into v_santa, v_user from secret_santa_participants where id = p_participant;
  if v_santa is null or not public.santa_visible(v_santa) then raise exception 'Partecipante non trovato'; end if;
  if not (v_user = auth.uid() or (v_user is null and public.santa_is_babbo(v_santa))) then
    raise exception 'Puoi modificare solo la tua lista dei desideri';
  end if;
  if v_text = '' then
    delete from secret_santa_wishes where participant_id = p_participant;
  else
    insert into secret_santa_wishes (participant_id, wishlist) values (p_participant, v_text)
    on conflict (participant_id) do update set wishlist = excluded.wishlist, updated_at = now();
  end if;
end;
$$;

-- passa il ruolo di Babbo Natale a un admin o mister (lo puo' fare Babbo Natale o un admin)
create or replace function public.santa_set_babbo(p_santa uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_team uuid;
begin
  select team_id into v_team from secret_santas where id = p_santa and season = public.current_santa_season();
  if v_team is null then raise exception 'Secret Santa non trovato'; end if;
  if not (public.santa_is_babbo(p_santa)
          or exists (select 1 from team_members where team_id = v_team and user_id = auth.uid() and status = 'active' and is_admin)) then
    raise exception 'Solo Babbo Natale o un admin possono cambiare Babbo Natale';
  end if;
  if not exists (select 1 from team_members where team_id = v_team and user_id = p_user and status = 'active'
                 and (is_admin or is_mister)) then
    raise exception 'Babbo Natale deve essere un admin o un mister della squadra';
  end if;
  update secret_santas set santa_user_id = p_user where id = p_santa;
  if p_user <> auth.uid() then
    insert into notifications (user_id, team_id, type, title, body, data)
    values (p_user, v_team, 'santa', 'Sei Babbo Natale!',
            'Ora organizzi tu il Secret Santa della squadra: apri MambApp per gestirlo.',
            jsonb_build_object('santa_id', p_santa));
  end if;
end;
$$;

-- annulla il Secret Santa di quest'anno
create or replace function public.santa_delete(p_santa uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_team uuid;
begin
  select team_id into v_team from secret_santas where id = p_santa and season = public.current_santa_season();
  if v_team is null then raise exception 'Secret Santa non trovato'; end if;
  if not (public.santa_is_babbo(p_santa)
          or exists (select 1 from team_members where team_id = v_team and user_id = auth.uid() and status = 'active' and is_admin)) then
    raise exception 'Solo Babbo Natale o un admin possono annullare il Secret Santa';
  end if;
  delete from secret_santas where id = p_santa;
end;
$$;

-- sorteggio: se possibile un unico giro casuale (niente coppie che si scambiano il
-- regalo), altrimenti qualsiasi abbinamento valido. Rispetta le esclusioni e, se
-- possibile, non ripete gli abbinamenti dell'anno prima. Notifica chi ha l'app.
create or replace function public.santa_draw(p_santa uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_team uuid := public.santa_require_babbo(p_santa);
  v_season int;
  v_redraw boolean;
  v_ids uuid[];
  v_keys text[];
  v_excl text[];
  v_prev text[];
  v_perm int[];
  n int;
  i int;
  g int;
  r int;
  attempt int;
  ok boolean := false;
  v_cycle boolean;
begin
  select season, draw_count > 0 into v_season, v_redraw from secret_santas where id = p_santa;

  select array_agg(id order by created_at, id),
         array_agg(coalesce(user_id::text, 'n:' || lower(btrim(display_name))) order by created_at, id)
    into v_ids, v_keys
  from secret_santa_participants where santa_id = p_santa;
  n := coalesce(array_length(v_ids, 1), 0);
  if n < 3 then raise exception 'Servono almeno 3 partecipanti per il sorteggio'; end if;

  select coalesce(array_agg(a::text || '|' || b::text), '{}') into v_excl
  from secret_santa_exclusions where santa_id = p_santa;

  -- abbinamenti dell'anno prima, per persona (account o nome)
  select coalesce(array_agg(coalesce(pg.user_id::text, 'n:' || lower(btrim(pg.display_name))) || '>'
                            || coalesce(pr.user_id::text, 'n:' || lower(btrim(pr.display_name)))), '{}')
    into v_prev
  from secret_santas s
  join secret_santa_assignments a on a.santa_id = s.id
  join secret_santa_participants pg on pg.id = a.giver_id
  join secret_santa_participants pr on pr.id = a.receiver_id
  where s.team_id = v_team and s.season = v_season - 1;

  -- 1) un unico giro senza ripetere l'anno prima  2) un unico giro
  -- 3) qualsiasi abbinamento valido senza ripetere l'anno prima  4) qualsiasi abbinamento valido
  -- (con poche persone e piu' esclusioni sulla stessa persona il giro unico puo' essere impossibile)
  for attempt in 1..4000 loop
    v_cycle := attempt <= 2000;
    select array_agg(x order by random()) into v_perm from generate_series(1, n) x;
    ok := true;
    for i in 1..n loop
      if v_cycle then
        g := v_perm[i];
        r := v_perm[i % n + 1];
      else
        g := i;
        r := v_perm[i];
      end if;
      if g = r
         or (least(v_ids[g], v_ids[r])::text || '|' || greatest(v_ids[g], v_ids[r])::text) = any(v_excl)
         or (attempt % 2000 between 1 and 1000 and (v_keys[g] || '>' || v_keys[r]) = any(v_prev)) then
        ok := false;
        exit;
      end if;
    end loop;
    exit when ok;
  end loop;
  if not ok then
    raise exception 'Non riesco a fare il sorteggio con queste esclusioni: prova a toglierne qualcuna';
  end if;

  delete from secret_santa_assignments where santa_id = p_santa;
  insert into secret_santa_assignments (giver_id, santa_id, receiver_id)
  select case when v_cycle then v_ids[v_perm[k]] else v_ids[k] end, p_santa,
         case when v_cycle then v_ids[v_perm[k % n + 1]] else v_ids[v_perm[k]] end
  from generate_series(1, n) k;
  update secret_santas set drawn_at = now(), draw_count = draw_count + 1 where id = p_santa;

  insert into notifications (user_id, team_id, type, title, body, data)
  select p.user_id, v_team, 'santa', 'Secret Santa',
         case when v_redraw then 'Il sorteggio è stato rifatto: apri MambApp per vedere il tuo nuovo abbinamento.'
              else 'Il sorteggio è fatto! Apri MambApp per scoprire a chi fai il regalo.' end,
         jsonb_build_object('santa_id', p_santa)
  from secret_santa_participants p where p.santa_id = p_santa and p.user_id is not null;
  return n;
end;
$$;

-- modifica manuale (emergenze): p_giver fa il regalo a p_receiver; chi lo
-- faceva prima a p_receiver prende il vecchio destinatario di p_giver (scambio)
create or replace function public.santa_set_assignment(p_giver uuid, p_receiver uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_santa uuid;
  v_old uuid;
  v_other uuid;
begin
  select santa_id into v_santa from secret_santa_participants where id = p_giver;
  if v_santa is null or not exists (select 1 from secret_santa_participants where id = p_receiver and santa_id = v_santa) then
    raise exception 'Partecipanti non validi';
  end if;
  perform public.santa_require_babbo(v_santa);
  if p_giver = p_receiver then raise exception 'Nessuno può fare il regalo a se stesso'; end if;
  select receiver_id into v_old from secret_santa_assignments where giver_id = p_giver;
  if v_old is null then raise exception 'Prima fai il sorteggio'; end if;
  if v_old = p_receiver then return; end if;
  select giver_id into v_other from secret_santa_assignments where santa_id = v_santa and receiver_id = p_receiver;
  if v_other = v_old then
    raise exception 'Con questo scambio % dovrebbe fare il regalo a sé: scegli un''altra persona',
      (select display_name from secret_santa_participants where id = v_other);
  end if;
  update secret_santa_assignments set receiver_id = p_receiver where giver_id = p_giver;
  update secret_santa_assignments set receiver_id = v_old where giver_id = v_other;
  perform public.santa_notify(p_giver, 'Secret Santa', 'Il tuo abbinamento è cambiato: apri MambApp per vederlo.');
  perform public.santa_notify(v_other, 'Secret Santa', 'Il tuo abbinamento è cambiato: apri MambApp per vederlo.');
end;
$$;

-- ---------------------------------------------------------------------
-- Pulizia notturna: fuori stagione si cancellano note, desideri ed esclusioni;
-- delle stagioni passate si tiene solo l'ultima (per non ripetere gli abbinamenti)
-- ---------------------------------------------------------------------
create or replace function public.santa_cleanup()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp := public.santa_now() at time zone 'Europe/Rome';
  v_current int := public.current_santa_season();
  -- ultima stagione iniziata
  v_last int := extract(year from v_local)::int - case when extract(month from v_local) = 12 then 0 else 1 end;
begin
  delete from secret_santas where season < v_last - case when v_current is null then 0 else 1 end;
  delete from secret_santa_wishes w using secret_santa_participants p, secret_santas s
   where p.id = w.participant_id and s.id = p.santa_id and s.season is distinct from v_current;
  delete from secret_santa_exclusions e using secret_santas s
   where s.id = e.santa_id and s.season is distinct from v_current;
  update secret_santas set notes = null, budget = null
   where season is distinct from v_current and (notes is not null or budget is not null);
end;
$$;

revoke execute on function public.santa_require_babbo(uuid), public.santa_reset_draw(uuid),
  public.santa_notify(uuid, text, text), public.santa_cleanup(), public.santa_participant_account_deleted()
  from public, anon, authenticated;
revoke execute on function public.santa_create(uuid), public.santa_update(uuid, text, date, text),
  public.santa_add_participant(uuid, uuid, text), public.santa_remove_participant(uuid),
  public.santa_link_participant(uuid, uuid), public.santa_set_exclusion(uuid, uuid, boolean),
  public.santa_set_wishlist(uuid, text), public.santa_set_babbo(uuid, uuid), public.santa_delete(uuid),
  public.santa_draw(uuid), public.santa_set_assignment(uuid, uuid) from public, anon;
grant execute on function public.santa_create(uuid), public.santa_update(uuid, text, date, text),
  public.santa_add_participant(uuid, uuid, text), public.santa_remove_participant(uuid),
  public.santa_link_participant(uuid, uuid), public.santa_set_exclusion(uuid, uuid, boolean),
  public.santa_set_wishlist(uuid, text), public.santa_set_babbo(uuid, uuid), public.santa_delete(uuid),
  public.santa_draw(uuid), public.santa_set_assignment(uuid, uuid), public.current_santa_season()
  to authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'mambapp-secret-santa-pulizia';
    perform cron.schedule('mambapp-secret-santa-pulizia', '20 3 * * *', 'select public.santa_cleanup()');
  end if;
end $$;
