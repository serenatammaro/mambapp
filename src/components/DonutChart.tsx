import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors } from '@/components/ui';

/** Grafico a ciambella: ogni fetta e' un arco del cerchio (tratteggio del bordo), in senso orario da ore 12 */
export function DonutChart({
  slices,
  size = 170,
  thickness = 26,
  centerTop,
  centerBottom,
}: {
  slices: { value: number; color: string }[];
  size?: number;
  thickness?: number;
  centerTop?: string;
  centerBottom?: string;
}) {
  const r = (size - thickness) / 2;
  const circ = 2 * Math.PI * r;
  const total = slices.reduce((s, x) => s + x.value, 0);
  const arcs = slices
    .filter((s) => s.value > 0)
    .reduce<{ len: number; offset: number; color: string }[]>((acc, s) => {
      const prev = acc[acc.length - 1];
      const offset = prev ? prev.offset + prev.len : 0;
      return [...acc, { len: (s.value / total) * circ, offset, color: s.color }];
    }, []);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={thickness} fill="none" />
          {arcs.map((a, i) => (
            <Circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={a.color}
              strokeWidth={thickness}
              fill="none"
              // una fetta sola che copre tutto: cerchio pieno, senza tratteggio
              strokeDasharray={arcs.length === 1 ? undefined : `${a.len} ${circ - a.len}`}
              // il tratto parte da ore 3: spostato di un quarto per partire da ore 12 (senza ruotare, che sul web da' errore)
              strokeDashoffset={circ / 4 - a.offset}
            />
          ))}
      </Svg>
      {centerTop ? <Text style={{ fontSize: 26, fontWeight: '700', color: colors.text }}>{centerTop}</Text> : null}
      {centerBottom ? <Text style={{ fontSize: 12, color: colors.muted }}>{centerBottom}</Text> : null}
    </View>
  );
}

/** Barra orizzontale divisa in parti colorate (proporzionali ai valori) */
export function StackedBar({ parts, height = 10 }: { parts: { value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height / 2, overflow: 'hidden', backgroundColor: colors.border }}>
      {total > 0 && parts.filter((p) => p.value > 0).map((p, i) => <View key={i} style={{ flex: p.value, backgroundColor: p.color }} />)}
    </View>
  );
}
