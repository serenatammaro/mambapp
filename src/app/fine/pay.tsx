import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { FilterChip } from '@/components/Filters';
import { Badge, Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { formatDate, formatEuro, parseAmount } from '@/lib/format';
import { copyText, formatIban, hasPaymentInfo, isValidHandle, paypalUrl, revolutUrl } from '@/lib/payments';
import { errorMessage, supabase } from '@/lib/supabase';
import { Fine, FinePaymentClaim, FinePaymentInfo } from '@/lib/types';

/** Pagare le multe all'esattore e dire "Ho pagato" */
export default function PayFinesScreen() {
  const { team, membership } = useCurrentTeam();
  const { data, loading, reload } = useData(async () => {
    const [info, fines, claims] = await Promise.all([
      supabase.from('fine_payment_info').select('*').eq('team_id', team.id).maybeSingle(),
      supabase.from('fines').select('amount, prepaid_amount, paid').eq('team_id', team.id).eq('user_id', membership.user_id).eq('paid', false),
      supabase
        .from('fine_payment_claims')
        .select('*')
        .eq('team_id', team.id)
        .eq('user_id', membership.user_id)
        .eq('status', 'pending')
        .order('created_at'),
    ]);
    const due = ((fines.data as Pick<Fine, 'amount' | 'prepaid_amount'>[] | null) ?? []).reduce(
      (s, f) => s + Number(f.amount) - Number(f.prepaid_amount ?? 0),
      0,
    );
    return {
      info: (info.data as FinePaymentInfo | null) ?? null,
      due: Math.round(due * 100) / 100,
      claims: (claims.data as FinePaymentClaim[] | null) ?? [],
    };
  }, [team.id, membership.user_id]);

  if (loading || !data) return <Loading />;
  return <PayForm key={`${data.due}-${data.claims.length}`} teamId={team.id} {...data} reload={reload} />;
}

function PayForm({
  teamId,
  info: savedInfo,
  due,
  claims,
  reload,
}: {
  teamId: string;
  info: FinePaymentInfo | null;
  due: number;
  claims: FinePaymentClaim[];
  reload: () => void;
}) {
  const theme = useTheme();
  // un link salvato male (es. "paypal.com") non si mostra: porterebbe a una pagina di errore
  const info = savedInfo && {
    ...savedInfo,
    paypal_me: savedInfo.paypal_me && isValidHandle(savedInfo.paypal_me) ? savedInfo.paypal_me : null,
    revolut_me: savedInfo.revolut_me && isValidHandle(savedInfo.revolut_me) ? savedInfo.revolut_me : null,
  };
  const pending = claims.reduce((s, c) => s + Number(c.amount), 0);
  const toPay = Math.max(0, Math.round((due - pending) * 100) / 100);
  const methods = [
    info?.paypal_me ? 'PayPal' : null,
    info?.revolut_me ? 'Revolut' : null,
    info?.iban ? 'Bonifico' : null,
    info?.other_url ? info.other_label || 'Altro link' : null,
  ].filter(Boolean) as string[];
  const [amount, setAmount] = useState(toPay > 0 ? toPay.toFixed(2).replace('.', ',') : '');
  const [method, setMethod] = useState<string | null>(methods.length === 1 ? methods[0] : null);
  const [cashOpen, setCashOpen] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function open(url: string, name: string) {
    setMethod(name);
    try {
      // sul web in una nuova scheda, cosi' l'app resta aperta per dire "Ho pagato"
      if (Platform.OS === 'web') window.open(url, '_blank', 'noopener');
      else await Linking.openURL(url);
    } catch {
      showMessage('Link non aperto', url);
    }
  }

  async function claim(how = method, paidOn?: Date, cashAmount?: string, cashNote?: string) {
    const value = parseAmount(cashAmount ?? amount);
    if (isNaN(value) || value <= 0) return showMessage('Importo non valido', 'Scrivi quanto hai pagato.');
    if (!how) return showMessage('Come hai pagato?', 'Scegli il metodo.');
    setSaving(true);
    const { error } = await supabase.rpc('fine_claim_payment', {
      p_team: teamId,
      p_amount: value,
      p_method: how,
      p_note: (cashNote ?? note).trim() || null,
      p_paid_on: paidOn ? toIsoDate(paidOn) : undefined,
    });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setCashOpen(false);
    showMessage('Fatto!', 'Abbiamo avvisato l’esattore. Quando conferma di aver ricevuto i soldi, le multe si segnano pagate.');
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/fines');
  }

  async function cancel(c: FinePaymentClaim) {
    if (!(await confirmAction('Annullare il pagamento?', `${formatEuro(c.amount)} · ${c.method}`, 'Annulla pagamento'))) return;
    const { error } = await supabase.rpc('fine_cancel_claim', { p_claim: c.id });
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  return (
    <Screen>
      <Card>
        <Muted>Da pagare</Muted>
        <Text style={[styles.cardTitle, { fontSize: 26, color: toPay > 0 ? colors.danger : theme.primary }]}>{formatEuro(toPay)}</Text>
        {pending > 0 && <Muted style={{ fontSize: 12 }}>{formatEuro(pending)} già pagati, in attesa che l’esattore confermi</Muted>}
        {toPay === 0 && pending === 0 && <Muted style={{ fontSize: 12 }}>Non hai multe da pagare. Puoi comunque lasciare un anticipo.</Muted>}
      </Card>

      {claims.length > 0 && (
        <>
          <SectionTitle>In attesa di conferma</SectionTitle>
          {claims.map((c) => (
            <Card key={c.id}>
              <View style={styles.between}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  {formatEuro(c.amount)} · {c.method}
                </Text>
                <Badge text="Da confermare" tone="warning" />
              </View>
              <View style={[styles.between, { marginTop: 6 }]}>
                <Muted>{`pagato il ${formatDate(c.paid_on ?? c.created_at)}`}</Muted>
                <Button small title="Annulla" variant="ghost" onPress={() => cancel(c)} />
              </View>
            </Card>
          ))}
        </>
      )}

      <Button title="Ho pagato in contanti" icon="cash-outline" variant="secondary" onPress={() => setCashOpen(true)} />
      <CashModal
        visible={cashOpen}
        initialAmount={amount}
        saving={saving}
        onClose={() => setCashOpen(false)}
        onSave={(a, d, n) => claim('Contanti', d, a, n)}
      />

      <SectionTitle>Paga online</SectionTitle>
      {!hasPaymentInfo(info) ? (
        <Empty text="L’esattore non ha ancora inserito i dati per i pagamenti online. Se hai dato i soldi in contanti, tocca «Ho pagato in contanti»." icon="wallet-outline" />
      ) : (
        <>
          {info?.paypal_me && (
            <Button title={toPay > 0 ? `Paga ${formatEuro(toPay)} con PayPal` : 'Paga con PayPal'} icon="logo-paypal" onPress={() => open(paypalUrl(info.paypal_me!, toPay), 'PayPal')} />
          )}
          {info?.revolut_me && (
            <>
              <Button title="Paga con Revolut" icon="card-outline" variant="secondary" onPress={() => open(revolutUrl(info.revolut_me!), 'Revolut')} />
              {toPay > 0 && <Muted style={{ marginTop: -4, marginBottom: 10, fontSize: 12 }}>Su Revolut scrivi tu l’importo: {formatEuro(toPay)}</Muted>}
            </>
          )}
          {info?.other_url && (
            <>
              <Button
                title={`Paga con ${info.other_label || 'il link dell’esattore'}`}
                icon="open-outline"
                variant="secondary"
                onPress={() => open(info.other_url!, info.other_label || 'Altro link')}
              />
              {toPay > 0 && <Muted style={{ marginTop: -4, marginBottom: 10, fontSize: 12 }}>Scrivi tu l’importo: {formatEuro(toPay)}</Muted>}
            </>
          )}
          {info?.iban && (
            <Card>
              <View style={[styles.row, { gap: 6, marginBottom: 4 }]}>
                <Ionicons name="business-outline" size={18} color={theme.primary} />
                <Text style={styles.cardTitle}>Bonifico</Text>
              </View>
              {info.iban_holder ? <Muted>Intestato a {info.iban_holder}</Muted> : null}
              <Text selectable style={{ fontSize: 16, fontWeight: '600', color: colors.text, marginVertical: 6 }}>
                {formatIban(info.iban)}
              </Text>
              <Muted style={{ fontSize: 12, marginBottom: 8 }}>Nella causale scrivi «Multe» e il tuo nome.</Muted>
              <Button small title="Copia IBAN" icon="copy-outline" variant="secondary" onPress={() => { setMethod('Bonifico'); copyText(info.iban!, 'IBAN'); }} />
            </Card>
          )}
        </>
      )}

      {methods.length > 0 && (
        <>
          <SectionTitle>Dopo aver pagato online</SectionTitle>
          <Muted style={{ marginBottom: 10 }}>Avvisa l’esattore: controlla di aver ricevuto i soldi e conferma.</Muted>
          <Field label="Quanto hai pagato (€)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="es. 10" />
          {methods.length > 1 && (
            <>
              <Text style={[styles.label, { marginBottom: 6 }]}>Come</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {methods.map((m) => (
                  <FilterChip key={m} label={m} on={method === m} onPress={() => setMethod(m)} />
                ))}
              </View>
            </>
          )}
          <Field label="Nota (facoltativa)" value={note} onChangeText={setNote} placeholder="es. pagato anche per la prossima" maxLength={200} />
          <Button title={method ? `Ho pagato con ${method}` : 'Ho pagato'} icon="checkmark-circle-outline" onPress={() => claim()} loading={saving} />
        </>
      )}
      <Muted style={{ marginTop: 8, fontSize: 12 }}>
        Se paghi più del dovuto, quello che avanza resta come anticipo per le prossime multe.
      </Muted>
    </Screen>
  );
}

const toIsoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "Ho pagato in contanti": importo, quando e note (a chi, dove) */
function CashModal({
  visible,
  initialAmount,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  initialAmount: string;
  saving: boolean;
  onClose: () => void;
  onSave: (amount: string, paidOn: Date, note: string) => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && <CashForm initialAmount={initialAmount} saving={saving} onClose={onClose} onSave={onSave} />}
    </Modal>
  );
}

function CashForm({
  initialAmount,
  saving,
  onClose,
  onSave,
}: {
  initialAmount: string;
  saving: boolean;
  onClose: () => void;
  onSave: (amount: string, paidOn: Date, note: string) => void;
}) {
  const theme = useTheme();
  const [amount, setAmount] = useState(initialAmount);
  const [date, setDate] = useState(() => new Date());
  const [note, setNote] = useState('');
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
        {/* il tocco dentro la scheda non la chiude */}
        <Pressable onPress={() => {}} style={[styles.card, { padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
          <View style={[styles.row, { gap: 8, marginBottom: 12 }]}>
            <Ionicons name="cash-outline" size={22} color={theme.primary} />
            <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Ho pagato in contanti</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <Field label="Quanto (€)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="es. 10" />
          <DateTimeField label="Quando" value={date} onChange={setDate} mode="date" />
          <Field
            label="Note (facoltative)"
            value={note}
            onChangeText={setNote}
            placeholder="es. dati a Giulia dopo l’allenamento"
            maxLength={200}
            multiline
          />
          <Button title="Avvisa l’esattore" icon="checkmark-circle-outline" onPress={() => onSave(amount, date, note)} loading={saving} />
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  );
}
