import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { DonutChart, StackedBar } from '@/components/DonutChart';
import { addDays, FilterChip, startOfDay } from '@/components/Filters';
import { Badge, Card, colors, Empty, Loading, Muted, Screen, SectionTitle, Segmented, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { OUTCOME_LABELS, STAT_ITEMS, StatKey, statusOf } from '@/lib/attendance';
import { formatDate } from '@/lib/format';
import { useFeature } from '@/lib/plans';
import { errorMessage, supabase } from '@/lib/supabase';
import { Attendance, TeamEvent } from '@/lib/types';

type Kind = 'training' | 'match' | 'all';
type Period = 'month' | 'quarter' | 'season' | 'all' | 'custom';

const KIND_TYPES: Record<Kind, string[] | null> = {
  training: ['training'],
  match: ['match', 'friendly'],
  all: null,
};

/** Riepilogo per persona (attendance_stats) */
interface StatRow {
  user_id: string;
  username: string;
  convocations: number;
  present: number;
  declined: number;
  absent: number;
  withdrew: number;
  no_answer: number;
}

type EventRow = Pick<Attendance, 'response' | 'outcome' | 'outcome_note' | 'note'> & {
  event: Pick<TeamEvent, 'id' | 'title' | 'starts_at' | 'types' | 'opponent'>;
};

const pct = (n: number, tot: number) => (tot ? Math.round((n / tot) * 100) : 0);

/** Inizio della stagione: 1 settembre (dell'anno scorso se siamo prima di settembre) */
function seasonStart(today: Date) {
  return new Date(today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1, 8, 1);
}

export default function StatsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ user?: string }>();
  const { team, membership, perms } = useCurrentTeam();
  const seeAll = perms.canManageTeam;
  const hasStats = useFeature('stats');
  const [kind, setKind] = useState<Kind>('training');
  const [period, setPeriod] = useState<Period>('season');
  const today = startOfDay(new Date());
  const [from, setFrom] = useState(() => addDays(today, -30));
  const [to, setTo] = useState(today);
  // chi si guarda: null = tutti (solo admin/mister); gli altri vedono solo se stessi
  const [player, setPlayer] = useState<string | null>(seeAll ? (params.user ?? null) : membership.user_id);

  const range: [Date | null, Date | null] =
    period === 'month'
      ? [addDays(today, -30), null]
      : period === 'quarter'
        ? [addDays(today, -91), null]
        : period === 'season'
          ? [seasonStart(today), null]
          : period === 'custom'
            ? [startOfDay(from), addDays(startOfDay(to), 1)]
            : [null, null];
  const types = KIND_TYPES[kind];
  const fromIso = range[0]?.toISOString() ?? null;
  const toIso = range[1]?.toISOString() ?? null;

  const { data, loading, refreshing, reload, error } = useData(async () => {
    const { data: rows, error: err } = await supabase.rpc('attendance_stats', {
      p_team: team.id,
      p_types: types,
      p_from: fromIso,
      p_to: toIso,
    });
    if (err) {
      // migrazione 030 non ancora applicata sul database
      if (/attendance_stats/.test(err.message)) throw new Error('Le statistiche non sono ancora attive. Riprova tra poco.');
      throw new Error(errorMessage(err));
    }
    return (rows ?? []) as StatRow[];
  }, [team.id, kind, fromIso, toIso]);

  // dettaglio evento per evento della persona scelta
  const events = useData(async () => {
    if (!player) return [] as EventRow[];
    let q = supabase
      .from('event_attendance')
      .select('response, outcome, outcome_note, note, event:events!inner(id, title, starts_at, types, opponent, team_id)')
      .eq('user_id', player)
      .eq('event.team_id', team.id)
      .lte('event.starts_at', new Date().toISOString())
      .limit(500);
    if (types) q = q.overlaps('event.types', types);
    if (fromIso) q = q.gte('event.starts_at', fromIso);
    if (toIso) q = q.lt('event.starts_at', toIso);
    const rows = unwrap(await q) as unknown as EventRow[];
    return rows.sort((a, b) => b.event.starts_at.localeCompare(a.event.starts_at));
  }, [player, team.id, kind, fromIso, toIso]);

  const rows = data ?? [];
  const shown = player ? rows.filter((r) => r.user_id === player) : rows;
  const totals = STAT_ITEMS.reduce(
    (acc, it) => ({ ...acc, [it.key]: shown.reduce((s, r) => s + r[it.key], 0) }),
    {} as Record<StatKey, number>,
  );
  const convocations = shown.reduce((s, r) => s + r.convocations, 0);
  const playerName = player ? (rows.find((r) => r.user_id === player)?.username ?? (player === membership.user_id ? 'Tu' : '')) : '';
  const ranking = [...rows].sort((a, b) => pct(b.present, b.convocations) - pct(a.present, a.convocations) || b.present - a.present);
  const kindWord = kind === 'training' ? 'allenamenti' : kind === 'match' ? 'partite' : 'eventi';

  if (!hasStats) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Statistiche presenze' }} />
        <Empty text="Le statistiche presenze sono incluse nei piani Base, Pro e Fondatori." icon="lock-closed-outline" />
      </Screen>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => { reload(); events.reload(); }}>
      <Stack.Screen options={{ title: seeAll ? 'Statistiche presenze' : 'Le mie presenze' }} />

      <Segmented<Kind>
        options={[
          { value: 'training', label: 'Allenamenti' },
          { value: 'match', label: 'Partite' },
          { value: 'all', label: 'Tutto' },
        ]}
        value={kind}
        onChange={setKind}
      />

      <Text style={[styles.label, { marginBottom: 6 }]}>Periodo</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        <FilterChip label="Ultimo mese" on={period === 'month'} onPress={() => setPeriod('month')} />
        <FilterChip label="Ultimi 3 mesi" on={period === 'quarter'} onPress={() => setPeriod('quarter')} />
        <FilterChip label="Stagione" on={period === 'season'} onPress={() => setPeriod('season')} />
        <FilterChip label="Sempre" on={period === 'all'} onPress={() => setPeriod('all')} />
        <FilterChip label="Scegli date" on={period === 'custom'} onPress={() => setPeriod('custom')} />
      </View>
      {period === 'custom' && (
        <View style={[styles.row, { gap: 12 }]}>
          <View style={{ flex: 1 }}>
            <DateTimeField label="Dal" value={from} onChange={setFrom} mode="date" />
          </View>
          <View style={{ flex: 1 }}>
            <DateTimeField label="Al" value={to} onChange={setTo} mode="date" />
          </View>
        </View>
      )}

      {seeAll && rows.length > 0 && (
        <>
          <Text style={[styles.label, { marginBottom: 6 }]}>Giocatore</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <FilterChip label="Tutti" on={player === null} onPress={() => setPlayer(null)} />
            {rows.map((r) => (
              <FilterChip key={r.user_id} label={r.username} on={player === r.user_id} onPress={() => setPlayer(r.user_id)} />
            ))}
          </View>
        </>
      )}

      {loading ? (
        <Loading />
      ) : error ? (
        <Empty text={error} icon="alert-circle-outline" />
      ) : convocations === 0 ? (
        <Empty text={`Nessuna convocazione a ${kindWord} passati in questo periodo`} icon="stats-chart-outline" />
      ) : (
        <>
          <Card>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>
              {player ? playerName : 'Tutta la squadra'} · {convocations} {convocations === 1 ? 'convocazione' : 'convocazioni'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
              <DonutChart
                slices={STAT_ITEMS.map((it) => ({ value: totals[it.key], color: it.color }))}
                centerTop={`${pct(totals.present, convocations)}%`}
                centerBottom="presenze"
              />
              <View style={{ flex: 1, minWidth: 170, gap: 8 }}>
                {STAT_ITEMS.map((it) => (
                  <View key={it.key} style={[styles.row, { gap: 8 }]}>
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: it.color }} />
                    <Text style={{ flex: 1, color: colors.text }}>{it.label}</Text>
                    <Text style={{ fontWeight: '700', color: colors.text }}>{totals[it.key]}</Text>
                    <Muted style={{ width: 40, textAlign: 'right' }}>{pct(totals[it.key], convocations)}%</Muted>
                  </View>
                ))}
              </View>
            </View>
          </Card>

          {!player && (
            <>
              <SectionTitle>Per giocatore</SectionTitle>
              <Muted style={{ marginTop: -4, marginBottom: 8 }}>Tocca un nome per vedere il dettaglio.</Muted>
              {ranking.map((r) => (
                <Card key={r.user_id} onPress={() => setPlayer(r.user_id)} style={{ paddingVertical: 10 }}>
                  <View style={[styles.between, { marginBottom: 6 }]}>
                    <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{r.username}</Text>
                    <Text style={{ fontWeight: '700', color: theme.primary }}>{pct(r.present, r.convocations)}%</Text>
                  </View>
                  <StackedBar parts={STAT_ITEMS.map((it) => ({ value: r[it.key], color: it.color }))} />
                  <Muted style={{ marginTop: 6, fontSize: 12 }}>
                    {r.present}/{r.convocations} presenze
                    {r.absent ? ` · ${r.absent} assenze segnate` : ''}
                    {r.withdrew ? ` · ${r.withdrew} ritiri all’ultimo` : ''}
                    {r.declined ? ` · ${r.declined} non disponibile` : ''}
                    {r.no_answer ? ` · ${r.no_answer} senza risposta` : ''}
                  </Muted>
                </Card>
              ))}
            </>
          )}

          {player && (
            <>
              <SectionTitle>Evento per evento</SectionTitle>
              {events.loading ? (
                <Loading />
              ) : (
                (events.data ?? []).map((r) => <EventLine key={r.event.id} r={r} />)
              )}
            </>
          )}
        </>
      )}

      <Muted style={{ marginTop: 16, fontSize: 12 }}>
        Contano solo gli eventi già iniziati a cui si era convocati. «Assenze segnate» e «Ritiri all’ultimo» li segnano admin e mister
        dalla pagina dell’evento{kind === 'match' ? '; le partite includono le amichevoli' : ''}.
      </Muted>
    </Screen>
  );
}

const STAT_BADGE: Record<StatKey, { text: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  present: { text: 'Presente', tone: 'success' },
  declined: { text: 'Non disponibile', tone: 'warning' },
  absent: { text: OUTCOME_LABELS.absent.text, tone: 'danger' },
  withdrew: { text: OUTCOME_LABELS.withdrew.text, tone: 'danger' },
  no_answer: { text: 'Senza risposta', tone: 'neutral' },
};

function EventLine({ r }: { r: EventRow }) {
  const s = statusOf(r);
  return (
    <Pressable onPress={() => router.push({ pathname: '/event/[id]', params: { id: r.event.id } })}>
      <View style={[styles.card, { paddingVertical: 10 }]}>
        <View style={styles.between}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {r.event.title}
              {r.event.opponent ? ` vs ${r.event.opponent}` : ''}
            </Text>
            <Muted style={{ fontSize: 12 }}>{formatDate(r.event.starts_at)}</Muted>
          </View>
          <Badge text={STAT_BADGE[s].text} tone={STAT_BADGE[s].tone} />
        </View>
        {r.outcome ? (
          <View style={[styles.row, { gap: 6, marginTop: 6 }]}>
            <Ionicons name="create-outline" size={14} color={colors.muted} />
            <Muted style={{ flex: 1, fontSize: 12 }}>
              Segnato da admin o mister{r.outcome_note ? `: “${r.outcome_note}”` : ''}
            </Muted>
          </View>
        ) : r.note ? (
          <Muted style={{ marginTop: 4, fontSize: 12 }}>“{r.note}”</Muted>
        ) : null}
      </View>
    </Pressable>
  );
}
