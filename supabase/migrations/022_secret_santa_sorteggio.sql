-- =====================================================================
-- Migrazione 022 - Secret Santa: sorteggio anche con esclusioni "strette"
--   Con poche persone e piu' esclusioni sulla stessa persona (es. 4 partecipanti,
--   2 esclusioni con Violetta) un unico giro e' impossibile: ora il sorteggio
--   prova prima il giro unico e, se non si puo', accetta qualsiasi abbinamento
--   valido (anche coppie che si scambiano il regalo).
-- Esegui una volta nel SQL Editor (dopo la 021). Non cancella dati.
-- =====================================================================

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
