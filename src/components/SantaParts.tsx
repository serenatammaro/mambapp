// Pezzi grafici del Secret Santa
import { Ionicons } from '@expo/vector-icons';
import { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatDay, SANTA_COLORS, SecretSanta } from '@/lib/santa';
import { colors } from './ui';

/** Intestazione rossa con titolo, Babbo Natale e dettagli dello scambio */
export function SantaHero({ santa, babboName, children }: { santa: SecretSanta | null; babboName?: string | null; children?: ReactNode }) {
  const details = santa
    ? [
        santa.budget && { icon: 'wallet-outline' as const, text: `Budget: ${santa.budget}` },
        santa.exchange_date && { icon: 'calendar-outline' as const, text: `Scambio: ${formatDay(santa.exchange_date)}` },
      ].filter(Boolean) as { icon: 'wallet-outline' | 'calendar-outline'; text: string }[]
    : [];
  return (
    <View style={{ backgroundColor: SANTA_COLORS.red, borderRadius: 16, padding: 18, marginBottom: 8, overflow: 'hidden' }}>
      <Ionicons name="gift" size={110} color="#FFFFFF" style={{ position: 'absolute', right: -14, bottom: -18, opacity: 0.12 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="gift-outline" size={26} color="#FFFFFF" />
        <Text style={{ color: '#FFFFFF', fontSize: 24, fontWeight: '800' }}>Secret Santa</Text>
      </View>
      {babboName ? (
        <Text style={{ color: '#FFFFFF', opacity: 0.95, marginTop: 6, fontSize: 15 }}>
          Babbo Natale: <Text style={{ fontWeight: '700' }}>{babboName}</Text>
        </Text>
      ) : null}
      {details.map((d) => (
        <View key={d.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
          <Ionicons name={d.icon} size={16} color="#FFFFFF" />
          <Text style={{ color: '#FFFFFF', fontSize: 15 }}>{d.text}</Text>
        </View>
      ))}
      {santa?.notes ? <Text style={{ color: '#FFFFFF', marginTop: 8, opacity: 0.95 }}>{santa.notes}</Text> : null}
      {children}
    </View>
  );
}

/** Pulsante a pillola per scegliere persone */
export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 20,
        borderWidth: 1.5,
        borderColor: selected ? SANTA_COLORS.green : colors.border,
        backgroundColor: selected ? SANTA_COLORS.greenLight : colors.card,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon && <Ionicons name={icon} size={14} color={selected ? SANTA_COLORS.green : colors.muted} />}
      <Text style={{ fontWeight: '600', color: selected ? SANTA_COLORS.green : colors.text }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>{children}</View>;
}
