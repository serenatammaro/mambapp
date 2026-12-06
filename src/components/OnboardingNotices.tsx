// Notifiche per chi non ha ancora una squadra (la campanella si trova solo nell'app con squadra).
// Il codice di creazione ricevuto e' in evidenza: si usa con un tocco, senza riscriverlo.
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { formatDateTime } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { AppNotification } from '@/lib/types';
import { Button, Card, colors, Muted, showMessage, styles } from './ui';

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    showMessage('Codice copiato', text);
  } catch {
    showMessage('Copia non riuscita', `Selezionalo e copialo a mano: ${text}`);
  }
}

/** Nome della squadra dal testo della notifica: "... per creare «Nome»: CODICE ..." */
function teamNameFrom(body: string): string | null {
  return body.match(/«([^»]+)»/)?.[1] ?? null;
}

export function OnboardingNotices({ onUseCode }: { onUseCode: (code: string, teamName: string | null) => void }) {
  const theme = useTheme();
  const [items, setItems] = useState<AppNotification[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(5);
    setItems((data as AppNotification[]) ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function markRead(n: AppNotification) {
    if (!n.read_at) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
  }

  if (!items.length) return null;

  return (
    <View style={{ marginBottom: 6 }}>
      <Text style={[styles.cardTitle, { marginBottom: 8 }]}>
        <Ionicons name="notifications-outline" size={16} color={theme.primary} /> Le tue notifiche
      </Text>
      {items.map((n) => {
        const code = n.data?.creation_code;
        return (
          <Card
            key={n.id}
            style={!n.read_at ? { borderColor: theme.primary, backgroundColor: theme.primaryLight } : undefined}
          >
            <Text style={styles.cardTitle}>{n.title}</Text>
            {code ? (
              <>
                <Muted style={{ marginTop: 2 }}>Ecco il tuo codice per creare la squadra:</Muted>
                <Text
                  selectable
                  style={{ fontSize: 24, fontWeight: '800', letterSpacing: 2, color: theme.primary, marginVertical: 6 }}
                >
                  {code}
                </Text>
                <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                  <Button
                    small
                    title="Usa questo codice"
                    icon="checkmark-circle-outline"
                    onPress={() => {
                      markRead(n);
                      onUseCode(code, teamNameFrom(n.body));
                      showMessage('Codice inserito', 'Lo trovi già compilato in “Crea una nuova squadra” qui sotto.');
                    }}
                  />
                  {Platform.OS === 'web' ? (
                    <Button small title="Copia" icon="copy-outline" variant="secondary" onPress={() => copyToClipboard(code)} />
                  ) : null}
                </View>
                {Platform.OS !== 'web' ? (
                  <Muted style={{ fontSize: 12, marginTop: 6 }}>Per copiarlo tieni premuto sul codice.</Muted>
                ) : null}
              </>
            ) : (
              <Text style={{ color: colors.text, marginTop: 2 }}>{n.body}</Text>
            )}
            <Muted style={{ fontSize: 12, marginTop: 4 }}>{formatDateTime(n.created_at)}</Muted>
          </Card>
        );
      })}
    </View>
  );
}
