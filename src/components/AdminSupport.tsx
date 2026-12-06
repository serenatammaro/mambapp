// Super admin: messaggi all'assistenza ("Contatta il team MambApp"), con risposta e stato
import { useState } from 'react';
import { Text, View } from 'react-native';
import { formatDateTime } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Badge, Button, Card, colors, Empty, Field, Muted, showMessage, styles } from './ui';

export interface SupportMessage {
  id: string;
  message: string;
  context: string | null;
  created_at: string;
  reply: string | null;
  replied_at: string | null;
  resolved_at: string | null;
  user: { username: string } | null;
}

/** Tutti i messaggi, prima quelli aperti */
export async function loadSupportMessages(): Promise<SupportMessage[]> {
  const { data } = await supabase
    .from('support_messages')
    .select('id, message, context, created_at, reply, replied_at, resolved_at, user:profiles(username)')
    .order('created_at', { ascending: false })
    .limit(200);
  const list = (data as unknown as SupportMessage[]) ?? [];
  return [...list.filter((m) => !m.resolved_at), ...list.filter((m) => m.resolved_at)];
}

export function AdminSupportList({ messages, onChanged }: { messages: SupportMessage[]; onChanged: () => void }) {
  if (!messages.length) return <Empty text="Nessun messaggio all’assistenza" icon="chatbubble-ellipses-outline" />;
  return (
    <>
      {messages.map((m) => (
        <SupportCard key={m.id} msg={m} onChanged={onChanged} />
      ))}
    </>
  );
}

function SupportCard({ msg: m, onChanged }: { msg: SupportMessage; onChanged: () => void }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  async function act(text: string | null, resolve: boolean) {
    setBusy(true);
    const { error } = await supabase.rpc('admin_reply_support', { p_id: m.id, p_reply: text, p_resolve: resolve });
    setBusy(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setReply('');
    if (text) showMessage('Risposta inviata', `${m.user?.username ?? 'L’utente'} la riceverà come notifica.`);
    onChanged();
  }

  return (
    <Card style={m.resolved_at ? { opacity: 0.75 } : undefined}>
      <View style={styles.between}>
        <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{m.user?.username ?? 'Utente eliminato'}</Text>
        <Badge text={m.resolved_at ? 'Risolto' : 'Aperto'} tone={m.resolved_at ? 'success' : 'warning'} />
      </View>
      <Muted style={{ fontSize: 12 }}>
        {formatDateTime(m.created_at)}
        {m.context ? ` · da “${m.context}”` : ''}
      </Muted>
      <Text selectable style={{ marginTop: 8, color: colors.text, fontSize: 15, lineHeight: 21 }}>
        {m.message}
      </Text>
      {m.reply ? (
        <View style={{ marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: colors.background }}>
          <Muted style={{ fontSize: 12 }}>La tua risposta{m.replied_at ? ` · ${formatDateTime(m.replied_at)}` : ''}</Muted>
          <Text style={{ color: colors.text }}>{m.reply}</Text>
        </View>
      ) : null}

      {!m.resolved_at ? (
        <View style={{ marginTop: 10 }}>
          <Field label="Rispondi" value={reply} onChangeText={setReply} multiline maxLength={2000} placeholder="La risposta arriverà come notifica" />
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
            <Button small title="Rispondi e chiudi" icon="send" onPress={() => act(reply.trim(), true)} loading={busy} disabled={!reply.trim()} />
            <Button small title="Segna risolto" variant="secondary" onPress={() => act(null, true)} />
          </View>
        </View>
      ) : (
        <View style={{ alignItems: 'flex-start', marginTop: 8 }}>
          <Button small title="Riapri" variant="ghost" onPress={() => act(null, false)} />
        </View>
      )}
    </Card>
  );
}
