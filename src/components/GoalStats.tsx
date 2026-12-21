import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { StackedBar } from '@/components/DonutChart';
import { Card, colors, Loading, Muted, SectionTitle, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useTheme } from '@/hooks/useTheme';
import { useSportTerms } from '@/lib/sport';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { GAME_OUTCOME_LABELS, gameOutcome, OUTCOME_COLORS, TeamEvent } from '@/lib/types';

type Game = Pick<TeamEvent, 'id' | 'title' | 'starts_at' | 'types' | 'opponent' | 'goals_for' | 'goals_against'>;
interface GoalRow {
  user_id: string;
  goals: number;
  event_id: string;
}

/** Gol per evento della persona scelta (per la lista "evento per evento") */
export type GoalsByEvent = Record<string, number>;

const avg = (n: number, d: number) => (d ? (n / d).toFixed(n / d >= 10 ? 0 : 1).replace('.', ',') : '0');

/**
 * Risultati e gol di partite e/o amichevoli nel periodo scelto.
 * Tutta la squadra vede risultati e classifica marcatori; le presenze (per la media gol) arrivano dalle statistiche.
 */
export function GoalStats({
  teamId,
  types,
  fromIso,
  toIso,
  player,
  playerName,
  names,
  presences,
  kindWord,
}: {
  teamId: string;
  types: string[];
  fromIso: string | null;
  toIso: string | null;
  /** persona scelta (null = squadra) */
  player: string | null;
  playerName: string;
  /** nomi delle persone della squadra */
  names: Record<string, string>;
  /** presenze per persona nelle stesse partite (se note) */
  presences: Record<string, number>;
  kindWord: string;
}) {
  const theme = useTheme();
  const t = useSportTerms();
  const { data, loading } = useData(async () => {
    let q = supabase
      .from('events')
      .select('id, title, starts_at, types, opponent, goals_for, goals_against')
      .eq('team_id', teamId)
      .overlaps('types', types)
      .lte('starts_at', new Date().toISOString())
      .order('starts_at', { ascending: false })
      .limit(500);
    if (fromIso) q = q.gte('starts_at', fromIso);
    if (toIso) q = q.lt('starts_at', toIso);
    const { data: ev } = await q;
    const games = (ev ?? []) as Game[];
    const ids = games.map((g) => g.id);
    let goals: GoalRow[] = [];
    if (ids.length) {
      const { data: gl, error } = await supabase.from('event_goals').select('user_id, goals, event_id').in('event_id', ids);
      if (!error) goals = (gl ?? []) as GoalRow[];
    }
    return { games, goals };
  }, [teamId, types.join(','), fromIso, toIso]);

  if (loading) return <Loading />;
  const games = (data?.games ?? []).filter((g) => gameOutcome(g));
  const goals = data?.goals ?? [];
  if (!games.length && !goals.length) {
    return (
      <>
        <SectionTitle>{t.resultsTitle}</SectionTitle>
        <Muted style={{ marginBottom: 8 }}>
          Nessun risultato inserito per {kindWord} in questo periodo. Admin e mister lo inseriscono dalla pagina della partita.
        </Muted>
      </>
    );
  }

  const count = { win: 0, draw: 0, loss: 0 };
  let gf = 0;
  let ga = 0;
  for (const g of games) {
    count[gameOutcome(g)!]++;
    gf += g.goals_for ?? 0;
    ga += g.goals_against ?? 0;
  }
  const byPerson = new Map<string, number>();
  for (const r of goals) byPerson.set(r.user_id, (byPerson.get(r.user_id) ?? 0) + r.goals);
  const ranking = [...byPerson.entries()]
    .map(([user_id, n]) => ({ user_id, goals: n, name: names[user_id] ?? 'Ex giocatore' }))
    .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
  const myGoals = player ? (byPerson.get(player) ?? 0) : 0;
  const myGames = player ? new Set(goals.filter((r) => r.user_id === player).map((r) => r.event_id)).size : 0;
  const myPres = player ? presences[player] : undefined;

  return (
    <>
      <SectionTitle>{t.resultsTitle}</SectionTitle>
      {player && (
        <Card style={{ backgroundColor: theme.primaryLight }}>
          <Text style={[styles.cardTitle, { marginBottom: 6 }]}>{t.ball} {playerName}</Text>
          <View style={[styles.row, { gap: 18, flexWrap: 'wrap' }]}>
            <Big value={String(myGoals)} label={t.unit(myGoals)} />
            {myPres !== undefined && <Big value={String(myPres)} label={myPres === 1 ? 'presenza' : 'presenze'} />}
            {myPres ? <Big value={avg(myGoals, myPres)} label={`${t.Unit.toLowerCase()} a presenza`} /> : null}
            <Big value={String(myGames)} label={myGames === 1 ? 'partita a segno' : 'partite a segno'} />
          </View>
        </Card>
      )}

      {games.length > 0 && (
        <Card>
          <Text style={[styles.cardTitle, { marginBottom: 10 }]}>
            {games.length} {games.length === 1 ? 'risultato' : 'risultati'}
          </Text>
          <View style={[styles.row, { gap: 18, flexWrap: 'wrap', marginBottom: 10 }]}>
            {(t.draws || count.draw ? (['win', 'draw', 'loss'] as const) : (['win', 'loss'] as const)).map((k) => (
              <Big key={k} value={String(count[k])} label={k === 'win' ? 'vinte' : k === 'draw' ? 'pareggi' : 'perse'} color={OUTCOME_COLORS[k]} />
            ))}
          </View>
          <StackedBar parts={(['win', 'draw', 'loss'] as const).map((k) => ({ value: count[k], color: OUTCOME_COLORS[k] }))} />
          <View style={[styles.row, { gap: 18, flexWrap: 'wrap', marginTop: 12 }]}>
            <Big value={String(gf)} label={t.scored} />
            <Big value={String(ga)} label={t.conceded} />
            <Big value={`${gf - ga > 0 ? '+' : ''}${gf - ga}`} label="differenza" />
            <Big value={avg(gf, games.length)} label="fatti a partita" />
            <Big value={avg(ga, games.length)} label="subiti a partita" />
          </View>
        </Card>
      )}

      {ranking.length > 0 && (
        <Card>
          <Text style={[styles.cardTitle, { marginBottom: 8 }]}>{t.ranking}</Text>
          {ranking.map((r, i) => {
            const pres = presences[r.user_id];
            return (
              <View
                key={r.user_id}
                style={[styles.between, { paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}
              >
                <Text style={{ width: 26, color: colors.muted, fontWeight: '700' }}>{i + 1}.</Text>
                <Text style={{ flex: 1, color: r.user_id === player ? theme.primary : colors.text, fontWeight: r.user_id === player ? '700' : '600' }}>
                  {r.name}
                </Text>
                {pres ? <Muted style={{ fontSize: 12, marginRight: 10 }}>{avg(r.goals, pres)} a presenza</Muted> : null}
                <Text style={{ fontWeight: '800', color: colors.text, minWidth: 28, textAlign: 'right' }}>{r.goals}</Text>
              </View>
            );
          })}
          {gf > ranking.reduce((s, r) => s + r.goals, 0) && (
            <Muted style={{ fontSize: 12, marginTop: 6 }}>
              Altri {gf - ranking.reduce((s, r) => s + r.goals, 0)}: {t.others}.
            </Muted>
          )}
        </Card>
      )}

      {games.length > 0 && !player && (
        <>
          <Text style={[styles.label, { marginTop: 4, marginBottom: 6 }]}>Partita per partita</Text>
          {games.map((g) => {
            const o = gameOutcome(g)!;
            const scorers = goals
              .filter((r) => r.event_id === g.id)
              .sort((a, b) => b.goals - a.goals)
              .map((r) => `${names[r.user_id] ?? 'Ex giocatore'}${t.family === 'basket' ? ` ${r.goals}` : r.goals > 1 ? ` ×${r.goals}` : ''}`);
            return (
              <Pressable key={g.id} onPress={() => router.push({ pathname: '/event/[id]', params: { id: g.id } })}>
                <View style={[styles.card, { paddingVertical: 10 }]}>
                  <View style={styles.between}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {g.opponent ? `vs ${g.opponent}` : g.title}
                      </Text>
                      <Muted style={{ fontSize: 12 }}>
                        {formatDate(g.starts_at)}
                        {g.opponent && g.title && !['Partita', 'Amichevole'].includes(g.title) ? ` · ${g.title}` : ''}
                        {g.types.includes('friendly') ? ' · Amichevole' : ''}
                      </Muted>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: OUTCOME_COLORS[o] }}>
                        {g.goals_for}–{g.goals_against}
                      </Text>
                      <Muted style={{ fontSize: 11 }}>{GAME_OUTCOME_LABELS[o]}</Muted>
                    </View>
                  </View>
                  {scorers.length > 0 && <Muted style={{ fontSize: 12, marginTop: 4 }}>{t.ball} {scorers.join(', ')}</Muted>}
                </View>
              </Pressable>
            );
          })}
        </>
      )}
    </>
  );
}

function Big({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ minWidth: 60 }}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: color ?? colors.text }}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </View>
  );
}

/** Gol della persona scelta, evento per evento */
export function useGoalsByEvent(player: string | null, teamId: string) {
  return useData(async () => {
    if (!player) return {} as GoalsByEvent;
    const { data, error } = await supabase.from('event_goals').select('event_id, goals').eq('team_id', teamId).eq('user_id', player);
    if (error) return {} as GoalsByEvent;
    return Object.fromEntries((data ?? []).map((r: { event_id: string; goals: number }) => [r.event_id, r.goals])) as GoalsByEvent;
  }, [player, teamId]);
}
