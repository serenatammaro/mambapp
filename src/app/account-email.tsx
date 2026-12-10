import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Field, Muted, Screen, showMessage, styles } from '@/components/ui';
import { Text } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { errorMessage, supabase } from '@/lib/supabase';

// dopo la conferma il link riporta alla versione web dell'app
const SITE_URL = 'https://mambapp.expo.app';

/** Cambiare l'email dell'account: Supabase manda un link di conferma al vecchio e al nuovo indirizzo */
export default function AccountEmailScreen() {
  const { session } = useAuth();
  const current = session?.user.email ?? '';
  const pending = session?.user.new_email ?? null;
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    const next = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) return showMessage('Email non valida', 'Controlla di averla scritta bene.');
    if (next === current.toLowerCase()) return showMessage('È già la tua email');
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ email: next }, { emailRedirectTo: SITE_URL });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    showMessage(
      'Controlla la posta',
      `Abbiamo mandato un link di conferma a ${next} e uno a ${current}. Apri il link in tutte e due le email: solo allora l’email cambia. Fino ad allora entri con ${current}.`,
    );
    if (router.canGoBack()) router.back();
    else router.replace('/profile');
  }

  return (
    <Screen>
      <Card>
        <Muted>Email attuale</Muted>
        <Text style={[styles.cardTitle, { marginTop: 2 }]}>{current}</Text>
        {pending ? <Muted style={{ marginTop: 6, fontSize: 12 }}>Cambio in attesa di conferma: {pending}</Muted> : null}
      </Card>
      <Muted style={{ marginBottom: 12 }}>
        Squadre, multe, presenze e tutto il resto restano uguali: cambia solo l’email con cui entri. La password resta la
        stessa.
      </Muted>
      <Field
        label="Nuova email"
        value={email}
        onChangeText={setEmail}
        placeholder="es. nome@gmail.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
      />
      <Button title="Cambia email" icon="mail-outline" onPress={save} loading={saving} />
      <Muted style={{ marginTop: 10, fontSize: 12 }}>
        Per sicurezza arriva un link di conferma sia al vecchio sia al nuovo indirizzo: vanno aperti tutti e due. Se non trovi
        le email, guarda nello spam.
      </Muted>
    </Screen>
  );
}
