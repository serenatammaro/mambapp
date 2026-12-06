-- =====================================================================
-- Migrazione 011 - Ruolo "Giocatore" esplicito (combinabile con gli altri)
--   is_player = fa parte della rosa che gioca (es. Esattore + Giocatore).
--   Chi entra in squadra e' giocatore di default; gli attuali membri
--   diventano tutti giocatori (si puo' togliere a chi non gioca, es. il mister).
--   Lo cambiano admin e mister (gestione rosa); gli altri ruoli solo l'admin.
-- Esegui una volta nel SQL Editor (dopo la 010). Non cancella dati.
-- =====================================================================

alter table public.team_members add column if not exists is_player boolean not null default true;

grant update (status, jersey_number, position, is_admin, is_mister, is_esattore, is_player)
  on public.team_members to authenticated;
