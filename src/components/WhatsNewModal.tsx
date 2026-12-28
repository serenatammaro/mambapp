// Finestra "App aggiornata! Ecco le novità": si apre una volta sola dopo l'uscita di funzionalità nuove.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, colors } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { storage } from '@/lib/storage';
import { unseenWhatsNew, WHATS_NEW, WHATS_NEW_SEEN_KEY, WhatsNewItem } from '@/lib/whatsNew';

export function WhatsNewModal() {
  const theme = useTheme();
  const { session } = useAuth();
  const createdAt = session?.user.created_at;
  const [items, setItems] = useState<WhatsNewItem[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!createdAt || !WHATS_NEW.length) return;
    let seen: string | null = null;
    try {
      seen = storage.getItem(WHATS_NEW_SEEN_KEY);
    } catch {
      // memoria non disponibile: si considera mai vista
    }
    const entries = unseenWhatsNew(seen, createdAt);
    const news = entries.flatMap((e) => e.items);
    if (!news.length) {
      // niente da mostrare (es. account appena creato): le novita' attuali contano come viste
      storage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[0].id);
      return;
    }
    // piccola attesa: la finestra compare dopo che la Home si e' aperta
    // (se la Home si chiude subito, es. si passa a "Le tue squadre", la finestra si mostrera' dopo)
    const timer = setTimeout(() => {
      setItems(news);
      setOpen(true);
    }, 600);
    return () => clearTimeout(timer);
  }, [createdAt]);

  // vista solo quando la si chiude: se l'app si chiude prima, ricompare alla prossima apertura
  const close = () => {
    storage.setItem(WHATS_NEW_SEEN_KEY, WHATS_NEW[0].id);
    // le novità restano scritte mentre la finestra sfuma
    setOpen(false);
  };

  return (
    <Modal visible={open && items.length > 0} transparent animationType="fade" onRequestClose={close}>
      <View style={local.backdrop}>
        <View style={local.card}>
          <View style={[local.badge, { backgroundColor: theme.primaryLight }]}>
            <Ionicons name="sparkles" size={30} color={theme.primary} />
          </View>
          <Text style={local.title}>App aggiornata!</Text>
          <Text style={local.subtitle}>Ecco le novità</Text>
          {/* flexGrow 0: sul telefono l'elenco prende l'altezza delle novità (senza, poteva restare alto zero e sembrare vuoto) */}
          <ScrollView style={{ alignSelf: 'stretch', flexGrow: 0 }} contentContainerStyle={{ gap: 14, paddingVertical: 6 }}>
            {items.map((item) => (
              <View key={item.title} style={local.item}>
                <Ionicons name={item.icon} size={24} color={theme.primary} style={{ marginTop: 1 }} />
                <View style={{ flex: 1 }}>
                  <Text style={local.itemTitle}>{item.title}</Text>
                  <Text style={local.itemText}>{item.text}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
            <Button title="Ho capito" onPress={close} />
          </View>
          <Pressable
            onPress={() => {
              close();
              router.push('/guide');
            }}
            hitSlop={8}
            style={[local.link]}
            accessibilityRole="link"
          >
            <Ionicons name="help-circle-outline" size={16} color={theme.primary} />
            <Text style={[local.linkText, { color: theme.primary }]}>Come funziona MambApp</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(16,24,40,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    padding: 22,
    width: '100%',
    maxWidth: 420,
    maxHeight: '85%',
    alignItems: 'center',
  },
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 2, marginBottom: 14 },
  item: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  itemTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  itemText: { fontSize: 14, color: colors.muted, marginTop: 2, lineHeight: 20 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  linkText: { fontSize: 15, fontWeight: '600' },
});
