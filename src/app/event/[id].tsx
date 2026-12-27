import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { AttendanceOutcomeModal } from '@/components/AttendanceOutcomeModal';
import { eventTone, RESPONSE_LABELS } from '@/components/EventCard';
import { MatchResultCard } from '@/components/MatchResult';
import {
  Badge,
  Button,
  Card,
  colors,
  confirmAction,
  Empty,
  Field,
  Loading,
  Muted,
  Screen,
  SectionTitle,
  showMessage,
  styles,
} from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatEventWhen } from '@/lib/format';
import { canSetOutcome, OUTCOME_LABELS } from '@/lib/attendance';
import { useFeature } from '@/lib/plans';
import { errorMessage, supabase } from '@/lib/supabase';
import { Attendance, AttendanceOutcome, AttendanceResponse, EventGoal, isGame, TeamEvent, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';
import { CardMatchesCard } from '@/components/CardMatches';
import { cardGameOf, eventTypesText, isGameFamily, useSportTerms } from '@/lib/sport';

export default function EventDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { team, membership, perms } = useCurrentTeam();
  const { family } = useSportTerms();
  const userId = membership.user_id;
  const [note, setNote] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  // risposta in corso di salvataggio (per la rotellina sul tasto giusto)
  const [saving, setSaving] = useState<AttendanceResponse | null>(null);
  // convocazione di cui mister/admin stanno correggendo la presenza
  const [editing, setEditing] = useState<Attendance | null>(null);
  const [savingOutcome, setSavingOutcome] = useState(false);
  // la correzione delle presenze fa parte delle statistiche (a pagamento)
  const hasStats = useFeature('stats');

  const { data, loading, refreshing, reload } = useData(async () => {
    const [event, attendance, members, goals] = await Promise.all([
      supabase.from('events').select('*').eq('id', id).maybeSingle(),
      supabase.from('event_attendance').select('*, profile:profiles(username)').eq('event_id', id),
      supabase.from('team_members').select('user_id, profile:profiles(username)').eq('team_id', team.id).eq('status', 'active'),
      supabase.from('event_goals').select('event_id, user_id, goals').eq('event_id', id),
    ]);
    return {
      // senza la migrazione 038 la tabella dei gol non c'e': nessun marcatore
      goals: (goals.error ? [] : goals.data ?? []) as EventGoal[],
      event: unwrap(event) as TeamEvent | null,
      attendance: (unwrap(attendance) as Attendance[]).sort((a, b) =>
        (a.profile?.username ?? '').localeCompare(b.profile?.username ?? ''),
      ),
      members: unwrap(members) as unknown as Pick<TeamMember, 'user_id' | 'profile'>[],
    };
  }, [id, team.id]);

  if (loading) return <Loading />;
  if (!data?.event) return <Empty text="Evento non trovato" />;

  const { event, attendance, members, goals } = data;
  // risultato: per partite e amichevoli, dal giorno della partita in poi
  const resultTime = canSetOutcome(event.starts_at);
  const showResult = isGame(event.types) && (resultTime || event.goals_for != null);
  const scorers = goals
    .map((g) => ({ user_id: g.user_id, goals: g.goals, username: members.find((m) => m.user_id === g.user_id)?.profile?.username ?? attendance.find((a) => a.user_id === g.user_id)?.profile?.username ?? 'Ex giocatore' }))
    .sort((a, b) => b.goals - a.goals || a.username.localeCompare(b.username));
  const resultPeople = members
    .map((m) => {
      const a = attendance.find((x) => x.user_id === m.user_id);
      return { user_id: m.user_id, username: m.profile?.username ?? '—', played: !!a && finalResponseOf(a) === 'yes' };
    })
    .sort((a, b) => a.username.localeCompare(b.username, 'it', { sensitivity: 'base' }));
  const mine = attendance.find((a) => a.user_id === userId);
  const isPast = new Date(event.starts_at) < new Date();
  const notConvoked = members.filter((m) => !attendance.some((a) => a.user_id === m.user_id));
  // conta la presenza effettiva se mister/admin l'hanno corretta, altrimenti la risposta
  const finalResponse = (a: Attendance): AttendanceResponse =>
    a.outcome ? (a.outcome === 'present' ? 'yes' : 'no') : a.response;
  const count = (r: AttendanceResponse) => attendance.filter((a) => finalResponse(a) === r).length;
  const corrected = attendance.filter((a) => a.outcome).length;
  const canCorrect = hasStats && perms.canManageTeam && canSetOutcome(event.starts_at);
  const nameOf = (uid: string | null | undefined) => members.find((m) => m.user_id === uid)?.profile?.username ?? 'mister/admin';

  async function saveOutcome(outcome: AttendanceOutcome | null, outcomeNote: string) {
    if (!editing) return;
    setSavingOutcome(true);
    const { error } = await supabase.rpc('set_attendance_outcome', {
      p_event: id,
      p_user: editing.user_id,
      p_outcome: outcome,
      p_note: outcomeNote.trim() || null,
    });
    setSavingOutcome(false);
    if (error) return showMessage('Errore', errorMessage(error));
    setEditing(null);
    reload();
  }

  async function respond(response: AttendanceResponse) {
    setSaving(response);
    const { error } = await supabase
      .from('event_attendance')
      .update({ response, note: (note ?? mine?.note ?? '').trim() || null, responded_at: new Date().toISOString() })
      .eq('event_id', id)
      .eq('user_id', userId);
    if (error) {
      setSaving(null);
      return showMessage('Errore', errorMessage(error));
    }
    await reload();
    setSaving(null);
    setNote(null);
  }

  // salva solo la nota, lasciando com'e' la risposta
  async function saveNote() {
    setSavingNote(true);
    const { error } = await supabase
      .from('event_attendance')
      .update({ note: (note ?? '').trim() || null })
      .eq('event_id', id)
      .eq('user_id', userId);
    if (error) {
      setSavingNote(false);
      return showMessage('Errore', errorMessage(error));
    }
    await reload();
    setSavingNote(false);
    setNote(null);
  }

  async function convoke(userIds: string[]) {
    const { error } = await supabase
      .from('event_attendance')
      .insert(userIds.map((user_id) => ({ event_id: id, user_id })));
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  async function removeConvocation(a: Attendance) {
    if (!(await confirmAction('Rimuovere la convocazione?', a.profile?.username ?? '', 'Rimuovi'))) return;
    const { error } = await supabase.from('event_attendance').delete().eq('event_id', id).eq('user_id', a.user_id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  async function deleteEvent() {
    if (!(await confirmAction('Eliminare l’evento?', event.title, 'Elimina'))) return;
    const { error } = await supabase.from('events').delete().eq('id', id);
    if (error) return showMessage('Errore', errorMessage(error));
    router.back();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Stack.Screen options={{ title: eventTypesText(event.types, family) }} />
      <Card>
        <View style={[styles.row, { gap: 6 }]}>
          <Badge text={eventTypesText(event.types, family)} tone={eventTone(event.types)} />
          <Badge text={event.is_public ? 'Pubblico' : 'Solo squadra'} />
        </View>
        <Text style={[styles.title, { marginTop: 8, marginBottom: 4 }]}>{event.title}</Text>
        {event.opponent ? <Text style={styles.cardTitle}>vs {event.opponent}</Text> : null}
        <View style={[styles.row, { gap: 6, marginTop: 6 }]}>
          <Ionicons name="calendar-outline" size={16} color={colors.muted} />
          <Muted>{formatEventWhen(event.starts_at, event.ends_at)}</Muted>
        </View>
        {event.location ? (
          <View style={[styles.row, { gap: 6, marginTop: 2 }]}>
            <Ionicons name="location-outline" size={16} color={colors.muted} />
            <Muted>{event.location}</Muted>
          </View>
        ) : null}
        {event.notes ? <Text style={{ marginTop: 8, color: colors.text }}>{event.notes}</Text> : null}
      </Card>

      {/* carte e biliardo: al posto del risultato, le partite giocate nella serata o nel torneo */}
      {isGameFamily(family) && isGame(event.types) && (
        <CardMatchesCard
          eventId={event.id}
          teamId={team.id}
          people={resultPeople}
          presentIds={resultPeople.filter((p) => p.played).map((p) => p.user_id)}
          myUserId={userId}
          canManage={perms.canManageTeam}
          canWrite={resultTime}
          fixedGame={cardGameOf(team.sport)}
          family={family}
        />
      )}

      {showResult && !isGameFamily(family) && (
        <MatchResultCard
          event={event}
          teamName={team.name}
          scorers={scorers}
          people={resultPeople}
          canEdit={perms.canManageTeam && resultTime}
          onSaved={reload}
        />
      )}

      {mine ? (
        <Card style={{ backgroundColor: theme.primaryLight }}>
          <View style={styles.between}>
            <Text style={styles.cardTitle}>Sei tra i convocati</Text>
            {mine.outcome ? (
              <Badge text={OUTCOME_LABELS[mine.outcome].text} tone={OUTCOME_LABELS[mine.outcome].tone} />
            ) : (
              <Badge text={RESPONSE_LABELS[mine.response].text} tone={RESPONSE_LABELS[mine.response].tone} />
            )}
          </View>
          {mine.outcome ? <OutcomeLine a={mine} by={nameOf(mine.outcome_by)} /> : null}
          {!isPast && (
            <>
              <View style={{ height: 10 }} />
              <Field
                label="Nota (facoltativa)"
                value={note ?? mine.note ?? ''}
                onChangeText={setNote}
                placeholder="es. arrivo 10 minuti in ritardo"
              />
              {note !== null && (note.trim() || null) !== (mine.note ?? null) && (
                <View style={{ marginTop: -4, marginBottom: 10 }}>
                  <Button small title="Salva nota" icon="checkmark" variant="secondary" onPress={saveNote} loading={savingNote} />
                </View>
              )}
              <View style={[styles.row, { gap: 10 }]}>
                <ChoiceButton
                  title="Ci sono"
                  icon="checkmark-circle"
                  color={YES_COLOR}
                  selected={mine.response === 'yes'}
                  loading={saving === 'yes'}
                  disabled={!!saving}
                  onPress={() => respond('yes')}
                />
                <ChoiceButton
                  title="Non ci sono"
                  icon="close-circle"
                  color={colors.danger}
                  selected={mine.response === 'no'}
                  loading={saving === 'no'}
                  disabled={!!saving}
                  onPress={() => respond('no')}
                />
              </View>
              <Muted style={{ marginTop: 8, textAlign: 'center' }}>
                {mine.response === 'pending'
                  ? 'Non hai ancora risposto: ci sei?'
                  : `Hai risposto: ${mine.response === 'yes' ? 'ci sono' : 'non ci sono'}. Puoi cambiare idea quando vuoi.`}
              </Muted>
            </>
          )}
        </Card>
      ) : (
        <Muted style={{ marginVertical: 8 }}>Non sei tra i convocati per questo evento.</Muted>
      )}

      <SectionTitle>
        Convocati: {count('yes')} presenti · {count('no')} assenti · {count('pending')} da confermare
      </SectionTitle>
      {canCorrect && attendance.length > 0 && (
        <Muted style={{ marginTop: -4, marginBottom: 8 }}>
          {corrected ? `Presenze corrette: ${corrected}. ` : ''}Tocca «Presenza» per segnare chi non si è presentato o si è ritirato all’ultimo.
        </Muted>
      )}
      {attendance.length === 0 && <Empty text="Nessun convocato" />}
      {attendance.map((a) => (
        <Card key={a.user_id} style={{ paddingVertical: 10 }}>
          <View style={styles.between}>
            <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{a.profile?.username}</Text>
            {a.outcome ? (
              <Badge text={OUTCOME_LABELS[a.outcome].text} tone={OUTCOME_LABELS[a.outcome].tone} />
            ) : (
              <Badge text={RESPONSE_LABELS[a.response].text} tone={RESPONSE_LABELS[a.response].tone} />
            )}
          </View>
          {a.note ? <Muted style={{ marginTop: 4 }}>“{a.note}”</Muted> : null}
          {a.outcome ? <OutcomeLine a={a} by={nameOf(a.outcome_by)} /> : null}
          {(perms.canConvoke || canCorrect) && (
            <View style={[styles.row, { justifyContent: 'flex-end', gap: 6, marginTop: 6 }]}>
              {canCorrect && <Button small title="Presenza" icon="clipboard-outline" variant="secondary" onPress={() => setEditing(a)} />}
              {perms.canConvoke && <Button small title="Rimuovi" variant="ghost" onPress={() => removeConvocation(a)} />}
            </View>
          )}
        </Card>
      ))}

      {perms.canConvoke && notConvoked.length > 0 && (
        <>
          <SectionTitle>Non convocati ({notConvoked.length})</SectionTitle>
          {notConvoked.map((m) => (
            <Card key={m.user_id} style={{ paddingVertical: 10 }}>
              <View style={styles.between}>
                <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{m.profile?.username}</Text>
                <Button small title="Convoca" icon="person-add-outline" variant="secondary" onPress={() => convoke([m.user_id])} />
              </View>
            </Card>
          ))}
          {notConvoked.length > 1 && (
            <Button
              title={`Convoca tutti (${notConvoked.length})`}
              icon="people-outline"
              variant="secondary"
              onPress={() => convoke(notConvoked.map((m) => m.user_id))}
            />
          )}
        </>
      )}

      {perms.canManageTeam && <Button title="Elimina evento" icon="trash-outline" variant="danger" onPress={deleteEvent} />}
      <AttendanceOutcomeModal attendance={editing} saving={savingOutcome} onClose={() => setEditing(null)} onSave={saveOutcome} />
    </Screen>
  );
}

const YES_COLOR = '#2E7D32';

/** presenza effettiva: la correzione di mister/admin se c'e', altrimenti la risposta */
const finalResponseOf = (a: Attendance): AttendanceResponse => (a.outcome ? (a.outcome === 'present' ? 'yes' : 'no') : a.response);

const RESPONSE_TEXT = { yes: 'ci sono', no: 'non ci sono', pending: 'nessuna risposta' } as const;

/** "Segnato da Marco · aveva risposto: ci sono" + nota della correzione */
function OutcomeLine({ a, by }: { a: Attendance; by: string }) {
  return (
    <View style={[styles.row, { gap: 6, marginTop: 6, alignItems: 'flex-start' }]}>
      <Ionicons name="create-outline" size={14} color={colors.muted} style={{ marginTop: 2 }} />
      <Muted style={{ flex: 1, fontSize: 13 }}>
        Segnato da {by} · aveva risposto: {RESPONSE_TEXT[a.response]}
        {a.outcome_note ? `\n“${a.outcome_note}”` : ''}
      </Muted>
    </View>
  );
}

/** Tasto di risposta alla convocazione: pieno e con la spunta quando e' la risposta data */
function ChoiceButton({
  title,
  icon,
  color,
  selected,
  loading,
  disabled,
  onPress,
}: {
  title: string;
  icon: 'checkmark-circle' | 'close-circle';
  color: string;
  selected: boolean;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  // quello non scelto resta colorato (bordo e testo) per far capire che si puo' sempre cambiare
  const fg = selected ? '#FFFFFF' : color;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        styles.button,
        { flex: 1, backgroundColor: selected ? color : colors.card, borderColor: color },
        pressed && { opacity: 0.7 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={selected ? '#FFFFFF' : color} />
      ) : (
        <View style={styles.row}>
          <Ionicons name={selected ? icon : (`${icon}-outline` as const)} size={20} color={selected ? '#FFFFFF' : color} style={{ marginRight: 6 }} />
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}
