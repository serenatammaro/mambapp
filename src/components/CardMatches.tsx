// Carte e biliardo: partite di una serata o di un torneo (briscola, scopa, scala 40, burraco, pool...) e finestra per segnarle
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, colors, confirmAction, Muted, Segmented, showMessage, styles } from '@/components/ui';
import { useData } from '@/hooks/useData';
import { useTheme } from '@/hooks/useTheme';
import { CARD_GAMES, CardGame, CardMatch, gameLabel, gamesOf, GameFamily, loadCardMatches, sidesOf } from '@/lib/cards';
import { errorMessage, supabase } from '@/lib/supabase';

export interface CardPerson {
  user_id: string;
  username: string;
}

/** una persona al tavolo: dell'app (user_id) o scritta a mano (name) */
type Slot = { user_id: string; name: string } | { user_id: null; name: string } | null;

interface Draft {
  id: string | null;
  game: CardGame;
  pairs: boolean;
  /** per ogni squadra/persona: chi gioca e i punti (testo, per poterlo cancellare mentre si scrive) */
  sides: { slots: Slot[]; points: string }[];
}

const emptySides = (game: CardGame, pairs: boolean, n = 2) =>
  Array.from({ length: game === 'scala40' ? n : 2 }, () => ({ slots: Array<Slot>(game !== 'scala40' && pairs ? 2 : 1).fill(null), points: '' }));

export function CardMatchesCard({
  eventId,
  teamId,
  people,
  presentIds,
  myUserId,
  canManage,
  canWrite,
  fixedGame,
  family = 'carte',
}: {
  /** gruppo di un gioco solo: le partite nuove sono di quel gioco */
  fixedGame?: CardGame | null;
  /** carte o biliardo: quali giochi si possono scegliere */
  family?: GameFamily;
  eventId: string;
  teamId: string;
  people: CardPerson[];
  presentIds: string[];
  myUserId: string;
  canManage: boolean;
  /** dal giorno della serata in poi */
  canWrite: boolean;
}) {
  const theme = useTheme();
  const { data, reload } = useData(() => loadCardMatches(teamId, eventId), [teamId, eventId]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const matches = data ?? [];

  const canEdit = (m: CardMatch) => canWrite && (m.created_by === myUserId || canManage);

  function edit(m: CardMatch) {
    const sides = sidesOf({ ...m, game: m.game === 'scala40' ? 'briscola' : m.game }).map((s) => ({
      slots: m.players
        .filter((p) => p.side === s.side)
        .map((p) => (p.user_id ? { user_id: p.user_id, name: p.display_name } : { user_id: null, name: p.display_name })) as Slot[],
      points: String(s.points),
    }));
    setDraft({ id: m.id, game: m.game, pairs: m.game !== 'scala40' && (sides[0]?.slots.length ?? 1) === 2, sides });
  }

  return (
    <>
      <Card>
        <View style={[styles.row, { gap: 8, marginBottom: 6 }]}>
          <Text style={{ fontSize: 20 }}>🃏</Text>
          <Text style={[styles.cardTitle, { flex: 1 }]}>Partite giocate</Text>
          <Pressable onPress={() => router.push('/cards')} hitSlop={8}>
            <Text style={{ color: theme.primary, fontWeight: '600' }}>Classifiche</Text>
          </Pressable>
        </View>
        {matches.length === 0 ? (
          <Muted>{canWrite ? 'Nessuna partita segnata: tocca “Segna una partita”.' : 'Le partite si segnano dal giorno della serata.'}</Muted>
        ) : (
          matches.map((m, i) => (
            <Pressable
              key={m.id}
              onPress={canEdit(m) ? () => edit(m) : undefined}
              style={({ pressed }) => ({ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 })}
            >
              <View style={styles.between}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{gameLabel(m.game)}</Text>
                {canEdit(m) && <Ionicons name="create-outline" size={16} color={colors.muted} />}
              </View>
              {sidesOf(m).map((s) => (
                <View key={s.side} style={[styles.row, { gap: 6, marginTop: 3 }]}>
                  <Ionicons name={s.winner ? 'trophy' : 'ellipse-outline'} size={s.winner ? 15 : 8} color={s.winner ? '#F9A825' : colors.muted} style={{ width: 16, textAlign: 'center' }} />
                  <Text style={{ flex: 1, color: colors.text, fontWeight: s.winner ? '700' : '400' }} numberOfLines={1}>
                    {s.names.join(' e ')}
                  </Text>
                  <Text style={{ color: colors.text, fontWeight: s.winner ? '700' : '400' }}>{s.points}</Text>
                </View>
              ))}
              {!m.players.some((p) => p.winner) && <Muted style={{ fontSize: 12, marginTop: 2 }}>Pareggio</Muted>}
            </Pressable>
          ))
        )}
        {canWrite && (
          <Button
            title="Segna una partita"
            icon="add"
            variant="secondary"
            onPress={() => {
              const g = fixedGame ?? gamesOf(family)[0].value;
              setDraft({ id: null, game: g, pairs: false, sides: emptySides(g, false) });
            }}
          />
        )}
      </Card>
      {draft && (
        <MatchEditor
          draft={draft}
          setDraft={setDraft}
          people={people}
          presentIds={presentIds}
          eventId={eventId}
          fixedGame={fixedGame ?? null}
          family={family}
          onSaved={() => {
            setDraft(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function MatchEditor({
  draft,
  setDraft,
  people,
  presentIds,
  eventId,
  fixedGame,
  family,
  onSaved,
}: {
  fixedGame: CardGame | null;
  family: GameFamily;
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  people: CardPerson[];
  presentIds: string[];
  eventId: string;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  // persona da scegliere: [squadra, posto]
  const [choosing, setChoosing] = useState<[number, number] | null>(null);
  const [guest, setGuest] = useState('');
  const game = CARD_GAMES.find((g) => g.value === draft.game)!;
  const used = new Set(draft.sides.flatMap((s) => s.slots.map((x) => x?.user_id).filter(Boolean) as string[]));

  const setGame = (g: CardGame) => setDraft({ ...draft, game: g, pairs: g === 'scala40' ? false : draft.pairs, sides: emptySides(g, g === 'scala40' ? false : draft.pairs, 3) });
  const setPairs = (pairs: boolean) => setDraft({ ...draft, pairs, sides: emptySides(draft.game, pairs) });
  const setSlot = (si: number, pi: number, slot: Slot) =>
    setDraft({ ...draft, sides: draft.sides.map((s, i) => (i === si ? { ...s, slots: s.slots.map((x, j) => (j === pi ? slot : x)) } : s)) });
  const setPoints = (si: number, points: string) =>
    setDraft({ ...draft, sides: draft.sides.map((s, i) => (i === si ? { ...s, points: points.replace(/[^0-9]/g, '').slice(0, 4) } : s)) });

  // presenti alla serata per primi, poi gli altri
  const sorted = [...people].sort((a, b) => Number(presentIds.includes(b.user_id)) - Number(presentIds.includes(a.user_id)) || a.username.localeCompare(b.username));

  async function save() {
    if (draft.sides.some((s) => s.slots.some((x) => !x))) return showMessage('Manca qualcuno', 'Scegli chi gioca in ogni posto.');
    if (draft.sides.some((s) => s.points === '')) return showMessage('Mancano i punti', 'Scrivi i punti di ognuno.');
    setBusy(true);
    const sides = draft.sides.map((s) => ({
      points: parseInt(s.points, 10),
      players: s.slots.map((x) => (x!.user_id ? { user_id: x!.user_id } : { name: x!.name })),
    }));
    const { error } = await supabase.rpc('card_match_save', { p_match: draft.id, p_event: eventId, p_game: draft.game, p_sides: sides });
    setBusy(false);
    if (error) return showMessage('Errore', errorMessage(error));
    onSaved();
  }

  async function remove() {
    if (!draft.id || !(await confirmAction('Eliminare la partita?', 'Non conterà più nelle classifiche.', 'Elimina'))) return;
    const { error } = await supabase.rpc('card_match_delete', { p_match: draft.id });
    if (error) return showMessage('Errore', errorMessage(error));
    onSaved();
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => (choosing ? setChoosing(null) : setDraft(null))}>
      <View style={{ flex: 1, backgroundColor: 'rgba(16,24,40,0.55)', justifyContent: 'center', padding: 16 }}>
        <View style={[styles.card, { maxWidth: 520, width: '100%', alignSelf: 'center', maxHeight: '92%', padding: 16 }]}>
          {choosing ? (
            <>
              <Text style={[styles.cardTitle, { marginBottom: 8 }]}>Chi gioca?</Text>
              <ScrollView style={{ maxHeight: 380 }}>
                {sorted.map((p) => {
                  const taken = used.has(p.user_id);
                  return (
                    <Pressable
                      key={p.user_id}
                      disabled={taken}
                      onPress={() => {
                        setSlot(choosing[0], choosing[1], { user_id: p.user_id, name: p.username });
                        setChoosing(null);
                      }}
                      style={({ pressed }) => [styles.between, { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, opacity: taken ? 0.35 : pressed ? 0.6 : 1 }]}
                    >
                      <Text style={{ color: colors.text, fontSize: 16 }}>{p.username}</Text>
                      {presentIds.includes(p.user_id) && <Muted>presente</Muted>}
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Text style={[styles.label, { marginTop: 12 }]}>Non ha l’app? Scrivi il nome</Text>
              <View style={[styles.row, { gap: 8 }]}>
                <TextInput value={guest} onChangeText={setGuest} placeholder="es. Nonno Bepi" maxLength={60} style={[styles.input, { flex: 1 }]} placeholderTextColor={colors.muted} />
                <Button
                  small
                  title="Aggiungi"
                  disabled={!guest.trim()}
                  onPress={() => {
                    setSlot(choosing[0], choosing[1], { user_id: null, name: guest.trim() });
                    setGuest('');
                    setChoosing(null);
                  }}
                />
              </View>
              <Button title="Indietro" variant="ghost" onPress={() => setChoosing(null)} />
            </>
          ) : (
            <ScrollView>
              <Text style={[styles.cardTitle, { fontSize: 18, marginBottom: 10 }]}>{draft.id ? 'Modifica la partita' : 'Segna una partita'}</Text>
              {fixedGame && draft.game === fixedGame ? (
                <Text style={[styles.label, { marginBottom: 0 }]}>{game.label}</Text>
              ) : (
                <GameChoice games={gamesOf(family)} value={draft.game} onChange={setGame} />
              )}
              {draft.game !== 'scala40' && (
                <View style={{ marginTop: 8 }}>
                  <Segmented
                    options={[
                      { value: 'single', label: 'Uno contro uno' },
                      { value: 'pairs', label: 'In coppia' },
                    ]}
                    value={draft.pairs ? 'pairs' : 'single'}
                    onChange={(v) => setPairs(v === 'pairs')}
                  />
                </View>
              )}
              <Muted style={{ marginTop: 8, marginBottom: 4 }}>{game.hint}</Muted>

              {draft.sides.map((s, si) => (
                <View key={si} style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: colors.background }}>
                  <View style={styles.between}>
                    <Text style={styles.label}>{draft.game === 'scala40' ? `Persona ${si + 1}` : draft.pairs ? `Coppia ${si + 1}` : `Giocatore ${si + 1}`}</Text>
                    {draft.game === 'scala40' && draft.sides.length > 2 && (
                      <Pressable onPress={() => setDraft({ ...draft, sides: draft.sides.filter((_, i) => i !== si) })} hitSlop={8}>
                        <Ionicons name="close" size={18} color={colors.muted} />
                      </Pressable>
                    )}
                  </View>
                  <View style={[styles.row, { gap: 8, alignItems: 'center' }]}>
                    <View style={{ flex: 1, gap: 6 }}>
                      {s.slots.map((slot, pi) => (
                        <Pressable
                          key={pi}
                          onPress={() => setChoosing([si, pi])}
                          style={[styles.input, { paddingVertical: 9, borderColor: slot ? colors.border : theme.primary }]}
                        >
                          <Text style={{ color: slot ? colors.text : theme.primary }} numberOfLines={1}>
                            {slot ? slot.name : 'Scegli chi gioca'}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      value={s.points}
                      onChangeText={(t) => setPoints(si, t)}
                      keyboardType="number-pad"
                      placeholder="Punti"
                      placeholderTextColor={colors.muted}
                      style={[styles.input, { width: 76, textAlign: 'center', fontSize: 18, fontWeight: '700' }]}
                    />
                  </View>
                </View>
              ))}
              {draft.game === 'scala40' && draft.sides.length < 6 && (
                <Button small title="Aggiungi una persona" icon="person-add-outline" variant="ghost" onPress={() => setDraft({ ...draft, sides: [...draft.sides, { slots: [null], points: '' }] })} />
              )}

              <View style={{ marginTop: 10 }}>
                <Button title="Salva la partita" icon="checkmark" onPress={save} loading={busy} />
                {draft.id && <Button title="Elimina la partita" icon="trash-outline" variant="danger" onPress={remove} />}
                <Button title="Annulla" variant="ghost" onPress={() => setDraft(null)} />
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

/** Scelta del gioco: a segmenti se sono pochi (carte), a bottoni che vanno a capo se sono tanti (biliardo) */
function GameChoice({ games, value, onChange }: { games: { value: CardGame; label: string }[]; value: CardGame; onChange: (g: CardGame) => void }) {
  const theme = useTheme();
  if (games.length <= 3) return <Segmented options={games.map((g) => ({ value: g.value, label: g.label }))} value={value} onChange={onChange} />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {games.map((g) => {
        const on = g.value === value;
        return (
          <Pressable
            key={g.value}
            onPress={() => onChange(g.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.primary, backgroundColor: on ? theme.primary : 'transparent' }}
          >
            <Text style={{ color: on ? theme.onPrimary : theme.primary, fontWeight: '600' }}>{g.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
