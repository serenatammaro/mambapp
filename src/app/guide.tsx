// Guida rapida all'uso dell'app (pubblica: visibile anche senza account)
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button, colors, HeaderIcon, Muted, Screen, styles } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';

type IconName = keyof typeof Ionicons.glyphMap;

interface Section {
  icon: IconName;
  title: string;
  steps: ReactNode[];
}

const SECTIONS: Section[] = [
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
      'Per creare una squadra serve un codice di creazione. In “Crea una nuova squadra” scegli “Richiedi un codice”, scrivi il nome della squadra e invia: quando il codice è pronto ricevi una notifica e lo trovi già inserito. Se ce l’hai già, scegli “Ho già un codice”.',
      'Registrati, poi in “Crea una nuova squadra” inserisci il codice, il nome, il tipo di calcio (5, 7, 8 o 11), i colori e, se vuoi, il logo.',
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
      'Puoi far parte di più squadre (es. calcio a 5 e a 11), con ruoli diversi in ognuna.',
      'Entra in un’altra squadra dal Profilo con il suo codice invito.',
      'Passi da una squadra all’altra dalla Home o dal Profilo: colori, logo e dati cambiano di conseguenza.',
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
        <BrandLogo size={90} />
        <Text style={[styles.title, { marginTop: 10, marginBottom: 4 }]}>Come funziona</Text>
        <Muted style={{ textAlign: 'center' }}>
          MambApp gestisce la vita della squadra: rosa, calendario, convocazioni, multe e comunicazioni.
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
