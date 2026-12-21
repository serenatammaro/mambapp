import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, colors, Muted, showMessage, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { useSportTerms } from '@/lib/sport';
import { errorMessage, supabase } from '@/lib/supabase';
import { GAME_OUTCOME_LABELS, gameOutcome, OUTCOME_COLORS, TeamEvent } from '@/lib/types';

export interface Scorer {
  user_id: string;
  username: string;
  goals: number;
}

interface Person {
  user_id: string;
  username: string;
  /** presente alla partita (in alto nella lista dei marcatori) */
  played: boolean;
}

/** Riquadro "Risultato" nella pagina di partite e amichevoli */
export function MatchResultCard({
  event,
  teamName,
  scorers,
  people,
  canEdit,
  onSaved,
}: {
  event: TeamEvent;
  teamName: string;
  scorers: Scorer[];
  people: Person[];
  canEdit: boolean;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const t = useSportTerms();
  const [open, setOpen] = useState(false);
  const outcome = gameOutcome(event);
  const known = scorers.reduce((s, x) => s + x.goals, 0);
  const others = event.goals_for != null ? event.goals_for - known : 0;

  return (
    <Card>
      <View style={[styles.between, { marginBottom: 8 }]}>
        <View style={[styles.row, { gap: 6 }]}>
          <Ionicons name={t.family === 'basket' ? 'basketball-outline' : 'football-outline'} size={20} color={theme.primary} />
          <Text style={styles.cardTitle}>Risultato</Text>
        </View>
        {outcome && (
          <View style={{ backgroundColor: OUTCOME_COLORS[outcome], borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>{GAME_OUTCOME_LABELS[outcome]}</Text>
          </View>
        )}
      </View>
      {outcome ? (
        <>
          <View style={[styles.row, { justifyContent: 'center', gap: 12, marginVertical: 4 }]}>
            <Text style={{ flex: 1, textAlign: 'right', fontWeight: '700', color: colors.text }} numberOfLines={2}>
              {teamName}
            </Text>
            <Text style={{ fontSize: 28, fontWeight: '800', color: colors.text }}>
              {event.goals_for} – {event.goals_against}
            </Text>
            <Text style={{ flex: 1, fontWeight: '700', color: colors.text }} numberOfLines={2}>
              {event.opponent || 'Avversari'}
            </Text>
          </View>
          {scorers.length > 0 && (
            <View style={{ marginTop: 8, gap: 2 }}>
              {scorers.map((s) => (
                <Text key={s.user_id} style={{ color: colors.text }}>
                  {t.ball} {s.username}
                  {t.family === 'basket' ? ` · ${s.goals} ${t.unit(s.goals)}` : s.goals > 1 ? ` ×${s.goals}` : ''}
                </Text>
              ))}
              {others > 0 && <Muted style={{ fontSize: 13 }}>+ {others} {t.others}</Muted>}
            </View>
          )}
        </>
      ) : (
        <Muted>{canEdit ? 'Risultato non ancora inserito.' : 'Il risultato non è ancora stato inserito.'}</Muted>
      )}
      {canEdit && (
        <View style={{ marginTop: 10 }}>
          <Button
            small
            title={outcome ? t.editResult : t.enterResult}
            icon="create-outline"
            variant="secondary"
            onPress={() => setOpen(true)}
          />
        </View>
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        {open && (
          <ResultForm
            event={event}
            teamName={teamName}
            scorers={scorers}
            people={people}
            onClose={() => setOpen(false)}
            onSaved={() => {
              setOpen(false);
              onSaved();
            }}
          />
        )}
      </Modal>
    </Card>
  );
}

function ResultForm({
  event,
  teamName,
  scorers,
  people,
  onClose,
  onSaved,
}: {
  event: TeamEvent;
  teamName: string;
  scorers: Scorer[];
  people: Person[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const t = useSportTerms();
  const [gf, setGf] = useState(event.goals_for ?? 0);
  const [ga, setGa] = useState(event.goals_against ?? 0);
  const [goals, setGoals] = useState<Record<string, number>>(() => Object.fromEntries(scorers.map((s) => [s.user_id, s.goals])));
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const total = Object.values(goals).reduce((s, n) => s + n, 0);
  const played = people.filter((p) => p.played || goals[p.user_id]);
  const list = showAll || played.length === 0 ? people : played;
  const hidden = people.length - list.length;

  const setFor = (uid: string, n: number) => setGoals((g) => ({ ...g, [uid]: Math.max(0, Math.min(t.maxPerPerson, n)) }));

  async function save(clear = false) {
    if (!clear && total > gf)
      return showMessage(`Controlla i ${t.Unit.toLowerCase()}`, `Alle persone hai assegnato ${total} ${t.unit(total)}, ma la squadra ne ha fatti ${gf}.`);
    if (!clear && !t.draws && gf === ga) return showMessage('Controlla il risultato', 'Nel basket non c’è il pareggio: controlla il punteggio.');
    setSaving(true);
    const { error } = await supabase.rpc('set_event_result', {
      p_event: event.id,
      p_for: clear ? null : gf,
      p_against: clear ? null : ga,
      p_scorers: clear ? [] : Object.entries(goals).filter(([, n]) => n > 0).map(([user_id, n]) => ({ user_id, goals: n })),
    });
    setSaving(false);
    if (error) return showMessage('Errore', errorMessage(error));
    onSaved();
  }

  return (
    <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
      <Pressable onPress={() => {}} style={[styles.card, { padding: 0, maxWidth: 520, width: '100%', maxHeight: '92%', alignSelf: 'center' }]}>
        <View style={[styles.row, { gap: 8, padding: 16, paddingBottom: 8 }]}>
          <Ionicons name={t.family === 'basket' ? 'basketball-outline' : 'football-outline'} size={22} color={theme.primary} />
          <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Risultato</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }}>
          <View style={[styles.row, { gap: 12, justifyContent: 'center', marginBottom: 14 }]}>
            <ScoreStepper label={teamName} value={gf} onChange={setGf} max={t.maxScore} />
            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.muted, marginTop: 18 }}>–</Text>
            <ScoreStepper label={event.opponent || 'Avversari'} value={ga} onChange={setGa} max={t.maxScore} />
          </View>

          <Text style={[styles.label, { marginBottom: 4 }]}>{t.scorersTitle}</Text>
          <Muted style={{ fontSize: 13, marginBottom: 8 }}>
            {total} di {gf} {t.unit(gf)} assegnati{gf > total ? ` (quelli non assegnati contano come ${t.others})` : ''}.
            {t.family === 'basket' ? ' Tocca il numero per scriverlo.' : ''}
          </Muted>
          {list.map((p) => (
            <View key={p.user_id} style={[styles.between, { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
              <Text style={{ flex: 1, color: colors.text, fontWeight: goals[p.user_id] ? '700' : '400' }}>{p.username}</Text>
              <Counter value={goals[p.user_id] ?? 0} onChange={(n) => setFor(p.user_id, n)} />
            </View>
          ))}
          {hidden > 0 && (
            <Pressable onPress={() => setShowAll(true)} style={{ paddingVertical: 10 }}>
              <Text style={{ color: theme.primary, fontWeight: '600' }}>Mostra tutta la squadra (+{hidden})</Text>
            </Pressable>
          )}
        </ScrollView>
        <View style={{ padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 6 }}>
          <Button title="Salva risultato" icon="checkmark" onPress={() => save()} loading={saving} />
          {event.goals_for != null && <Button title="Togli il risultato" variant="ghost" onPress={() => save(true)} disabled={saving} />}
        </View>
      </Pressable>
    </Pressable>
  );
}

function ScoreStepper({ label, value, onChange, max }: { label: string; value: number; onChange: (n: number) => void; max: number }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Muted style={{ fontSize: 12, textAlign: 'center' }}>{label}</Muted>
      <View style={[styles.row, { gap: 8, marginTop: 4 }]}>
        <RoundButton icon="remove" onPress={() => onChange(Math.max(0, value - 1))} />
        <NumberInput value={value} max={max} onChange={onChange} style={{ fontSize: 30, fontWeight: '800', minWidth: 48 }} />
        <RoundButton icon="add" onPress={() => onChange(Math.min(max, value + 1))} />
      </View>
    </View>
  );
}

function Counter({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={[styles.row, { gap: 6 }]}>
      <RoundButton icon="remove" small onPress={() => onChange(value - 1)} disabled={value === 0} />
      <NumberInput value={value} max={999} onChange={onChange} style={{ minWidth: 30, fontWeight: '700', color: value ? colors.text : colors.muted }} />
      <RoundButton icon="add" small onPress={() => onChange(value + 1)} />
    </View>
  );
}

/** Numero che si cambia con + e − oppure scrivendolo (comodo per i punti del basket) */
function NumberInput({
  value,
  max,
  onChange,
  style,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  style?: object;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <TextInput
      value={text ?? String(value)}
      onFocus={() => setText(value ? String(value) : '')}
      onChangeText={(v) => {
        const digits = v.replace(/[^0-9]/g, '').slice(0, 3);
        setText(digits);
        onChange(Math.min(max, Number(digits) || 0));
      }}
      onBlur={() => setText(null)}
      keyboardType="number-pad"
      selectTextOnFocus
      accessibilityLabel="Numero"
      style={[{ textAlign: 'center', color: colors.text, paddingVertical: 0 }, style]}
    />
  );
}

function RoundButton({ icon, onPress, small, disabled }: { icon: 'add' | 'remove'; onPress: () => void; small?: boolean; disabled?: boolean }) {
  const theme = useTheme();
  const size = small ? 28 : 36;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={icon === 'add' ? 'Aggiungi' : 'Togli'}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.primaryLight,
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={small ? 16 : 20} color={theme.primary} />
    </Pressable>
  );
}
