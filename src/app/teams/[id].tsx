// Pagina pubblica di una squadra: banner, rosa (giocatori e mister) e prossimi eventi pubblici
import { Stack, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { eventTone } from '@/components/EventCard';
import { TeamStripe } from '@/components/TeamColors';
import { TeamLogo } from '@/components/TeamLogo';
import { Badge, Card, colors, Empty, Loading, Muted, Screen, SectionTitle, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { formatEventWhen } from '@/lib/format';
import { getPublicTeam, mistersText } from '@/lib/publicApi';
import { buildTheme } from '@/lib/theme';
import { POSITION_LABELS, SPORT_LABELS } from '@/lib/types';
import { eventTypesText, sportFamily } from '@/lib/sport';

export default function PublicTeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, refreshing, reload } = useData(() => getPublicTeam(id), [id]);

  if (loading) return <Loading />;
  if (!data?.team) return <Empty text="Squadra non trovata o non più pubblica" icon="shield-outline" />;

  const { team, roster, events } = data;
  const theme = buildTheme(team.colors);
  const players = roster.filter((m) => m.is_player);
  const misters = roster.filter((m) => m.is_mister);

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Stack.Screen options={{ title: team.name }} />

      <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: theme.primary }}>
        <View style={[styles.row, { padding: 14, gap: 14 }]}>
          <TeamLogo uri={team.logo_url} name={team.name} teamColors={team.colors} size={72} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.onPrimary, fontSize: 22, fontWeight: '800' }}>{team.name}</Text>
            <Text style={{ color: theme.onPrimary, opacity: 0.85, marginTop: 2 }}>{SPORT_LABELS[team.sport]}</Text>
            <Text style={{ color: theme.onPrimary, opacity: 0.85, marginTop: 2, fontSize: 13 }}>
              Rosa: {team.players} {team.players === 1 ? 'giocatore' : 'giocatori'} · {mistersText(team.misters)}
            </Text>
          </View>
        </View>
        <TeamStripe colors={theme.teamColors} />
      </View>

      <SectionTitle>Prossimi eventi</SectionTitle>
      {!events.length && <Muted>Nessun evento pubblico in programma.</Muted>}
      {events.map((e) => (
        <Card key={e.id}>
          <Badge text={eventTypesText(e.types, sportFamily(team.sport))} tone={eventTone(e.types)} />
          <Text style={[styles.cardTitle, { marginTop: 6 }]}>{e.title}</Text>
          {e.opponent ? <Muted>vs {e.opponent}</Muted> : null}
          <Muted>
            {formatEventWhen(e.starts_at, e.ends_at)}
            {e.location ? ` · ${e.location}` : ''}
          </Muted>
        </Card>
      ))}

      {misters.length > 0 && (
        <>
          <SectionTitle>Staff</SectionTitle>
          {misters.map((m) => (
            <Card key={`m-${m.username}`} style={{ paddingVertical: 10 }}>
              <View style={styles.between}>
                <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{m.username}</Text>
                <Badge text="Mister" tone="success" />
              </View>
            </Card>
          ))}
        </>
      )}

      <SectionTitle>Rosa ({players.length})</SectionTitle>
      {!players.length && <Muted>La rosa non è ancora visibile.</Muted>}
      {players.map((m) => (
        <Card key={`p-${m.username}`} style={{ paddingVertical: 10 }}>
          <View style={[styles.row, { gap: 12 }]}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: theme.secondary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: theme.onSecondary, fontWeight: '700' }}>{m.jersey_number ?? '–'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{m.username}</Text>
              {m.position ? <Muted>{POSITION_LABELS[m.position]}</Muted> : null}
            </View>
          </View>
        </Card>
      ))}
      <Muted style={{ marginTop: 10, fontSize: 12, color: colors.muted }}>
        Sono mostrate solo le persone che hanno scelto di comparire nella pagina pubblica.
      </Muted>
    </Screen>
  );
}
