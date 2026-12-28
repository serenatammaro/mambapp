// Test di schema e permessi MambApp su PGlite (Postgres in memoria) con stub dell'ambiente Supabase.
// Uso: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readdirSync, readFileSync } from 'node:fs';

const MIGRATIONS_DIR = new URL('../migrations/', import.meta.url);
const migrations = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();

async function newDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema extensions; create schema net;
    create extension pgcrypto schema extensions;
    create table auth.users (id uuid primary key default gen_random_uuid(), email varchar(255), raw_user_meta_data jsonb,
      email_confirmed_at timestamptz, email_change text default '', email_change_token_new text default '',
      created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz);
    create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users(id) on delete cascade,
      provider text, provider_id text, identity_data jsonb, updated_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table net.calls (id serial, url text, body jsonb);
    create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.calls(url, body) values (url, body) returning id $$;
    grant usage on schema public, auth, extensions, net to anon, authenticated;
    grant execute on all functions in schema auth to anon, authenticated;
    grant select, insert on net.calls to authenticated; grant usage on sequence net.calls_id_seq to authenticated;
    -- stub di Supabase Storage
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid default auth.uid());
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    grant select on storage.buckets to anon, authenticated;
    grant execute on all functions in schema storage to anon, authenticated;
  `);
  return db;
}
const applyMigration = (db, file) =>
  db.exec(readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8').replace(/^create extension.*$/gm, ''));

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fails++; };

function helpers(db) {
  async function as(user, q, params) {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`);
    try { return await db.query(q, params); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
  }
  const denied = async (user, q, params) => { try { await as(user, q, params); return false; } catch (e) { return e.message; } };
  const count = async (user, q, params) => (await as(user, q, params)).rows[0].c;
  const mk = async (name) => {
    const id = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [`${name}@x.it`, { username: name }])).rows[0].id;
    await db.query(`insert into auth.identities (user_id, provider, provider_id, identity_data) values ($1::uuid, 'email', $2, $3)`, [id, String(id), { sub: id, email: `${name}@x.it` }]);
    return id;
  };
  return { as, denied, count, mk };
}

// =====================================================================
// A. Migrazione di un database esistente (v1 -> ultima versione)
// =====================================================================
console.log('\n— Migrazione da dati esistenti —');
{
  const db = await newDb();
  const { as, mk } = helpers(db);
  await applyMigration(db, migrations[0]);
  const a = await mk('vecchio_admin'), p = await mk('vecchio_gioc');
  const team = (await as(a, `select create_team('Vecchia', 'calcio5') id`)).rows[0].id;
  const code = (await db.query('select invite_code from teams')).rows[0].invite_code;
  await as(p, `select join_team($1)`, [code]);
  await as(a, `update team_members set status='active' where user_id=$1`, [p]);
  await as(a, `insert into fines (team_id,user_id,reason,amount,created_by) values ($1,$2,'Ritardo',5,$3)`, [team, p, a]);
  for (const m of migrations.slice(1)) await applyMigration(db, m);
  const rows = (await db.query(`select user_id, is_admin, is_mister, is_esattore from team_members`)).rows;
  const ra = rows.find((r) => r.user_id === a), rp = rows.find((r) => r.user_id === p);
  ok(ra.is_admin && ra.is_mister && ra.is_esattore, 'il vecchio admin ottiene admin+mister+esattore');
  ok(!rp.is_admin && !rp.is_mister && !rp.is_esattore, 'il vecchio giocatore resta senza ruoli');
  ok((await db.query(`select count(*)::int c from fines`)).rows[0].c === 1, 'i dati esistenti sono conservati');
}

// =====================================================================
// B. Installazione da zero: tutte le migrazioni + tutti i permessi
// =====================================================================
console.log('\n— Installazione completa —');
const db = await newDb();
for (const m of migrations) await applyMigration(db, m);
ok(true, `migrazioni applicate: ${migrations.join(', ')}`);
const { as, denied, count, mk } = helpers(db);

// --- utenti e registrazione ---
const admin = await mk('presidente'), mister = await mk('mister_rossi'), esattore = await mk('cassiera'),
  p1 = await mk('bomber_10'), p2 = await mk('portiera1'), outsider = await mk('intruso');
ok((await db.query('select count(*)::int c from profiles')).rows[0].c === 6, 'profili creati dal trigger');
ok(await db.query(`insert into auth.users (email, raw_user_meta_data) values ('z@x.it', '{"username":"a b"}')`).then(() => false, () => true), 'username non valido rifiutato');
ok((await as(null, `select username_available('presidente') a`)).rows[0].a === false, 'username_available (anon) funziona');
ok(!!(await denied(null, `select * from fines`)), 'anon non legge le tabelle');

// --- squadra e ingresso ---
// --- codici di creazione squadra ---
ok(!!(await denied(admin, `select create_team('Codice falso', 'calcio5', '{}', 'SQ-FALSO')`)), 'codice inesistente rifiutato');
ok(!!(await denied(admin, `select admin_create_team_code('x')`)), 'solo il super admin genera codici');
await db.query(`insert into team_creation_codes (code, note) values ('SQ-TEST0001', 'Mambas'), ('SQ-TEST0002', 'Rossoblu')`);
ok((await count(admin, `select count(*)::int c from team_creation_codes`)) === 0, 'gli utenti non vedono i codici');
const team = (await as(admin, `select create_team('Mambas', 'calcio5', '{}', ' sq-test0001 ') id`)).rows[0].id;
const usedCode = (await db.query(`select used_by, used_team from team_creation_codes where code='SQ-TEST0001'`)).rows[0];
ok(usedCode.used_by === admin && usedCode.used_team === team, 'codice valido: squadra creata e codice segnato come usato');
ok(!!(await denied(p1, `select create_team('Riuso', 'calcio5', '{}', 'SQ-TEST0001')`)), 'un codice si usa una volta sola');
const code = (await db.query('select invite_code from teams where id=$1', [team])).rows[0].invite_code;
ok(/^[0-9A-F]{8}$/.test(code), `codice invito generato (${code})`);
const creator = (await db.query(`select * from team_members where user_id=$1`, [admin])).rows[0];
ok(creator.is_admin && creator.is_mister && creator.is_esattore, 'chi crea la squadra ha tutti i ruoli');

for (const u of [mister, esattore, p1, p2]) await as(u, `select join_team($1)`, [code.toLowerCase()]);
ok((await count(p1, `select count(*)::int c from events`)) === 0, 'in attesa: non vede eventi');
ok((await count(p1, `select count(*)::int c from teams`)) === 1, 'in attesa: vede il nome della squadra');
ok((await count(admin, `select count(*)::int c from notifications where type='membership'`)) === 4, 'admin notificato delle richieste');
await as(p1, `update team_members set status='active' where user_id=$1`, [p1]);
ok((await db.query(`select status from team_members where user_id=$1`, [p1])).rows[0].status === 'pending', 'chi è in attesa non si auto-approva');
ok(!!(await denied(outsider, `select join_team('XXXX')`)), 'codice errato rifiutato');

await as(admin, `update team_members set status='active' where team_id=$1 and status='pending'`, [team]);
await as(admin, `update team_members set is_mister=true where user_id=$1`, [mister]);
await as(admin, `update team_members set is_esattore=true where user_id=$1`, [esattore]);
// l'admin cede i ruoli tecnici: resta solo admin
await as(admin, `update team_members set is_mister=false, is_esattore=false where user_id=$1`, [admin]);

// --- inviti personali ---
const guest = await mk('ospite_1'), guest2 = await mk('ospite_2');
const inv = (await as(admin, `select create_team_invite($1, 'Giulia') c`, [team])).rows[0].c;
ok(/^IN-[0-9A-F]{8}$/.test(inv), `l'admin genera un invito personale (${inv})`);
const invM = (await as(mister, `select create_team_invite($1, 'Marta') c`, [team])).rows[0].c;
ok(!!invM, 'anche il mister genera inviti');
ok(!!(await denied(p1, `select create_team_invite($1, 'x')`, [team])), 'un giocatore non genera inviti');
ok(!!(await denied(outsider, `select create_team_invite($1, 'x')`, [team])), 'un esterno non genera inviti');
ok((await count(p1, `select count(*)::int c from team_invites`)) === 0, 'i giocatori non vedono gli inviti');
ok((await count(mister, `select count(*)::int c from team_invites`)) === 2, 'admin e mister vedono gli inviti');
await as(guest, `select join_team($1)`, [inv.toLowerCase()]);
const usedInv = (await db.query(`select used_by, used_at from team_invites where code=$1`, [inv])).rows[0];
ok(usedInv.used_by === guest && !!usedInv.used_at, 'invito usato: si vede da chi e quando');
ok((await db.query(`select status from team_members where user_id=$1`, [guest])).rows[0].status === 'pending', "chi usa l'invito resta da approvare");
ok(!!(await denied(guest2, `select join_team($1)`, [inv])), 'un invito si usa una volta sola');
await as(admin, `delete from team_invites where code=$1`, [inv]);
ok((await db.query(`select count(*)::int c from team_invites where code=$1`, [inv])).rows[0].c === 1, 'un invito usato resta nello storico');
await as(admin, `delete from team_invites where code=$1`, [invM]);
ok((await db.query(`select count(*)::int c from team_invites where code=$1`, [invM])).rows[0].c === 0, 'un invito non usato si può revocare');
ok(!!(await denied(guest2, `select join_team($1)`, [invM])), 'un invito revocato non funziona');
await db.query(`delete from team_members where user_id=$1`, [guest]);

// --- ruoli ---
ok(!!(await denied(p1, `update team_members set is_admin=true where user_id=$1`, [p1])) ||
   !(await db.query(`select is_admin from team_members where user_id=$1`, [p1])).rows[0].is_admin, 'giocatore non si dà ruoli');
ok(!!(await denied(mister, `update team_members set is_esattore=true where user_id=$1`, [mister])), 'il mister non assegna ruoli');
ok(!!(await denied(p1, `update profiles set is_super_admin=true where id=$1`, [p1])), 'nessuno si dà super admin');
ok(!!(await denied(admin, `delete from team_members where user_id=$1`, [admin])), 'ultimo admin non può uscire');
ok(!!(await denied(admin, `update team_members set is_admin=false where user_id=$1`, [admin])), 'ultimo admin non può togliersi il ruolo');

// --- rosa: admin e mister ---
await as(mister, `update team_members set jersey_number=10, position='attaccante' where user_id=$1`, [p1]);
ok((await db.query(`select jersey_number from team_members where user_id=$1`, [p1])).rows[0].jersey_number === 10, 'il mister gestisce la rosa');
ok((await db.query(`select bool_and(is_player) ok from team_members where team_id=$1`, [team])).rows[0].ok === true, 'i membri sono giocatori di default');
await as(mister, `update team_members set is_player=false where user_id=$1`, [mister]);
ok((await db.query(`select is_player from team_members where user_id=$1`, [mister])).rows[0].is_player === false, 'il mister può togliersi dalla rosa dei giocatori');
await as(p1, `update team_members set is_player=false where user_id=$1`, [p2]);
ok((await db.query(`select is_player from team_members where user_id=$1`, [p2])).rows[0].is_player === true, 'un giocatore non cambia il ruolo giocatore di altri');
await as(esattore, `update team_members set jersey_number=99 where user_id=$1`, [p1]);
ok((await db.query(`select jersey_number from team_members where user_id=$1`, [p1])).rows[0].jersey_number === 10, "l'esattore non gestisce la rosa");
ok(!!(await denied(mister, `delete from team_members where user_id=$1`, [admin])), "il mister non può rimuovere l'admin");
ok((await count(p1, `select count(*)::int c from team_members where team_id=$1`, [team])) === 5, 'membro attivo vede la rosa');
ok((await count(outsider, `select count(*)::int c from team_members`)) === 0, 'esterno non vede la rosa');
ok((await count(outsider, `select count(*)::int c from profiles`)) === 1, 'esterno vede solo il proprio profilo');

// --- multe: solo esattore ---
const fine = (u, target) => as(u, `insert into fines (team_id,user_id,reason,amount,created_by) values ($1,$2,'Ritardo',5,$3)`, [team, target, u]);
ok(await fine(admin, p1).then(() => false, () => true), "l'admin NON può dare multe");
ok(await fine(mister, p1).then(() => false, () => true), 'il mister NON può dare multe');
ok(await fine(p2, p1).then(() => false, () => true), 'il giocatore NON può dare multe');
await fine(esattore, p1);
ok(await fine(esattore, outsider).then(() => false, () => true), 'multa a non-membro rifiutata');
ok((await count(p1, `select count(*)::int c from notifications where type='fine'`)) === 1, 'notifica multa al giocatore');
ok((await count(p2, `select count(*)::int c from fines`)) === 1, 'tutti vedono la cassa multe');
ok((await count(outsider, `select count(*)::int c from fines`)) === 0, 'esterno non vede multe');
await as(admin, `update fines set paid=true`);
await as(p1, `update fines set paid=true`);
ok((await db.query(`select paid from fines`)).rows[0].paid === false, 'solo esattore segna pagato (admin e giocatore no)');
await as(esattore, `update fines set paid=true, paid_at=now()`);
ok((await db.query(`select paid from fines`)).rows[0].paid === true, "l'esattore segna pagato");
ok(!!(await denied(admin, `insert into fine_rules (team_id,reason,amount) values ($1,'Ritardo',2)`, [team])), "tariffario: l'admin non lo modifica");
await as(esattore, `insert into fine_rules (team_id,reason,amount) values ($1,'Ritardo',2)`, [team]);
ok((await count(p1, `select count(*)::int c from fine_rules`)) === 1, "tariffario gestito dall'esattore e visibile a tutti");
ok((await count(p2, `select count(*)::int c from notifications where type='fine'`)) === 0, 'notifiche private per utente');

// --- calendario: admin e mister; convocazioni: solo mister ---
const newEvent = (u) =>
  as(u, `insert into events (team_id,type,title,starts_at,created_by) values ($1,'match','Partita',now()+interval '1 day',$2) returning id`, [team, u]);
const evAdmin = (await newEvent(admin)).rows[0].id;
ok(!!evAdmin, "l'admin crea eventi");
const ev = (await newEvent(mister)).rows[0].id;
ok(!!ev, 'il mister crea eventi');
ok(await newEvent(esattore).then(() => false, () => true), "l'esattore non crea eventi");
ok(await newEvent(p1).then(() => false, () => true), 'il giocatore non crea eventi');
ok(!!(await denied(admin, `insert into event_attendance (event_id,user_id) values ($1,$2)`, [ev, p1])), "l'admin NON convoca");
await as(mister, `insert into event_attendance (event_id,user_id) values ($1,$2),($1,$3)`, [ev, p1, p2]);
ok((await count(p1, `select count(*)::int c from notifications where type='event'`)) === 1, 'notifica convocazione');
await as(p1, `update event_attendance set response='yes', responded_at=now() where event_id=$1 and user_id=$2`, [ev, p1]);
await as(p1, `update event_attendance set response='no' where event_id=$1 and user_id=$2`, [ev, p2]);
const r = (await db.query(`select user_id, response from event_attendance`)).rows;
ok(r.find((x) => x.user_id === p1).response === 'yes', 'giocatore conferma la propria presenza');
ok(r.find((x) => x.user_id === p2).response === 'pending', 'giocatore non risponde per altri');
await as(admin, `delete from event_attendance where event_id=$1`, [ev]);
ok((await db.query(`select count(*)::int c from event_attendance`)).rows[0].c === 2, "l'admin non rimuove convocazioni");
await as(admin, `delete from events where id=$1`, [evAdmin]);
ok((await db.query(`select count(*)::int c from events where id=$1`, [evAdmin])).rows[0].c === 0, "l'admin elimina eventi");

// --- presenza effettiva e statistiche ---
{
  const past = async (types, days) => (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,$2,'Passato',now()-make_interval(days=>$3),$4) returning id`, [team, types, days, mister])).rows[0].id;
  const t1 = await past('{training}', 3), t2 = await past('{training}', 10), m1 = await past('{match}', 5);
  for (const e of [t1, t2, m1]) await as(mister, `insert into event_attendance (event_id,user_id) values ($1,$2),($1,$3)`, [e, p1, p2]);
  await db.query(`update event_attendance set response='yes' where event_id = any($1)`, [[t1, t2, m1]]);
  await db.query(`update event_attendance set response='no' where event_id=$1 and user_id=$2`, [t2, p2]);
  await db.query(`update teams set plan='free' where id=$1`, [team]);
  ok(/piani Base/.test(await denied(mister, `select * from attendance_stats($1)`, [team])), 'squadra Gratuita: niente statistiche');
  ok(/piani Base/.test(await denied(mister, `select set_attendance_outcome($1,$2,'absent')`, [t1, p1])), 'squadra Gratuita: niente correzione presenze');
  ok(/piani Base/.test(await denied(p1, `select * from attendance_team_summary($1)`, [team])), 'squadra Gratuita: niente media squadra');
  await db.query(`update teams set plan='base' where id=$1`, [team]);
  ok((await as(mister, `select * from attendance_stats($1)`, [team])).rows.length === 2, 'squadra Base: statistiche disponibili');
  await db.query(`update teams set plan='pro' where id=$1`, [team]);
  ok((await as(mister, `select * from attendance_stats($1)`, [team])).rows.length === 2, 'squadra Pro: statistiche disponibili');
  await db.query(`update teams set plan='founder' where id=$1`, [team]);
  ok(!!(await denied(p1, `update event_attendance set response='no' where event_id=$1 and user_id=$2`, [t1, p1])), 'a evento iniziato il giocatore non cambia risposta');
  ok(!!(await denied(p1, `update event_attendance set outcome='present' where event_id=$1 and user_id=$2`, [t1, p1])), 'il giocatore non si corregge la presenza');
  ok(!!(await denied(p1, `select set_attendance_outcome($1,$2,'absent')`, [t1, p2])), 'il giocatore non corregge le presenze altrui');
  ok(!!(await denied(esattore, `select set_attendance_outcome($1,$2,'absent')`, [t1, p1])), "l'esattore non corregge le presenze");
  await as(admin, `select set_attendance_outcome($1,$2,'absent','avvisato all''ultimo')`, [t1, p1]);
  const o = (await db.query(`select outcome, outcome_note, outcome_by from event_attendance where event_id=$1 and user_id=$2`, [t1, p1])).rows[0];
  ok(o.outcome === 'absent' && o.outcome_note === "avvisato all'ultimo" && o.outcome_by === admin, "l'admin segna assente con nota (si vede chi)");
  ok((await count(p1, `select count(*)::int c from notifications where title='Presenza aggiornata' and body like '%avvisato%'`)) === 1, 'il giocatore riceve la notifica');
  await as(mister, `select set_attendance_outcome($1,$2,'withdrew','pacco')`, [m1, p2]);
  const fut = (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{training}','Futuro',now()+interval '3 days',$2) returning id`, [team, mister])).rows[0].id;
  await as(mister, `insert into event_attendance (event_id,user_id) values ($1,$2)`, [fut, p1]);
  ok(!!(await denied(mister, `select set_attendance_outcome($1,$2,'absent')`, [fut, p1])), 'non si segna la presenza di un evento tra 3 giorni');
  await db.query(`delete from events where id=$1`, [fut]);
  ok(!!(await denied(mister, `select set_attendance_outcome($1,$2,'boh')`, [t1, p1])), 'valore non valido rifiutato');
  const stats = async (u, types) => (await as(u, `select * from attendance_stats($1,$2)`, [team, types])).rows;
  const tr = await stats(mister, ['training']);
  const s1 = tr.find((x) => x.user_id === p1), s2 = tr.find((x) => x.user_id === p2);
  ok(s1.convocations === 2 && s1.present === 1 && s1.absent === 1, 'statistiche allenamenti: presente 1, assente segnato 1');
  ok(s2.present === 1 && s2.declined === 1, 'statistiche: "non ci sono" conta come non disponibile');
  const mt = await stats(mister, ['match', 'friendly']);
  ok(mt.find((x) => x.user_id === p2).withdrew === 1 && mt.find((x) => x.user_id === p1).present === 1, 'statistiche partite: ritiro all’ultimo');
  const mine = await stats(p1, null);
  ok(mine.length === 1 && mine[0].user_id === p1 && mine[0].convocations === 3, 'il giocatore vede solo le proprie statistiche');
  ok(!!(await denied(outsider, `select * from attendance_stats($1)`, [team])), 'gli esterni non vedono le statistiche');
  const avg = (await as(p1, `select * from attendance_team_summary($1,$2)`, [team, ['training']])).rows[0];
  ok(avg.players === 2 && avg.convocations === 4 && avg.present === 2 && avg.absent === 1 && avg.declined === 1, 'media squadra: totali di tutta la squadra, visibili anche al giocatore');
  ok(!!(await denied(outsider, `select * from attendance_team_summary($1)`, [team])), 'gli esterni non vedono la media');
  // --- presenze passate ---
  const entries = (list) => JSON.stringify(list);
  ok(!!(await denied(p1, `select record_past_attendance($1,'training',current_date-20,$2)`, [team, entries([{ user_id: p1, status: 'present' }])])), 'il giocatore non registra presenze passate');
  ok(!!(await denied(mister, `select record_past_attendance($1,'training',current_date,$2)`, [team, entries([{ user_id: p1, status: 'present' }])])), 'solo date passate');
  const notesBefore = (await db.query(`select count(*)::int c from notifications where title='Nuova convocazione'`)).rows[0].c;
  const pe = (await as(mister, `select record_past_attendance($1,'training',current_date-20,$2) id`, [team, entries([
    { user_id: p1, status: 'present' }, { user_id: p2, status: 'withdrew', note: 'febbre' }])])).rows[0].id;
  const pev = (await db.query(`select title, types, is_public from events where id=$1`, [pe])).rows[0];
  ok(pev.title === 'Allenamento' && pev.types[0] === 'training' && pev.is_public === false, 'presenze passate: creato l’allenamento di quel giorno');
  ok((await db.query(`select count(*)::int c from notifications where title='Nuova convocazione'`)).rows[0].c === notesBefore, 'nessuna notifica di convocazione per eventi passati');
  const pe2 = (await as(admin, `select record_past_attendance($1,'training',current_date-20,$2) id`, [team, entries([{ user_id: p2, status: 'declined' }])])).rows[0].id;
  ok(pe2 === pe, 'stesso giorno e tipo: si aggiorna lo stesso evento');
  const st = (await as(mister, `select * from attendance_stats($1,$2,now()-interval '25 days',now()-interval '15 days')`, [team, ['training']])).rows;
  ok(st.find((x) => x.user_id === p1).present === 1 && st.find((x) => x.user_id === p2).declined === 1, 'presenze passate contate nelle statistiche');
  await as(mister, `select record_past_attendance($1,'training',current_date-20,$2)`, [team, entries([{ user_id: p2, status: 'remove' }])]);
  ok((await db.query(`select count(*)::int c from event_attendance where event_id=$1`, [pe])).rows[0].c === 1, 'si può togliere una persona');
  ok(!!(await denied(mister, `select record_past_attendance($1,'training',current_date-20,$2)`, [team, entries([{ user_id: outsider, status: 'present' }])])), 'solo persone della squadra');
  await db.query(`delete from events where id=$1`, [pe]);
  // --- risultati e marcatori ---
  const sc = (list) => JSON.stringify(list);
  ok(!!(await denied(mister, `select set_event_result($1,2,1,'[]')`, [t1])), 'niente risultato per gli allenamenti');
  ok(!!(await denied(p1, `select set_event_result($1,3,1,$2)`, [m1, sc([{ user_id: p1, goals: 2 }])])), 'il giocatore non inserisce il risultato');
  ok(/più del punteggio/.test(await denied(mister, `select set_event_result($1,1,0,$2)`, [m1, sc([{ user_id: p1, goals: 2 }])])), 'marcatori oltre i gol fatti rifiutati');
  ok(!!(await denied(mister, `select set_event_result($1,3,1,$2)`, [m1, sc([{ user_id: outsider, goals: 1 }])])), 'marcatori solo della squadra');
  await as(mister, `select set_event_result($1,3,1,$2)`, [m1, sc([{ user_id: p1, goals: 2 }, { user_id: p2, goals: 0 }])]);
  const res = (await as(p1, `select goals_for, goals_against from events where id=$1`, [m1])).rows[0];
  ok(res.goals_for === 3 && res.goals_against === 1, 'risultato salvato e visibile alla squadra');
  ok((await count(p2, `select count(*)::int c from event_goals where event_id=$1 and user_id=$2 and goals=2`, [m1, p1])) === 1, 'marcatori visibili alla squadra (chi ha 0 gol non compare)');
  ok((await count(outsider, `select count(*)::int c from event_goals`)) === 0, 'gli esterni non vedono i marcatori');
  ok(!!(await denied(p1, `insert into event_goals (event_id,user_id,team_id,goals) values ($1,$2,$3,5)`, [m1, p1, team])), 'i gol non si scrivono direttamente');
  const pm = (await as(mister, `select record_past_match($1,'friendly',current_date-10,'Amichevole','Sporting',4,2,$2,$3) id`, [team,
    entries([{ user_id: p1, status: 'present' }, { user_id: p2, status: 'present' }]), sc([{ user_id: p2, goals: 3 }])])).rows[0].id;
  const pmv = (await db.query(`select types, opponent, goals_for, goals_against from events where id=$1`, [pm])).rows[0];
  ok(pmv.types[0] === 'friendly' && pmv.opponent === 'Sporting' && pmv.goals_for === 4 && pmv.goals_against === 2, 'import amichevole: evento con avversario e risultato');
  ok((await db.query(`select count(*)::int c from event_attendance where event_id=$1`, [pm])).rows[0].c === 2, 'import amichevole: presenze salvate');
  const pm2 = (await as(mister, `select record_past_match($1,'match',current_date-11,'1^ giornata','Marca',1,7,'[]','[]') id`, [team])).rows[0].id;
  ok((await db.query(`select title from events where id=$1`, [pm2])).rows[0].title === '1^ giornata', 'import partita senza presenze: evento con titolo');
  ok(!!(await denied(p1, `select record_past_match($1,'match',current_date-12,null,null,1,0,'[]','[]')`, [team])), 'il giocatore non importa partite');
  await as(mister, `select set_event_result($1,null,null)`, [pm]);
  ok((await db.query(`select count(*)::int c from event_goals where event_id=$1`, [pm])).rows[0].c === 0, 'togliendo il risultato spariscono i marcatori');
  await db.query(`delete from events where id = any($1)`, [[pm, pm2]]);
  // --- basket: punteggi alti, ruoli e sport nuovi ---
  await as(mister, `select set_event_result($1,98,87,$2)`, [m1, sc([{ user_id: p1, goals: 41 }])]);
  ok((await db.query(`select goals_for from events where id=$1`, [m1])).rows[0].goals_for === 98, 'basket: punteggio oltre 99');
  ok(!!(await denied(mister, `select set_event_result($1,251,80)`, [m1])), 'punteggio oltre 250 rifiutato');
  await as(mister, `select set_event_result($1,3,1,$2)`, [m1, sc([{ user_id: p1, goals: 2 }])]);
  await db.query(`update teams set sport='basket5' where id=$1`, [team]);
  await db.query(`update team_members set position='ala_grande' where team_id=$1 and user_id=$2`, [team, p1]);
  ok((await db.query(`select position from team_members where team_id=$1 and user_id=$2`, [team, p1])).rows[0].position === 'ala_grande', 'basket: ruolo ala grande');
  ok(!!(await db.query(`update teams set sport='pallanuoto' where id=$1`, [team]).then(() => null, (e) => e.message)), 'sport sconosciuto rifiutato');
  await db.query(`update team_members set position=null where team_id=$1 and user_id=$2`, [team, p1]);
  await db.query(`update teams set sport='calcio5' where id=$1`, [team]);
  await as(mister, `select set_attendance_outcome($1,$2,null)`, [t1, p1]);
  ok((await stats(mister, ['training'])).find((x) => x.user_id === p1).present === 2, 'correzione annullata: torna la risposta del giocatore');
  await db.query(`delete from notifications where title='Presenza aggiornata'`);
  await db.query(`delete from events where id = any($1)`, [[t1, t2, m1]]);
  await db.query(`update teams set plan='free' where id=$1`, [team]);
}

// --- scadenze multe e promemoria automatici ---
const newFine = (u, extra = '', vals = '') =>
  as(esattore, `insert into fines (team_id,user_id,reason,amount,created_by${extra}) values ($1,$2,'Ritardo',5,$3${vals}) returning id, fine_date, due_date`, [team, u, esattore]);
const fDefault = (await newFine(p1)).rows[0];
const months = (new Date(fDefault.due_date).getFullYear() - new Date(fDefault.fine_date).getFullYear()) * 12 + new Date(fDefault.due_date).getMonth() - new Date(fDefault.fine_date).getMonth();
ok(months === 3, 'scadenza di default: 3 mesi dalla multa');
const fSoon = (await newFine(p1, ',due_date', ",current_date + 1")).rows[0];
const fPaidSoon = (await newFine(p1, ',due_date,paid', ",current_date + 1,true")).rows[0];
ok(!!(await denied(esattore, `insert into fines (team_id,user_id,reason,amount,created_by,due_date) values ($1,$2,'x',1,$3,current_date - 1)`, [team, p1, esattore])), 'la scadenza non può precedere la multa');
const evSoon = (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{training}','Allenamento vicino',now()+interval '30 hours',$2) returning id`, [team, mister])).rows[0].id;
const evSocial = (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{social}','Cena',now()+interval '30 hours',$2) returning id`, [team, mister])).rows[0].id;
const evFar = (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{training}','Lontano',now()+interval '5 days',$2) returning id`, [team, mister])).rows[0].id;
const evConvoked = (await as(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{match}','Convocata',now()+interval '20 hours',$2) returning id`, [team, mister])).rows[0].id;
await as(mister, `insert into event_attendance (event_id,user_id) values ($1,$2)`, [evConvoked, p1]);
const sent = (await db.query(`select send_reminders() n`)).rows[0].n;
const convNotes = (await db.query(`select user_id, data->>'event_id' e from notifications where title='Convocazioni da fare'`)).rows;
ok(convNotes.some((r) => r.e === evSoon && r.user_id === mister) && convNotes.some((r) => r.e === evSoon && r.user_id === admin), 'promemoria convocazioni ad admin e mister (48 ore prima)');
ok(!convNotes.some((r) => r.e === evSocial || r.e === evFar || r.e === evConvoked), 'niente promemoria per eventi sociali, lontani o già convocati');
const fineNotes = (await db.query(`select user_id, data->>'fine_id' f from notifications where title='Multa in scadenza'`)).rows;
ok(fineNotes.length === 1 && fineNotes[0].f === fSoon.id && fineNotes[0].user_id === p1, 'promemoria multa in scadenza solo per quella non pagata');
ok(!fineNotes.some((r) => r.f === fPaidSoon.id || r.f === fDefault.id), 'niente promemoria per multe pagate o lontane');
ok(Number(sent) === convNotes.length + fineNotes.length, `promemoria inviati: ${sent}`);
ok(Number((await db.query(`select send_reminders() n`)).rows[0].n) === 0, 'ogni promemoria parte una sola volta');
ok(!!(await denied(admin, `select send_reminders()`)), 'i promemoria li invia solo il sistema');
await db.query(`delete from events where id = any($1)`, [[evSoon, evSocial, evFar, evConvoked]]);
await db.query(`delete from fines where id = any($1)`, [[fDefault.id, fSoon.id, fPaidSoon.id]]);

// --- anticipo multe ---
{
  const credit = async (u) => Number((await db.query(`select fine_credit($1,$2) c`, [team, u])).rows[0].c);
  const mk = async (amount) => (await as(esattore, `insert into fines (team_id,user_id,reason,amount,created_by) values ($1,$2,'Anticipo test',$3,$4) returning id, paid, prepaid_amount`, [team, p2, amount, esattore])).rows[0];
  await db.query(`delete from fines where user_id=$1`, [p2]);
  ok(!!(await denied(p1, `select fine_add_advance($1,$2,10)`, [team, p2])), "solo l'esattore registra un anticipo");
  ok(!!(await denied(esattore, `insert into fine_advances (team_id,user_id,amount) values ($1,$2,5)`, [team, p2])), 'anticipi solo tramite funzione');
  const old = await mk(3); // multa gia' da pagare prima dell'anticipo
  ok(Number((await as(esattore, `select fine_add_advance($1,$2,10,'contanti') c`, [team, p2])).rows[0].c) === 7, "l'anticipo paga subito le multe già da pagare");
  ok((await db.query(`select paid from fines where id=$1`, [old.id])).rows[0].paid === true, 'multa vecchia pagata con l’anticipo');
  const f1 = await mk(5);
  ok(f1.paid === true && Number(f1.prepaid_amount) === 5, 'multa nuova coperta: pagata da sola');
  const f2 = await mk(4);
  ok(f2.paid === false && Number(f2.prepaid_amount) === 2, 'credito che non basta: scalata la parte disponibile, resto da pagare');
  ok((await credit(p2)) === 0, 'credito esaurito');
  const note = (await db.query(`select body from notifications where data->>'fine_id'=$1`, [f1.id])).rows[0].body;
  ok(/anticipo/.test(note), 'la notifica della multa dice che è pagata con l’anticipo');
  await as(esattore, `delete from fines where id=$1`, [f1.id]);
  ok((await credit(p2)) === 5, 'multa eliminata: il credito torna');
  await as(esattore, `update fines set paid=false, paid_at=null where id=$1`, [old.id]);
  ok((await credit(p2)) === 8, '"segna da pagare": lo scalato torna nel credito');
  ok(!!(await denied(esattore, `select fine_add_advance($1,$2,-9)`, [team, p2])), 'non si restituisce più del credito');
  await as(esattore, `select fine_add_advance($1,$2,-8)`, [team, p2]);
  ok((await credit(p2)) === 0, 'restituzione dell’anticipo');
  ok((await count(p2, `select count(*)::int c from fine_advances`)) === 2, 'la persona vede i propri anticipi');
  ok((await count(p1, `select count(*)::int c from fine_advances`)) === 0, 'gli altri non vedono gli anticipi');
  ok((await as(p1, `select * from fine_credits($1)`, [team])).rows.length === 0, 'crediti altrui nascosti');
  ok((await as(esattore, `select * from fine_credits($1)`, [team])).rows.length === 1, "l'esattore vede i crediti");
  ok((await count(p2, `select count(*)::int c from notifications where title='Anticipo multe'`)) === 2, 'notifica di anticipo e restituzione');
  await db.query(`delete from fines where user_id=$1`, [p2]);
  await db.query(`delete from fine_advances where user_id=$1`, [p2]);
}

// --- pagamento elettronico delle multe ---
{
  ok(!!(await denied(p1, `insert into fine_payment_info (team_id, paypal_me) values ($1,'cassa')`, [team])), "solo l'esattore salva i dati di pagamento");
  await as(esattore, `insert into fine_payment_info (team_id, paypal_me, iban, other_url, other_label) values ($1,'cassaMamba','IT60X0542811101000000123456','https://tipjar.example/cassa','TipJar')`, [team]);
  ok(!!(await denied(esattore, `update fine_payment_info set other_url='javascript:alert(1)' where team_id=$1`, [team])), 'solo link https');
  ok((await count(p2, `select count(*)::int c from fine_payment_info`)) === 1, 'i membri vedono i dati di pagamento');
  ok((await count(outsider, `select count(*)::int c from fine_payment_info`)) === 0, 'gli esterni no');

  await db.query(`delete from fines where user_id=$1`, [p2]);
  const fa = (await as(esattore, `insert into fines (team_id,user_id,reason,amount,created_by) values ($1,$2,'Ritardo',3,$3) returning id`, [team, p2, esattore])).rows[0];
  const fb = (await as(esattore, `insert into fines (team_id,user_id,reason,amount,created_by) values ($1,$2,'Parolaccia',4,$3) returning id`, [team, p2, esattore])).rows[0];
  ok(!!(await denied(outsider, `select fine_claim_payment($1,5,'PayPal')`, [team])), 'un esterno non dichiara pagamenti');
  ok(!!(await denied(p2, `insert into fine_payment_claims (team_id,user_id,amount,method) values ($1,$2,5,'x')`, [team, p2])), 'pagamenti solo tramite funzione');
  const c1 = (await as(p2, `select fine_claim_payment($1,10,'PayPal') id`, [team])).rows[0].id;
  ok((await count(esattore, `select count(*)::int c from notifications where title='Pagamento da confermare'`)) === 1, "l'esattore riceve la notifica");
  ok((await count(p1, `select count(*)::int c from fine_payment_claims`)) === 0, 'gli altri non vedono i pagamenti');
  ok(!!(await denied(p2, `select fine_resolve_claim($1,true)`, [c1])), 'non ci si conferma da soli');
  ok((await db.query(`select paid from fines where id=$1`, [fa.id])).rows[0].paid === false, 'prima della conferma la multa resta da pagare');
  await as(esattore, `select fine_resolve_claim($1,true)`, [c1]);
  const paid = (await db.query(`select bool_and(paid) p from fines where id = any($1)`, [[fa.id, fb.id]])).rows[0].p;
  ok(paid === true, 'confermato: le multe sono pagate');
  ok(Number((await db.query(`select fine_credit($1,$2) c`, [team, p2])).rows[0].c) === 3, 'quello che avanza resta come anticipo');
  ok(!!(await denied(esattore, `select fine_resolve_claim($1,true)`, [c1])), 'non si conferma due volte');
  ok((await count(p2, `select count(*)::int c from notifications where title='Pagamento confermato'`)) === 1, 'notifica di conferma');
  const c2 = (await as(p2, `select fine_claim_payment($1,2,'Revolut') id`, [team])).rows[0].id;
  await as(esattore, `select fine_resolve_claim($1,false)`, [c2]);
  ok(Number((await db.query(`select fine_credit($1,$2) c`, [team, p2])).rows[0].c) === 3, 'rifiutato: nessun credito');
  ok(!!(await denied(p2, `select fine_claim_payment($1,2,'Contanti',null,current_date+30)`, [team])), 'niente date nel futuro');
  const c3 = (await as(p2, `select fine_claim_payment($1,2,'Contanti','dati a Giulia',current_date-2) id`, [team])).rows[0].id;
  ok((await db.query(`select paid_on = current_date-2 d from fine_payment_claims where id=$1`, [c3])).rows[0].d === true, 'contanti: si salva la data');
  ok((await count(esattore, `select count(*)::int c from notifications where body like '%Giulia%'`)) === 1, "la nota arriva all'esattore");
  ok(!!(await denied(p1, `select fine_cancel_claim($1)`, [c3])), 'solo chi ha dichiarato annulla');
  await as(p2, `select fine_cancel_claim($1)`, [c3]);
  ok((await db.query(`select count(*)::int c from fine_payment_claims where id=$1`, [c3])).rows[0].c === 0, 'pagamento annullato');
  await db.query(`delete from fines where user_id=$1`, [p2]);
  await db.query(`delete from fine_advances where user_id=$1`, [p2]);
  await db.query(`delete from fine_payment_claims where user_id=$1`, [p2]);
}

// --- tipi evento, ritiri, eventi pubblici e vetrina ---
const evOld = (await db.query(`select types, is_public from events where id=$1`, [ev])).rows[0];
ok(evOld.types[0] === 'match' && evOld.is_public === true, 'evento creato col vecchio formato: convertito, partita pubblica');
const mkEv = (types, pub, extra = '') =>
  as(mister, `insert into events (team_id,type,types,title,starts_at,${extra ? 'ends_at,' : ''}is_public,created_by)
              values ($1,'training',$2,$3,now()+interval '2 day',${extra ? `now()+interval '4 day',` : ''}$4,$5) returning id, is_public`,
     [team, types, 'Evento ' + types.join('+'), pub, mister]);
const party = (await mkEv(['social'], false)).rows[0];
ok(party.is_public === false, 'evento sociale privato di default');
const friendlyPub = (await mkEv(['friendly', 'social'], true)).rows[0];
ok(friendlyPub.is_public === true, 'evento con più tipi, reso pubblico');
const forced = (await mkEv(['match'], false)).rows[0];
ok(forced.is_public === true, 'una partita è sempre pubblica');
const retreat = (await mkEv(['retreat'], false, 'ends')).rows[0];
ok(!!retreat, 'ritiro su più giorni (data di fine)');
ok(!!(await denied(mister, `insert into events (team_id,types,title,starts_at,ends_at,created_by) values ($1,'{retreat}','x',now(),now()-interval '1 day',$2)`, [team, mister])), 'la fine non può precedere l’inizio');
ok(!!(await denied(mister, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{festa}','x',now(),$2)`, [team, mister])), 'tipo evento non valido rifiutato');

ok((await as(null, `select * from public_list_teams('')`)).rows.length === 0, 'vetrina: una squadra non pubblica non compare');
ok((await as(null, `select * from public_team_roster($1)`, [team])).rows.length === 0, 'vetrina: rosa nascosta se la squadra non è pubblica');
await as(mister, `update teams set is_public=true where id=$1`, [team]);
ok((await db.query(`select is_public from teams where id=$1`, [team])).rows[0].is_public === false, 'solo l’admin rende pubblica la squadra');
await as(admin, `update teams set is_public=true where id=$1`, [team]);
const pubTeams = (await as(null, `select * from public_list_teams('mamb')`)).rows;
ok(pubTeams.length === 1 && pubTeams[0].name === 'Mambas' && !('invite_code' in pubTeams[0]), 'vetrina: squadra pubblica visibile senza account (senza codice invito)');
await as(p2, `select set_my_public_visibility($1, true)`, [team]);
await as(admin, `update team_members set is_player=false where user_id=$1`, [admin]);
const roster = (await as(null, `select * from public_team_roster($1)`, [team])).rows;
ok(!roster.some((r) => r.username === 'portiera1'), 'vetrina: chi sceglie di nascondersi non compare');
ok(roster.some((r) => r.username === 'mister_rossi' && r.is_mister), 'vetrina: il mister compare');
ok(!roster.some((r) => r.username === 'presidente'), 'vetrina: un admin che non gioca non compare');
ok(Object.keys(roster[0]).every((k) => ['username', 'jersey_number', 'position', 'is_player', 'is_mister'].includes(k)), 'vetrina: nessun dato sensibile nella rosa');
ok(!!(await denied(p2, `select set_my_public_visibility($1, true)`, ['00000000-0000-0000-0000-000000000000'])), 'si decide la visibilità solo nelle proprie squadre');
const pubEvents = (await as(null, `select * from public_team_events($1)`, [team])).rows;
ok(pubEvents.some((e) => e.id === forced.id) && pubEvents.some((e) => e.id === friendlyPub.id), 'vetrina: eventi pubblici visibili');
ok(!pubEvents.some((e) => e.id === party.id) && !pubEvents.some((e) => e.id === retreat.id), 'vetrina: eventi privati nascosti');
ok(!('notes' in pubEvents[0]), 'vetrina: le note degli eventi restano private');
ok(!!(await denied(null, `select * from events`)), 'anon non legge direttamente gli eventi');
await as(admin, `update teams set is_public=false where id=$1`, [team]);
await as(p2, `select set_my_public_visibility($1, false)`, [team]);

// --- bacheca: tutti scrivono ---
await db.exec(`insert into push_tokens (token,user_id) values ('ExponentPushToken[p2]','${p2}')`);
const post = (await as(p1, `insert into announcements (team_id,title,body,created_by) values ($1,'Ritardo','Arrivo 10 minuti dopo',$2) returning id`, [team, p1])).rows[0].id;
ok(!!post, 'un giocatore pubblica in bacheca');
ok((await count(p2, `select count(*)::int c from notifications where type='announcement'`)) === 1, 'la squadra riceve la notifica');
ok((await count(p1, `select count(*)::int c from notifications where type='announcement'`)) === 0, "l'autore non notifica se stesso");
const calls = (await db.query(`select body from net.calls`)).rows;
ok(calls.some((c) => c.body[0]?.to === 'ExponentPushToken[p2]' && c.body[0]?.title === 'bomber_10: Ritardo'), 'push inviata a Expo con autore');
ok(!!(await denied(outsider, `insert into announcements (team_id,title,body,created_by) values ($1,'xx','yy',$2)`, [team, outsider])), 'esterno non pubblica');
await as(p1, `update announcements set body='Arrivo 20 minuti dopo' where id=$1`, [post]);
const edited = (await db.query(`select body, edited_at from announcements where id=$1`, [post])).rows[0];
ok(edited.body === 'Arrivo 20 minuti dopo' && !!edited.edited_at, "l'autore modifica il messaggio (segnato come modificato)");
await as(p2, `update announcements set body='scritto da altri' where id=$1`, [post]);
await as(admin, `update announcements set body='scritto da admin' where id=$1`, [post]);
ok((await db.query(`select body from announcements where id=$1`, [post])).rows[0].body === 'Arrivo 20 minuti dopo', "né altri né l'admin modificano messaggi altrui");
ok(!!(await denied(p1, `update announcements set created_by=$1 where id=$2`, [p2, post])), "non si può cambiare l'autore");
// reazioni
await as(p2, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'👍')`, [post, p2]);
await as(p1, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'❤️')`, [post, p1]);
ok((await count(p1, `select count(*)::int c from announcement_reactions`)) === 2, 'i membri vedono le reazioni');
ok(!!(await denied(p2, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'😂')`, [post, p2])), 'una sola reazione a persona per messaggio');
await as(p2, `update announcement_reactions set emoji='😂', created_at=now() where announcement_id=$1 and user_id=$2`, [post, p2]);
ok((await db.query(`select emoji from announcement_reactions where user_id=$1`, [p2])).rows[0].emoji === '😂', 'scegliendo un’altra emoji la reazione cambia');
const reactNotes = (await db.query(`select body from notifications where user_id=$1 and title='Nuova reazione'`, [p1])).rows;
ok(reactNotes.length === 1 && /ha reagito con 😂 a «Ritardo»/.test(reactNotes[0].body), `l'autore riceve una notifica con nome ed emoji (${reactNotes[0]?.body})`);
ok((await db.query(`select count(*)::int c from notifications where title='Nuova reazione' and user_id<>$1`, [p1])).rows[0].c === 0, 'niente notifica per le proprie reazioni');
await as(p1, `update announcement_reactions set emoji='❌' where user_id=$1`, [p2]);
ok((await db.query(`select emoji from announcement_reactions where user_id=$1`, [p2])).rows[0].emoji === '😂', 'non si cambia la reazione di altri');
ok((await count(outsider, `select count(*)::int c from announcement_reactions`)) === 0, 'esterno non vede le reazioni');
ok(!!(await denied(p1, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'👍')`, [post, p2])), 'non si reagisce a nome di altri');
ok(!!(await denied(outsider, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'👍')`, [post, outsider])), 'esterno non reagisce');
ok(!!(await denied(p1, `insert into announcement_reactions (announcement_id,user_id,emoji) values ($1,$2,'🍕')`, [post, p1])), 'solo le reazioni previste');
await as(p1, `delete from announcement_reactions where user_id=$1`, [p2]);
ok((await db.query(`select count(*)::int c from announcement_reactions`)).rows[0].c === 2, 'non si tolgono reazioni altrui');
await as(p2, `delete from announcement_reactions where announcement_id=$1 and user_id=$2`, [post, p2]);
ok((await db.query(`select count(*)::int c from announcement_reactions`)).rows[0].c === 1, 'si toglie la propria reazione');
await as(p2, `delete from announcements where id=$1`, [post]);
ok((await db.query(`select count(*)::int c from announcements`)).rows[0].c === 1, 'non si cancellano i messaggi altrui');
await as(admin, `delete from announcements where id=$1`, [post]);
ok((await db.query(`select count(*)::int c from announcements`)).rows[0].c === 0, "l'admin cancella qualsiasi messaggio");
ok((await count(p1, `select count(*)::int c from push_tokens`)) === 0 && (await count(p2, `select count(*)::int c from push_tokens`)) === 1, 'token push privati');

// --- colori squadra ---
await as(admin, `update teams set colors=$1 where id=$2`, [['#6A1B9A', '#000000', '#FDD835'], team]);
ok((await db.query(`select colors from teams`)).rows[0].colors.length === 3, "l'admin imposta i colori");
ok(!!(await denied(admin, `update teams set colors=$1 where id=$2`, [['viola'], team])), 'colore non valido rifiutato');
ok(!!(await denied(admin, `update teams set colors=$1 where id=$2`, [['#000000', '#111111', '#222222', '#333333'], team])), 'massimo 3 colori');
await as(mister, `update teams set colors=$1 where id=$2`, [['#FF0000'], team]);
ok((await db.query(`select colors from teams`)).rows[0].colors[0] === '#6A1B9A', 'il mister non cambia i colori');
const t2 = (await as(p2, `select create_team('Rossoblu', 'calcio11', $1, 'SQ-TEST0002') id`, [['#B71C1C', '#0D47A1']])).rows[0].id;
ok((await db.query(`select colors from teams where id=$1`, [t2])).rows[0].colors[1] === '#0D47A1', 'create_team salva i colori');
await db.query(`delete from teams where id=$1`, [t2]);

// --- logo squadra (storage) ---
const bucket = (await db.query(`select * from storage.buckets where id='team-logos'`)).rows[0];
ok(bucket?.public === true && Number(bucket.file_size_limit) === 1048576, 'bucket loghi pubblico, max 1 MB');
const upload = (u, path) => as(u, `insert into storage.objects (bucket_id, name) values ('team-logos', $1)`, [path]);
await upload(admin, `${team}/logo.jpg`);
ok((await db.query(`select count(*)::int c from storage.objects`)).rows[0].c === 1, "l'admin carica il logo");
ok(await upload(mister, `${team}/altro.jpg`).then(() => false, () => true), 'il mister non carica il logo');
ok(await upload(p1, `${team}/x.jpg`).then(() => false, () => true), 'il giocatore non carica il logo');
ok(await upload(admin, `logo.jpg`).then(() => false, () => true), 'percorso senza squadra rifiutato');
ok(await upload(admin, `00000000-0000-0000-0000-000000000000/logo.jpg`).then(() => false, () => true), 'cartella di altra squadra rifiutata');
await as(p1, `delete from storage.objects where bucket_id='team-logos'`);
ok((await db.query(`select count(*)::int c from storage.objects`)).rows[0].c === 1, 'il giocatore non cancella il logo');
await as(admin, `update teams set logo_url=$1 where id=$2`, [`https://x.supabase.co/storage/v1/object/public/team-logos/${team}/logo.jpg`, team]);
ok(!!(await db.query(`select logo_url from teams`)).rows[0].logo_url, "l'admin salva l'indirizzo del logo");
ok(!!(await denied(admin, `update teams set logo_url='javascript:alert(1)' where id=$1`, [team])), 'indirizzo logo non sicuro rifiutato');

// --- foto profilo (storage) ---
const avatarUpload = (u, path) => as(u, `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [path]);
await avatarUpload(p1, `${p1}/avatar.jpg`);
ok((await db.query(`select count(*)::int c from storage.objects where bucket_id='avatars'`)).rows[0].c === 1, 'ognuno carica la propria foto');
ok(await avatarUpload(p2, `${p1}/avatar.jpg`).then(() => false, () => true), 'non si carica la foto di un altro');
ok(await avatarUpload(admin, `${p1}/x.jpg`).then(() => false, () => true), "nemmeno l'admin carica la foto di altri");
await as(p2, `delete from storage.objects where bucket_id='avatars'`);
ok((await db.query(`select count(*)::int c from storage.objects where bucket_id='avatars'`)).rows[0].c === 1, 'non si cancella la foto di un altro');
await as(p1, `update profiles set avatar_url=$1 where id=$2`, [`https://x.supabase.co/storage/v1/object/public/avatars/${p1}/avatar.jpg`, p1]);
ok(!!(await db.query(`select avatar_url from profiles where id=$1`, [p1])).rows[0].avatar_url, 'ognuno salva la propria foto nel profilo');
await as(p2, `update profiles set avatar_url='https://x.it/a.jpg' where id=$1`, [p1]);
ok((await db.query(`select avatar_url from profiles where id=$1`, [p1])).rows[0].avatar_url.includes('/avatars/'), 'non si cambia la foto di un altro');
ok((await as(p2, `select avatar_url from profiles where id=$1`, [p1])).rows[0]?.avatar_url, 'i compagni di squadra vedono la foto');

// --- squadra: solo admin ---
await as(mister, `update teams set name='Hackerata' where id=$1`, [team]);
ok((await db.query(`select name from teams`)).rows[0].name === 'Mambas', 'il mister non modifica la squadra');
ok(!!(await denied(mister, `select regenerate_invite_code($1)`, [team])), 'il mister non rigenera il codice');

// --- super admin ---
ok(!!(await denied(admin, `select * from admin_find_users('')`)), "l'admin di squadra non vede le email");
ok(!!(await denied(admin, `select admin_update_user_email($1, 'x@y.it')`, [p1])), "l'admin di squadra non cambia le email");
ok(!!(await denied(null, `select * from admin_find_users('')`)), 'anon non vede le email');
await db.query(`update profiles set is_super_admin=true where id=$1`, [outsider]);
ok((await count(outsider, `select count(*)::int c from teams`)) === 1, 'super admin vede tutte le squadre');
const newCode = (await as(outsider, `select admin_create_team_code('Squadra di prova') c`)).rows[0].c;
ok(/^SQ-[0-9A-F]{8}$/.test(newCode), `il super admin genera un codice (${newCode})`);
ok((await count(outsider, `select count(*)::int c from team_creation_codes`)) === 3, 'il super admin vede i codici');
const tSuper = (await as(outsider, `select create_team('Squadra super', 'calcio8') id`)).rows[0].id;
ok(!!tSuper, 'il super admin crea squadre senza codice');
await as(outsider, `delete from team_creation_codes where code='SQ-TEST0001'`);
ok((await db.query(`select count(*)::int c from team_creation_codes where code='SQ-TEST0001'`)).rows[0].c === 1, 'un codice usato non si cancella (storico)');
await as(outsider, `delete from team_creation_codes where code=$1`, [newCode]);
ok((await db.query(`select count(*)::int c from team_creation_codes where code=$1`, [newCode])).rows[0].c === 0, 'il super admin revoca un codice non usato');
await db.query(`delete from teams where id=$1`, [tSuper]);
const found = (await as(outsider, `select * from admin_find_users('bomb')`)).rows;
ok(found.length === 1 && found[0].email === 'bomber_10@x.it', 'super admin cerca utenti per username');
ok(found[0].teams.length === 1 && found[0].teams[0].name === 'Mambas' && found[0].teams[0].status === 'active', "l'elenco utenti mostra le squadre");
const allUsers = (await as(outsider, `select * from admin_find_users('')`)).rows;
ok(allUsers.length === 8, `elenco completo degli utenti (${allUsers.length})`);
ok(!!(await denied(admin, `select * from admin_find_users('')`)), "l'elenco completo è riservato al super admin");
await as(outsider, `select admin_update_user_email($1, '  Bomber.Giusto@Esempio.IT ')`, [p1]);
const u = (await db.query(`select email, email_confirmed_at from auth.users where id=$1`, [p1])).rows[0];
const ident = (await db.query(`select identity_data->>'email' e from auth.identities where user_id=$1`, [p1])).rows[0];
ok(u.email === 'bomber.giusto@esempio.it' && ident.e === 'bomber.giusto@esempio.it', 'super admin corregge email (account e identità)');
ok(!!u.email_confirmed_at, 'la nuova email risulta confermata');
ok(!!(await denied(outsider, `select admin_update_user_email($1, 'portiera1@x.it')`, [p1])), 'email già usata rifiutata');
ok(!!(await denied(outsider, `select admin_update_user_email($1, 'non-una-email')`, [p1])), 'email non valida rifiutata');

// --- richieste di codice per creare una squadra ---
const asker = await mk('aspirante_admin'), asker2 = await mk('aspirante_due');
const reqId = (await as(asker, `select request_creation_code('Atletico Rosa', 'Siamo 12 amiche') id`)).rows[0].id;
const superNote = (await db.query(`select user_id, body from notifications where data->>'request_id' = $1`, [reqId])).rows;
ok(superNote.length === 1 && superNote[0].user_id === outsider && superNote[0].body.includes('Atletico Rosa'), 'la richiesta notifica il super admin');
const reqId2 = (await as(asker, `select request_creation_code('Atletico Rosa 2') id`)).rows[0].id;
ok(reqId2 === reqId && (await db.query(`select count(*)::int c from notifications where data->>'request_id' = $1`, [reqId])).rows[0].c === 1, 'una sola richiesta aperta per persona (aggiornata, senza notifiche doppie)');
ok((await count(asker2, `select count(*)::int c from team_creation_requests`)) === 0, 'gli altri utenti non vedono le richieste');
ok(!!(await denied(asker, `select admin_answer_creation_request($1)`, [reqId])), 'solo il super admin risponde alle richieste');
const given = (await as(outsider, `select admin_answer_creation_request($1) c`, [reqId])).rows[0].c;
ok(/^SQ-[0-9A-F]{8}$/.test(given), `il super admin genera il codice dalla richiesta (${given})`);
const mine = (await as(asker, `select r.code, c.used_at from team_creation_requests r join team_creation_codes c on c.code = r.code`)).rows;
ok(mine.length === 1 && mine[0].code === given, 'chi ha chiesto vede il proprio codice');
ok((await db.query(`select count(*)::int c from notifications where user_id=$1 and data->>'creation_code'=$2`, [asker, given])).rows[0].c === 1, 'il codice arriva come notifica');
ok((await count(asker2, `select count(*)::int c from team_creation_codes`)) === 0, 'gli altri non vedono i codici altrui');
ok(!!(await denied(outsider, `select admin_answer_creation_request($1)`, [reqId])), 'una richiesta si gestisce una volta sola');
const req3 = (await as(asker2, `select request_creation_code('Squadra Dubbia') id`)).rows[0].id;
ok((await as(outsider, `select admin_answer_creation_request($1, false) c`, [req3])).rows[0].c === null, 'il super admin può rifiutare');
ok((await db.query(`select count(*)::int c from notifications where user_id=$1 and title='Richiesta non accolta'`, [asker2])).rows[0].c === 1, 'chi viene rifiutato riceve una notifica');

// --- correzione caratteri rovinati (migrazione 018) ---
const fixSql = readFileSync(new URL('018_correzione_caratteri.sql', MIGRATIONS_DIR), 'utf8').split('-- Riparazione delle notifiche')[1];
await db.query(`insert into notifications (user_id, type, title, body) values ($1, 'membership', 'Richiesta codice squadra', 'Tizia vuole creare ¬´Atletico Ros√†¬ª: multa 5 ‚Ç¨, √® l‚Äôultima')`, [p1]);
await db.exec(fixSql.slice(fixSql.indexOf('update')));
const fixed = (await db.query(`select body from notifications where user_id=$1 and title='Richiesta codice squadra' order by created_at desc limit 1`, [p1])).rows[0].body;
ok(fixed === 'Tizia vuole creare «Atletico Rosà»: multa 5 €, è l’ultima', `notifiche rovinate riparate: "${fixed}"`);
const fineBody = (await db.query(`select body from notifications where type='fine' order by created_at desc limit 1`)).rows[0]?.body ?? '';
ok(fineBody.includes('€') && !/[√‚¬]/.test(fineBody), `notifica multa con € corretto: "${fineBody}"`);

// --- assistenza ("Contatta il team MambApp") ---
const sup = (await as(p1, `select send_support_message('Non capisco come entrare in squadra', 'La tua squadra') id`)).rows[0].id;
ok((await db.query(`select count(*)::int c from notifications where user_id=$1 and type='support' and data->>'support_id'=$2`, [outsider, sup])).rows[0].c === 1, 'il messaggio notifica il super admin');
ok((await count(p1, `select count(*)::int c from support_messages`)) === 1, 'chi scrive vede il proprio messaggio');
ok((await count(mister, `select count(*)::int c from support_messages`)) === 0, 'gli altri non vedono i messaggi altrui');
ok(!!(await denied(p1, `select send_support_message('ok')`)), 'messaggio troppo corto rifiutato');
ok(!!(await denied(null, `select send_support_message('messaggio anonimo')`)), 'serve un account per scrivere');
ok(!!(await denied(admin, `select admin_reply_support($1, 'risposta')`, [sup])), "solo il super admin risponde");
await as(outsider, `select admin_reply_support($1, 'Usa il codice invito che ti dà l’admin', true)`, [sup]);
const supRow = (await db.query(`select reply, resolved_at from support_messages where id=$1`, [sup])).rows[0];
ok(supRow.reply.startsWith('Usa il codice') && !!supRow.resolved_at, 'risposta salvata e messaggio risolto');
ok((await db.query(`select count(*)::int c from notifications where user_id=$1 and title='Risposta dal team MambApp'`, [p1])).rows[0].c === 1, 'la risposta arriva come notifica');
for (let i = 0; i < 4; i++) await as(p1, `select send_support_message('altro messaggio di prova')`);
ok(!!(await denied(p1, `select send_support_message('troppi messaggi insieme')`)), 'limite anti-spam: massimo 5 messaggi all’ora');

// --- piani squadra (predisposizione funzioni a pagamento) ---
ok((await db.query(`select plan from teams where id=$1`, [team])).rows[0].plan === 'free', 'una squadra nuova parte dal piano Gratuito');
ok((await as(p1, `select team_has_feature($1, 'stats') ok`, [team])).rows[0].ok === false, 'statistiche a pagamento: bloccate per il piano Gratuito');
ok((await as(p1, `select team_has_feature($1, 'esempio') ok`, [team])).rows[0].ok === true, 'le altre funzioni restano gratuite');
await db.query(`insert into premium_features (feature, min_plan, description) values ('esempio', 'pro', 'Esempio')`);
ok((await as(p1, `select team_has_feature($1, 'esempio') ok`, [team])).rows[0].ok === false, 'una funzione Pro è bloccata per il piano Gratuito');
ok((await as(p1, `select team_has_feature($1, 'calendario') ok`, [team])).rows[0].ok === true, 'le funzioni non in elenco restano gratuite');
await db.query(`insert into premium_features (feature, min_plan) values ('esempio_base', 'base')`);
await as(outsider, `select admin_set_team_plan($1, 'base')`, [team]);
ok((await as(p1, `select team_has_feature($1, 'esempio_base') ok`, [team])).rows[0].ok === true, 'il piano Base sblocca le funzioni Base');
ok((await as(p1, `select team_has_feature($1, 'esempio') ok`, [team])).rows[0].ok === false, 'il piano Base non sblocca le funzioni Pro');
await as(outsider, `select admin_set_team_plan($1, 'pro')`, [team]);
ok((await as(p1, `select team_has_feature($1, 'esempio_base') ok`, [team])).rows[0].ok === true, 'il piano Pro ha anche le funzioni Base');
await as(outsider, `select admin_set_team_plan($1, 'free')`, [team]);
ok(!!(await denied(admin, `select admin_set_team_plan($1, 'founder')`, [team])), "l'admin di squadra non cambia il piano");
ok(!!(await denied(admin, `update teams set plan='founder' where id=$1`, [team])), 'il piano non si modifica direttamente');
await as(outsider, `select admin_set_team_plan($1, 'pro')`, [team]);
ok((await as(p1, `select team_has_feature($1, 'stats') ok`, [team])).rows[0].ok === true, 'il piano Pro sblocca le funzioni Pro');
await as(outsider, `select admin_set_team_plan($1, 'founder')`, [team]);
await db.query(`insert into premium_features (feature, min_plan) values ('report_avanzati', 'pro')`);
ok((await as(p1, `select team_has_feature($1, 'report_avanzati') ok`, [team])).rows[0].ok === true, 'Fondatori: tutte le funzioni, anche quelle aggiunte dopo');
ok(!!(await denied(outsider, `select admin_set_team_plan($1, 'gold')`, [team])), 'piano inesistente rifiutato');
await db.query(`delete from premium_features where feature <> 'stats'`);
await as(outsider, `select admin_set_team_plan($1, 'free')`, [team]);

// --- eliminazione utente (super admin) ---
ok(!!(await denied(admin, `select admin_delete_user($1)`, [p2])), "l'admin di squadra non elimina utenti");
ok(!!(await denied(outsider, `select admin_delete_user($1)`, [outsider])), 'il super admin non elimina se stesso');
const lastAdminErr = await denied(outsider, `select admin_delete_user($1)`, [admin]);
ok(!!lastAdminErr && lastAdminErr.includes('Mambas'), "non si elimina l'unico admin di una squadra (indica quale)");
const p2Fines = (await db.query(`select count(*)::int c from team_members where user_id=$1`, [p2])).rows[0].c;
await db.query(`insert into fines (team_id,user_id,reason,amount,paid,created_by) values ($1,$2,'Pagata',10,true,$3),($1,$2,'Non pagata',4,false,$3)`, [team, p2, esattore]);
const deletedName = (await as(outsider, `select admin_delete_user($1) n`, [p2])).rows[0].n;
ok(deletedName === 'portiera1' && p2Fines === 1, 'il super admin elimina un utente');
const leftovers = (await db.query(`select
  (select count(*) from auth.users where id=$1) + (select count(*) from profiles where id=$1)
  + (select count(*) from team_members where user_id=$1) + (select count(*) from event_attendance where user_id=$1)
  + (select count(*) from notifications where user_id=$1) + (select count(*) from push_tokens where user_id=$1)
  + (select count(*) from auth.identities where user_id=$1) as c`, [p2])).rows[0].c;
ok(Number(leftovers) === 0, "eliminati account, profilo e tutti i dati collegati");
const exFines = (await db.query(`select reason, paid from fines where user_id is null and team_id=$1`, [team])).rows;
ok(exFines.length === 1 && exFines[0].reason === 'Pagata', 'multe pagate restano in cassa come ex membro, le non pagate vengono cancellate');

// --- eliminazione del proprio account e delle squadre ---
const gone = (u) => db.query(`select count(*)::int c from auth.users where id=$1`, [u]).then((r) => r.rows[0].c === 0);
await as(guest2, `select delete_my_account()`);
ok(await gone(guest2), 'un utente senza squadre elimina il proprio account');
const blocked = await denied(admin, `select delete_my_account()`);
ok(!!blocked && blocked.includes('Mambas') && blocked.includes('altro admin'), "l'unico admin di una squadra con altri membri non può eliminarsi");
ok(!!(await denied(outsider, `select delete_my_account(true)`)), 'il super admin non elimina il proprio account');
await db.query(`insert into team_creation_codes (code) values ('SQ-TEST0003'), ('SQ-TEST0004')`);
const solo = await mk('solitaria');
const soloTeam = (await as(solo, `select create_team('Squadra Solitaria', 'calcio5', '{}', 'SQ-TEST0003') id`)).rows[0].id;
const needConfirm = await denied(solo, `select delete_my_account()`);
ok(!!needConfirm && needConfirm.includes('Squadra Solitaria') && !(await gone(solo)), 'unico membro: serve la conferma per eliminare anche la squadra');
await as(solo, `select delete_my_account(true)`);
const soloTeamLeft = (await db.query(`select count(*)::int c from teams where id=$1`, [soloTeam])).rows[0].c;
ok((await gone(solo)) && soloTeamLeft === 0, 'confermato: eliminati account e squadra');
const boss = await mk('boss_solo');
const bossTeam = (await as(boss, `select create_team('Squadra Boss', 'calcio7', '{}', 'SQ-TEST0004') id`)).rows[0].id;
const bossCode = (await db.query(`select invite_code from teams where id=$1`, [bossTeam])).rows[0].invite_code;
await as(p1, `select join_team($1)`, [bossCode]);
const askTeams = await denied(outsider, `select admin_delete_user($1)`, [boss]);
ok(!!askTeams && askTeams.includes('Squadra Boss') && askTeams.includes('1 altri membri'), 'super admin: chiede conferma per le squadre (con n° membri)');
await as(outsider, `select admin_delete_user($1, true)`, [boss]);
const bossLeft = (await db.query(`select count(*)::int c from teams where id=$1`, [bossTeam])).rows[0].c;
ok((await gone(boss)) && bossLeft === 0, 'super admin: confermato, eliminati utente e squadra');
ok((await db.query(`select count(*)::int c from team_members where user_id=$1 and team_id=$2`, [p1, bossTeam])).rows[0].c === 0, 'gli altri membri escono dalla squadra eliminata (account intatti)');

// --- eliminazione squadra ---
await as(admin, `delete from teams where id=$1`, [team]);
ok((await db.query(`select count(*)::int c from team_members`)).rows[0].c === 0, 'eliminazione squadra a cascata');

// =====================================================================
// C. Secret Santa (stagionale)
// =====================================================================
console.log('\n— Secret Santa —');
{
  const db = await newDb();
  for (const m of migrations) await applyMigration(db, m);
  const { as, denied, count, mk } = helpers(db);
  const setNow = (ts) => db.exec(`select set_config('mambapp.now', '${ts}', false)`);
  const admin = await mk('capitana'), coach = await mk('allenatore'), a = await mk('ali'), b = await mk('bea'),
    c = await mk('cate'), out = await mk('estranea');
  await db.query(`insert into team_creation_codes (code) values ('SQ-SANTA001'), ('SQ-SANTA002')`);
  const team = (await as(admin, `select create_team('Renne', 'calcio5', '{}', 'SQ-SANTA001') id`)).rows[0].id;
  const code = (await db.query('select invite_code from teams where id=$1', [team])).rows[0].invite_code;
  for (const u of [coach, a, b, c]) await as(u, `select join_team($1)`, [code]);
  await as(admin, `update team_members set status='active' where team_id=$1`, [team]);
  await as(admin, `update team_members set is_mister=true where user_id=$1`, [coach]);
  const other = (await as(out, `select create_team('Altre', 'calcio5', '{}', 'SQ-SANTA002') id`)).rows[0].id;

  await setNow('2026-11-30 12:00+01');
  ok(!!(await denied(admin, `select santa_create($1)`, [team])), 'fuori stagione (30 novembre) non si crea');
  await setNow('2026-12-10 12:00+01');
  ok(!!(await denied(a, `select santa_create($1)`, [team])), 'solo un admin crea il Secret Santa');
  const santa = (await as(admin, `select santa_create($1) id`, [team])).rows[0].id;
  ok(!!(await denied(admin, `select santa_create($1)`, [team])), 'uno solo per stagione');
  ok((await count(a, `select count(*)::int c from secret_santa_participants`)) === 5, 'partecipano subito tutti i membri attivi');
  ok((await count(a, `select count(*)::int c from notifications where type='santa' and body like '%lista dei desideri%'`)) === 1,
    'chi partecipa riceve l\'invito a scrivere la lista dei desideri');
  ok((await count(admin, `select count(*)::int c from notifications where type='santa'`)) === 0, '...ma non chi lo ha creato');
  ok((await count(out, `select count(*)::int c from secret_santas`)) === 0, 'le altre squadre non lo vedono');
  ok(!!(await denied(a, `insert into secret_santas (team_id, season) values ($1, 2026)`, [team])), 'niente scritture dirette');

  const manual = (await as(admin, `select santa_add_participant($1, null, 'Zia Rita') id`, [santa])).rows[0].id;
  ok(!!(await denied(a, `select santa_add_participant($1, null, 'Altra')`, [santa])), 'solo Babbo Natale aggiunge persone');
  ok(!!(await denied(admin, `select santa_add_participant($1, null, 'zia rita')`, [santa])), 'nome doppio rifiutato');
  ok(!!(await denied(admin, `select santa_add_participant($1, $2)`, [santa, out])), 'non si aggiunge chi non è in squadra');
  await as(admin, `select santa_update($1, '20 €', '2026-12-20', 'Scambio dopo allenamento')`, [santa]);
  ok((await as(a, `select budget from secret_santas`)).rows[0].budget === '20 €', 'budget visibile a tutti');

  const pid = async (u) => (await db.query(`select id from secret_santa_participants where santa_id=$1 and user_id=$2`, [santa, u])).rows[0].id;
  const [pa, pb, pc, padm, pcoach] = [await pid(a), await pid(b), await pid(c), await pid(admin), await pid(coach)];
  await as(admin, `select santa_set_exclusion($1, $2, true)`, [pa, pb]);
  ok((await count(a, `select count(*)::int c from secret_santa_exclusions`)) === 0, 'le esclusioni le vede solo Babbo Natale');
  await as(a, `select santa_set_wishlist($1, 'Calzettoni nuovi')`, [pa]);
  ok(!!(await denied(b, `select santa_set_wishlist($1, 'hack')`, [pa])), 'la lista dei desideri la modifica solo la proprietaria');
  await as(admin, `select santa_set_wishlist($1, 'Libri')`, [manual]);

  ok(!!(await denied(a, `select santa_draw($1)`, [santa])), 'solo Babbo Natale fa il sorteggio');
  let okDraws = true;
  for (let i = 0; i < 15; i++) {
    await as(admin, `select santa_draw($1)`, [santa]);
    const rows = (await db.query(`select giver_id, receiver_id from secret_santa_assignments where santa_id=$1`, [santa])).rows;
    const map = Object.fromEntries(rows.map((r) => [r.giver_id, r.receiver_id]));
    const recv = new Set(rows.map((r) => r.receiver_id));
    let x = rows[0].giver_id, steps = 0;
    do { x = map[x]; steps++; } while (x !== rows[0].giver_id && steps < 10);
    if (rows.length !== 6 || recv.size !== 6 || steps !== 6 || map[pa] === pb || map[pb] === pa) okDraws = false;
  }
  ok(okDraws, 'sorteggio: tutti in un unico giro, nessuno a se stesso, esclusioni rispettate (15 prove)');
  ok((await count(a, `select count(*)::int c from secret_santa_assignments`)) === 1, 'ognuna vede solo il proprio abbinamento');
  ok((await count(admin, `select count(*)::int c from secret_santa_assignments`)) === 6, 'Babbo Natale vede tutti gli abbinamenti');
  ok((await count(out, `select count(*)::int c from secret_santa_assignments`)) === 0, 'chi è fuori squadra non vede nulla');
  ok((await count(a, `select count(*)::int c from notifications where type='santa'`)) >= 1, 'notifica del sorteggio a chi ha l\'app');
  const push = (await db.query(`select body::text t from net.calls order by id desc limit 50`)).rows.map((r) => r.t).join(' ');
  const santaTitles = (await db.query(`select distinct n.title, t.name from notifications n join teams t on t.id = n.team_id where n.type = 'santa'`)).rows;
  ok(santaTitles.length > 0 && santaTitles.every((r) => r.title === 'Secret Santa · ' + r.name), 'le notifiche del Secret Santa dicono la squadra');
  ok(!/Zia Rita|ali|bea|cate/.test(push.replace(/santa_id[^,}]*/g, '')), 'le notifiche non rivelano nomi');

  ok((await count(c, `select count(*)::int c from secret_santa_wishes`)) === 2, 'i partecipanti vedono tutte le liste dei desideri');
  ok((await count(out, `select count(*)::int c from secret_santa_wishes`)) === 0, 'chi è fuori squadra non vede le liste dei desideri');

  // modifica manuale (scambio)
  const before = Object.fromEntries((await db.query(`select giver_id, receiver_id from secret_santa_assignments`)).rows.map((r) => [r.giver_id, r.receiver_id]));
  const target = Object.keys(before).find((p) => p !== pa && p !== before[pa] && before[p] !== pa);
  const newRecv = before[target];
  const prevGiverOfNew = target;
  if (before[pa] !== newRecv && newRecv !== pa) {
    await as(admin, `select santa_set_assignment($1, $2)`, [pa, newRecv]);
    const after = Object.fromEntries((await db.query(`select giver_id, receiver_id from secret_santa_assignments`)).rows.map((r) => [r.giver_id, r.receiver_id]));
    ok(after[pa] === newRecv && after[prevGiverOfNew] === before[pa] && new Set(Object.values(after)).size === 6,
      'modifica manuale: scambio tra due persone, ognuna riceve sempre un regalo');
  } else ok(true, 'modifica manuale (caso non applicabile)');
  ok(!!(await denied(admin, `select santa_set_assignment($1, $1)`, [pa])), 'nessuno può fare il regalo a se stesso');
  ok(!!(await denied(a, `select santa_set_assignment($1, $2)`, [pa, pc])), 'solo Babbo Natale modifica gli abbinamenti');

  // collegamento della persona aggiunta a mano
  const late = await mk('nuova_arrivata');
  await as(late, `select join_team($1)`, [code]);
  await as(admin, `update team_members set status='active' where user_id=$1`, [late]);
  await as(admin, `select santa_link_participant($1, $2)`, [manual, late]);
  ok((await count(late, `select count(*)::int c from secret_santa_assignments`)) === 1, 'chi si iscrive dopo e viene collegata vede il suo abbinamento');
  ok((await as(late, `select body from notifications where type='santa'`)).rows.map((r) => r.body).join() .includes('lista dei desideri'), '...e riceve la notifica (con l\'invito ai desideri)');

  // cambio di Babbo Natale
  ok(!!(await denied(admin, `select santa_set_babbo($1, $2)`, [santa, a])), 'Babbo Natale deve essere admin o mister');
  await as(admin, `select santa_set_babbo($1, $2)`, [santa, coach]);
  ok((await count(admin, `select count(*)::int c from secret_santa_assignments`)) === 1, 'chi non è più Babbo Natale vede solo il suo');
  ok((await count(coach, `select count(*)::int c from secret_santa_assignments`)) === 6, 'il nuovo Babbo Natale vede tutto');
  await as(admin, `select santa_set_babbo($1, $2)`, [santa, admin]);
  ok((await count(admin, `select count(*)::int c from secret_santa_assignments`)) === 6, 'un admin può riprendersi il ruolo');

  // togliere qualcuno dopo il sorteggio: gli altri abbinamenti restano
  const arcs = async () => Object.fromEntries((await db.query(`select giver_id, receiver_id from secret_santa_assignments where santa_id=$1`, [santa])).rows.map((r) => [r.giver_id, r.receiver_id]));
  const validPerm = (m) => Object.keys(m).length === new Set(Object.values(m)).size && Object.entries(m).every(([g, r]) => g !== r && m[r] !== undefined);
  const cugino = (await as(admin, `select santa_add_participant($1, null, 'Cugino') id`, [santa])).rows[0].id;
  await as(admin, `select santa_draw($1)`, [santa]);
  let m0 = await arcs();
  const giverOfCugino = Object.keys(m0).find((g) => m0[g] === cugino);
  const res1 = (await as(admin, `select santa_remove_participant($1) r`, [cugino])).rows[0].r;
  let m1 = await arcs();
  const changed1 = Object.keys(m1).filter((g) => m1[g] !== m0[g]);
  ok(res1 === 'kept' && Object.keys(m1).length === 6 && validPerm(m1) && changed1.length <= 2
    && (await db.query(`select drawn_at from secret_santas where id=$1`, [santa])).rows[0].drawn_at !== null,
    'togliere qualcuno dopo il sorteggio: si ricollega chi gli faceva il regalo, gli altri restano uguali');
  ok(changed1.length === 0 || m1[giverOfCugino] !== cugino, '...e nessuno fa più il regalo alla persona tolta');

  // caso difficile: la persona tolta e un'altra si facevano il regalo a vicenda
  const cugina = (await as(admin, `select santa_add_participant($1, null, 'Cugina') id`, [santa])).rows[0].id;
  await as(admin, `select santa_draw($1)`, [santa]);
  const ids = Object.keys(await arcs()).filter((g) => g !== cugina && g !== manual);
  await db.query(`delete from secret_santa_assignments where santa_id=$1`, [santa]);
  const forced = [[cugina, manual], [manual, cugina], ...ids.map((g, i) => [g, ids[(i + 1) % ids.length]])];
  for (const [g, r] of forced) await db.query(`insert into secret_santa_assignments (giver_id, santa_id, receiver_id) values ($1,$2,$3)`, [g, santa, r]);
  const res2 = (await as(admin, `select santa_remove_participant($1) r`, [cugina])).rows[0].r;
  const m2 = await arcs();
  ok(res2 === 'kept' && Object.keys(m2).length === 6 && validPerm(m2) && m2[manual] !== undefined
    && Object.values(m2).includes(manual), 'togliere chi era in coppia "a vicenda": scambio con un\'altra coppia, tutti hanno ancora un regalo');
  ok(!!(await denied(a, `select santa_remove_participant($1)`, [manual])), 'solo Babbo Natale toglie le persone');

  // aggiungere qualcuno dopo il sorteggio lo azzera
  await as(admin, `select santa_add_participant($1, null, 'Nonna')`, [santa]);
  ok((await db.query(`select drawn_at from secret_santas where id=$1`, [santa])).rows[0].drawn_at === null
    && (await count(admin, `select count(*)::int c from secret_santa_assignments`)) === 0, 'cambiare i partecipanti azzera il sorteggio');
  await as(admin, `select santa_draw($1)`, [santa]);
  ok((await as(a, `select body from notifications where type='santa' order by created_at desc, id limit 1`)).rows[0].body.includes('rifatto'), 'notifica "sorteggio rifatto"');

  // eliminazione dell'account: resta solo "Ex membro"
  await as(c, `select delete_my_account()`);
  const exP = (await db.query(`select user_id, display_name from secret_santa_participants where id=$1`, [pc])).rows[0];
  ok(exP.user_id === null && exP.display_name === 'Ex membro', 'chi elimina l\'account resta nel sorteggio solo come "Ex membro"');

  // fine stagione: sparisce e si pulisce
  await setNow('2026-12-31 23:00+01');
  ok((await count(a, `select count(*)::int c from secret_santas`)) === 1, 'visibile fino al 31 dicembre');
  await setNow('2027-01-01 09:00+01');
  ok((await count(a, `select count(*)::int c from secret_santas`)) === 0, 'dal 1 gennaio sparisce');
  ok((await count(admin, `select count(*)::int c from secret_santa_assignments`)) === 0, 'fuori stagione nemmeno Babbo Natale vede gli abbinamenti');
  const wishesBefore = (await db.query(`select count(*)::int c from secret_santa_wishes`)).rows[0].c;
  await db.query(`select santa_cleanup()`);
  const left = (await db.query(`select (select count(*) from secret_santa_wishes)::int w, (select count(*) from secret_santa_exclusions)::int e,
    (select count(*) from secret_santa_assignments)::int a`)).rows[0];
  ok(wishesBefore > 0 && left.w === wishesBefore && left.e === 0 && left.a === 7, 'pulizia: via solo le esclusioni; restano desideri e abbinamenti');
  // cose passate: si riapre in sola lettura
  const arch = (await as(a, `select * from santa_archive()`)).rows;
  ok(arch.length === 1 && arch[0].id === santa && arch[0].season === 2026, 'Ricordi: l\'edizione 2026 compare nell\'archivio');
  const det = (await as(a, `select santa_archive_detail($1) d`, [santa])).rows[0].d;
  ok(det.my_participant && det.assignments.length === 1 && det.assignments[0].giver === det.my_participant, 'archivio: si vede solo il proprio abbinamento');
  ok(det.participants.some((p) => p.wishlist), 'archivio: le liste dei desideri si vedono ancora');
  const detAdmin = (await as(admin, `select santa_archive_detail($1) d`, [santa])).rows[0].d;
  ok(detAdmin.assignments.length === 7, 'archivio: chi l\'ha organizzato vede tutti gli abbinamenti');
  ok(!!(await denied(a, `select santa_set_wishlist($1, 'nuovo')`, [det.my_participant])), 'archivio: in sola lettura');
  ok(!!(await denied(out, `select santa_archive_detail($1)`, [santa])), 'archivio: chi non è della squadra non lo vede');

  // anno dopo: evita di ripetere gli abbinamenti
  await setNow('2027-12-05 12:00+01');
  const santa2 = (await as(admin, `select santa_create($1) id`, [team])).rows[0].id;
  await as(admin, `select santa_draw($1)`, [santa2]);
  const repeats = (await db.query(`
    select count(*)::int c from secret_santa_assignments a2
    join secret_santa_participants g2 on g2.id=a2.giver_id join secret_santa_participants r2 on r2.id=a2.receiver_id
    join secret_santa_participants g1 on g1.user_id=g2.user_id and g1.santa_id=$1
    join secret_santa_participants r1 on r1.user_id=r2.user_id and r1.santa_id=$1
    join secret_santa_assignments a1 on a1.giver_id=g1.id and a1.receiver_id=r1.id
    where a2.santa_id=$2`, [santa, santa2])).rows[0].c;
  ok(repeats === 0, 'il sorteggio dell\'anno dopo non ripete gli abbinamenti');
  // pochi partecipanti e due esclusioni sulla stessa persona (caso reale: 4 persone)
  await db.query(`insert into team_creation_codes (code) values ('SQ-SANTA003')`);
  const capo = await mk('capo4'), v = await mk('violetta'), ch = await mk('chiara4'), se = await mk('sere4');
  const t4 = (await as(capo, `select create_team('Quattro', 'calcio5', '{}', 'SQ-SANTA003') id`)).rows[0].id;
  const code4 = (await db.query('select invite_code from teams where id=$1', [t4])).rows[0].invite_code;
  for (const u of [v, ch, se]) await as(u, `select join_team($1)`, [code4]);
  await as(capo, `update team_members set status='active' where team_id=$1`, [t4]);
  const s4 = (await as(capo, `select santa_create($1) id`, [t4])).rows[0].id;
  const p4 = async (u) => (await db.query(`select id from secret_santa_participants where santa_id=$1 and user_id=$2`, [s4, u])).rows[0].id;
  const [pv, pch, pse, pcapo] = [await p4(v), await p4(ch), await p4(se), await p4(capo)];
  await as(capo, `select santa_set_exclusion($1, $2, true)`, [pv, pch]);
  await as(capo, `select santa_set_exclusion($1, $2, true)`, [pv, pse]);
  let ok4 = true;
  for (let i = 0; i < 10; i++) {
    const err = await denied(capo, `select santa_draw($1)`, [s4]);
    const m = Object.fromEntries((await db.query(`select giver_id, receiver_id from secret_santa_assignments where santa_id=$1`, [s4])).rows.map((r) => [r.giver_id, r.receiver_id]));
    if (err || Object.keys(m).length !== 4 || new Set(Object.values(m)).size !== 4 || Object.entries(m).some(([g, r]) => g === r)
      || [pch, pse].includes(m[pv]) || m[pch] === pv || m[pse] === pv) ok4 = false;
  }
  ok(ok4, '4 persone e 2 esclusioni sulla stessa persona: il sorteggio riesce (coppie che si scambiano il regalo)');
  await as(capo, `select santa_set_exclusion($1, $2, true)`, [pv, pcapo]);
  const imp = await denied(capo, `select santa_draw($1)`, [s4]);
  ok(!!imp && imp.includes('esclusioni'), 'sorteggio davvero impossibile: messaggio chiaro');

  await setNow('2028-12-02 12:00+01');
  await db.query(`select santa_cleanup()`);
  ok((await db.query(`select count(*)::int c from secret_santas where season=2026`)).rows[0].c === 1, 'le edizioni vecchie restano (Ricordi)');
  ok((await as(a, `select count(*)::int c from santa_archive()`)).rows[0].c === 2, 'Ricordi: tutte le edizioni passate, dalla più recente');
  ok((await count(admin, `select count(*)::int c from secret_santas where team_id=$1`, [other])) === 0, 'nessun dato tra squadre');
  await setNow('');
}

// --- lavandaia ---
{
  const setNow = (ts) => db.exec(`select set_config('mambapp.now', '${ts}', false)`);
  const capo = await mk('capo_lav'), la = await mk('lav_a'), lb = await mk('lav_b'), lc = await mk('lav_c'), fuori = await mk('lav_fuori');
  await db.query(`insert into team_creation_codes (code) values ('SQ-LAVA0001')`);
  const tl = (await as(capo, `select create_team('Lavanderia', 'calcio5', '{}', 'SQ-LAVA0001') id`)).rows[0].id;
  const codeL = (await db.query('select invite_code from teams where id=$1', [tl])).rows[0].invite_code;
  for (const u of [la, lb, lc]) await as(u, `select join_team($1)`, [codeL]);
  await as(capo, `update team_members set status='active' where team_id=$1`, [tl]);
  const players = [capo, la, lb, lc];

  ok(!!(await denied(la, `select laundry_save_settings($1, true, 4, 5, 2, null)`, [tl])), 'lavandaia: solo admin e mister la gestiscono');
  await as(capo, `select laundry_save_settings($1, true, 4, 5, 2, null)`, [tl]);
  ok((await count(la, `select count(*)::int c from laundry_settings where team_id=$1 and enabled`, [tl])) === 1, 'i giocatori vedono le impostazioni');
  ok((await count(fuori, `select count(*)::int c from laundry_settings`)) === 0, 'chi è fuori squadra non vede nulla');
  ok(!!(await denied(la, `select laundry_run_due()`)), 'l\'estrazione automatica non si lancia dall\'app');

  const draws = async () => (await db.query(`select user_id, round, draw_date::text d, pickup_date::text p, return_date::text r, canceled_at from laundry_draws where team_id=$1 order by created_at`, [tl])).rows;
  // giovedì 17/12/2026: prima delle 9 niente, dopo le 9 l'estrazione
  await setNow('2026-12-17 08:30+01');
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 0, 'prima delle 9 non estrae');
  await setNow('2026-12-17 10:05+01');
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 1, 'il giovedì dopo le 9 estrae');
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 0, 'una sola estrazione al giorno');
  let d = await draws();
  ok(d.length === 1 && d[0].p === '2026-12-18' && d[0].r === '2026-12-22', 'ritiro venerdì 18, riconsegna martedì 22');
  const notif = (await db.query(`select title, body, data from notifications where user_id=$1 and type='laundry'`, [d[0].user_id])).rows[0];
  ok(!!notif && notif.body.includes('venerdì 18/12') && notif.body.includes('martedì 22/12') && notif.body.startsWith("Tocca a te, sei di turno per il bucato della squadra! Ricordati l'ammorbidente al prezioso ibisco. Ritira le divise") && notif.title === 'Lavandaia · Lavanderia',
    'notifica alla lavandaia con i giorni e il promemoria dell\'ammorbidente');
  await setNow('2026-12-18 10:05+01');
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 0, 'negli altri giorni non estrae');

  // un giro intero: tutti una volta
  const thursday = (i) => new Date(Date.UTC(2026, 11, 17 + 7 * i, 10)).toISOString();
  for (let i = 1; i < 4; i++) { await setNow(thursday(i)); await db.query(`select laundry_run_due()`); }
  d = await draws();
  ok(d.length === 4 && new Set(d.map((x) => x.user_id)).size === 4 && d.every((x) => x.round === 1), 'giro completo: tutti estratti una volta');

  // nuovo giro con un'esclusione: chi è escluso non perde il turno
  await as(capo, `select laundry_set_exclusion($1, $2, true, null)`, [tl, la]);
  for (let i = 4; i < 7; i++) { await setNow(thursday(i)); await db.query(`select laundry_run_due()`); }
  d = await draws();
  const round2 = d.filter((x) => x.round === 2).map((x) => x.user_id);
  ok(round2.length === 3 && !round2.includes(la), 'chi è escluso viene saltato');
  await setNow(thursday(7)); await db.query(`select laundry_run_due()`);
  d = await draws();
  ok(d[d.length - 1].round === 3 && d[d.length - 1].user_id !== la, 'finiti i disponibili si ricomincia il giro');
  await as(capo, `select laundry_set_exclusion($1, $2, false)`, [tl, la]);
  await setNow(thursday(8)); await db.query(`select laundry_run_due()`);
  d = await draws();
  ok(d[d.length - 1].user_id === la, 'tolta l\'esclusione, chi aveva saltato il giro ha la precedenza');

  // estrazione rifatta a mano
  const before = d[d.length - 1].user_id;
  const newId = (await as(capo, `select laundry_draw_now($1) id`, [tl])).rows[0].id;
  d = await draws();
  const canceled = d.filter((x) => x.canceled_at);
  ok(canceled.length === 1 && canceled[0].user_id === before && d[d.length - 1].user_id !== before && !!newId,
    'rifare l\'estrazione: la precedente si annulla ed esce un\'altra persona');
  ok((await count(before, `select count(*)::int c from notifications where type='laundry' and body like 'Cambio di programma%'`)) === 1, '...e chi era stato estratto lo sa');
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 0, 'dopo un\'estrazione a mano lo stesso giorno non ne parte un\'altra');
  ok(!!(await denied(la, `select laundry_draw_now($1)`, [tl])), 'solo admin e mister estraggono a mano');

  // esclusione fino a una data
  ok(!!(await denied(capo, `select laundry_set_exclusion($1, $2, true, '2020-01-01')`, [tl, lb])), 'niente esclusioni nel passato');
  ok(!!(await denied(capo, `select laundry_set_exclusion($1, $2, true, null)`, [tl, fuori])), 'non si esclude chi non è in squadra');
  await as(capo, `select laundry_set_exclusion($1, $2, true, (laundry_today() + 2))`, [tl, lb]);
  ok((await count(la, `select count(*)::int c from laundry_exclusions where team_id=$1`, [tl])) === 1, 'le esclusioni si vedono');
  // note aggiuntive: si aggiungono dopo il promemoria fisso
  await as(capo, `select laundry_save_settings($1, true, 4, 5, 2, 'Borsa blu in spogliatoio.')`, [tl]);
  const withNote = (await as(capo, `select laundry_draw_now($1) id`, [tl])).rows[0].id;
  const nb = (await db.query(`select body from notifications where type='laundry' and data->>'laundry_id' = $1`, [withNote])).rows[0]?.body ?? '';
  ok(nb.includes("ibisco. Borsa blu in spogliatoio. Ritira le divise"), 'le note di admin/mister si aggiungono dopo il promemoria dell\'ammorbidente');
  // disattivata: niente estrazioni
  await as(capo, `select laundry_save_settings($1, false, 4, 5, 2, 'Usa poco detersivo')`, [tl]);
  await setNow(thursday(9));
  ok((await db.query(`select laundry_run_due() n`)).rows[0].n === 0, 'lavandaia disattivata: nessuna estrazione');
  ok(players.length === 4, 'fine test lavandaia');
  await setNow('');
}

// --- carte: segnapunti (briscola, scopa, scala 40) ---
{
  const capo = await mk('capo_carte'), ca = await mk('carte_a'), cb = await mk('carte_b'), cc = await mk('carte_c'), cfuori = await mk('carte_fuori');
  await db.query(`insert into team_creation_codes (code) values ('SQ-CARTE001')`);
  const tc = (await as(capo, `select create_team('Briscolari', 'carte', '{}', 'SQ-CARTE001') id`)).rows[0].id;
  ok(!!tc, 'carte: si crea un gruppo con sport "carte"');
  const codeC = (await db.query('select invite_code from teams where id=$1', [tc])).rows[0].invite_code;
  for (const u of [ca, cb, cc]) await as(u, `select join_team($1)`, [codeC]);
  await as(capo, `update team_members set status='active' where team_id=$1`, [tc]);
  const ev = (await as(capo, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{match}','Serata',now(),$2) returning id`, [tc, capo])).rows[0].id;
  const side = (points, ...players) => ({ points, players: players.map((p) => (p.length === 36 ? { user_id: p } : { name: p })) });
  const save = (u, game, sides, id = null) => as(u, `select card_match_save($1, $2, $3, $4) id`, [id, ev, game, JSON.stringify(sides)]);

  // briscola a coppie, con una persona senza app
  const m1 = (await save(ca, 'briscola', [side(75, ca, cb), side(45, cc, 'Nonno Bepi')])).rows[0].id;
  const rows = (await as(cb, `select display_name, side, points, winner from card_match_players where match_id=$1 order by side, display_name`, [m1])).rows;
  ok(rows.length === 4 && rows.filter((r) => r.winner).length === 2 && rows.find((r) => r.display_name === 'Nonno Bepi')?.winner === false, 'briscola a coppie: vince la coppia con più punti');
  // pari = pareggio
  const m2 = (await save(cb, 'briscola', [side(60, ca), side(60, cb)])).rows[0].id;
  ok((await count(ca, `select count(*)::int c from card_match_players where match_id=$1 and winner`, [m2])) === 0, 'briscola 60 a 60: pareggio');
  // scala 40: vince chi ha meno punti
  const m3 = (await save(cc, 'scala40', [side(101, ca), side(12, cb), side(55, cc)])).rows[0].id;
  ok((await as(ca, `select display_name from card_match_players where match_id=$1 and winner`, [m3])).rows[0]?.display_name === 'carte_b', 'scala 40: vince chi ha meno punti');
  // controlli
  ok(!!(await denied(ca, `select card_match_save(null, $1, 'briscola', $2)`, [ev, JSON.stringify([side(70, ca, cb), side(50, cc)])])), 'coppia contro singolo: rifiutato');
  ok(!!(await denied(ca, `select card_match_save(null, $1, 'scopa', $2)`, [ev, JSON.stringify([side(11, ca), side(5, ca)])])), 'la stessa persona due volte: rifiutato');
  ok(!!(await denied(ca, `select card_match_save(null, $1, 'scala40', $2)`, [ev, JSON.stringify([side(10, ca)])])), 'scala 40 da soli: rifiutato');
  ok(!!(await denied(ca, `select card_match_save(null, $1, 'poker', $2)`, [ev, JSON.stringify([side(1, ca), side(2, cb)])])), 'gioco sconosciuto: rifiutato');
  ok(!!(await denied(ca, `select card_match_save(null, $1, 'scopa', $2)`, [ev, JSON.stringify([side(11, ca), side(5, cfuori)])])), 'persona di fuori: rifiutata');
  ok(!!(await denied(cfuori, `select card_match_save(null, $1, 'scopa', $2)`, [ev, JSON.stringify([side(11, ca), side(5, cb)])])), 'chi non è del gruppo non segna partite');
  ok((await count(cfuori, `select count(*)::int c from card_matches`)) === 0 && (await count(cfuori, `select count(*)::int c from card_match_players`)) === 0, 'chi non è del gruppo non vede le partite');
  ok(!!(await denied(ca, `insert into card_matches (team_id, event_id, game) values ($1, $2, 'scopa')`, [tc, ev])), 'niente scritture dirette');
  // modifiche: chi l'ha segnata o admin/mister
  ok(!!(await denied(cc, `select card_match_save($1, $2, 'briscola', $3)`, [m1, ev, JSON.stringify([side(80, ca, cb), side(40, cc, 'Nonno Bepi')])])), 'non si modifica la partita segnata da altri');
  await save(capo, 'briscola', [side(40, ca, cb), side(80, cc, 'Nonno Bepi')], m1);
  const winners = (await as(ca, `select display_name from card_match_players where match_id=$1 and winner`, [m1])).rows.map((r) => r.display_name).sort();
  ok(winners.join(',') === 'Nonno Bepi,carte_c', 'l\'admin corregge la partita: cambia chi vince');
  ok(!!(await denied(cc, `select card_match_delete($1)`, [m2])), 'non si elimina la partita segnata da altri');
  await as(cb, `select card_match_delete($1)`, [m2]);
  ok((await count(ca, `select count(*)::int c from card_matches where team_id=$1`, [tc])) === 2, 'chi l\'ha segnata la elimina');
  // account eliminato: resta "Ex membro"
  await as(cc, `select delete_my_account()`);
  ok((await count(ca, `select count(*)::int c from card_match_players where display_name='Ex membro' and user_id is null`)) === 2, 'chi elimina l\'account resta nelle partite come "Ex membro"');
}

// --- 042: gruppi per un gioco di carte e squadre senza codice (fino a 5) ---
console.log('\n— Giochi e squadre senza codice —');
{
  const db = await newDb();
  const { as, mk } = helpers(db);
  for (const m of migrations) await applyMigration(db, m);
  const denied = async (user, q, params) => { try { await as(user, q, params); return false; } catch (e) { return e.message; } };
  const nuova = await mk('nuova_persona');
  const sports = ['briscola', 'scopa', 'scala40', 'carte', 'calcio5'];
  for (const sp of sports) await as(nuova, `select create_team($1, $2) id`, ['Gruppo ' + sp, sp]);
  ok((await db.query(`select count(*)::int c from teams where created_by=$1`, [nuova])).rows[0].c === 5, 'senza codice si creano fino a 5 squadre o gruppi (anche briscola, scopa, scala 40)');
  ok((await db.query(`select count(*)::int c from team_members where user_id=$1 and is_admin`, [nuova])).rows[0].c === 5, 'chi crea è admin di ogni squadra');
  const msg = await denied(nuova, `select create_team('Sesta', 'basket5')`);
  ok(!!msg && msg.includes('5 squadre'), 'la sesta senza codice è rifiutata con un messaggio chiaro');
  await db.query(`insert into team_creation_codes (code) values ('SQ-SESTA001')`);
  ok(!!(await as(nuova, `select create_team('Sesta', 'basket5', '{}', 'SQ-SESTA001') id`)).rows[0].id, 'oltre le 5 si crea con un codice');
  ok(!!(await denied(nuova, `select create_team('Poker', 'poker')`)), 'sport sconosciuto rifiutato');
  ok((await db.query(`select plan from teams where name='Gruppo briscola'`)).rows[0].plan === 'free', 'le squadre create senza codice partono nel piano gratuito');
}

console.log('\n— Biliardo —');
{
  const db = await newDb();
  const { as, mk } = helpers(db);
  for (const m of migrations) await applyMigration(db, m);
  const denied = async (user, q, params) => { try { await as(user, q, params); return false; } catch (e) { return e.message; } };
  const capo = await mk('capo_biliardo'), ba = await mk('bil_a'), bb = await mk('bil_b');
  for (const sp of ['pool', 'birilli5', 'goriziana', 'carambola', 'snooker'])
    ok(!!(await as(capo, `select create_team($1, $2) id`, ['Gruppo ' + sp, sp])).rows[0].id, `si crea un gruppo di biliardo: ${sp}`);
  await db.query(`insert into team_creation_codes (code) values ('SQ-BUR00001')`);
  ok(!!(await as(capo, `select create_team('Burrachisti', 'burraco', '{}', 'SQ-BUR00001') id`)).rows[0].id, 'si crea un gruppo di burraco');
  await db.query(`insert into team_creation_codes (code) values ('SQ-BIL00001')`);
  const tb = (await as(capo, `select create_team('Stecche', 'biliardo', '{}', 'SQ-BIL00001') id`)).rows[0].id;
  ok(!!tb, 'si crea un gruppo "biliardo" a più tipi');
  const code = (await db.query('select invite_code from teams where id=$1', [tb])).rows[0].invite_code;
  for (const u of [ba, bb]) await as(u, `select join_team($1)`, [code]);
  await as(capo, `update team_members set status='active' where team_id=$1`, [tb]);
  const ev = (await as(capo, `insert into events (team_id,types,title,starts_at,created_by) values ($1,'{match}','Serata al bar',now(),$2) returning id`, [tb, capo])).rows[0].id;
  const side = (points, ...players) => ({ points, players: players.map((p) => (p.length === 36 ? { user_id: p } : { name: p })) });
  const save = (u, game, sides) => as(u, `select card_match_save(null, $1, $2, $3) id`, [ev, game, JSON.stringify(sides)]);
  const m1 = (await save(ba, 'pool', [side(3, ba), side(1, bb)])).rows[0].id;
  const w = (await as(bb, `select display_name from card_match_players where match_id=$1 and winner`, [m1])).rows;
  ok(w.length === 1 && w[0].display_name === 'bil_a', 'pool: vince chi ha vinto più partite');
  const m2 = (await save(bb, 'birilli5', [side(60, ba, capo), side(48, bb, 'Zio Tonino')])).rows[0].id;
  ok((await as(ba, `select count(*)::int c from card_match_players where match_id=$1 and winner`, [m2])).rows[0].c === 2, 'all\'italiana in coppia: vince la coppia con più punti');
  ok(!!(await denied(ba, `select card_match_save(null, $1, 'carambola', $2)`, [ev, JSON.stringify([side(10, ba), side(5, bb), side(3, capo)])])), 'biliardo in tre: rifiutato');
  const m3 = (await save(ba, 'burraco', [side(2010, ba, capo), side(1450, bb, 'Zia Lina')])).rows[0].id;
  ok((await as(bb, `select count(*)::int c from card_match_players where match_id=$1 and winner`, [m3])).rows[0].c === 2, 'burraco in coppia: vince chi arriva prima ai 2005');
  ok(!!(await denied(ba, `select card_match_save(null, $1, 'bocce', $2)`, [ev, JSON.stringify([side(1, ba), side(0, bb)])])), 'gioco sconosciuto: rifiutato');
}

console.log(fails ? `\n${fails} TEST FALLITI` : '\nTutti i test superati');
process.exit(fails ? 1 : 0);
