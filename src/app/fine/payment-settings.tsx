import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Loading, Muted, Screen, SectionTitle, showMessage } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import * as Linking from 'expo-linking';
import { Platform, View } from 'react-native';
import { cleanIban, formatIban, handleFrom, isOtherPaypalLink, isValidHandle, paypalUrl, revolutUrl } from '@/lib/payments';
import { errorMessage, supabase } from '@/lib/supabase';
import { FinePaymentInfo } from '@/lib/types';

/** L'esattore salva dove ricevere i pagamenti delle multe */
export default function PaymentSettingsScreen() {
  const { team } = useCurrentTeam();
  const { data, loading } = useData(async () => {
    const { data: row } = await supabase.from('fine_payment_info').select('*').eq('team_id', team.id).maybeSingle();
    return (row as FinePaymentInfo | null) ?? null;
  }, [team.id]);

  if (loading) return <Loading />;
  return <Form teamId={team.id} initial={data ?? null} />;
}

function Form({ teamId, initial }: { teamId: string; initial: FinePaymentInfo | null }) {
  const [paypal, setPaypal] = useState(initial?.paypal_me ?? '');
  const [revolut, setRevolut] = useState(initial?.revolut_me ?? '');
  const [iban, setIban] = useState(initial?.iban ? formatIban(initial.iban) : '');
  const [holder, setHolder] = useState(initial?.iban_holder ?? '');
  const [otherUrl, setOtherUrl] = useState(initial?.other_url ?? '');
  const [otherLabel, setOtherLabel] = useState(initial?.other_label ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    // una raccolta PayPal (paypal.com/pool/...) funziona come "Altro link", senza importo automatico
    if (isOtherPaypalLink(paypal)) {
      if (otherUrl.trim() && otherUrl.trim() !== paypal.trim())
        return showMessage(
          'Questo non è un link PayPal.me',
          'È un link a una raccolta PayPal: mettilo in «Altro link» (ora è occupato da un altro link) oppure usa il tuo link PayPal.me.',
        );
      return saveWith('', paypal.trim(), otherLabel.trim() || 'PayPal');
    }
    return saveWith(paypal, otherUrl, otherLabel);
  }

  async function saveWith(paypal: string, otherUrl: string, otherLabel: string) {
    const pp = handleFrom(paypal);
    const rv = handleFrom(revolut);
    const ib = cleanIban(iban);
    let url = otherUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    url = url.replace(/^http:\/\//i, 'https://');
    if (paypal.trim() && !isValidHandle(pp))
      return showMessage(
        'Link PayPal non valido',
        'Serve il tuo link PayPal.me (non l’email). Nell’app PayPal: profilo › "Ottieni il tuo link PayPal.me" › copia e incollalo qui.',
      );
    if (revolut.trim() && !isValidHandle(rv))
      return showMessage('Link Revolut non valido', 'Serve il tuo link Revolut.me, es. revolut.me/mariorossi');
    if (ib && !/^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/.test(ib)) return showMessage('IBAN non valido', 'Controlla di averlo scritto tutto.');
    if (url && !/^https:\/\/[^\s]+\.[^\s]+/.test(url)) return showMessage('Link non valido', 'Incolla il link completo, es. https://...');
    setSaving(true);
    const { error } = await supabase.from('fine_payment_info').upsert({
      team_id: teamId,
      paypal_me: pp || null,
      revolut_me: rv || null,
      iban: ib || null,
      iban_holder: holder.trim() || null,
      other_url: url || null,
      other_label: url ? otherLabel.trim() || null : null,
      updated_at: new Date().toISOString(),
    });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    showMessage(
      'Salvato',
      isOtherPaypalLink(otherUrl)
        ? 'Il link PayPal è una raccolta: l’ho messo in «Altro link», con il pulsante «Paga con PayPal». Chi paga dovrà scrivere l’importo a mano.'
        : 'Ora chi deve pagare vede i pulsanti per pagarti.',
    );
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/fines');
  }

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        Chi ha multe da pagare vedrà questi metodi nella pagina Multe. I soldi arrivano direttamente a te: l’app non li
        tocca. Quando li ricevi, conferma il pagamento e le multe si segnano pagate da sole. Compila solo quelli che usi.
      </Muted>

      <SectionTitle>PayPal</SectionTitle>
      <Field label="Il tuo link PayPal.me" value={paypal} onChangeText={setPaypal} placeholder="es. paypal.me/MarioRossi" autoCapitalize="none" autoCorrect={false} />
      <Muted style={{ marginTop: -8, marginBottom: 8, fontSize: 12 }}>
        Puoi incollare il link copiato dall’app PayPal (Profilo › Il tuo link PayPal.me). L’importo da pagare viene inserito da solo.
      </Muted>
      <TestLink url={isValidHandle(handleFrom(paypal)) ? paypalUrl(handleFrom(paypal), 1) : null} />

      <SectionTitle>Revolut</SectionTitle>
      <Field label="Il tuo link Revolut.me" value={revolut} onChangeText={setRevolut} placeholder="es. revolut.me/mariorossi" autoCapitalize="none" autoCorrect={false} />
      <TestLink url={isValidHandle(handleFrom(revolut)) ? revolutUrl(handleFrom(revolut)) : null} />

      <SectionTitle>Bonifico</SectionTitle>
      <Field label="IBAN" value={iban} onChangeText={setIban} placeholder="IT60 X054 2811 1010 0000 0123 456" autoCapitalize="characters" autoCorrect={false} />
      <Field label="Intestatario" value={holder} onChangeText={setHolder} placeholder="es. Mario Rossi" />

      <SectionTitle>Altro link</SectionTitle>
      <Field label="Link di pagamento (TipJar, Satispay, …)" value={otherUrl} onChangeText={setOtherUrl} placeholder="https://..." autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Field label="Testo del pulsante" value={otherLabel} onChangeText={setOtherLabel} placeholder="es. TipJar" maxLength={40} />

      <Button title="Salva" icon="checkmark" onPress={save} loading={saving} />
    </Screen>
  );
}

/** Apre il link come lo vedranno i giocatori, per controllare che porti al proprio profilo */
function TestLink({ url }: { url: string | null }) {
  if (!url) return null;
  return (
    <View style={{ alignItems: 'flex-start', marginBottom: 14 }}>
      <Button
        small
        title="Prova il link"
        icon="open-outline"
        variant="ghost"
        onPress={() => (Platform.OS === 'web' ? window.open(url, '_blank', 'noopener') : Linking.openURL(url))}
      />
    </View>
  );
}
