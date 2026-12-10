import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Loading, Muted, Screen, SectionTitle, showMessage } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { cleanIban, formatIban, handleFrom } from '@/lib/payments';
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
    const pp = handleFrom(paypal, 'paypal.me');
    const rv = handleFrom(revolut, 'revolut.me');
    const ib = cleanIban(iban);
    let url = otherUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    url = url.replace(/^http:\/\//i, 'https://');
    const handleOk = (h: string) => /^[A-Za-z0-9._-]{1,64}$/.test(h);
    if (pp && !handleOk(pp)) return showMessage('PayPal.me non valido', 'Scrivi il nome del tuo link, es. paypal.me/MarioRossi');
    if (rv && !handleOk(rv)) return showMessage('Revolut.me non valido', 'Scrivi il nome del tuo link, es. revolut.me/mariorossi');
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
    showMessage('Salvato', 'Ora chi deve pagare vede i pulsanti per pagarti.');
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
      <Muted style={{ marginTop: -8, marginBottom: 12, fontSize: 12 }}>L’importo da pagare viene inserito da solo.</Muted>

      <SectionTitle>Revolut</SectionTitle>
      <Field label="Il tuo link Revolut.me" value={revolut} onChangeText={setRevolut} placeholder="es. revolut.me/mariorossi" autoCapitalize="none" autoCorrect={false} />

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
