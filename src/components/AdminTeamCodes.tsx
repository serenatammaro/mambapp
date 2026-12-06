// Super admin: codici monouso per permettere a qualcuno di creare una nuova squadra
import { useCallback, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { formatDate } from '@/lib/format';
import { AdminCodeRequests } from './AdminCodeRequests';
import { errorMessage, supabase } from '@/lib/supabase';
import { Badge, Button, Card, confirmAction, Field, Muted, SectionTitle, showMessage, styles } from './ui';

interface TeamCode {
  code: string;
  note: string | null;
  created_at: string;
  used_at: string | null;
  team: { name: string } | null;
}

export function AdminTeamCodes() {
  const [codes, setCodes] = useState<TeamCode[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('team_creation_codes')
      .select('code, note, created_at, used_at, team:teams(name)')
      .order('created_at', { ascending: false })
      .limit(30);
    setCodes((data as unknown as TeamCode[]) ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function generate() {
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_create_team_code', { p_note: note.trim() || null });
    setBusy(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setNote('');
    await load();
    share(data as string);
  }

  function share(code: string) {
    Share.share({
      message: `Ecco il tuo codice per creare la squadra su MambApp: ${code}\nRegistrati nell'app, poi in "Crea una nuova squadra" inserisci il codice.`,
    });
  }

  async function revoke(code: string) {
    if (!(await confirmAction('Revocare il codice?', `${code} non potrà più essere usato.`, 'Revoca'))) return;
    const { error } = await supabase.from('team_creation_codes').delete().eq('code', code);
    if (error) return showMessage('Errore', errorMessage(error));
    load();
  }

  return (
    <>
      <AdminCodeRequests onAnswered={load} />
      <SectionTitle>Codici di creazione squadra</SectionTitle>
      <Muted style={{ marginBottom: 8 }}>
        Servono per creare una NUOVA squadra (e diventarne admin). Ogni codice vale una volta. Per far entrare qualcuno in una squadra esistente usa invece il codice invito che trovi nella Rosa.
      </Muted>
      <Field label="Per chi è (facoltativo)" value={note} onChangeText={setNote} placeholder="es. Polisportiva Rossi" maxLength={100} />
      <Button title="Genera codice e condividi" icon="key-outline" onPress={generate} loading={busy} />

      {codes.map((c) => (
        <Card key={c.code}>
          <View style={styles.between}>
            <Text style={[styles.cardTitle, { letterSpacing: 1 }]} selectable>
              {c.code}
            </Text>
            <Badge text={c.used_at ? 'Usato' : 'Disponibile'} tone={c.used_at ? 'neutral' : 'success'} />
          </View>
          <Muted style={{ marginTop: 2 }}>
            {c.note ? `${c.note} · ` : ''}creato il {formatDate(c.created_at)}
            {c.used_at ? ` · usato il ${formatDate(c.used_at)}${c.team ? ` per “${c.team.name}”` : ''}` : ''}
          </Muted>
          {!c.used_at && (
            <View style={[styles.row, { gap: 8, marginTop: 8 }]}>
              <Button small title="Condividi" icon="share-social-outline" variant="secondary" onPress={() => share(c.code)} />
              <Button small title="Revoca" variant="ghost" onPress={() => revoke(c.code)} />
            </View>
          )}
        </Card>
      ))}
    </>
  );
}
