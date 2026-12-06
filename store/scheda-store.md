# MambApp sugli store: testi pronti e passaggi

## Account sviluppatore (li crei tu: pagamento, password e accettazione dei termini sono tuoi)

| Store | Link | Costo | Note |
|---|---|---|---|
| Google Play | https://play.google.com/console/signup | 25 $ una tantum | Serve verifica d’identità con documento. Gli account **personali** nuovi devono fare un **test chiuso con almeno 12 tester per 14 giorni** prima di poter pubblicare a tutti. |
| Apple | https://developer.apple.com/programs/enroll/ | 99 $ all’anno | Serve un Apple ID con verifica in due passaggi. Poi l’app si gestisce da https://appstoreconnect.apple.com |

Nome sviluppatore: è il nome che appare sullo store sotto “MambApp”. Con un account personale è il tuo nome e cognome.

## Da fare prima dell’invio

- [ ] **Email di contatto dedicata** (es. un nuovo indirizzo solo per MambApp). Gli store la mostrano pubblicamente. Va scritta in `src/lib/contact.ts`.
- [ ] **Account demo per i revisori**: l’app richiede l’accesso, quindi Apple e Google vogliono username e password di prova, con una squadra di esempio già pronta (qualche evento, una multa, una comunicazione).
- [ ] **Screenshot**: almeno 2 per Android e 3 per iPhone (6,9" o 6,5"). Si possono fare dal simulatore iPhone sul Mac.
- [ ] **Notifiche push su Android**: per la versione Play Store serve collegare Firebase (gratuito). Senza, l’app funziona ma su Android non arrivano le push.

## Indirizzi da inserire negli store

- Informativa privacy: https://mambapp.expo.app/privacy
- Eliminazione account (Google Play): https://mambapp.expo.app/delete-account
- Sito / supporto: https://mambapp.expo.app/guide

## Testi della scheda

**Nome:** MambApp

**Sottotitolo iOS (max 30):** La tua squadra, in tasca

**Descrizione breve Google (max 80):** Rosa, calendario, convocazioni, multe e bacheca della tua squadra di calcio.

**Descrizione completa:**

MambApp è l’app per gestire la vita interna della tua squadra di calcio, a 5, a 7, a 8 o a 11.

⚽ ROSA – Giocatori, ruoli, numeri di maglia e mister, sempre aggiornati.
📅 CALENDARIO – Partite, allenamenti, amichevoli, ritiri ed eventi sociali, anche ripetuti su più date.
✅ CONVOCAZIONI – Il mister convoca, ognuno risponde “ci sono” o “non ci sono”, con promemoria automatico.
💶 MULTE INTERNE – Tariffario della squadra, multe con scadenza, chi deve pagare e cassa sempre chiara.
📣 BACHECA – Comunicazioni per tutta la squadra.
🔔 NOTIFICHE – Avvisi per multe, convocazioni, eventi e comunicazioni.
🎨 I TUOI COLORI – L’app si colora con i colori e il logo della tua squadra.

Ruoli chiari: amministratore, mister, esattore e giocatore, ognuno con i suoi permessi.
Si entra solo con il codice invito della squadra e l’approvazione dell’amministratore.
Puoi far parte di più squadre con un solo account.

Per registrarti servono solo username, email e password: nessun altro dato personale. Niente pubblicità.

**Parole chiave iOS (max 100):** calcio,calcetto,squadra,multe,convocazioni,allenamenti,rosa,calendario,mister,partite

**Categoria:** Sport

## Risposte ai questionari

**Classificazione contenuti:** nessun contenuto violento, sessuale, gioco d’azzardo o droghe. Gli utenti possono comunicare tra loro (bacheca della squadra) → età consigliata Apple 12+, PEGI 3/“Tutti” con interazione tra utenti.

**Sicurezza dei dati (Google) / Privacy app (Apple):**
- Dati raccolti: email, username (identificativo utente), foto (facoltative), contenuti generati dagli utenti (messaggi in bacheca e all’assistenza), identificativo del dispositivo per le notifiche.
- Uso: solo funzionamento dell’app e gestione dell’account. Nessuna pubblicità, analisi o tracciamento.
- Condivisi con terzi: no (Supabase ed Expo sono fornitori che trattano i dati per nostro conto).
- Cifrati in transito: sì. L’utente può chiedere l’eliminazione: sì (dall’app e dalla pagina eliminazione account).
- Apple “Tracciamento”: no.

**Crittografia (Apple):** l’app usa solo la crittografia standard (HTTPS), già dichiarata nella configurazione.

**Pubblicità:** no. **App per bambini:** no.

## Comandi per le build (li lancio io quando gli account sono attivi)

```bash
npx eas-cli build --platform android --profile production
```

```bash
npx eas-cli build --platform ios --profile production
```

```bash
npx eas-cli submit --platform android --profile production
```

```bash
npx eas-cli submit --platform ios --profile production
```
