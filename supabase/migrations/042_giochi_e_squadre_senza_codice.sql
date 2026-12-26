-- 042: gruppi per un gioco di carte specifico e creazione delle squadre senza codice.
--
-- 1) Lo "sport" di un gruppo di carte può essere il gioco: briscola, scopa, scala 40
--    ('carte' resta per i gruppi che giocano a più giochi e scelgono il gioco a ogni partita).
-- 2) Chiunque può creare fino a 5 squadre o gruppi senza codice di creazione (nascono nel piano
--    gratuito). Oltre le 5 serve un codice, come prima. Il super admin non ha limiti.

alter table public.teams drop constraint if exists teams_sport_check;
alter table public.teams add constraint teams_sport_check
  check (sport in ('calcio5', 'calcio7', 'calcio8', 'calcio11', 'basket5', 'basket3',
                   'carte', 'briscola', 'scopa', 'scala40'));

create or replace function public.create_team(p_name text, p_sport text, p_colors text[] default '{}', p_creation_code text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_team uuid;
  v_code text := upper(trim(coalesce(p_creation_code, '')));
  v_created int;
begin
  if auth.uid() is null then raise exception 'Non autenticato'; end if;

  if not public.is_super_admin() then
    if v_code = '' then
      -- una persona alla volta: due creazioni nello stesso istante non superano il limite
      perform pg_advisory_xact_lock(hashtext('create_team:' || auth.uid()::text));
      select count(*) into v_created from teams where created_by = auth.uid();
      if v_created >= 5 then
        raise exception 'Hai già creato 5 squadre o gruppi: per crearne altri serve un codice di creazione';
      end if;
    else
      -- blocca la riga del codice: due persone non possono usarlo nello stesso istante
      perform 1 from team_creation_codes where code = v_code and used_at is null for update;
      if not found then raise exception 'Codice di creazione non valido o già usato'; end if;
    end if;
  end if;

  insert into teams (name, sport, colors, invite_code, created_by)
  values (p_name, p_sport, coalesce(p_colors, '{}'),
          upper(encode(extensions.gen_random_bytes(4), 'hex')), auth.uid())
  returning id into v_team;
  insert into team_members (team_id, user_id, status, is_admin, is_mister, is_esattore)
  values (v_team, auth.uid(), 'active', true, true, true);

  if v_code <> '' then
    update team_creation_codes
       set used_by = auth.uid(), used_team = v_team, used_at = now()
     where code = v_code and used_at is null;
  end if;
  return v_team;
end;
$$;

revoke execute on function public.create_team(text, text, text[], text) from public, anon;
grant execute on function public.create_team(text, text, text[], text) to authenticated;
