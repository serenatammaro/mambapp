import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatDateTime } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Announcement } from '@/lib/types';

export default function BoardScreen() {
  const { team, membership, perms } = useCurrentTeam();

  const { data, loading, refreshing, reload } = useData(
    async () =>
      unwrap(
        await supabase
          .from('announcements')
          .select('*, profile:profiles(username)')
          .eq('team_id', team.id)
          .order('created_at', { ascending: false })
          .limit(100),
      ) as Announcement[],
    [team.id],
  );

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Button title="Scrivi alla squadra" icon="create-outline" onPress={() => router.push('/announcement/new')} />
      {loading ? (
        <Loading />
      ) : !data?.length ? (
        <Empty text="Nessuna comunicazione" icon="megaphone-outline" />
      ) : (
        data.map((a) => (
          <AnnouncementCard
            key={a.id}
            announcement={a}
            isAuthor={a.created_by === membership.user_id}
            canDelete={perms.isAdmin || a.created_by === membership.user_id}
            onChanged={reload}
          />
        ))
      )}
    </Screen>
  );
}

/** Un messaggio della bacheca: l'autore puo' modificarlo, autore e admin eliminarlo */
function AnnouncementCard({
  announcement: a,
  isAuthor,
  canDelete,
  onChanged,
}: {
  announcement: Announcement;
  isAuthor: boolean;
  canDelete: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(a.title);
  const [body, setBody] = useState(a.body);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (title.trim().length < 2) return showMessage('Inserisci un titolo');
    if (!body.trim()) return showMessage('Scrivi il messaggio');
    setSaving(true);
    const { error } = await supabase.from('announcements').update({ title: title.trim(), body: body.trim() }).eq('id', a.id);
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setEditing(false);
    onChanged();
  }

  function cancel() {
    setTitle(a.title);
    setBody(a.body);
    setEditing(false);
  }

  async function remove() {
    if (!(await confirmAction('Eliminare la comunicazione?', a.title, 'Elimina'))) return;
    const { error } = await supabase.from('announcements').delete().eq('id', a.id);
    if (error) return showMessage('Errore', errorMessage(error));
    onChanged();
  }

  if (editing) {
    return (
      <Card>
        <Field label="Titolo" value={title} onChangeText={setTitle} maxLength={100} />
        <Field label="Messaggio" value={body} onChangeText={setBody} multiline maxLength={2000} />
        <View style={[styles.row, { gap: 8 }]}>
          <Button small title="Salva" icon="checkmark" onPress={save} loading={saving} />
          <Button small title="Annulla" variant="ghost" onPress={cancel} />
        </View>
      </Card>
    );
  }

  return (
    <Card>
      <Text style={styles.cardTitle}>{a.title}</Text>
      <Text style={{ marginTop: 6, color: colors.text, fontSize: 15, lineHeight: 21 }} selectable>
        {a.body}
      </Text>
      <Muted style={{ marginTop: 8, fontSize: 12 }}>
        {a.profile?.username ?? 'Squadra'} · {formatDateTime(a.created_at)}
        {a.edited_at ? ' · modificato' : ''}
      </Muted>
      {(isAuthor || canDelete) && (
        <View style={[styles.row, { gap: 8, justifyContent: 'flex-end', marginTop: 8 }]}>
          {isAuthor && <Button small title="Modifica" icon="create-outline" variant="secondary" onPress={() => setEditing(true)} />}
          {canDelete && <Button small title="Elimina" variant="danger" onPress={remove} />}
        </View>
      )}
    </Card>
  );
}
