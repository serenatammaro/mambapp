// Inviti personali tracciati (admin e mister): per chi, quando, usato o no e da chi
import { useCallback, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { formatDate } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Badge, Button, Card, confirmAction, Field, Muted, SectionTitle, showMessage, styles } from './ui';

interface Invite {
  code: string;
  note: string | null;
  created_at: string;
  used_at: string | null;
  user: { username: string } | null;
}

export function TeamInvites({ teamId, teamName }: { teamId: string; teamName: string }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('team_invites')
      .select('code, note, created_at, used_at, user:profiles!team_invites_used_by_fkey(username)')
      .eq('team_id', teamId)
      .order('created_at', { ascending: false })
      .limit(100);
    setInvites((data as unknown as Invite[]) ?? []);
  }, [teamId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function share(code: string, forWhom?: string | null) {
    Share.share({
      message: `${forWhom ? `Ciao ${forWhom}! ` : ''}Ti invito nella squadra ${teamName} su MambApp.\nRegistrati nell'app e in "Entra in una squadra" inserisci il codice: ${code}`,
    });
  }

  async function generate() {
    if (!note.trim()) return showMessage('Scrivi per chi è l’invito', 'Così potrai sapere chi lo ha usato.');
    setBusy(true);
    const { data, error } = await supabase.rpc('create_team_invite', { p_team: teamId, p_note: note.trim() });
    setBusy(false);
    if (error) return showMessage('Errore', errorMessage(error));
    const forWhom = note.trim();
    setNote('');
    await load();
    share(data as string, forWhom);
  }

  async function revoke(i: Invite) {
    if (!(await confirmAction('Revocare l’invito?', `${i.code}${i.note ? ` (${i.note})` : ''} non potrà più essere usato.`, 'Revoca'))) return;
    const { error } = await supabase.from('team_invites').delete().eq('code', i.code);
    if (error) return showMessage('Errore', errorMessage(error));
    load();
  }

  const visible = showAll ? invites : invites.slice(0, 5);
  const available = invites.filter((i) => !i.used_at).length;

  return (
    <>
      <SectionTitle>Inviti personali</SectionTitle>
      <Muted style={{ marginBottom: 8 }}>
        Un codice per ogni persona: vedi a chi l’hai mandato e se l’ha usato. Ogni invito vale una volta.
      </Muted>
      <Field label="Per chi è" value={note} onChangeText={setNote} placeholder="es. Giulia" maxLength={100} />
      <Button title="Genera invito e condividi" icon="person-add-outline" onPress={generate} loading={busy} />

      {invites.length > 0 && (
        <Muted style={{ marginTop: 10, marginBottom: 6 }}>
          {invites.length} inviti · {available} ancora da usare
        </Muted>
      )}
      {visible.map((i) => (
        <Card key={i.code}>
          <View style={styles.between}>
            <Text style={[styles.cardTitle, { flex: 1 }]}>{i.note ?? 'Senza nome'}</Text>
            <Badge text={i.used_at ? 'Usato' : 'Da usare'} tone={i.used_at ? 'success' : 'warning'} />
          </View>
          <Muted style={{ marginTop: 2 }} >
            {i.code} · inviato il {formatDate(i.created_at)}
          </Muted>
          {i.used_at ? (
            <Muted>
              Usato da {i.user?.username ?? 'utente eliminato'} il {formatDate(i.used_at)}
            </Muted>
          ) : (
            <View style={[styles.row, { gap: 8, marginTop: 8 }]}>
              <Button small title="Condividi" icon="share-social-outline" variant="secondary" onPress={() => share(i.code, i.note)} />
              <Button small title="Revoca" variant="ghost" onPress={() => revoke(i)} />
            </View>
          )}
        </Card>
      ))}
      {invites.length > 5 && (
        <Button title={showAll ? 'Mostra meno' : `Mostra tutti (${invites.length})`} variant="ghost" onPress={() => setShowAll(!showAll)} />
      )}
    </>
  );
}
