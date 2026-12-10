import { Link, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { AuthHeader } from '@/components/AuthHeader';
import { Button, Field, Screen, showMessage } from '@/components/ui';
import { errorMessage, supabase } from '@/lib/supabase';
import { useTheme } from '@/hooks/useTheme';

export default function LoginScreen() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password) return showMessage('Inserisci email e password');
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setLoading(false);
    if (error) showMessage('Accesso non riuscito', errorMessage(error));
    // se va a buon fine, il layout principale porta automaticamente alla schermata giusta
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <AuthHeader subtitle="Accedi alla tua squadra" showMotto />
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
          autoComplete="current-password"
          onSubmitEditing={handleLogin}
        />
        <Button title="Accedi" onPress={handleLogin} loading={loading} />
        <View style={{ alignItems: 'center', marginTop: 12 }}>
          <Link href="/forgot">
            <Text style={{ color: theme.primary, fontWeight: '600' }}>Password dimenticata?</Text>
          </Link>
        </View>
        <View style={{ alignItems: 'center', marginTop: 16 }}>
          <Link href="/register">
            <Text style={{ color: theme.primary, fontWeight: '600' }}>Non hai un account? Registrati</Text>
          </Link>
        </View>
        <Button title="Guarda le squadre" icon="shield-outline" variant="ghost" onPress={() => router.push('/teams')} />
        <Button title="Come funziona MambApp" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        <Button small title="Privacy" variant="ghost" onPress={() => router.push('/privacy')} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
