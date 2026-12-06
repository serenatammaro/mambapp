// "Contatta il team MambApp": messaggio all'assistenza (arriva come notifica al super admin)
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage, supabase } from '@/lib/supabase';
import { Button, Card, Field, Muted, showMessage } from './ui';

export function ContactTeam({ context, label = 'Contatta il team MambApp' }: { context: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (message.trim().length < 5) return showMessage('Scrivi qualche parola in più', 'Spiegaci cosa non funziona o cosa non è chiaro.');
    setBusy(true);
    const { error } = await supabase.rpc('send_support_message', { p_message: message.trim(), p_context: context });
    setBusy(false);
    if (error) return showMessage('Messaggio non inviato', errorMessage(error));
    setMessage('');
    setOpen(false);
    showMessage('Messaggio inviato', 'Grazie! Ti risponderemo il prima possibile: la risposta arriverà come notifica.');
  }

  if (!open) {
    return <Button small title={label} icon="chatbubble-ellipses-outline" variant="ghost" onPress={() => setOpen(true)} />;
  }

  return (
    <Card style={{ marginTop: 8 }}>
      <Muted style={{ marginBottom: 8 }}>
        Scrivici cosa non funziona o cosa non è chiaro: ti risponderemo con una notifica qui nell’app.
      </Muted>
      <Field label="Il tuo messaggio" value={message} onChangeText={setMessage} multiline maxLength={2000} placeholder="es. Non riesco a entrare nella mia squadra…" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button small title="Invia" icon="send" onPress={send} loading={busy} />
        <Button small title="Annulla" variant="ghost" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}
