import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { AuthHeader } from '@/components/AuthHeader';
import { Button, Field, Muted, Screen, showMessage } from '@/components/ui';
import { errorMessage, supabase } from '@/lib/supabase';

/**
 * Password dimenticata: arriva un codice via email, poi si sceglie la nuova password.
 * (Il codice e' {{ .Token }} nel modello email "Reset password" di Supabase.)
 */
export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [loading, setLoading] = useState(false);
  const cleanEmail = email.trim().toLowerCase();

  async function sendCode() {
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return showMessage('Inserisci la tua email');
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    setLoading(false);
    if (error) return showMessage('Invio non riuscito', errorMessage(error));
    setStep('code');
    showMessage('Controlla la tua email', 'Se l’email è registrata, ti abbiamo mandato un codice. Guarda anche nella posta indesiderata.');
  }

  async function savePassword() {
    const token = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(token)) return showMessage('Inserisci il codice che trovi nell’email');
    if (password.length < 6) return showMessage('La password deve avere almeno 6 caratteri');
    if (password !== password2) return showMessage('Le due password non coincidono');
    setLoading(true);
    // il codice giusto fa entrare nell'account: subito dopo si imposta la nuova password
    const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type: 'recovery' });
    if (error) {
      setLoading(false);
      return showMessage('Codice non valido', 'Il codice è sbagliato o scaduto. Controlla l’ultima email ricevuta o richiedine uno nuovo.');
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateError) return showMessage('Password non cambiata', errorMessage(updateError));
    showMessage('Password cambiata', 'Hai già effettuato l’accesso. La prossima volta usa la nuova password.');
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <AuthHeader subtitle="Password dimenticata" />
        {step === 'email' ? (
          <>
            <Muted style={{ marginBottom: 12 }}>
              Scrivi l’email con cui ti sei registrata: ti mandiamo un codice per scegliere una nuova password.
            </Muted>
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
              onSubmitEditing={sendCode}
            />
            <Button title="Mandami il codice" icon="mail-outline" onPress={sendCode} loading={loading} />
          </>
        ) : (
          <>
            <Muted style={{ marginBottom: 12 }}>Abbiamo mandato un codice a {cleanEmail}. Scrivilo qui e scegli la nuova password.</Muted>
            <Field
              label="Codice dall’email"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              placeholder="es. 123456"
            />
            <Field
              label="Nuova password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              placeholder="Almeno 6 caratteri"
            />
            <Field
              label="Ripeti la nuova password"
              value={password2}
              onChangeText={setPassword2}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={savePassword}
            />
            <Button title="Cambia password" icon="key-outline" onPress={savePassword} loading={loading} />
            <Button title="Non è arrivato? Rimanda il codice" variant="ghost" onPress={sendCode} />
          </>
        )}
        <Button title="Torna all’accesso" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/login'))} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
