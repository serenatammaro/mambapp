-- =====================================================================
-- Migrazione 023 - Secret Santa: liste dei desideri visibili ai partecipanti
--   Toccando un partecipante si vede la sua lista dei desideri. Prima la
--   vedevano solo chi doveva fargli il regalo e Babbo Natale.
--   Aggiornato anche il testo della notifica di invito.
-- Esegui una volta nel SQL Editor (dopo la 022). Non cancella dati.
-- =====================================================================

-- le liste dei desideri le vedono tutti i membri della squadra che vedono il Secret Santa
create or replace function public.santa_can_see_wish(p_participant uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from secret_santa_participants p
    where p.id = p_participant and public.santa_visible(p.santa_id)
  );
$$;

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
  select p.user_id, p_team, 'santa', 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedranno gli altri partecipanti.', jsonb_build_object('santa_id', v_id)
  from secret_santa_participants p where p.santa_id = v_id and p.user_id <> auth.uid();
  return v_id;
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
    perform public.santa_notify(v_id, 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedranno gli altri partecipanti.');
  end if;
  return v_id;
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
    perform public.santa_notify(p_participant, 'Secret Santa', 'Partecipi al Secret Santa della squadra! Se vuoi, scrivi la tua lista dei desideri: la vedranno gli altri partecipanti.');
  end if;
end;
$$;
