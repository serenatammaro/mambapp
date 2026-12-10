-- =====================================================================
-- MambApp - 034: togliere una persona dal Secret Santa senza rifare il sorteggio
--
-- Prima: togliere qualcuno dopo il sorteggio cancellava tutti gli abbinamenti.
-- Ora: chi faceva il regalo alla persona tolta lo fa a quella che lei aveva
-- (A -> X -> B diventa A -> B). Gli altri abbinamenti restano uguali e la
-- notifica arriva solo a chi cambia. Se A e B coincidono (A e X si facevano il
-- regalo a vicenda) o sono esclusi tra loro, si fa uno scambio con un'altra
-- coppia. Il sorteggio si azzera solo se non c'e' modo (o restano meno di 3).
--
-- Restituisce: 'none' (sorteggio non ancora fatto), 'kept' (abbinamenti
-- mantenuti), 'reset' (sorteggio da rifare).
-- =====================================================================

create or replace function public.santa_excluded(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from secret_santa_exclusions where a = least(p_a, p_b) and b = greatest(p_a, p_b));
$$;

drop function if exists public.santa_remove_participant(uuid);

create function public.santa_remove_participant(p_participant uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_santa uuid;
  v_drawn timestamptz;
  v_giver uuid;    -- A: faceva il regalo alla persona tolta
  v_recv uuid;     -- B: riceveva il regalo dalla persona tolta
  v_left int;
  v_c uuid;
  v_d uuid;
begin
  select santa_id into v_santa from secret_santa_participants where id = p_participant;
  if v_santa is null then raise exception 'Partecipante non trovato'; end if;
  perform public.santa_require_babbo(v_santa);
  select drawn_at into v_drawn from secret_santas where id = v_santa;

  if v_drawn is null then
    delete from secret_santa_participants where id = p_participant;
    return 'none';
  end if;

  select giver_id into v_giver from secret_santa_assignments where santa_id = v_santa and receiver_id = p_participant;
  select receiver_id into v_recv from secret_santa_assignments where giver_id = p_participant;
  select count(*) - 1 into v_left from secret_santa_participants where santa_id = v_santa;

  if v_giver is not null and v_recv is not null and v_left >= 3 then
    -- caso semplice: A -> B
    if v_giver <> v_recv and not public.santa_excluded(v_giver, v_recv) then
      update secret_santa_assignments set receiver_id = v_recv where giver_id = v_giver;
      delete from secret_santa_participants where id = p_participant;
      perform public.santa_notify(v_giver, 'Secret Santa', 'Il tuo abbinamento è cambiato: apri MambApp per vederlo.');
      return 'kept';
    end if;

    -- altrimenti: un'altra coppia C -> D diventa A -> D e C -> B
    select x.giver_id, x.receiver_id into v_c, v_d
    from secret_santa_assignments x
    where x.santa_id = v_santa
      and x.giver_id not in (p_participant, v_giver) and x.receiver_id not in (p_participant, v_giver)
      and x.giver_id <> v_recv
      and not public.santa_excluded(v_giver, x.receiver_id)
      and not public.santa_excluded(x.giver_id, v_recv)
    order by random()
    limit 1;
    if v_c is not null then
      -- prima si stacca la persona tolta (la sua riga se ne va col delete)
      update secret_santa_assignments set receiver_id = v_d where giver_id = v_giver;
      update secret_santa_assignments set receiver_id = v_recv where giver_id = v_c;
      delete from secret_santa_participants where id = p_participant;
      perform public.santa_notify(v_giver, 'Secret Santa', 'Il tuo abbinamento è cambiato: apri MambApp per vederlo.');
      perform public.santa_notify(v_c, 'Secret Santa', 'Il tuo abbinamento è cambiato: apri MambApp per vederlo.');
      return 'kept';
    end if;
  end if;

  delete from secret_santa_participants where id = p_participant;
  perform public.santa_reset_draw(v_santa);
  return 'reset';
end;
$$;

revoke execute on function public.santa_excluded(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.santa_remove_participant(uuid) from public, anon;
grant execute on function public.santa_remove_participant(uuid) to authenticated;
