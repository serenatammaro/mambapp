# MambApp ⚽

> **Portfolio** — A cross-platform app (Android, iOS, web) for running an amateur football team: roster, match call-ups, fines, calendar, team board and push notifications. Built from scratch with React Native, Expo, TypeScript and Supabase, with role-based permissions enforced in the database through Row Level Security. Currently in alpha, used by a real team.

App per la gestione interna di una squadra di calcio (a 5, 7, 8 o 11): rosa, multe, calendario, convocazioni, comunicazioni e notifiche.
Un solo codice per **Android, iOS e web** (React Native + Expo SDK 58 + TypeScript + Supabase).

## Funzionalità (MVP)

| Ruolo | Cosa può fare |
|---|---|
| **Tutti** | Bacheca (scrivere e cancellare i propri messaggi), rispondere alle convocazioni, vedere rosa, calendario e cassa multe |
| **Admin** | Squadra (nome, codice invito), assegna i ruoli, approva le richieste, gestisce rosa e calendario, cancella qualsiasi messaggio |
| **Mister** | Gestisce rosa e calendario ed è l’**unico che fa le convocazioni** |
| **Esattore** | È l’**unico che gestisce le multe**: assegna, segna come pagate, tariffario |

I ruoli sono **combinabili**: chi crea la squadra li ha tutti e tre e può cederli. La squadra deve avere sempre almeno un Admin.

Notifiche (in-app + push): multe, convocazioni, comunicazioni, richieste di ingresso e approvazioni.

**Super admin**: imposta il flag `is_super_admin` sul tuo profilo (vedi sotto). Vedi tutte le squadre e hai i permessi di admin ovunque.

## Struttura

```
src/
  app/            schermate (Expo Router: ogni file è una rotta)
    (auth)/       login e registrazione
    (tabs)/       Home, Calendario, Multe, Rosa, Bacheca
    event/ fine/ announcement/ member/   dettagli e moduli
  components/     componenti grafici riutilizzabili (ui.tsx, …)
  hooks/          useAuth, useTeam (squadra corrente e ruolo), useData
  lib/            client Supabase, tipi, formattazione, notifiche push
supabase/
  migrations/     schema del database: file numerati da eseguire in ordine
  tests/          test automatici dello schema e dei permessi
```

La sicurezza è applicata **nel database** (Row Level Security): anche chiamando direttamente le API, un giocatore non può dare multe, segnarsi una multa come pagata, promuoversi admin o vedere i dati di altre squadre.

## Configurazione (una volta sola)

1. Crea un progetto gratuito su [supabase.com](https://supabase.com).
2. **SQL Editor** → esegui in ordine i file di `supabase/migrations/` (001, 002, …). Per aggiornare un progetto esistente basta eseguire solo le migrazioni nuove.
3. **Authentication → Sign In / Providers → Email**: disattiva *Confirm email*. Il servizio email gratuito di Supabase invia solo pochi messaggi all'ora e bloccherebbe le registrazioni.
4. Copia `.env.example` in `.env.local` e inserisci URL e *Publishable key* (Project Settings → API Keys).
5. Dopo esserti registrato nell'app, nel SQL Editor esegui:
   ```sql
   update public.profiles set is_super_admin = true where username = 'TUO_USERNAME';
   ```

## Sviluppo

```bash
export PATH="$HOME/.local/node/bin:$PATH"   # Node è installato nella tua cartella utente
npm start              # avvia il server di sviluppo
```

- **Telefono**: installa *Expo Go* dal Play Store e scansiona il QR code (telefono e Mac sulla stessa rete Wi-Fi; altrimenti `npx expo start --tunnel`).
- **Browser**: premi `w` nel terminale.
- Controlli: `npm run typecheck`, `npx expo lint`, `npm run test:db` (testa schema e permessi su un Postgres in memoria).

## Notifiche push

- Le notifiche **in-app** (campanella) funzionano subito ovunque.
- Le **push** vengono inviate dal database tramite Expo Push Service (gratuito).
- Su **Android con Expo Go** le push non sono supportate (limite di Expo dalla SDK 53). Per riceverle serve una *build di sviluppo*, gratuita con un account Expo:
  ```bash
  npx eas-cli@latest login
  npx eas-cli@latest init                 # collega il progetto (aggiunge projectId)
  npx eas-cli@latest build --profile development --platform android
  ```
  Per Android serve anche Firebase Cloud Messaging (gratuito): vedi https://docs.expo.dev/push-notifications/fcm-credentials/

## Pubblicazione negli store

- Android: `npx eas-cli@latest build --profile production --platform android` → `eas submit` (account Google Play Developer, 25 $ una tantum).
- iOS: `npx eas-cli@latest build --profile production --platform ios` (Apple Developer Program, 99 $/anno).
- Web: `npx expo export --platform web` → cartella `dist/` da caricare su un hosting statico gratuito.

Identificativo app: `com.mambapp.app` (modificabile in `app.json` prima della prima pubblicazione).

## Distribuzione alfa (gratuita)

- **Web (iPhone e computer):** https://mambapp.expo.app — da Safari: Condividi → Aggiungi alla schermata Home.
  Aggiornare: `rm -rf dist && npx expo export --platform web && npx eas-cli deploy --prod`
- **Android (APK):** `npx eas-cli build --platform android --profile preview`, poi pubblicare il file come nuova release (nome `MambApp.apk`) nel repository pubblico https://github.com/serenatammaro/mambapp-android: il link di /android punta sempre all’ultima release.
- **Aggiornamenti senza reinstallare** (solo modifiche al codice JavaScript, non a pacchetti nativi):
  `npx eas-cli update --channel preview --environment preview --message "descrizione"`
  Se si aggiunge un pacchetto con codice nativo, aumentare `version` in `app.json` e rifare la build.

### Codice e versioni
Il codice è salvato nel repository privato https://github.com/serenatammaro/mambapp.
Dopo ogni modifica: `git add -A && git commit -m "descrizione" && git push`.

Avvio del server di sviluppo: `npm start` (Expo Go) oppure `npm run web`.
