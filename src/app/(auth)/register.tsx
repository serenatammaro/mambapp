import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { Button, Field, Muted, Screen, showMessage } from '@/components/ui';
import { errorMessage, supabase } from '@/lib/supabase';
import { AuthHeader } from '@/components/AuthHeader';
import { useTheme } from '@/hooks/useTheme';

const USERNAME_RE = /^[a-zA-Z0-9_.]{3,20}$/;

export default function RegisterScreen() {
  const theme = useTheme();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleRegister() {
    const name = username.trim();
    if (!USERNAME_RE.test(name)) {
      return showMessage('Username non valido', 'Da 3 a 20 caratteri: lettere, numeri, punto o underscore.');
    }
    if (!email.trim()) return showMessage('Inserisci la tua email');
    if (password.length < 6) return showMessage('La password deve avere almeno 6 caratteri');

    setLoading(true);
    const { data: available } = await supabase.rpc('username_available', { p_username: name });
    if (available === false) {
      setLoading(false);
      return showMessage('Username già in uso', 'Scegline un altro.');
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { username: name } },
    });
    setLoading(false);

    if (error) return showMessage('Registrazione non riuscita', errorMessage(error));
    if (!data.session) {
      showMessage('Controlla la tua email', 'Ti abbiamo inviato un link per confermare l’account, poi accedi.');
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <AuthHeader subtitle="Crea il tuo account" />
        <Field
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="es. bomber_10"
        />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          spellCheck={false}
          textContentType="emailAddress"
          keyboardType="email-address"
          placeholder="nome@esempio.it"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          placeholder="Almeno 6 caratteri"
        />
        <Muted style={{ marginBottom: 12 }}>
          Non chiediamo nessun dato personale: solo username, email e password.
        </Muted>
        <Button title="Registrati" onPress={handleRegister} loading={loading} />
        <View style={{ alignItems: 'center', marginTop: 16 }}>
          <Link href="/login">
            <Text style={{ color: theme.primary, fontWeight: '600' }}>Hai già un account? Accedi</Text>
          </Link>
        </View>
        <Button title="Guarda le squadre" icon="shield-outline" variant="ghost" onPress={() => router.push('/teams')} />
        <Button title="Come funziona MambApp" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        <Button small title="Registrandoti accetti l’informativa privacy" variant="ghost" onPress={() => router.push('/privacy')} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
