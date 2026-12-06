// Super admin: richieste di codice per creare una squadra (genera e consegna, oppure rifiuta)
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { formatDateTime } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Button, Card, confirmAction, Muted, SectionTitle, showMessage, styles } from './ui';

interface CodeRequestRow {
  id: string;
  team_name: string;
  message: string | null;
  created_at: string;
  user: { username: string } | null;
}

export function AdminCodeRequests({ onAnswered }: { onAnswered?: () => void }) {
  const [requests, setRequests] = useState<CodeRequestRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('team_creation_requests')
      .select('id, team_name, message, created_at, user:profiles(username)')
      .is('handled_at', null)
      .order('created_at');
    setRequests((data as unknown as CodeRequestRow[]) ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function answer(r: CodeRequestRow, approve: boolean) {
    if (!approve && !(await confirmAction('Rifiutare la richiesta?', `${r.user?.username ?? '?'} – «${r.team_name}»`, 'Rifiuta'))) return;
    setBusyId(r.id);
    const { data, error } = await supabase.rpc('admin_answer_creation_request', { p_request: r.id, p_approve: approve });
    setBusyId(null);
    if (error) return showMessage('Errore', errorMessage(error));
    if (approve) showMessage('Codice inviato', `${r.user?.username} ha ricevuto il codice ${data} con una notifica.`);
    await load();
    onAnswered?.();
  }

  if (!requests.length) return null;

  return (
    <>
      <SectionTitle>Richieste ({requests.length})</SectionTitle>
      {requests.map((r) => (
        <Card key={r.id}>
          <Text style={styles.cardTitle}>«{r.team_name}»</Text>
          <Muted>
            da {r.user?.username ?? '?'} · {formatDateTime(r.created_at)}
          </Muted>
          {r.message ? <Text style={{ marginTop: 6 }}>{r.message}</Text> : null}
          <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
            <Button small title="Genera e invia" icon="key-outline" onPress={() => answer(r, true)} loading={busyId === r.id} />
            <Button small title="Rifiuta" variant="ghost" onPress={() => answer(r, false)} />
          </View>
        </Card>
      ))}
    </>
  );
}
