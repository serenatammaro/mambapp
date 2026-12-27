// Carte e biliardo: classifiche del gruppo (3 punti a vittoria, 1 a pareggio), per gioco e per serate o tornei
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Card, colors, Empty, Loading, Muted, Screen, SectionTitle, Segmented, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { CardGame, gameLabel, gamesOf, loadCardMatches, standings } from '@/lib/cards';
import { cardGameOf, sportFamily } from '@/lib/sport';

type GameFilter = 'all' | CardGame;
type KindFilter = 'all' | 'nights' | 'tournaments';

export default function CardsScreen() {
  const { team } = useCurrentTeam();
  // gruppo di un gioco solo: la classifica è di quel gioco
  const fixed = cardGameOf(team.sport);
  const games = gamesOf(sportFamily(team.sport) === 'biliardo' ? 'biliardo' : 'carte');
  const [game, setGame] = useState<GameFilter>(fixed ?? 'all');
  const [kind, setKind] = useState<KindFilter>('all');
  const { data, loading, refreshing, reload } = useData(() => loadCardMatches(team.id), [team.id]);

  if (loading) return <Loading />;
  const all = data ?? [];
  const filtered = all.filter(
    (m) =>
      (game === 'all' || m.game === game) &&
      (kind === 'all' || (kind === 'tournaments' ? !!m.event?.types?.includes('friendly') : !m.event?.types?.includes('friendly'))),
  );
  const rows = standings(filtered);
  // a pari punti, vittorie e partite si condivide la posizione
  const ranks = rows.map((r, i) => {
    let j = i;
    while (j > 0 && rows[j - 1].score === r.score && rows[j - 1].won === r.won && rows[j - 1].played === r.played) j--;
    return j;
  });
  // il filtro per gioco serve solo se ci sono partite di giochi diversi (o il gruppo è a più giochi)
  const showGames = !fixed || all.some((m) => m.game !== fixed);
  const medal = ['#F9A825', '#9E9E9E', '#A1662F'];

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {showGames && (
        <Segmented<GameFilter>
          options={[{ value: 'all', label: 'Tutti' }, ...games.map((g) => ({ value: g.value, label: g.label }))]}
          value={game}
          onChange={setGame}
        />
      )}
      <View style={{ marginTop: showGames ? 8 : 0 }}>
        <Segmented<KindFilter>
          options={[
            { value: 'all', label: 'Tutto' },
            { value: 'nights', label: 'Serate' },
            { value: 'tournaments', label: 'Tornei' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </View>

      <SectionTitle>Classifica{game !== 'all' ? ` · ${gameLabel(game)}` : ''}</SectionTitle>
      {rows.length === 0 ? (
        <Empty text="Nessuna partita segnata: aprite una serata di gioco e toccate “Segna una partita”." icon="podium-outline" />
      ) : (
        <Card>
          <View style={[styles.row, { paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <Text style={{ width: 28, color: colors.muted, fontSize: 12 }}>#</Text>
            <Text style={{ flex: 1, color: colors.muted, fontSize: 12 }}>Nome</Text>
            <Text style={{ width: 40, textAlign: 'right', color: colors.muted, fontSize: 12 }}>G</Text>
            <Text style={{ width: 40, textAlign: 'right', color: colors.muted, fontSize: 12 }}>V</Text>
            <Text style={{ width: 40, textAlign: 'right', color: colors.muted, fontSize: 12 }}>N</Text>
            <Text style={{ width: 48, textAlign: 'right', color: colors.muted, fontSize: 12 }}>Punti</Text>
          </View>
          {rows.map((r, i) => (
            <View key={r.key} style={[styles.row, { paddingVertical: 8, borderBottomWidth: i < rows.length - 1 ? 1 : 0, borderBottomColor: colors.border }]}>
              <View style={{ width: 28 }}>
                {ranks[i] < 3 ? <Ionicons name="trophy" size={16} color={medal[ranks[i]]} /> : <Text style={{ color: colors.muted }}>{ranks[i] + 1}</Text>}
              </View>
              <Text style={{ flex: 1, color: colors.text, fontWeight: ranks[i] === 0 ? '700' : '400' }} numberOfLines={1}>
                {r.name}
              </Text>
              <Text style={{ width: 40, textAlign: 'right', color: colors.text }}>{r.played}</Text>
              <Text style={{ width: 40, textAlign: 'right', color: colors.text }}>{r.won}</Text>
              <Text style={{ width: 40, textAlign: 'right', color: colors.text }}>{r.drawn}</Text>
              <Text style={{ width: 48, textAlign: 'right', color: colors.text, fontWeight: '700' }}>{r.score}</Text>
            </View>
          ))}
        </Card>
      )}
      <Muted style={{ fontSize: 12 }}>
        G giocate · V vinte · N pareggi (briscola e scopa a pari punti). 3 punti per ogni vittoria, 1 per il pareggio; in coppia la vittoria
        conta per tutte e due. Le partite si segnano nelle serate di gioco e nei tornei del calendario.
      </Muted>
    </Screen>
  );
}
