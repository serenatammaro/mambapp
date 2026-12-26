// Informativa privacy (pubblica: https://mambapp.expo.app/privacy). Richiesta da Google Play e App Store.
import { router } from 'expo-router';
import { ReactNode } from 'react';
import { Text } from 'react-native';
import { Button, colors, Muted, Screen, SectionTitle, Title } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/lib/contact';

/** Data dell'ultima modifica: aggiornarla quando si cambia il testo */
const UPDATED = '10 dicembre 2026';

function P({ children }: { children: ReactNode }) {
  return <Text style={{ color: colors.text, fontSize: 15, lineHeight: 22, marginBottom: 10 }}>{children}</Text>;
}

export default function PrivacyScreen() {
  return (
    <Screen>
      <Title>Informativa privacy</Title>
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>Ultimo aggiornamento: {UPDATED}</Muted>

      <P>
        MambApp è un’app gratuita per gestire la vita interna di una squadra sportiva (calcio, basket e altri sport di squadra): rosa, calendario, convocazioni,
        multe interne, bacheca e notifiche. Raccogliamo solo i dati che servono a farla funzionare.
      </P>

      <SectionTitle>Quali dati raccogliamo</SectionTitle>
      <P>• Account: username, email e password (la password è salvata solo in forma cifrata, nessuno può leggerla).</P>
      <P>• Foto facoltative: la tua foto profilo e il logo della squadra, se decidi di caricarli.</P>
      <P>
        • Dati di squadra che inserite voi: appartenenza e ruoli, numero di maglia e ruolo in campo, eventi, risposte alle
        convocazioni, multe interne e pagamenti, comunicazioni in bacheca, messaggi inviati all’assistenza.
      </P>
      <P>• Notifiche: l’identificativo del dispositivo per le notifiche push, se le autorizzi.</P>
      <P>
        • Carte (solo per i gruppi di carte): le partite segnate nelle serate e nei tornei, cioè gioco, chi ha giocato
        (anche nomi di persone senza app scritti da chi segna la partita), punti e chi ha vinto. Le vedono solo i membri
        del gruppo.
      </P>
      <P>
        • Secret Santa (solo dal 1° al 31 dicembre, se la squadra lo organizza): partecipanti, eventuali nomi di persone
        senza app aggiunti da chi organizza, lista dei desideri, budget, data dello scambio, esclusioni e abbinamenti.
      </P>
      <P>
        Non chiediamo nome, cognome, data di nascita, telefono, posizione o altri dati personali. Non usiamo pubblicità,
        né strumenti di tracciamento o profilazione, e non vendiamo né cediamo i dati a nessuno.
      </P>

      <SectionTitle>Chi vede i tuoi dati</SectionTitle>
      <P>
        I dati di una squadra sono visibili solo ai suoi membri approvati, secondo il ruolo (per esempio le multe le gestisce
        l’esattore). Se la squadra sceglie di essere pubblica, chiunque vede nome, logo, mister, rosa ed eventi pubblici; mai
        email, multe, bacheca o codice invito. Ognuno può scegliere dal proprio Profilo di non comparire nella pagina
        pubblica.
      </P>
      <P>
        Nel Secret Santa ognuno vede solo a chi fa il regalo; le liste dei desideri le vedono i membri della squadra.
        Chi organizza (Babbo Natale) vede tutti gli abbinamenti.
      </P>
      <P>
        L’amministratore tecnico di MambApp può accedere ai dati solo per assistenza, sicurezza e gestione del servizio.
      </P>

      <SectionTitle>Dove sono conservati</SectionTitle>
      <P>
        I dati sono conservati su Supabase (database e archivio delle immagini). Le notifiche push passano dal servizio di
        Expo e dai servizi di notifica di Apple e Google. La connessione è sempre cifrata.
      </P>

      <SectionTitle>Per quanto tempo</SectionTitle>
      <P>
        Finché il tuo account esiste. Quando lo elimini, cancelliamo subito username, email, password, foto, appartenenza alle
        squadre, convocazioni e notifiche. Le multe già pagate restano nella cassa della squadra, senza il tuo nome, come “Ex
        membro”.
      </P>
      <P>
        Secret Santa: dal 1° gennaio non si può più modificare e le esclusioni vengono cancellate. Partecipanti, liste dei
        desideri, budget, data, note e abbinamenti restano consultabili dai membri della squadra in Profilo → Ricordi
        (ognuno vede solo il proprio abbinamento, chi ha organizzato li vede tutti) e servono a non ripetere gli abbinamenti
        l’anno dopo. Chi elimina l’account resta solo come “Ex membro”, senza lista dei desideri.
      </P>

      <SectionTitle>I tuoi diritti</SectionTitle>
      <P>
        Puoi vedere e modificare i tuoi dati dall’app, ed eliminare il tuo account in qualsiasi momento da Profilo → Elimina
        il mio account. Per qualsiasi richiesta sui tuoi dati (accesso, correzione, cancellazione, copia) scrivici da
        “Contatta il team MambApp” nell’app{SUPPORT_EMAIL ? ` oppure a ${SUPPORT_EMAIL}` : ''}. Hai anche il diritto di presentare reclamo al Garante per la protezione dei dati
        personali.
      </P>

      <SectionTitle>Minori</SectionTitle>
      <P>MambApp è pensata per persone dai 14 anni in su. Sotto i 14 anni serve il consenso di un genitore.</P>

      <Button title="Come eliminare l’account" icon="trash-outline" variant="ghost" onPress={() => router.push('/delete-account')} />
    </Screen>
  );
}
