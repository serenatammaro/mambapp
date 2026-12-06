// Ripetizione di un evento su piu' giorni, alla stessa ora:
// "ogni settimana per N settimane" e/o date aggiunte una per una
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { addDays, allEventDates } from '@/lib/eventDates';
import { formatDateTime } from '@/lib/format';
import { DateTimeField } from './DateTimeField';
import { Button, colors, Muted, styles } from './ui';

const MAX_WEEKS = 12;

export { allEventDates };

export function RepeatDates({
  start,
  weeks,
  onWeeksChange,
  extraDays,
  onExtraDaysChange,
}: {
  start: Date;
  weeks: number;
  onWeeksChange: (n: number) => void;
  extraDays: Date[];
  onExtraDaysChange: (days: Date[]) => void;
}) {
  const theme = useTheme();
  const [pick, setPick] = useState(() => addDays(start, 7));
  const dates = allEventDates(start, weeks, extraDays);

  function addDay() {
    if (dates.some((d) => d.toDateString() === pick.toDateString())) return;
    onExtraDaysChange([...extraDays, pick]);
  }

  function removeDate(d: Date) {
    if (d.toDateString() === start.toDateString()) return; // la data principale si cambia sopra
    const extra = extraDays.filter((x) => x.toDateString() !== d.toDateString());
    if (extra.length !== extraDays.length) return onExtraDaysChange(extra);
    // era una ripetizione settimanale: si accorcia la serie fino a quella settimana
    const week = Math.round((d.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
    onWeeksChange(Math.max(1, week));
  }

  return (
    <View style={[styles.card, { marginBottom: 14 }]}>
      <Text style={styles.cardTitle}>Ripeti in altri giorni</Text>
      <Muted style={{ marginBottom: 10 }}>Stesso evento, alla stessa ora, su più giorni. Ogni data diventa un evento a sé.</Muted>

      <View style={styles.between}>
        <Text style={{ color: colors.text, flex: 1 }}>Ogni settimana per</Text>
        <View style={[styles.row, { gap: 6 }]}>
          <Stepper icon="remove" onPress={() => onWeeksChange(Math.max(1, weeks - 1))} disabled={weeks <= 1} />
          <Text style={{ minWidth: 76, textAlign: 'center', fontWeight: '700', color: colors.text }}>
            {weeks === 1 ? '1 settimana' : `${weeks} settimane`}
          </Text>
          <Stepper icon="add" onPress={() => onWeeksChange(Math.min(MAX_WEEKS, weeks + 1))} disabled={weeks >= MAX_WEEKS} />
        </View>
      </View>

      <View style={{ height: 10 }} />
      <DateTimeField label="Aggiungi un giorno" value={pick} onChange={setPick} mode="date" />
      <Button small title="Aggiungi questo giorno" icon="add" variant="secondary" onPress={addDay} />

      <Muted style={{ marginTop: 12, marginBottom: 6 }}>
        {dates.length === 1 ? 'Verrà creato 1 evento:' : `Verranno creati ${dates.length} eventi:`}
      </Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {dates.map((d) => {
          const main = d.toDateString() === start.toDateString();
          return (
            <Pressable
              key={d.toISOString()}
              onPress={() => removeDate(d)}
              disabled={main}
              accessibilityLabel={main ? formatDateTime(d.toISOString()) : `Rimuovi ${formatDateTime(d.toISOString())}`}
              style={[
                styles.row,
                { gap: 4, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 16, backgroundColor: main ? theme.primary : theme.primaryLight },
              ]}
            >
              <Text style={{ color: main ? theme.onPrimary : theme.primary, fontWeight: '600', fontSize: 13 }}>
                {formatDateTime(d.toISOString())}
              </Text>
              {!main && <Ionicons name="close" size={14} color={theme.primary} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Stepper({ icon, onPress, disabled }: { icon: 'add' | 'remove'; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={{
        width: 32,
        height: 32,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={18} color={theme.primary} />
    </Pressable>
  );
}
