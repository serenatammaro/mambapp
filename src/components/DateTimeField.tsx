// Selettore data/ora nativo (Android e iOS)
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text, View } from 'react-native';
import { formatDate, formatDateTime } from '@/lib/format';
import { styles } from './ui';

interface Props {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  mode?: 'date' | 'datetime';
}

export function DateTimeField({ label, value, onChange, mode = 'datetime' }: Props) {
  if (Platform.OS === 'ios') {
    return (
      <View style={{ marginBottom: 14 }}>
        <Text style={styles.label}>{label}</Text>
        <DateTimePicker
          value={value}
          mode={mode}
          display="compact"
          locale="it-IT"
          onChange={(_, d) => d && onChange(d)}
          style={{ alignSelf: 'flex-start' }}
        />
      </View>
    );
  }

  // Android: prima la data, poi (se serve) l'ora
  function open() {
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return;
        if (mode === 'date') return onChange(date);
        DateTimePickerAndroid.open({
          value: date,
          mode: 'time',
          is24Hour: true,
          onChange: (ev, time) => {
            if (ev.type === 'set' && time) onChange(time);
          },
        });
      },
    });
  }

  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={open} style={styles.input}>
        <Text style={{ fontSize: 16 }}>{mode === 'date' ? formatDate(value.toISOString()) : formatDateTime(value.toISOString())}</Text>
      </Pressable>
    </View>
  );
}
