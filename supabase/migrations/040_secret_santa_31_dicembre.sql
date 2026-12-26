-- Migrazione 040 - Secret Santa:
-- 1) disponibile solo a dicembre (fino al 31 dicembre, prima era fino al 6 gennaio);
-- 2) le edizioni passate restano (liste dei desideri, abbinamenti, budget, data e note) e si possono
--    riaprire in sola lettura da Profilo -> "Cose passate". Fuori stagione si cancellano solo le esclusioni.
-- Le tabelle restano leggibili solo per l'edizione in corso (le versioni vecchie dell'app non cambiano):
-- le edizioni passate si leggono con le funzioni santa_archive() e santa_archive_detail().

create or replace function public.santa_season_at(p_ts timestamptz)
returns int language sql stable as $$
  select case
           when extract(month from l) = 12 then extract(year from l)::int
         end
  from (select p_ts at time zone 'Europe/Rome' as l) x;
$$;

-- Pulizia notturna: fuori stagione si cancellano solo le esclusioni (chi non doveva essere abbinato a chi)
create or replace function public.santa_cleanup()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_current int := public.current_santa_season();
begin
  delete from secret_santa_exclusions e using secret_santas s
   where s.id = e.santa_id and s.season is distinct from v_current;
end;
$$;
revoke execute on function public.santa_cleanup() from public, anon, authenticated;

-- Edizioni passate delle squadre di cui si fa parte, dalla piu' recente
create or replace function public.santa_archive()
returns table (id uuid, team_id uuid, team_name text, season int, participants int)
language sql stable security definer set search_path = public as $$
  select s.id, s.team_id, t.name, s.season,
         (select count(*)::int from secret_santa_participants p where p.santa_id = s.id)
  from secret_santas s
  join teams t on t.id = s.team_id
  where s.season is distinct from public.current_santa_season()
    and public.is_team_member(s.team_id)
  order by s.season desc, t.name;
$$;

-- Un'edizione passata: dettagli, partecipanti con le liste dei desideri, il proprio abbinamento
-- (chi l'ha organizzata li vede tutti, come durante l'edizione)
create or replace function public.santa_archive_detail(p_santa uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s secret_santas;
  v_me uuid;
  v_all boolean;
begin
  select * into s from secret_santas where id = p_santa;
  if s.id is null or s.season is not distinct from public.current_santa_season()
     or not public.is_team_member(s.team_id) then
    raise exception 'Secret Santa non trovato';
  end if;
  select id into v_me from secret_santa_participants where santa_id = s.id and user_id = auth.uid();
  v_all := s.santa_user_id is not distinct from auth.uid();
  return jsonb_build_object(
    'id', s.id,
    'team_id', s.team_id,
    'team_name', (select name from teams where id = s.team_id),
    'season', s.season,
    'budget', s.budget,
    'exchange_date', s.exchange_date,
    'notes', s.notes,
    'organizer', (select username from profiles where id = s.santa_user_id),
    'my_participant', v_me,
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'wishlist', w.wishlist)
                       order by p.display_name)
      from secret_santa_participants p
      left join secret_santa_wishes w on w.participant_id = p.id
      where p.santa_id = s.id), '[]'::jsonb),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object('giver', a.giver_id, 'receiver', a.receiver_id))
      from secret_santa_assignments a
      where a.santa_id = s.id and (v_all or a.giver_id = v_me)), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.santa_archive(), public.santa_archive_detail(uuid) from public, anon;
grant execute on function public.santa_archive(), public.santa_archive_detail(uuid) to authenticated;
