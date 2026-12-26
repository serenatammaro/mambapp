import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { formatEventWhen } from '@/lib/format';
import { AttendanceResponse, gameOutcome, OUTCOME_COLORS, TeamEvent } from '@/lib/types';
import { eventTypesText, useSportTerms } from '@/lib/sport';
import { Badge, Card, colors, Muted, styles } from './ui';

export const RESPONSE_LABELS: Record<AttendanceResponse, { text: string; tone: 'success' | 'danger' | 'warning' }> = {
  yes: { text: 'Presente', tone: 'success' },
  no: { text: 'Assente', tone: 'danger' },
  pending: { text: 'Da confermare', tone: 'warning' },
};

/** Le partite in rosso, gli altri eventi nel colore principale */
export const eventTone = (types: TeamEvent['types']) => (types?.includes('match') ? 'danger' : 'success');

export function EventCard({ event, myResponse }: { event: TeamEvent; myResponse?: AttendanceResponse | null }) {
  const { family } = useSportTerms();
  return (
    <Card onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}>
      <View style={styles.between}>
        <View style={[styles.row, { gap: 6, flex: 1 }]}>
          <Badge text={eventTypesText(event.types, family)} tone={eventTone(event.types)} />
          {event.is_public && <Ionicons name="globe-outline" size={16} color={colors.muted} accessibilityLabel="Evento pubblico" />}
        </View>
        {myResponse ? <Badge text={RESPONSE_LABELS[myResponse].text} tone={RESPONSE_LABELS[myResponse].tone} /> : null}
      </View>
      <Text style={[styles.cardTitle, { marginTop: 8 }]}>{event.title}</Text>
      {event.opponent || gameOutcome(event) ? (
        <View style={[styles.row, { gap: 8 }]}>
          {event.opponent ? <Muted>vs {event.opponent}</Muted> : null}
          {gameOutcome(event) ? (
            <Text style={{ fontWeight: '800', color: OUTCOME_COLORS[gameOutcome(event)!] }}>
              {event.goals_for}–{event.goals_against}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Muted>
        {formatEventWhen(event.starts_at, event.ends_at)}
        {event.location ? ` · ${event.location}` : ''}
      </Muted>
    </Card>
  );
}
