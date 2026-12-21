import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { DonutChart, StackedBar } from '@/components/DonutChart';
import { GoalStats, useGoalsByEvent } from '@/components/GoalStats';
import { ImportAttendanceModal } from '@/components/ImportAttendanceModal';
import { PastAttendanceModal } from '@/components/PastAttendanceModal';
import { PersonPicker } from '@/components/PersonPicker';
import { addDays, FilterChip, startOfDay } from '@/components/Filters';
import { Badge, Button, Card, colors, Empty, Loading, Muted, Screen, SectionTitle, Segmented, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { sportTerms, useSportTerms } from '@/lib/sport';
import { OUTCOME_LABELS, STAT_ITEMS, StatKey, statusOf } from '@/lib/attendance';
import { formatDate } from '@/lib/format';
import { useFeature } from '@/lib/plans';
import { errorMessage, supabase } from '@/lib/supabase';
import { Attendance, TeamEvent } from '@/lib/types';

type Kind = 'training' | 'match' | 'friendly' | 'all';
type Period = 'month' | 'quarter' | 'season' | 'all' | 'custom';

const KIND_TYPES: Record<Kind, string[] | null> = {
  training: ['training'],
  match: ['match'],
  friendly: ['friendly'],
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
  const terms = sportTerms(team.sport);
  const seeAll = perms.canManageTeam;
  const hasStats = useFeature('stats');
  const [kind, setKind] = useState<Kind>('training');
  const [period, setPeriod] = useState<Period>('season');
  const today = startOfDay(new Date());
  const [from, setFrom] = useState(() => addDays(today, -30));
  const [to, setTo] = useState(today);
  // chi si guarda: null = tutti (solo admin/mister); gli altri vedono solo se stessi
  const [player, setPlayer] = useState<string | null>(seeAll ? (params.user ?? null) : membership.user_id);
  // confronto: media della squadra e (solo admin/mister) compagne scelte
  const [withAvg, setWithAvg] = useState(true);
  const [others, setOthers] = useState<string[]>([]);
  const [pastOpen, setPastOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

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

  // nomi di tutta la squadra (classifica marcatrici, visibile a tutti)
  const people = useData(async () => {
    const { data: rows } = await supabase.from('team_members').select('user_id, profile:profiles(username)').eq('team_id', team.id);
    return Object.fromEntries(
      ((rows ?? []) as unknown as { user_id: string; profile: { username: string } | null }[]).map((m) => [m.user_id, m.profile?.username ?? '—']),
    ) as Record<string, string>;
  }, [team.id]);
  const goalsByEvent = useGoalsByEvent(player, team.id);

  // primo e ultimo evento con presenze registrate nel periodo (date di riferimento)
  const dataRange = useData(async () => {
    const base = () => {
      let q = supabase
        .from('events')
        .select('starts_at, event_attendance!inner(user_id)')
        .eq('team_id', team.id)
        .lte('starts_at', new Date().toISOString());
      if (types) q = q.overlaps('types', types);
      if (fromIso) q = q.gte('starts_at', fromIso);
      if (toIso) q = q.lt('starts_at', toIso);
      if (player) q = q.eq('event_attendance.user_id', player);
      return q;
    };
    const [first, last] = await Promise.all([
      base().order('starts_at', { ascending: true }).limit(1),
      base().order('starts_at', { ascending: false }).limit(1),
    ]);
    const f = (first.data?.[0] as { starts_at: string } | undefined)?.starts_at;
    const l = (last.data?.[0] as { starts_at: string } | undefined)?.starts_at;
    return f && l ? { first: f, last: l } : null;
  }, [team.id, kind, fromIso, toIso, player]);

  // totali di tutta la squadra, senza nomi (per la media)
  const summary = useData(async () => {
    if (!player || !hasStats) return null;
    const { data: res } = await supabase.rpc('attendance_team_summary', {
      p_team: team.id,
      p_types: types,
      p_from: fromIso,
      p_to: toIso,
    });
    return ((res ?? []) as TeamSummary[])[0] ?? null;
  }, [player, hasStats, team.id, kind, fromIso, toIso]);

  const rows = data ?? [];
  const shown = player ? rows.filter((r) => r.user_id === player) : rows;
  const totals = STAT_ITEMS.reduce(
    (acc, it) => ({ ...acc, [it.key]: shown.reduce((s, r) => s + r[it.key], 0) }),
    {} as Record<StatKey, number>,
  );
  const convocations = shown.reduce((s, r) => s + r.convocations, 0);
  const playerName = player ? (rows.find((r) => r.user_id === player)?.username ?? (player === membership.user_id ? 'Tu' : '')) : '';
  const ranking = [...rows].sort((a, b) => pct(b.present, b.convocations) - pct(a.present, a.convocations) || b.present - a.present);
  const kindWord = kind === 'training' ? 'allenamenti' : kind === 'match' ? 'partite' : kind === 'friendly' ? 'amichevoli' : 'eventi';
  const gameTypes = kind === 'match' ? ['match'] : kind === 'friendly' ? ['friendly'] : ['match', 'friendly'];
  const presences = Object.fromEntries(rows.map((r) => [r.user_id, r.present]));

  if (!hasStats) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Statistiche' }} />
        <Empty text="Le statistiche sono un servizio aggiuntivo su richiesta: scrivi al team MambApp da «Contatta il team MambApp» per attivarle." icon="lock-closed-outline" />
      </Screen>
    );
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        reload();
        events.reload();
        summary.reload();
        goalsByEvent.reload();
        dataRange.reload();
      }}
    >
      <Stack.Screen options={{ title: seeAll ? 'Statistiche' : 'Le mie statistiche' }} />
      {seeAll && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <View style={{ flexGrow: 1 }}>
            <Button title="Aggiungi presenze passate" icon="time-outline" variant="secondary" onPress={() => setPastOpen(true)} />
          </View>
          <View style={{ flexGrow: 1 }}>
            <Button title="Importa da Excel" icon="document-text-outline" variant="secondary" onPress={() => setImportOpen(true)} />
          </View>
        </View>
      )}
      <ImportAttendanceModal
        visible={importOpen}
        teamId={team.id}
        teamName={team.name}
        onClose={() => setImportOpen(false)}
        onSaved={() => {
          reload();
          events.reload();
          summary.reload();
          goalsByEvent.reload();
          dataRange.reload();
        }}
      />
      <PastAttendanceModal
        visible={pastOpen}
        teamId={team.id}
        onClose={() => setPastOpen(false)}
        onSaved={() => {
          reload();
          events.reload();
          summary.reload();
        }}
      />

      <Segmented<Kind>
        options={[
          { value: 'training', label: 'Allenamenti' },
          { value: 'match', label: 'Partite' },
          { value: 'friendly', label: 'Amichevoli' },
          { value: 'all', label: 'Tutto' },
        ]}
        value={kind}
        onChange={setKind}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10, flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
        <FilterChip label="Stagione" on={period === 'season'} onPress={() => setPeriod('season')} />
        <FilterChip label="Ultimo mese" on={period === 'month'} onPress={() => setPeriod('month')} />
        <FilterChip label="Ultimi 3 mesi" on={period === 'quarter'} onPress={() => setPeriod('quarter')} />
        <FilterChip label="Sempre" on={period === 'all'} onPress={() => setPeriod('all')} />
        <FilterChip label="Scegli date" on={period === 'custom'} onPress={() => setPeriod('custom')} />
      </ScrollView>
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
        <View style={{ marginBottom: 10 }}>
          <PersonPicker
            label="Chi"
            people={rows.map((r) => ({ id: r.user_id, name: r.username }))}
            selected={player ? [player] : []}
            onChange={(ids) => setPlayer(ids[0] ?? null)}
            allLabel="Tutta la squadra"
          />
        </View>
      )}

      {dataRange.data && (
        <View style={[styles.row, { gap: 6, marginBottom: 10 }]}>
          <Ionicons name="calendar-outline" size={14} color={colors.muted} />
          <Muted style={{ fontSize: 13, flex: 1 }}>
            Dati registrati dal {formatDate(dataRange.data.first)} al {formatDate(dataRange.data.last)}
          </Muted>
        </View>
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
            <Comparison
              me={rows.find((r) => r.user_id === player) ?? null}
              meLabel={player === membership.user_id ? 'Tu' : playerName}
              rows={rows}
              summary={summary.data}
              canPickPlayers={seeAll}
              withAvg={withAvg}
              onToggleAvg={() => setWithAvg((v) => !v)}
              others={others.filter((id) => id !== player)}
              onOthers={setOthers}
            />
          )}

          {player && (
            <>
              <SectionTitle>Evento per evento</SectionTitle>
              {events.loading ? (
                <Loading />
              ) : (
                <>
                  {(events.data ?? []).map((r) => (
                    <EventLine key={r.event.id} r={r} goals={goalsByEvent.data?.[r.event.id] ?? 0} />
                  ))}
                  {events.data?.length === 0 && <Empty text="Nessun evento in questo periodo" icon="calendar-outline" />}
                </>
              )}
            </>
          )}
        </>
      )}

      {kind !== 'training' && !loading && !error && (
        <GoalStats
          teamId={team.id}
          types={gameTypes}
          fromIso={fromIso}
          toIso={toIso}
          player={player}
          playerName={playerName || 'Tu'}
          names={people.data ?? {}}
          presences={kind === 'all' ? {} : presences}
          kindWord={kind === 'match' ? 'le partite' : kind === 'friendly' ? 'le amichevoli' : 'partite e amichevoli'}
        />
      )}

      <Muted style={{ marginTop: 16, fontSize: 12 }}>
        Contano solo gli eventi già iniziati a cui si era convocati. «Assenze segnate» e «Ritiri all’ultimo» li segnano admin e mister
        dalla pagina dell’evento.{kind !== 'training' ? ` Risultato e ${terms.scorersWord} si inseriscono dalla pagina della partita.` : ''}
      </Muted>
    </Screen>
  );
}

/** Totali di tutta la squadra (attendance_team_summary) */
interface TeamSummary {
  players: number;
  convocations: number;
  present: number;
  declined: number;
  absent: number;
  withdrew: number;
  no_answer: number;
}

type Counts = Pick<StatRow, StatKey | 'convocations'>;

/** Confronto: la persona scelta contro la media della squadra e, per admin/mister, contro le compagne scelte */
function Comparison({
  me,
  meLabel,
  rows,
  summary,
  canPickPlayers,
  withAvg,
  onToggleAvg,
  others,
  onOthers,
}: {
  me: StatRow | null;
  meLabel: string;
  rows: StatRow[];
  summary: TeamSummary | null;
  canPickPlayers: boolean;
  withAvg: boolean;
  onToggleAvg: () => void;
  others: string[];
  onOthers: (ids: string[]) => void;
}) {
  const theme = useTheme();
  if (!me) return null;
  const mates = rows.filter((r) => r.user_id !== me.user_id);
  const picked = mates
    .filter((r) => others.includes(r.user_id))
    .sort((a, b) => pct(b.present, b.convocations) - pct(a.present, a.convocations));

  const lines: { key: string; label: string; c: Counts; highlight?: boolean; sub?: string }[] = [
    { key: 'me', label: meLabel, c: me, highlight: true },
    ...(withAvg && summary && summary.convocations > 0
      ? [{ key: 'avg', label: 'Media squadra', c: summary, sub: `${summary.players} ${summary.players === 1 ? 'persona' : 'persone'}` }]
      : []),
    ...picked.map((r) => ({ key: r.user_id, label: r.username, c: r as Counts })),
  ];
  const diff = summary && summary.convocations ? pct(me.present, me.convocations) - pct(summary.present, summary.convocations) : null;

  return (
    <>
      <SectionTitle>Confronto</SectionTitle>
      <Card>
        <Text style={[styles.label, { marginBottom: 6 }]}>Compara con</Text>
        <View style={{ gap: 8, marginBottom: 14 }}>
          <View style={{ flexDirection: 'row' }}>
            <FilterChip label="Media squadra" on={withAvg} onPress={onToggleAvg} />
          </View>
          {canPickPlayers && mates.length > 0 && (
            <PersonPicker
              label="Persone"
              people={mates.map((r) => ({ id: r.user_id, name: r.username }))}
              selected={others}
              onChange={onOthers}
              multi
              allLabel="Nessuna"
            />
          )}
        </View>

        {lines.map((l) => (
          <View key={l.key} style={{ marginBottom: 12 }}>
            <View style={[styles.between, { marginBottom: 4 }]}>
              <Text style={{ flex: 1, marginRight: 8, color: l.highlight ? theme.primary : colors.text, fontWeight: l.highlight ? '700' : '600' }}>
                {l.label}
                {l.sub ? <Text style={{ color: colors.muted, fontWeight: '400', fontSize: 12 }}>{`  ${l.sub}`}</Text> : null}
              </Text>
              <Text style={{ fontWeight: '700', color: l.highlight ? theme.primary : colors.text }}>{pct(l.c.present, l.c.convocations)}%</Text>
            </View>
            <StackedBar parts={STAT_ITEMS.map((it) => ({ value: l.c[it.key], color: it.color }))} height={l.highlight ? 14 : 10} />
          </View>
        ))}

        {withAvg && diff !== null && (
          <Muted style={{ fontSize: 13 }}>
            {diff === 0
              ? 'Presenze in linea con la media della squadra.'
              : `Presenze ${diff > 0 ? 'sopra' : 'sotto'} la media della squadra di ${Math.abs(diff)} punti.`}
          </Muted>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          {STAT_ITEMS.map((it) => (
            <View key={it.key} style={[styles.row, { gap: 4 }]}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: it.color }} />
              <Muted style={{ fontSize: 12 }}>{it.label}</Muted>
            </View>
          ))}
        </View>
      </Card>
    </>
  );
}

const STAT_BADGE: Record<StatKey, { text: string; tone: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  present: { text: 'Presente', tone: 'success' },
  declined: { text: 'Non disponibile', tone: 'warning' },
  absent: { text: OUTCOME_LABELS.absent.text, tone: 'danger' },
  withdrew: { text: OUTCOME_LABELS.withdrew.text, tone: 'danger' },
  no_answer: { text: 'Senza risposta', tone: 'neutral' },
};

function EventLine({ r, goals }: { r: EventRow; goals: number }) {
  const s = statusOf(r);
  const terms = useSportTerms();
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
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Badge text={STAT_BADGE[s].text} tone={STAT_BADGE[s].tone} />
            {goals > 0 && <Text style={{ fontWeight: '700', color: colors.text }}>{terms.ball} {goals} {terms.unit(goals)}</Text>}
          </View>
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
