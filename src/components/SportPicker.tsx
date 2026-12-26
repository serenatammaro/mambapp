// Scelta di cosa fa la squadra: prima Sport o Giochi, poi lo sport (Calcio / Basket) e il formato,
// oppure il gioco di carte (Briscola, Scopa, Scala 40 o Più giochi)
import { View } from 'react-native';
import { Muted, Segmented } from '@/components/ui';
import { categoryOf, SPORT_CATEGORIES, SPORT_FAMILIES, sportFamily, SportCategory, SportFamily } from '@/lib/sport';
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
          <Muted>Sport</Muted>
          <Segmented
            options={families.map((f) => ({ value: f, label: SPORT_FAMILIES.find((x) => x.value === f)!.label }))}
            value={family}
            onChange={(f: SportFamily) => {
              if (f !== family) onChange(firstFormat(f));
            }}
          />
        </>
      )}
      <Muted>{family === 'carte' ? 'Gioco di carte' : 'Formato'}</Muted>
      <Segmented options={formats} value={value} onChange={onChange} />
      {value === 'carte' && <Muted>Il gioco (briscola, scopa, scala 40) si sceglie per ogni partita.</Muted>}
    </View>
  );
}
