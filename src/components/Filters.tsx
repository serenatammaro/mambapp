import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, TextInput, View } from 'react-native';
import { colors, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';

/** minuscole e senza accenti, per cercare "perche" e trovare "perché" */
export const plainText = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** vero se il testo contiene tutte le parole cercate */
export function matchesQuery(text: string, query: string): boolean {
  const words = plainText(query).split(/\s+/).filter(Boolean);
  const plain = plainText(text);
  return words.every((w) => plain.includes(w));
}

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function addDays(d: Date, n: number) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Pillola selezionabile dei filtri */
export function FilterChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: theme.primary,
        backgroundColor: on ? theme.primary : colors.card,
      }}
    >
      <Text style={{ color: on ? theme.onPrimary : theme.primary, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/** Campo di ricerca con il pulsante "Filtri" accanto (colorato se ci sono filtri attivi) */
export function SearchWithFilters({
  query,
  onQuery,
  placeholder,
  filtersOpen,
  onToggleFilters,
  filtersActive,
}: {
  query: string;
  onQuery: (q: string) => void;
  placeholder: string;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  filtersActive: boolean;
}) {
  const theme = useTheme();
  const fg = filtersActive ? theme.onPrimary : theme.primary;
  return (
    <View style={[styles.row, { gap: 8, marginTop: 4, marginBottom: 10 }]}>
      <View style={[styles.input, styles.row, { flex: 1, paddingVertical: 0, marginBottom: 0 }]}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 8, color: colors.text, fontSize: 15 }}
          autoCorrect={false}
          returnKeyType="search"
        />
        {query ? (
          <Pressable onPress={() => onQuery('')} hitSlop={8} accessibilityLabel="Cancella ricerca">
            <Ionicons name="close-circle" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <Pressable
        onPress={onToggleFilters}
        accessibilityLabel="Filtri"
        accessibilityState={{ expanded: filtersOpen }}
        style={[
          styles.row,
          {
            gap: 4,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 10,
            borderWidth: 1.5,
            borderColor: theme.primary,
            backgroundColor: filtersActive ? theme.primary : colors.card,
          },
        ]}
      >
        <Ionicons name="options-outline" size={18} color={fg} />
        <Text style={{ color: fg, fontWeight: '600' }}>Filtri</Text>
      </Pressable>
    </View>
  );
}
