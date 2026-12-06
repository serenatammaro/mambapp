import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Field, Muted, Screen, showMessage } from '@/components/ui';
import { useCurrentTeam } from '@/hooks/useTeam';
import { errorMessage, supabase } from '@/lib/supabase';

export default function NewAnnouncementScreen() {
  const { team, membership } = useCurrentTeam();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (title.trim().length < 2) return showMessage('Inserisci un titolo');
    if (!body.trim()) return showMessage('Scrivi il messaggio');
    setSaving(true);
    const { error } = await supabase
      .from('announcements')
      .insert({ team_id: team.id, title: title.trim(), body: body.trim(), created_by: membership.user_id });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    router.back();
  }

  return (
    <Screen>
      <Field label="Titolo" value={title} onChangeText={setTitle} placeholder="es. Arrivo in ritardo" maxLength={100} />
      <Field label="Messaggio" value={body} onChangeText={setBody} multiline maxLength={2000} />
      <Muted style={{ marginBottom: 12 }}>Tutta la squadra riceverà una notifica.</Muted>
      <Button title="Pubblica" icon="megaphone-outline" onPress={save} loading={saving} />
    </Screen>
  );
}
