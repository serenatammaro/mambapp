-- =====================================================================
-- Migrazione 020 - Predisposizione ai piani (per future funzioni a pagamento)
--   * ogni squadra ha un piano: 'free' (Gratuito), 'pro' (Pro) o
--     'founder' (Fondatori: TUTTE le funzioni, gratis per sempre)
--   * premium_features: elenco delle funzioni a pagamento e del piano minimo.
--     Oggi e' VUOTO: tutte le funzioni restano gratuite per tutti.
--   * team_has_feature(squadra, funzione): unico punto di controllo
--   * solo il super admin cambia il piano di una squadra
--   * Mambas parte con il piano Fondatori
-- Esegui una volta nel SQL Editor (dopo la 019). Non cancella dati.
-- =====================================================================

alter table public.teams add column if not exists plan text not null default 'free';
alter table public.teams drop constraint if exists teams_plan_check;
alter table public.teams add constraint teams_plan_check check (plan in ('free', 'pro', 'founder'));
alter table public.teams add column if not exists plan_changed_at timestamptz;

-- il piano NON e' tra le colonne modificabili dagli admin di squadra
grant update (name, sport, colors, logo_url, is_public) on public.teams to authenticated;

-- Funzioni a pagamento (esempio futuro: insert into premium_features values ('stats', 'pro', 'Statistiche avanzate'))
create table if not exists public.premium_features (
  feature text primary key check (feature ~ '^[a-z_]{2,40}$'),
  min_plan text not null default 'pro' check (min_plan in ('pro')),
  description text
);
alter table public.premium_features enable row level security;
revoke all on public.premium_features from anon, authenticated;
grant select on public.premium_features to authenticated;
drop policy if exists "premium_features_read" on public.premium_features;
create policy "premium_features_read" on public.premium_features for select to authenticated using (true);

-- Unico punto di controllo: la squadra puo' usare questa funzione?
--   Fondatori: sempre si'. Funzione non in elenco: gratuita per tutti.
--   Altrimenti serve almeno il piano indicato.
create or replace function public.team_has_feature(p_team uuid, p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when t.plan = 'founder' then true
    when f.feature is null then true
    when f.min_plan = 'pro' then t.plan = 'pro'
    else false
  end
  from teams t
  left join premium_features f on f.feature = p_feature
  where t.id = p_team;
$$;

-- Il super admin cambia il piano di una squadra
create or replace function public.admin_set_team_plan(p_team uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Riservato al super admin'; end if;
  if p_plan not in ('free', 'pro', 'founder') then raise exception 'Piano non valido'; end if;
  update teams set plan = p_plan, plan_changed_at = now() where id = p_team;
  if not found then raise exception 'Squadra non trovata'; end if;
end;
$$;

revoke execute on function public.admin_set_team_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_team_plan(uuid, text), public.team_has_feature(uuid, text) to authenticated;

-- Mambas: piano Fondatori (tutte le funzioni gratis per sempre)
update public.teams set plan = 'founder', plan_changed_at = now() where lower(trim(name)) = 'mambas';
