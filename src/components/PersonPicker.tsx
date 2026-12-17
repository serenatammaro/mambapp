import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { matchesQuery } from '@/components/Filters';
import { Button, colors, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';

export interface PickPerson {
  id: string;
  name: string;
}

/**
 * Pulsante compatto ("Giocatrice: Squadra ▾") che apre l'elenco delle persone con la ricerca.
 * single: una sola scelta (allLabel = scelta "nessuna persona", es. Squadra); multi: piu' persone.
 */
export function PersonPicker({
  label,
  people,
  selected,
  onChange,
  multi,
  allLabel,
}: {
  label: string;
  people: PickPerson[];
  selected: string[];
  onChange: (ids: string[]) => void;
  multi?: boolean;
  /** solo per la scelta singola: voce che toglie la persona (es. "Squadra") */
  allLabel?: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const names = people.filter((p) => selected.includes(p.id)).map((p) => p.name);
  const summary = names.length === 0 ? (allLabel ?? 'Nessuna') : names.length <= 2 ? names.join(', ') : `${names.length} persone`;
  const shown = people.filter((p) => matchesQuery(p.name, query));
  const allOn = people.length > 0 && people.every((p) => selected.includes(p.id));

  const pick = (id: string | null) => {
    if (!multi) {
      onChange(id ? [id] : []);
      setOpen(false);
      return;
    }
    if (id) onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  return (
    <>
      <Pressable
        onPress={() => {
          setQuery('');
          setOpen(true);
        }}
        accessibilityRole="button"
        style={[styles.row, { gap: 8, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1.5, borderColor: theme.primary, backgroundColor: colors.card }]}
      >
        <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
        <Text style={{ flex: 1, color: theme.primary, fontWeight: '700' }} numberOfLines={1}>
          {summary}
        </Text>
        <Ionicons name="chevron-down" size={18} color={theme.primary} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
            <Pressable onPress={() => {}} style={[styles.card, { padding: 0, maxWidth: 480, width: '100%', maxHeight: '85%', alignSelf: 'center' }]}>
              <View style={[styles.row, { gap: 8, padding: 16, paddingBottom: 8 }]}>
                <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>{label}</Text>
                <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Chiudi">
                  <Ionicons name="close" size={22} color={colors.muted} />
                </Pressable>
              </View>
              {people.length > 6 && (
                <View style={{ paddingHorizontal: 16 }}>
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Cerca per nome"
                    placeholderTextColor={colors.muted}
                    style={[styles.input, { marginBottom: 8 }]}
                    autoCorrect={false}
                  />
                </View>
              )}
              <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
                {!multi && allLabel && !query && <Row text={allLabel} on={selected.length === 0} onPress={() => pick(null)} multi={false} />}
                {multi && !query && people.length > 1 && (
                  <Row text="Tutte e tutti" on={allOn} onPress={() => onChange(allOn ? [] : people.map((p) => p.id))} multi />
                )}
                {shown.map((p) => (
                  <Row key={p.id} text={p.name} on={selected.includes(p.id)} onPress={() => pick(p.id)} multi={!!multi} />
                ))}
                {shown.length === 0 && <Text style={{ color: colors.muted, paddingVertical: 12 }}>Nessun nome trovato</Text>}
              </ScrollView>
              {multi && (
                <View style={{ padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Button title="Fatto" icon="checkmark" onPress={() => setOpen(false)} />
                </View>
              )}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function Row({ text, on, onPress, multi }: { text: string; on: boolean; onPress: () => void; multi: boolean }) {
  const theme = useTheme();
  const icon = multi ? (on ? 'checkbox' : 'square-outline') : on ? 'radio-button-on' : 'radio-button-off';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: on }}
      style={[styles.row, { gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }]}
    >
      <Ionicons name={icon} size={22} color={on ? theme.primary : colors.muted} />
      <Text style={{ flex: 1, color: colors.text, fontWeight: on ? '700' : '400' }}>{text}</Text>
    </Pressable>
  );
}
