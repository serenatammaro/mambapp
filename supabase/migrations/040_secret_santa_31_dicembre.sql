-- Migrazione 040 - Secret Santa disponibile solo a dicembre (fino al 31 dicembre, prima era fino al 6 gennaio)
-- Dal 1° gennaio il Secret Santa dell'anno prima non si vede piu' e non si puo' modificare.

create or replace function public.santa_season_at(p_ts timestamptz)
returns int language sql stable as $$
  select case
           when extract(month from l) = 12 then extract(year from l)::int
         end
  from (select p_ts at time zone 'Europe/Rome' as l) x;
$$;
