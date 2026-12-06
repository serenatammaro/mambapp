-- =====================================================================
-- Migrazione 019 - "Contatta il team MambApp" (assistenza)
--   * chiunque abbia un account scrive un messaggio al team
--   * il super admin riceve una notifica, legge i messaggi nel pannello,
--     risponde (la risposta arriva come notifica) e li segna come risolti
-- Esegui una volta nel SQL Editor (dopo la 018). Non cancella dati.
-- =====================================================================

-- nuovo tipo di notifica: assistenza
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('fine', 'announcement', 'event', 'membership', 'support'));

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 5 and 2000),
  context text check (char_length(context) <= 100),
  created_at timestamptz not null default now(),
  reply text check (char_length(reply) <= 2000),
  replied_at timestamptz,
  resolved_at timestamptz
);
create index if not exists support_messages_created_idx on public.support_messages (created_at desc);

alter table public.support_messages enable row level security;
revoke all on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;

-- ognuno vede i propri messaggi, il super admin tutti
drop policy if exists "support_select" on public.support_messages;
create policy "support_select" on public.support_messages for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

-- Invio di un messaggio (context = da dove e' stato scritto, es. "La tua squadra")
create or replace function public.send_support_message(p_message text, p_context text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_username text;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;
  if char_length(trim(coalesce(p_message, ''))) < 5 then raise exception 'Scrivi almeno qualche parola'; end if;
  -- limite anti-spam: massimo 5 messaggi all'ora per persona
  if (select count(*) from support_messages where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Hai inviato molti messaggi: riprova tra un po''';
  end if;
  select username into v_username from profiles where id = auth.uid();

  insert into support_messages (user_id, message, context)
  values (auth.uid(), trim(p_message), nullif(trim(p_context), ''))
  returning id into v_id;

  insert into notifications (user_id, type, title, body, data)
  select p.id, 'support', 'Messaggio all''assistenza', v_username || ': ' || left(trim(p_message), 140),
         jsonb_build_object('support_id', v_id)
  from profiles p where p.is_super_admin;
  return v_id;
end;
$$;

-- Il super admin risponde (notifica all'utente) e/o segna come risolto
create or replace function public.admin_reply_support(p_id uuid, p_reply text default null, p_resolve boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  select * into r from support_messages where id = p_id for update;
  if r.id is null then raise exception 'Messaggio non trovato'; end if;

  if nullif(trim(p_reply), '') is not null then
    update support_messages set reply = trim(p_reply), replied_at = now() where id = p_id;
    if r.user_id is not null then
      insert into notifications (user_id, type, title, body, data)
      values (r.user_id, 'support', 'Risposta dal team MambApp', left(trim(p_reply), 500), jsonb_build_object('support_id', p_id));
    end if;
  end if;
  update support_messages set resolved_at = case when p_resolve then now() else null end where id = p_id;
end;
$$;

revoke execute on function public.send_support_message(text, text), public.admin_reply_support(uuid, text, boolean) from public, anon;
grant execute on function public.send_support_message(text, text), public.admin_reply_support(uuid, text, boolean) to authenticated;
