// Istruzioni pubbliche per eliminare l'account (https://mambapp.expo.app/delete-account).
// Google Play chiede un indirizzo web dove si spiega come cancellare account e dati.
import { router } from 'expo-router';
import { ReactNode } from 'react';
import { Text } from 'react-native';
import { Button, Card, colors, Screen, SectionTitle, Title } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/lib/contact';

function P({ children }: { children: ReactNode }) {
  return <Text style={{ color: colors.text, fontSize: 15, lineHeight: 22, marginBottom: 8 }}>{children}</Text>;
}

export default function DeleteAccountScreen() {
  return (
    <Screen>
      <Title>Eliminare l’account MambApp</Title>
      <P>Puoi eliminare il tuo account da solo, in qualsiasi momento, dall’app o dal sito.</P>

      <Card>
        <P>1. Apri l’app MambApp (oppure il sito mambapp.expo.app) e accedi.</P>
        <P>2. Tocca l’icona del Profilo in alto a destra.</P>
        <P>3. Scorri in fondo e tocca “Elimina il mio account”.</P>
        <P>4. Conferma. Se sei l’unico membro di una squadra, ti chiediamo se eliminare anche la squadra.</P>
      </Card>

      <SectionTitle>Cosa viene cancellato</SectionTitle>
      <P>
        Subito e in modo definitivo: username, email, password, foto profilo, appartenenza alle squadre, convocazioni,
        notifiche e messaggi all’assistenza.
      </P>
      <SectionTitle>Cosa resta</SectionTitle>
      <P>
        Le multe già pagate restano nella cassa della squadra senza il tuo nome (come “Ex membro”), perché fanno parte dei
        conti della squadra. Le comunicazioni che hai scritto in bacheca restano senza autore.
      </P>

      <P>
        Non riesci ad accedere? {SUPPORT_EMAIL ? `Scrivi a ${SUPPORT_EMAIL} dall’indirizzo email del tuo account: ` : 'Scrivici da “Contatta il team MambApp”: '}
        elimineremo l’account e i dati entro 30 giorni.
      </P>
      <Button title="Informativa privacy" icon="document-text-outline" variant="ghost" onPress={() => router.push('/privacy')} />
    </Screen>
  );
}
