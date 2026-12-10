import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from 'react-native';
import { Button, colors, Field, Muted, styles } from '@/components/ui';
import { OUTCOME_LABELS, OUTCOMES } from '@/lib/attendance';
import { Attendance, AttendanceOutcome } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';

/** Mister/admin: presenza effettiva di un convocato, con nota */
export function AttendanceOutcomeModal({
  attendance,
  saving,
  onClose,
  onSave,
}: {
  /** convocazione da correggere (null = chiusa) */
  attendance: Attendance | null;
  saving: boolean;
  onClose: () => void;
  onSave: (outcome: AttendanceOutcome | null, note: string) => void;
}) {
  return (
    <Modal visible={!!attendance} transparent animationType="fade" onRequestClose={onClose}>
      {attendance && <OutcomeForm key={attendance.user_id} attendance={attendance} saving={saving} onClose={onClose} onSave={onSave} />}
    </Modal>
  );
}

const RESPONSE_TEXT = { yes: 'ci sono', no: 'non ci sono', pending: 'nessuna risposta' } as const;

function OutcomeForm({
  attendance,
  saving,
  onClose,
  onSave,
}: {
  attendance: Attendance;
  saving: boolean;
  onClose: () => void;
  onSave: (outcome: AttendanceOutcome | null, note: string) => void;
}) {
  const theme = useTheme();
  const [outcome, setOutcome] = useState<AttendanceOutcome | null>(attendance.outcome ?? null);
  const [note, setNote] = useState(attendance.outcome_note ?? '');
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
        {/* il tocco dentro la scheda non la chiude */}
        <Pressable onPress={() => {}} style={[styles.card, { padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
          <View style={[styles.row, { gap: 8, marginBottom: 4 }]}>
            <Ionicons name="clipboard-outline" size={22} color={theme.primary} />
            <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Presenza di {attendance.profile?.username ?? '—'}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
              <Ionicons name="close" size={22} color={colors.muted} />
            </Pressable>
          </View>
          <Muted style={{ marginBottom: 12 }}>Aveva risposto: {RESPONSE_TEXT[attendance.response]}</Muted>

          {OUTCOMES.map((o) => {
            const on = outcome === o;
            const color = OUTCOME_LABELS[o].tone === 'success' ? '#2E7D32' : colors.danger;
            return (
              <Pressable
                key={o}
                onPress={() => setOutcome(o)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={[
                  styles.row,
                  {
                    gap: 10,
                    padding: 12,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    marginBottom: 8,
                    borderColor: on ? color : colors.border,
                    backgroundColor: on ? color : colors.card,
                  },
                ]}
              >
                <Ionicons name={on ? OUTCOME_LABELS[o].icon : (`${OUTCOME_LABELS[o].icon}-outline` as const)} size={20} color={on ? '#FFFFFF' : color} />
                <Text style={{ color: on ? '#FFFFFF' : colors.text, fontWeight: '600', fontSize: 15 }}>{OUTCOME_LABELS[o].text}</Text>
              </Pressable>
            );
          })}

          <View style={{ height: 6 }} />
          <Field
            label="Nota (facoltativa)"
            value={note}
            onChangeText={setNote}
            placeholder="es. avvisato all’ultimo"
            maxLength={200}
            multiline
          />
          <Button title="Salva" icon="checkmark" onPress={() => onSave(outcome, note)} loading={saving} disabled={!outcome} />
          {attendance.outcome ? (
            <View style={{ marginTop: 6 }}>
              <Button title="Togli la correzione" variant="ghost" onPress={() => onSave(null, '')} disabled={saving} />
            </View>
          ) : null}
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  );
}
