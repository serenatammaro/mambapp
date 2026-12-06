// Vetrina pubblica: elenco delle squadre che hanno scelto di essere visibili
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { TeamLogo } from '@/components/TeamLogo';
import { Card, colors, Empty, Field, Loading, Muted, Screen, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { listPublicTeams, mistersText } from '@/lib/publicApi';
import { SPORT_LABELS } from '@/lib/types';

export default function PublicTeamsScreen() {
  const [filter, setFilter] = useState('');
  const { data, loading, refreshing, reload, error } = useData(listPublicTeams, []);

  if (loading) return <Loading />;

  const q = filter.trim().toLowerCase();
  const teams = (data ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || t.misters.some((m) => m.toLowerCase().includes(q)));

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Muted style={{ marginBottom: 10 }}>Le squadre che usano MambApp e hanno scelto di essere visibili.</Muted>
      <Field
        label="Cerca una squadra"
        value={filter}
        onChangeText={setFilter}
        autoCorrect={false}
        placeholder="Nome della squadra o del mister"
      />
      {error ? <Muted>Impossibile caricare le squadre: {error}</Muted> : null}
      {!teams.length && !error && <Empty text={q ? 'Nessuna squadra trovata' : 'Nessuna squadra pubblica per ora'} icon="shield-outline" />}
      {teams.map((t) => (
        <Card key={t.id} onPress={() => router.push({ pathname: '/teams/[id]', params: { id: t.id } })}>
          <View style={[styles.row, { gap: 12 }]}>
            <TeamLogo uri={t.logo_url} name={t.name} teamColors={t.colors} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{t.name}</Text>
              <Muted style={{ fontSize: 13 }}>
                {SPORT_LABELS[t.sport]} · {t.players} {t.players === 1 ? 'giocatore' : 'giocatori'}
              </Muted>
              <Muted style={{ fontSize: 13 }}>{mistersText(t.misters)}</Muted>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
