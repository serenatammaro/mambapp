import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Button, colors, Muted, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { availableUpdate, openStore } from '@/lib/appUpdate';
import { storage } from '@/lib/storage';

const LATER_KEY = 'mambapp.updateLater';
/** dopo "Più tardi" l'avviso torna dopo qualche giorno (o subito se esce una versione ancora piu' nuova) */
const LATER_DAYS = 3;

/** Riquadro in Home: "È disponibile una nuova versione" con il pulsante che apre lo store */
export function UpdateBanner() {
  const theme = useTheme();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    availableUpdate().then((v) => {
      if (!alive || !v) return;
      try {
        const later = JSON.parse(storage.getItem(LATER_KEY) ?? 'null') as { v: string; at: number } | null;
        if (later && later.v === v && Date.now() - later.at < LATER_DAYS * 86400000) return;
      } catch {
        // valore rovinato: si mostra l'avviso
      }
      setVersion(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!version) return null;
  const store = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

  return (
    <View style={[styles.card, { backgroundColor: theme.primaryLight, borderColor: theme.primary, borderWidth: 1.5 }]}>
      <View style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
        <Ionicons name="arrow-up-circle" size={28} color={theme.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>È disponibile MambApp {version}</Text>
          <Muted style={{ marginTop: 2 }}>
            Aggiorna da {store} per avere tutte le novità, come i suoni e l’import da Excel dal telefono.
          </Muted>
        </View>
        <Pressable
          onPress={() => {
            storage.setItem(LATER_KEY, JSON.stringify({ v: version, at: Date.now() }));
            setVersion(null);
          }}
          hitSlop={10}
          accessibilityLabel="Più tardi"
        >
          <Ionicons name="close" size={20} color={colors.muted} />
        </Pressable>
      </View>
      <View style={{ marginTop: 10 }}>
        <Button title="Aggiorna" icon="download-outline" onPress={openStore} />
      </View>
    </View>
  );
}
