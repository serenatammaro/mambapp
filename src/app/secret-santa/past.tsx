// Secret Santa di un anno passato, in sola lettura (Profilo -> Cose passate)
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SantaHero } from '@/components/SantaParts';
import { Button, Card, colors, Empty, Loading, Muted, Screen, SectionTitle, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { SANTA_COLORS, SantaArchiveDetail, SecretSanta } from '@/lib/santa';
import { errorMessage, supabase } from '@/lib/supabase';

type Person = SantaArchiveDetail['participants'][number];

export default function PastSantaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [viewing, setViewing] = useState<Person | null>(null);
  const { data, loading, error } = useData(async () => {
    const { data: d, error: e } = await supabase.rpc('santa_archive_detail', { p_santa: id });
    if (e) throw new Error(errorMessage(e));
    return d as SantaArchiveDetail;
  }, [id]);

  if (loading) return <Loading />;
  if (!data) {
    return (
      <Screen>
        <Empty text={error ?? 'Secret Santa non trovato'} icon="gift-outline" />
      </Screen>
    );
  }

  const name = (pid: string) => data.participants.find((p) => p.id === pid)?.name ?? '—';
  const me = data.participants.find((p) => p.id === data.my_participant) ?? null;
  const mine = data.assignments.find((a) => a.giver === data.my_participant);
  const receiver = mine ? data.participants.find((p) => p.id === mine.receiver) : undefined;
  // chi ha organizzato vede tutti gli abbinamenti
  const allPairs = data.assignments.length > 1;
  const santa = { budget: data.budget, exchange_date: data.exchange_date, notes: data.notes } as SecretSanta;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: `Secret Santa ${data.season}` }} />
      <Screen>
        <SantaHero santa={santa} babboName={data.organizer}>
          <Text style={{ color: '#FFFFFF', marginTop: 8, fontWeight: '700' }}>
            {data.team_name} · Natale {data.season}
          </Text>
        </SantaHero>

        {me && (
          <>
            <SectionTitle>Il tuo abbinamento</SectionTitle>
            <Card style={{ backgroundColor: SANTA_COLORS.greenLight, borderColor: SANTA_COLORS.green }}>
              {receiver ? (
                <>
                  <Muted>Hai fatto il regalo a</Muted>
                  <Text style={{ fontSize: 24, fontWeight: '800', color: SANTA_COLORS.green, marginTop: 2 }}>{receiver.name}</Text>
                  <Text style={[styles.label, { marginTop: 12, marginBottom: 2 }]}>La sua lista dei desideri</Text>
                  <Text selectable style={{ color: receiver.wishlist ? colors.text : colors.muted }}>
                    {receiver.wishlist || 'Non aveva scritto niente.'}
                  </Text>
                </>
              ) : (
                <Muted>Il sorteggio non era stato fatto.</Muted>
              )}
            </Card>
            <SectionTitle>La tua lista dei desideri</SectionTitle>
            <Card>
              <Text selectable style={{ color: me.wishlist ? colors.text : colors.muted }}>{me.wishlist || 'Non avevi scritto niente.'}</Text>
            </Card>
          </>
        )}

        {allPairs && (
          <>
            <SectionTitle>Tutti gli abbinamenti</SectionTitle>
            <Card>
              {data.assignments
                .map((a) => [name(a.giver), name(a.receiver)])
                .sort((x, y) => x[0].localeCompare(y[0]))
                .map(([g, r]) => (
                  <View key={g} style={[styles.row, { gap: 6, paddingVertical: 4 }]}>
                    <Text style={{ color: colors.text, flexShrink: 1 }}>{g}</Text>
                    <Ionicons name="arrow-forward" size={14} color={SANTA_COLORS.red} />
                    <Text style={{ color: colors.text, flexShrink: 1, fontWeight: '600' }}>{r}</Text>
                  </View>
                ))}
            </Card>
          </>
        )}

        <SectionTitle>Partecipanti ({data.participants.length})</SectionTitle>
        <Card>
          {data.participants.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setViewing(p)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
            >
              <Ionicons name={p.wishlist ? 'gift' : 'gift-outline'} size={16} color={SANTA_COLORS.red} />
              <Text style={{ color: colors.text, flexShrink: 1 }} numberOfLines={1}>
                {p.name}
              </Text>
            </Pressable>
          ))}
          <Muted style={{ marginTop: 6, fontSize: 12 }}>Tocca un nome per vedere la sua lista dei desideri.</Muted>
        </Card>
      </Screen>

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable onPress={() => setViewing(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={() => {}} style={[styles.card, { padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <Ionicons name="gift" size={22} color={SANTA_COLORS.red} />
              <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]} numberOfLines={2}>
                {viewing?.name}
              </Text>
            </View>
            <Text style={[styles.label, { marginTop: 14, marginBottom: 4 }]}>Lista dei desideri</Text>
            <Text selectable style={{ color: viewing?.wishlist ? colors.text : colors.muted, lineHeight: 21 }}>
              {viewing?.wishlist || 'Non aveva scritto niente.'}
            </Text>
            <Button title="Chiudi" variant="secondary" onPress={() => setViewing(null)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
