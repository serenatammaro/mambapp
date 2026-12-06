import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Button, colors, Field, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { useCurrentTeam } from '@/hooks/useTeam';
import { addMonths, formatEuro, parseAmount, toDateOnly } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { FineRule, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';

export default function NewFineScreen() {
  const theme = useTheme();
  const { team, membership } = useCurrentTeam();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [rules, setRules] = useState<FineRule[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date());
  // scadenza del pagamento: di default 3 mesi dopo la data della multa
  const [dueDate, setDueDate] = useState(() => addMonths(new Date(), 3));
  const [dueTouched, setDueTouched] = useState(false);

  function changeDate(d: Date) {
    setDate(d);
    if (!dueTouched) setDueDate(addMonths(d, 3));
  }
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from('team_members')
      .select('*, profile:profiles(id, username)')
      .eq('team_id', team.id)
      .eq('status', 'active')
      .then(({ data }) =>
        setMembers(((data as TeamMember[]) ?? []).sort((a, b) => (a.profile?.username ?? '').localeCompare(b.profile?.username ?? ''))),
      );
    supabase
      .from('fine_rules')
      .select('*')
      .eq('team_id', team.id)
      .order('reason')
      .then(({ data }) => setRules((data as FineRule[]) ?? []));
  }, [team.id]);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function save() {
    const value = parseAmount(amount);
    if (!selected.size) return showMessage('Seleziona almeno un giocatore');
    if (reason.trim().length < 2) return showMessage('Inserisci il motivo');
    if (isNaN(value) || value < 0) return showMessage('Importo non valido');
    if (toDateOnly(dueDate) < toDateOnly(date)) return showMessage('La scadenza non può essere prima della data della multa');
    setSaving(true);
    const { error } = await supabase.from('fines').insert(
      [...selected].map((user_id) => ({
        team_id: team.id,
        user_id,
        reason: reason.trim(),
        amount: value,
        fine_date: toDateOnly(date),
        due_date: toDateOnly(dueDate),
        created_by: membership.user_id,
      })),
    );
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    showMessage('Multa registrata', 'I giocatori riceveranno una notifica.');
    router.back();
  }

  return (
    <Screen>
      {rules.length > 0 && (
        <>
          <SectionTitle>Dal tariffario</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {rules.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  setReason(r.reason);
                  setAmount(String(r.amount).replace('.', ','));
                }}
                style={[styles.badge, { backgroundColor: reason === r.reason ? theme.primary : theme.primaryLight, paddingVertical: 7 }]}
              >
                <Text style={{ color: reason === r.reason ? '#fff' : theme.primary, fontWeight: '600' }}>
                  {r.reason} · {formatEuro(r.amount)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Field label="Motivo" value={reason} onChangeText={setReason} placeholder="es. Ritardo all'allenamento" />
      <Field label="Importo (€)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="es. 5" />
      <DateTimeField label="Data" value={date} onChange={changeDate} mode="date" />
      <DateTimeField
        label="Scadenza pagamento (di default 3 mesi)"
        value={dueDate}
        onChange={(d) => {
          setDueDate(d);
          setDueTouched(true);
        }}
        mode="date"
      />

      <SectionTitle>A chi ({selected.size})</SectionTitle>
      <Muted style={{ marginBottom: 8 }}>Puoi selezionare più giocatori: ognuno riceverà la sua multa.</Muted>
      {members.map((m) => {
        const on = selected.has(m.user_id);
        return (
          <Pressable key={m.user_id} onPress={() => toggle(m.user_id)} style={[styles.card, styles.row, { paddingVertical: 10 }]}>
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? theme.primary : colors.muted} />
            <Text style={[styles.cardTitle, { marginLeft: 10 }]}>{m.profile?.username}</Text>
          </Pressable>
        );
      })}

      <View style={{ height: 10 }} />
      <Button title="Registra multa" icon="cash-outline" onPress={save} loading={saving} />
    </Screen>
  );
}
