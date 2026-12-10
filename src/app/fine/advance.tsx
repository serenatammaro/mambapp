import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, colors, Field, Loading, Muted, Screen, SectionTitle, Segmented, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatEuro, parseAmount } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { FineCredit, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';

/** L'esattore registra un anticipo per le multe future (o ne restituisce una parte) */
export default function FineAdvanceScreen() {
  const theme = useTheme();
  const { team } = useCurrentTeam();
  const [mode, setMode] = useState<'add' | 'refund'>('add');
  const [person, setPerson] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const { data, loading } = useData(async () => {
    const [members, credits] = await Promise.all([
      supabase.from('team_members').select('*, profile:profiles(id, username)').eq('team_id', team.id).eq('status', 'active'),
      supabase.rpc('fine_credits', { p_team: team.id }),
    ]);
    return {
      members: ((unwrap(members) as TeamMember[]) ?? []).sort((a, b) =>
        (a.profile?.username ?? '').localeCompare(b.profile?.username ?? '', 'it', { sensitivity: 'base' }),
      ),
      credits: (unwrap(credits) as FineCredit[]) ?? [],
    };
  }, [team.id]);

  const creditOf = (id: string) => Number(data?.credits.find((c) => c.user_id === id)?.credit ?? 0);
  // per restituire si scelgono solo persone con credito
  const people = (data?.members ?? []).filter((m) => mode === 'add' || creditOf(m.user_id) > 0);

  async function save() {
    const value = parseAmount(amount);
    if (!person) return showMessage('Scegli la persona');
    if (isNaN(value) || value <= 0) return showMessage('Importo non valido');
    setSaving(true);
    const { data: credit, error } = await supabase.rpc('fine_add_advance', {
      p_team: team.id,
      p_user: person,
      p_amount: mode === 'add' ? value : -value,
      p_note: note.trim() || null,
    });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    showMessage(
      mode === 'add' ? 'Anticipo registrato' : 'Restituzione registrata',
      `Credito disponibile: ${formatEuro(Number(credit))}. Le multe da pagare vengono scalate in automatico.`,
    );
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/fines');
  }

  if (loading) return <Loading />;

  return (
    <Screen>
      <Muted style={{ marginBottom: 12 }}>
        Chi lascia soldi in anticipo ha un credito: le multe nuove (e quelle già da pagare) vengono scalate da lì in
        automatico. Quando il credito finisce, il resto torna da pagare.
      </Muted>
      <Segmented
        options={[
          { value: 'add', label: 'Versa anticipo' },
          { value: 'refund', label: 'Restituisci' },
        ]}
        value={mode}
        onChange={(v) => {
          setMode(v);
          setPerson(null);
        }}
      />

      <Field
        label={mode === 'add' ? 'Importo versato (€)' : 'Importo restituito (€)'}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="es. 10"
      />
      <Field label="Nota (facoltativa)" value={note} onChangeText={setNote} placeholder="es. contanti, 10 dicembre" />

      <SectionTitle>Chi</SectionTitle>
      {people.length === 0 ? (
        <Muted>{mode === 'refund' ? 'Nessuno ha credito da restituire.' : 'Nessun membro.'}</Muted>
      ) : (
        people.map((m) => {
          const on = person === m.user_id;
          const credit = creditOf(m.user_id);
          return (
            <Pressable key={m.user_id} onPress={() => setPerson(m.user_id)} style={[styles.card, styles.row, { paddingVertical: 10 }]}>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? theme.primary : colors.muted} />
              <Text style={[styles.cardTitle, { marginLeft: 10, flex: 1 }]}>{m.profile?.username}</Text>
              {credit > 0 && <Muted>credito {formatEuro(credit)}</Muted>}
            </Pressable>
          );
        })
      )}

      <View style={{ height: 10 }} />
      <Button
        title={mode === 'add' ? 'Registra anticipo' : 'Registra restituzione'}
        icon={mode === 'add' ? 'wallet-outline' : 'arrow-undo-outline'}
        onPress={save}
        loading={saving}
      />
    </Screen>
  );
}
