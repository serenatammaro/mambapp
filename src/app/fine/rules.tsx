import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, confirmAction, Empty, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatEuro, parseAmount } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { FineRule } from '@/lib/types';

/** Controlla motivo e importo; restituisce un messaggio di errore oppure null */
function validate(reason: string, amount: number): string | null {
  if (reason.trim().length < 2) return 'Inserisci il motivo';
  if (isNaN(amount) || amount < 0) return 'Importo non valido';
  return null;
}

const toInput = (amount: number) => String(amount).replace('.', ',');

export default function FineRulesScreen() {
  const { team, perms } = useCurrentTeam();
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  // voce in modifica (una alla volta)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editAmount, setEditAmount] = useState('');

  const { data, loading, reload } = useData(
    async () => unwrap(await supabase.from('fine_rules').select('*').eq('team_id', team.id).order('reason')) as FineRule[],
    [team.id],
  );

  async function add() {
    const value = parseAmount(amount);
    const problem = validate(reason, value);
    if (problem) return showMessage(problem);
    const { error } = await supabase.from('fine_rules').insert({ team_id: team.id, reason: reason.trim(), amount: value });
    if (error) return showMessage('Errore', errorMessage(error));
    setReason('');
    setAmount('');
    reload();
  }

  function startEdit(r: FineRule) {
    setEditingId(r.id);
    setEditReason(r.reason);
    setEditAmount(toInput(r.amount));
  }

  async function saveEdit(id: string) {
    const value = parseAmount(editAmount);
    const problem = validate(editReason, value);
    if (problem) return showMessage(problem);
    const { error } = await supabase.from('fine_rules').update({ reason: editReason.trim(), amount: value }).eq('id', id);
    if (error) return showMessage('Errore', errorMessage(error));
    setEditingId(null);
    reload();
  }

  async function remove(r: FineRule) {
    if (!(await confirmAction('Eliminare la voce?', `${r.reason} - ${formatEuro(r.amount)}`, 'Elimina'))) return;
    const { error } = await supabase.from('fine_rules').delete().eq('id', r.id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  if (loading) return <Loading />;

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>Le multe previste dal regolamento interno della squadra.</Muted>
      {!data?.length && <Empty text="Tariffario vuoto" icon="list-outline" />}
      {data?.map((r) =>
        editingId === r.id ? (
          <Card key={r.id}>
            <Field label="Motivo" value={editReason} onChangeText={setEditReason} />
            <Field label="Importo (€)" value={editAmount} onChangeText={setEditAmount} keyboardType="decimal-pad" />
            <View style={[styles.row, { gap: 8 }]}>
              <Button small title="Salva" icon="checkmark" onPress={() => saveEdit(r.id)} />
              <Button small title="Annulla" variant="ghost" onPress={() => setEditingId(null)} />
            </View>
          </Card>
        ) : (
          <Card key={r.id}>
            <View style={styles.between}>
              <Text style={[styles.cardTitle, { flex: 1 }]}>{r.reason}</Text>
              <Text style={styles.cardTitle}>{formatEuro(r.amount)}</Text>
            </View>
            {perms.canManageFines && (
              <View style={[styles.row, { gap: 8, justifyContent: 'flex-end', marginTop: 8 }]}>
                <Button small title="Modifica" icon="create-outline" variant="secondary" onPress={() => startEdit(r)} />
                <Button small title="Elimina" variant="ghost" onPress={() => remove(r)} />
              </View>
            )}
          </Card>
        ),
      )}

      {perms.canManageFines && (
        <>
          <SectionTitle>Aggiungi voce</SectionTitle>
          <Field label="Motivo" value={reason} onChangeText={setReason} placeholder="es. Cellulare nello spogliatoio" />
          <Field label="Importo (€)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="es. 2" />
          <Button title="Aggiungi" icon="add" onPress={add} />
        </>
      )}
    </Screen>
  );
}
