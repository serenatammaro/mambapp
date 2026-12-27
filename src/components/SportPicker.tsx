// Scelta di cosa fa la squadra: prima Sport o Giochi, poi lo sport (Calcio / Basket) e il formato,
// oppure il gioco (carte o biliardo) e il tipo da un menu a tendina (es. Briscola, Pool o "un po' a tutto"):
// la tendina resta comoda anche quando i giochi diventeranno di più.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { colors, Muted, Segmented } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { categoryOf, isGameFamily, SPORT_CATEGORIES, SPORT_FAMILIES, sportFamily, SportCategory, SportFamily } from '@/lib/sport';
import { Sport } from '@/lib/types';

const firstFormat = (f: SportFamily) => SPORT_FAMILIES.find((x) => x.value === f)!.formats[0].value;

export function SportPicker({ value, onChange }: { value: Sport; onChange: (s: Sport) => void }) {
  const family = sportFamily(value);
  const category = categoryOf(family);
  const families = SPORT_CATEGORIES.find((c) => c.value === category)!.families;
  const formats = SPORT_FAMILIES.find((f) => f.value === family)!.formats;
  return (
    <View style={{ gap: 6, marginBottom: 6 }}>
      <Segmented
        options={SPORT_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
        value={category}
        onChange={(c: SportCategory) => {
          if (c !== category) onChange(firstFormat(SPORT_CATEGORIES.find((x) => x.value === c)!.families[0]));
        }}
      />
      {families.length > 1 && (
        <>
          <Muted>{category === 'giochi' ? 'Gioco' : 'Sport'}</Muted>
          <Segmented
            options={families.map((f) => ({ value: f, label: SPORT_FAMILIES.find((x) => x.value === f)!.label }))}
            value={family}
            onChange={(f: SportFamily) => {
              if (f !== family) onChange(firstFormat(f));
            }}
          />
        </>
      )}
      {isGameFamily(family) ? (
        <>
          <Muted>{family === 'carte' ? 'Gioco di carte' : 'Tipo di biliardo'}</Muted>
          <Dropdown label={family === 'carte' ? 'Gioco di carte' : 'Tipo di biliardo'} options={formats} value={value} onChange={onChange} />
        </>
      ) : (
        <>
          <Muted>Formato</Muted>
          <Segmented options={formats} value={value} onChange={onChange} />
        </>
      )}
    </View>
  );
}

/** Tendina: mostra la scelta attuale, toccandola si apre l'elenco */
function Dropdown({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: Sport; label: string; hint?: string }[];
  value: Sport;
  onChange: (s: Sport) => void;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <View style={{ borderWidth: 1, borderColor: open ? theme.primary : colors.border, borderRadius: 10, backgroundColor: colors.card, overflow: 'hidden' }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${label}: ${current.label}`}
        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 11, gap: 8 }}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{current.label}</Text>
          {current.hint ? <Muted style={{ marginTop: 2 }}>{current.hint}</Muted> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>
      {open &&
        options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={o.value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 12,
                paddingVertical: 10,
                borderTopWidth: 1,
                borderTopColor: colors.border,
                backgroundColor: selected ? theme.primaryLight : pressed ? colors.background : 'transparent',
              })}
            >
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? theme.primary : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, color: colors.text, fontWeight: selected ? '600' : '400' }}>{o.label}</Text>
                {o.hint ? <Muted style={{ marginTop: 1 }}>{o.hint}</Muted> : null}
              </View>
            </Pressable>
          );
        })}
    </View>
  );
}
