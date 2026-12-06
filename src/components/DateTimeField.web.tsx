// Selettore data/ora per il browser (input HTML nativo)
import { createElement } from 'react';
import { Text, View } from 'react-native';
import { colors, styles } from './ui';

interface Props {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  mode?: 'date' | 'datetime';
}

const pad = (n: number) => String(n).padStart(2, '0');

function toInputValue(d: Date, mode: 'date' | 'datetime') {
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return mode === 'date' ? date : `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DateTimeField({ label, value, onChange, mode = 'datetime' }: Props) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      {createElement('input', {
        type: mode === 'date' ? 'date' : 'datetime-local',
        value: toInputValue(value, mode),
        onChange: (e: { target: { value: string } }) => {
          if (!e.target.value) return;
          const d = new Date(mode === 'date' ? `${e.target.value}T12:00` : e.target.value);
          if (!isNaN(d.getTime())) onChange(d);
        },
        style: {
          padding: 11,
          fontSize: 16,
          borderRadius: 10,
          border: `1px solid ${colors.border}`,
          backgroundColor: colors.card,
          fontFamily: 'inherit',
        },
      })}
    </View>
  );
}
