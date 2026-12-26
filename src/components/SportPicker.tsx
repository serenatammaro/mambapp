// Scelta dello sport della squadra: prima lo sport (Calcio / Basket / Carte), poi il formato (a 5, a 7... / 5 contro 5, 3x3)
import { View } from 'react-native';
import { Muted, Segmented } from '@/components/ui';
import { SPORT_FAMILIES, sportFamily, SportFamily } from '@/lib/sport';
import { Sport } from '@/lib/types';

export function SportPicker({ value, onChange }: { value: Sport; onChange: (s: Sport) => void }) {
  const family = sportFamily(value);
  const formats = SPORT_FAMILIES.find((f) => f.value === family)!.formats;
  return (
    <View style={{ gap: 6 }}>
      <Muted>Sport</Muted>
      <Segmented
        options={SPORT_FAMILIES.map((f) => ({ value: f.value, label: f.label }))}
        value={family}
        onChange={(f: SportFamily) => {
          if (f !== family) onChange(SPORT_FAMILIES.find((x) => x.value === f)!.formats[0].value);
        }}
      />
      {formats.length > 1 ? (
        <>
          <Muted>Formato</Muted>
          <Segmented options={formats} value={value} onChange={onChange} />
        </>
      ) : (
        <Muted>{formats[0].label}: il gioco si sceglie per ogni partita.</Muted>
      )}
    </View>
  );
}
