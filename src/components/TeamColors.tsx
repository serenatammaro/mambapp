// Selettore dei colori della squadra (fino a 3, in ordine) + anteprima + striscia colori
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { buildTheme, COLOR_PRESETS, readableOn } from '@/lib/theme';
import { colors, Muted, styles } from './ui';

const MAX_COLORS = 3;
const ORDER_LABELS = ['Principale', 'Secondo', 'Terzo'];

export function TeamColorPicker({ value, onChange }: { value: string[]; onChange: (colors: string[]) => void }) {
  function toggle(hex: string) {
    if (value.includes(hex)) onChange(value.filter((c) => c !== hex));
    else if (value.length < MAX_COLORS) onChange([...value, hex]);
  }

  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>Colori della squadra</Text>
      <Muted style={{ marginBottom: 10 }}>
        Tocca fino a 3 colori in ordine: il primo colora pulsanti e barre. Se è troppo chiaro (es. bianco o giallo)
        l’app userà il successivo, così tutto resta leggibile.
      </Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {COLOR_PRESETS.map((p) => {
          const pos = value.indexOf(p.hex);
          const selected = pos >= 0;
          return (
            <Pressable key={p.hex} onPress={() => toggle(p.hex)} style={{ alignItems: 'center', width: 62 }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: p.hex,
                  borderWidth: selected ? 3 : 1,
                  borderColor: selected ? colors.text : colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {selected && <Text style={{ color: readableOn(p.hex), fontWeight: '800', fontSize: 16 }}>{pos + 1}</Text>}
              </View>
              <Text style={{ fontSize: 11, color: colors.muted, marginTop: 3 }} numberOfLines={1}>
                {p.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {value.length > 0 && <ThemePreview colors={value} />}
    </View>
  );
}

/** Anteprima di come appariranno pulsanti e dettagli */
function ThemePreview({ colors: teamColors }: { colors: string[] }) {
  const t = buildTheme(teamColors);
  return (
    <View style={[styles.card, { marginTop: 14, padding: 0, overflow: 'hidden' }]}>
      <View style={{ backgroundColor: t.primary, padding: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: t.onPrimary, fontWeight: '700', fontSize: 16 }}>Anteprima</Text>
        <Ionicons name="notifications-outline" size={20} color={t.onPrimary} />
      </View>
      <TeamStripe colors={teamColors} />
      <View style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ backgroundColor: t.primary, borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14 }}>
          <Text style={{ color: t.onPrimary, fontWeight: '600' }}>Pulsante</Text>
        </View>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.secondary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.onSecondary, fontWeight: '700' }}>10</Text>
        </View>
        <Text style={{ color: t.primary, fontWeight: '600' }}>Link</Text>
      </View>
      <Muted style={{ paddingHorizontal: 12, paddingBottom: 10, fontSize: 12 }}>
        {teamColors.map((c, i) => `${ORDER_LABELS[i]}: ${COLOR_PRESETS.find((p) => p.hex === c)?.name ?? c}`).join(' · ')}
      </Muted>
    </View>
  );
}

/** Striscia sottile con i colori della squadra */
export function TeamStripe({ colors: teamColors, height = 6 }: { colors: string[]; height?: number }) {
  if (!teamColors.length) return null;
  return (
    <View style={{ flexDirection: 'row', height }}>
      {teamColors.map((c, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: c }} />
      ))}
    </View>
  );
}
