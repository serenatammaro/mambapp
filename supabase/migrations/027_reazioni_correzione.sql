-- =====================================================================
-- Migrazione 027 - Correzione reazioni in bacheca (URGENTE dopo la 026)
--   Con la 026 la tabella delle reazioni collegava messaggi e profili:
--   l'API non sapeva piu' quale collegamento usare per l'autore del
--   messaggio e la bacheca non si caricava. Ora le reazioni puntano
--   all'account (auth.users) invece che al profilo: il collegamento
--   ambiguo sparisce. Si cancellano comunque con l'account.
-- Esegui una volta nel SQL Editor (dopo la 026). Non cancella dati.
-- =====================================================================

alter table public.announcement_reactions drop constraint if exists announcement_reactions_user_id_fkey;
alter table public.announcement_reactions add constraint announcement_reactions_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete cascade;

-- l'API rilegge subito la struttura delle tabelle
notify pgrst, 'reload schema';
