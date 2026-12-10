import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { addDays, startOfDay } from '@/components/Filters';
import { Button, colors, Muted, Segmented, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { statusOf } from '@/lib/attendance';
import { errorMessage, supabase } from '@/lib/supabase';
import { Attendance } from '@/lib/types';

export type PastType = 'training' | 'match' | 'friendly';
export type PastStatus = 'present' | 'declined' | 'absent' | 'withdrew';

/** Stati che si possono registrare, con etichetta breve e colore */
export const PAST_STATUSES: { key: PastStatus; label: string; color: string }[] = [
  { key: 'present', label: 'Presente', color: '#2E7D32' },
  { key: 'declined', label: 'Assente giustificato', color: '#F9A825' },
  { key: 'absent', label: 'Assente non giustificato', color: '#C62828' },
  { key: 'withdrew', label: 'Ritiro all’ultimo', color: '#6A1B9A' },
];

export const PAST_TYPE_LABELS: Record<PastType, string> = { training: 'Allenamento', match: 'Partita', friendly: 'Amichevole' };

/** Data in formato YYYY-MM-DD (ora locale) */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Admin/mister: presenze di un allenamento, partita o amichevole gia' passati */
export function PastAttendanceModal({
  visible,
  teamId,
  onClose,
  onSaved,
}: {
  visible: boolean;
  teamId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && <PastForm teamId={teamId} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

interface Member {
  user_id: string;
  username: string;
}

function PastForm({ teamId, onClose, onSaved }: { teamId: string; onClose: () => void; onSaved: () => void }) {
  const theme = useTheme();
  const yesterday = addDays(startOfDay(new Date()), -1);
  const [type, setType] = useState<PastType>('training');
  const [date, setDate] = useState(yesterday);
  const [members, setMembers] = useState<Member[]>([]);
  // stato scelto per persona (assente dalla mappa = non convocata)
  const [status, setStatus] = useState<Record<string, PastStatus>>({});
  // stato gia' salvato per quel giorno (per sapere chi togliere)
  const [saved, setSaved] = useState<Record<string, PastStatus>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const day = isoDay(date);

  // persone attive della squadra
  useEffect(() => {
    let alive = true;
    supabase
      .from('team_members')
      .select('user_id, profile:profiles(username)')
      .eq('team_id', teamId)
      .eq('status', 'active')
      .then(({ data }) => {
        if (!alive) return;
        const list = ((data ?? []) as unknown as { user_id: string; profile: { username: string } | null }[])
          .map((m) => ({ user_id: m.user_id, username: m.profile?.username ?? '—' }))
          .sort((a, b) => a.username.localeCompare(b.username, 'it', { sensitivity: 'base' }));
        setMembers(list);
      });
    return () => {
      alive = false;
    };
  }, [teamId]);

  // presenze gia' registrate per quel giorno e tipo
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setMessage(null);
      const start = startOfDay(new Date(`${day}T12:00`));
      const { data: evs } = await supabase
        .from('events')
        .select('id')
        .eq('team_id', teamId)
        .contains('types', [type])
        .gte('starts_at', start.toISOString())
        .lt('starts_at', addDays(start, 1).toISOString())
        .order('starts_at')
        .limit(1);
      const ev = (evs ?? [])[0] as { id: string } | undefined;
      let map: Record<string, PastStatus> = {};
      if (ev) {
        const { data: att } = await supabase.from('event_attendance').select('user_id, response, outcome').eq('event_id', ev.id);
        map = Object.fromEntries(
          ((att ?? []) as Pick<Attendance, 'user_id' | 'response' | 'outcome'>[])
            .map((a) => [a.user_id, statusOf(a)] as const)
            .filter(([, s]) => s !== 'no_answer'),
        ) as Record<string, PastStatus>;
      }
      if (!alive) return;
      setSaved(map);
      setStatus(map);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [teamId, type, day]);

  const chosen = Object.keys(status).length;
  const removed = Object.keys(saved).filter((id) => !status[id]);
  const tooRecent = date >= startOfDay(new Date());

  function pick(userId: string, s: PastStatus) {
    setMessage(null);
    setStatus((cur) => {
      const next = { ...cur };
      if (next[userId] === s) delete next[userId];
      else next[userId] = s;
      return next;
    });
  }

  async function save() {
    const entries = [
      ...Object.entries(status).map(([user_id, s]) => ({ user_id, status: s })),
      ...removed.map((user_id) => ({ user_id, status: 'remove' })),
    ];
    if (!entries.length) return;
    setSaving(true);
    const { error } = await supabase.rpc('record_past_attendance', { p_team: teamId, p_type: type, p_date: day, p_entries: entries });
    setSaving(false);
    if (error) return setMessage(`Errore: ${errorMessage(error)}`);
    setSaved(status);
    setMessage(`Salvato: ${PAST_TYPE_LABELS[type].toLowerCase()} del ${date.toLocaleDateString('it-IT')} (${chosen} ${chosen === 1 ? 'persona' : 'persone'}).`);
    onSaved();
  }

  return (
    <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
      {/* il tocco dentro la scheda non la chiude */}
      <Pressable onPress={() => {}} style={[styles.card, { padding: 0, maxWidth: 560, width: '100%', maxHeight: '92%', alignSelf: 'center' }]}>
        <View style={[styles.row, { gap: 8, padding: 16, paddingBottom: 8 }]}>
          <Ionicons name="time-outline" size={22} color={theme.primary} />
          <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Aggiungi presenze passate</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }} keyboardShouldPersistTaps="handled">
          <Segmented<PastType>
            options={[
              { value: 'training', label: 'Allenamento' },
              { value: 'match', label: 'Partita' },
              { value: 'friendly', label: 'Amichevole' },
            ]}
            value={type}
            onChange={setType}
          />
          <DateTimeField label="Data" value={date} onChange={setDate} mode="date" />
          {tooRecent && <Text style={[styles.error, { marginTop: -8, marginBottom: 10 }]}>Scegli una data passata (da ieri indietro).</Text>}

          <View style={[styles.between, { marginBottom: 8 }]}>
            <Text style={styles.label}>Chi c’era?</Text>
            <View style={[styles.row, { gap: 6 }]}>
              <Button
                small
                title="Tutti presenti"
                variant="ghost"
                onPress={() => setStatus(Object.fromEntries(members.map((m) => [m.user_id, 'present' as PastStatus])))}
              />
              <Button small title="Svuota" variant="ghost" onPress={() => setStatus({})} />
            </View>
          </View>
          <Muted style={{ fontSize: 12, marginBottom: 8 }}>
            Tocca lo stato di ogni persona; chi resta senza stato non conta (non era convocata). Toccalo di nuovo per toglierlo.
          </Muted>

          {loading ? (
            <ActivityIndicator style={{ marginVertical: 20 }} color={theme.primary} />
          ) : (
            members.map((m) => (
              <View key={m.user_id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <Text style={[styles.cardTitle, { marginBottom: 6 }]}>{m.username}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {PAST_STATUSES.map((s) => {
                    const on = status[m.user_id] === s.key;
                    return (
                      <Pressable
                        key={s.key}
                        onPress={() => pick(m.user_id, s.key)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={{
                          paddingVertical: 5,
                          paddingHorizontal: 10,
                          borderRadius: 14,
                          borderWidth: 1.5,
                          borderColor: s.color,
                          backgroundColor: on ? s.color : colors.card,
                        }}
                      >
                        <Text style={{ color: on ? '#FFFFFF' : s.color, fontWeight: '600', fontSize: 13 }}>{s.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </ScrollView>
        <View style={{ padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          {message ? (
            <Text style={{ color: message.startsWith('Errore') ? colors.danger : '#2E7D32', marginBottom: 6, fontWeight: '600' }}>{message}</Text>
          ) : null}
          <Button
            title={chosen || removed.length ? `Salva (${chosen} ${chosen === 1 ? 'persona' : 'persone'})` : 'Salva'}
            icon="checkmark"
            onPress={save}
            loading={saving}
            disabled={tooRecent || loading || (!chosen && !removed.length)}
          />
          <Muted style={{ fontSize: 12, textAlign: 'center', marginTop: 4 }}>
            Se quel giorno non c’è già un evento, viene creato nel calendario tra i passati.
          </Muted>
        </View>
      </Pressable>
    </Pressable>
  );
}
