// Guida rapida all'uso dell'app (pubblica: visibile anche senza account)
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SportShield } from '@/components/brand/SportShield';
import { Button, colors, HeaderIcon, Muted, Screen, styles } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { WHATS_NEW } from '@/lib/whatsNew';

type IconName = keyof typeof Ionicons.glyphMap;

interface Section {
  icon: IconName;
  title: string;
  steps: ReactNode[];
}

/** "Novità": si aggiorna da sola con l'elenco delle funzionalità nuove (src/lib/whatsNew.ts) */
const NEWS: Section = {
  icon: 'sparkles-outline',
  title: 'Novità',
  steps: WHATS_NEW.flatMap((entry) => entry.items.map((item) => `${item.title}. ${item.text}`)),
};

const SECTIONS: Section[] = [
  ...(NEWS.steps.length ? [NEWS] : []),
  {
    icon: 'apps-outline',
    title: 'Sport e giochi',
    steps: [
      'MambApp non è solo per il calcio. Ogni squadra o gruppo sceglie cosa fa, tra due sezioni: Sport e Giochi.',
      'Calcio (a 5, 7, 8 o 11): convocazioni, risultati e marcatrici e marcatori.',
      'Basket (5 contro 5 o 3x3): ruoli del basket, punti della squadra e di ogni persona.',
      'Giochi: carte (briscola, scopa, scala 40, burraco) e biliardo (pool, all’italiana a 5 birilli, goriziana, carambola, snooker). Un gruppo può fare un gioco solo oppure “Giochiamo un po’ a tutto” (il gioco si sceglie a ogni partita). Serate di gioco e tornei nel calendario, partite segnate con i punti e classifiche del gruppo.',
      'Tutto il resto vale per tutti: bacheca, multe, notifiche, lavandaia e Secret Santa. Se fai parte sia di squadre sportive sia di gruppi di gioco, in “Le tue squadre” e nel Profilo li trovi divisi in Sport e Giochi.',
    ],
  },
  {
    icon: 'person-add-outline',
    title: 'Entrare nella tua squadra',
    steps: [
      'Registrati con username, email e password (nessun altro dato personale).',
      'Chiedi il codice invito a chi gestisce la tua squadra.',
      'Inserisci il codice in “Entra in una squadra”.',
      'Attendi l’approvazione: appena l’admin o il mister ti accetta, sei dentro.',
    ],
  },
  {
    icon: 'shield-outline',
    title: 'Creare una nuova squadra',
    steps: [
      'Registrati e scegli cosa fate insieme: Sport (calcio a 5, 7, 8 o 11, basket o basket 3x3) o Giochi (carte o biliardo, un gioco solo o un po’ di tutto). Poi tocca “No, creo io la squadra”.',
      'Scrivi il nome, scegli i colori e, se vuoi, il logo. Non serve nessun codice: è gratis e puoi creare fino a 5 squadre o gruppi. Oltre le 5 serve un codice di creazione, che puoi richiedere dal modulo.',
      'Lo sport o il gioco si può cambiare dopo in Impostazioni squadra. Per creare un’altra squadra quando ne hai già una: “Le tue squadre” → “Crea una squadra o un gruppo”.',
      'Diventi automaticamente Admin, Mister ed Esattore: potrai poi passare i ruoli ad altri.',
      'Condividi il codice invito che trovi nella scheda Rosa e approva le richieste che arrivano.',
    ],
  },
  {
    icon: 'people-outline',
    title: 'I ruoli',
    steps: [
      'Admin: gestisce la squadra (nome, colori, logo, codice invito), assegna i ruoli, la rosa e il calendario.',
      'Mister: gestisce rosa e calendario ed è l’unico che fa le convocazioni.',
      'Esattore: è l’unico che assegna le multe, le segna come pagate e cura il tariffario.',
      'Tutti: scrivono in bacheca, rispondono alle convocazioni, vedono rosa, calendario e cassa multe.',
      'Una persona può avere più ruoli. Li assegna l’admin dalla Rosa toccando il nome del membro.',
    ],
  },
  {
    icon: 'calendar-outline',
    title: 'Calendario e convocazioni',
    steps: [
      'Admin e mister creano gli eventi scegliendo uno o più tipi: partita, allenamento, amichevole, ritiro (anche su più giorni, con data di inizio e fine) o sociale.',
      'Ogni evento è privato (solo squadra) se non lo rendi pubblico; le partite sono sempre pubbliche.',
      'Puoi creare lo stesso evento su più giorni (es. tutti i martedì del mese): ogni data diventa un evento a sé.',
      'Il mister sceglie chi convocare: ogni persona convocata riceve una notifica.',
      'Se 48 ore prima di un evento non c’è ancora nessun convocato, admin e mister ricevono un promemoria.',
      'Apri l’evento e tocca “Ci sono” o “Non ci sono”, aggiungendo una nota se serve (es. “arrivo in ritardo”).',
      'Nel dettaglio dell’evento vedi chi c’è, chi no e chi deve ancora rispondere.',
    ],
  },
  {
    icon: 'football-outline',
    title: 'Risultati e marcatori',
    steps: [
      'Dal giorno della partita, admin e mister aprono la partita o l’amichevole e toccano “Inserisci risultato e marcatori”.',
      'Si inseriscono i gol fatti e subiti e, con + e −, i gol di ogni marcatrice o marcatore (in alto chi era presente; “Mostra tutta la squadra” per gli altri).',
      'I gol di chi non è in app o gli autogol non vanno assegnati: contano solo nel risultato.',
      'Tutta la squadra vede il risultato nella pagina della partita e nel calendario (verde vinta, giallo pareggio, rosso persa).',
      'Basket: al posto dei gol si inseriscono i punti, della squadra e di ogni persona; il numero si può anche scrivere direttamente toccandolo.',
    ],
  },
  {
    icon: 'layers-outline',
    title: 'Carte e biliardo: serate, partite e classifiche',
    steps: [
      'Admin e mister creano nel calendario una “Serata di gioco” o un “Torneo” e convocano come sempre.',
      'Dal giorno della serata chiunque del gruppo apre l’evento e tocca “Segna una partita”: nei gruppi a più giochi sceglie il gioco (negli altri è già scelto), poi chi gioca (uno contro uno o in coppia; nella scala 40 da 2 a 6 persone, anche chi non ha l’app) e i punti.',
      'Briscola, scopa e burraco: vince chi fa più punti (a pari punti è pareggio). Scala 40: i punti sono di penalità, vince chi ne ha meno.',
      'Biliardo, uno contro uno o in coppia: nel pool si segnano le partite vinte da ognuno (es. al meglio di 5); all’italiana, goriziana, carambola e snooker i punti finali. Vince chi ne ha di più, a pari punti è pareggio.',
      'Una partita la modifica o la elimina chi l’ha segnata, l’admin o il mister.',
      'In Home, “Classifiche”: 3 punti a vittoria e 1 a pareggio, per serate o tornei (e per gioco, nei gruppi a più giochi). In coppia la vittoria conta per tutte e due.',
    ],
  },
  {
    icon: 'stats-chart-outline',
    title: 'Statistiche (servizio aggiuntivo su richiesta)',
    steps: [
      'Le statistiche sono un servizio aggiuntivo: per attivarle scrivi da “Contatta il team MambApp”. Le trovi nella Home, alla voce “Statistiche”.',
      'Scegli cosa guardare: Allenamenti, Partite, Amichevoli o Tutto, e il periodo (ultimo mese, 3 mesi, stagione, sempre o date a scelta).',
      'Presenze: per ogni persona vedi presenze, assenze giustificate, assenze segnate, ritiri all’ultimo e risposte mancanti, con il confronto con la media della squadra.',
      'Admin e mister vedono tutta la squadra; ogni giocatrice o giocatore vede le proprie presenze.',
      'Risultati e gol (Partite e Amichevoli separate): vinte, pareggi e perse, gol fatti e subiti, medie a partita, classifica marcatrici con i gol a presenza e l’elenco partita per partita.',
      'Admin e mister possono correggere la presenza effettiva dalla pagina dell’evento (“Presenza”: assente o ritiro all’ultimo) e aggiungere presenze di eventi passati.',
    ],
  },
  {
    icon: 'document-text-outline',
    title: 'Importare la stagione da Excel (servizio aggiuntivo su richiesta)',
    steps: [
      'Admin e mister, in Statistiche → “Importa da Excel”, caricano i dati della stagione già giocata: presenze agli allenamenti, partite e amichevoli con risultato, convocate e marcatrici.',
      'Va bene anche il proprio file così com’è: le tab con le persone sulle righe e le date sulle colonne vengono riconosciute da sole, e il calendario aiuta a capire chi giocava in casa.',
      'In alternativa, dal sito si scarica il modello Excel di MambApp con le tab Partite, Allenamenti, Convocate e Marcatrici già pronte e le istruzioni.',
      'Prima di importare c’è l’anteprima: puoi cambiare il tipo di ogni tab, abbinare i nomi del file alle persone in app, invertire un punteggio e scegliere come contare le celle vuote degli allenamenti.',
      'Date con l’anno sbagliato (es. 2023 al posto del 2026) vengono corrette e segnalate. Si importano solo i giorni passati; ricaricando il file i dati si aggiornano senza doppioni.',
      'Dal telefono si può importare con l’app aggiornata; il modello si scarica dal sito mambapp.expo.app.',
    ],
  },
  {
    icon: 'cash-outline',
    title: 'Multe',
    steps: [
      'L’esattore assegna le multe, anche a più persone insieme, scegliendo dal tariffario o scrivendo il motivo.',
      'Chi riceve una multa riceve anche una notifica.',
      'Ogni multa ha una scadenza (di default 3 mesi): 48 ore prima arriva un promemoria se non è ancora pagata, e dopo la scadenza risulta “In ritardo”.',
      'Nella scheda Multe vedi le tue, quelle di tutta la squadra e il riepilogo per persona, con il totale da incassare e la cassa.',
    ],
  },
  {
    icon: 'megaphone-outline',
    title: 'Bacheca e notifiche',
    steps: [
      'Chiunque può scrivere alla squadra dalla Bacheca: tutta la squadra riceve una notifica.',
      'La campanella in alto raccoglie tutte le notifiche: multe, convocazioni, comunicazioni e richieste.',
    ],
  },
  {
    icon: 'globe-outline',
    title: 'Pagina pubblica della squadra',
    steps: [
      'Dalla schermata di accesso, “Guarda le squadre” mostra le squadre che hanno scelto di essere visibili, anche senza account.',
      'Per rendere visibile la tua squadra (solo admin): tocca l’icona del profilo in alto a destra → “Impostazioni squadra” → nella sezione “Pagina pubblica” attiva “Squadra visibile a tutti”.',
      'Da quel momento la squadra compare nell’elenco “Guarda le squadre”: chiunque può cercarla per nome e aprire la sua pagina.',
      'Nella pagina pubblica si vedono nome, logo, mister, rosa (username, numero di maglia e ruolo in campo) e i prossimi eventi pubblici. Non si vedono mai foto, codice invito, multe, bacheca o note degli eventi.',
      'Gli eventi compaiono solo se pubblici: le partite lo sono sempre, gli altri eventi solo se attivi “Evento pubblico” quando li crei.',
      'Non vuoi comparire? Tocca l’icona del profilo → nella sezione “Le mie squadre” disattiva “Mostrami nella pagina pubblica”.',
      'Per nascondere di nuovo tutta la squadra, l’admin disattiva lo stesso interruttore “Squadra visibile a tutti”.',
    ],
  },
  {
    icon: 'swap-horizontal-outline',
    title: 'Più squadre',
    steps: [
      'Puoi far parte di più squadre (es. calcio a 5 e basket), con ruoli diversi in ognuna.',
      'Entra in un’altra squadra dal Profilo con il suo codice invito.',
      'Passi da una squadra all’altra dalla Home o dal Profilo: colori, logo e dati cambiano di conseguenza.',
    ],
  },
  {
    icon: 'gift-outline',
    title: 'Secret Santa (a dicembre)',
    steps: [
      'Dal 1° al 31 dicembre un admin può organizzare il Secret Santa dalla Home: diventa Babbo Natale, sceglie chi partecipa e fa il sorteggio.',
      'Ognuno scopre in privato a chi fa il regalo e scrive la sua lista dei desideri, che vedono gli altri partecipanti.',
      'Finito dicembre lo ritrovi in Profilo → Ricordi, in sola lettura: il tuo abbinamento e le liste dei desideri.',
    ],
  },
  {
    icon: 'snow-outline',
    title: 'Le feste in MambApp',
    steps: [
      'Dal 1° dicembre al 6 gennaio la neve cade in tutta l’app e un mucchietto di neve si posa in fondo allo schermo (sopra la barra in basso, senza coprire i pulsanti).',
      'Fino al 26 dicembre si affacciano Babbo Natale e la renna: toccali per una battuta di Natale.',
      'Dal 27 dicembre al 2 gennaio, fuochi d’artificio e segni zodiacali: tocca il segno per l’oroscopo (inventato) del nuovo anno.',
      'Dal 3 al 6 gennaio passa la Befana, con le sue battute.',
      'Se il telefono ha attivo “Riduci movimento” (o “Rimuovi animazioni”), i fiocchi che cadono e le visite non compaiono (il mucchietto di neve, che sta fermo, resta).',
    ],
  },
  {
    icon: 'help-circle-outline',
    title: 'Problemi di accesso',
    steps: [
      'Hai sbagliato l’email durante la registrazione e non riesci ad accedere? Scrivi a chi gestisce MambApp indicando il tuo username: potrà correggerla.',
      'Per qualsiasi problema o dubbio usa “Contatta il team MambApp” (in “La tua squadra” o nel Profilo): la risposta ti arriva come notifica.',
      'Vuoi eliminare il tuo account? Profilo → “Elimina il mio account”. Se sei l’unico membro di una squadra verrà eliminata anche la squadra (ti verrà chiesto di confermare); se sei l’unico admin di una squadra con altri membri, prima nomina un altro admin.',
    ],
  },
];

export default function GuideScreen() {
  const [open, setOpen] = useState<number | null>(0);
  const { session } = useAuth();
  const { current } = useTeam();

  // torna alla schermata giusta anche se la pagina precedente non esiste piu'
  // (es. ci si e' appena registrati partendo dalla guida)
  function close() {
    if (!session) router.replace('/login');
    else if (!current) router.replace('/onboarding');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerLeft: () => <HeaderIcon name="close" onPress={close} />, headerBackVisible: false }} />
      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        {/* lo scudo segue lo sport della squadra scelta (carte: asso e coppe) */}
        <SportShield sport={current?.team?.sport} size={90} />
        <Text style={[styles.title, { marginTop: 10, marginBottom: 4 }]}>Come funziona</Text>
        <Muted style={{ textAlign: 'center' }}>
          MambApp gestisce la vita della squadra: rosa, calendario, convocazioni, risultati, multe e comunicazioni.
        </Muted>
      </View>
      {SECTIONS.map((s, i) => (
        <GuideCard key={s.title} section={s} open={open === i} onToggle={() => setOpen(open === i ? null : i)} />
      ))}
      <View style={{ height: 8 }} />
      <Button title={session ? 'Torna all’app' : 'Torna all’accesso'} icon="arrow-back" onPress={close} />
    </Screen>
  );
}

function GuideCard({ section, open, onToggle }: { section: Section; open: boolean; onToggle: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.card}>
      <Pressable onPress={onToggle} style={styles.between} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={[styles.row, { gap: 10, flex: 1 }]}>
          <Ionicons name={section.icon} size={22} color={theme.primary} />
          <Text style={styles.cardTitle}>{section.title}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>
      {open && (
        <View style={{ marginTop: 10, gap: 8 }}>
          {section.steps.map((step, i) => (
            <View key={i} style={[styles.row, { alignItems: 'flex-start', gap: 10 }]}>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: theme.primaryLight,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 1,
                }}
              >
                <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>{i + 1}</Text>
              </View>
              <Text style={{ flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 }}>{step}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
