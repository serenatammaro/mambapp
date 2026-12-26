// Scudo dei gruppi di carte: asso di picche davanti, carta di coppe dietro (neutro, senza figure).
// Disegno originale: store/bozze-carte/scudo-carte.svg
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { BRAND_COLORS } from './BrandLogo';

const D = BRAND_COLORS.shield;
const W = '#FFFFFF';
const SPADE = 'M0 -24 C 6 -14 26 -4 26 10 C 26 20 16 24 8 19 C 5 17 3 15 2 13 C 3 19 6 24 10 27 L -10 27 C -6 24 -3 19 -2 13 C -3 15 -5 17 -8 19 C -16 24 -26 20 -26 10 C -26 -4 -6 -14 0 -24 Z';
const SMALL_CUP = 'M-20 -26 L20 -26 Q20 0 5 7 L5 16 L14 23 L-14 23 L-5 16 L-5 7 Q-20 0 -20 -26 Z';

function Corner() {
  return (
    <G>
      <SvgText x={-26} y={-36} fontFamily="Georgia" fontWeight="700" fontSize={16} fill={D} textAnchor="middle">
        A
      </SvgText>
      <G transform="translate(-26 -26) scale(0.28)">
        <Path d={SPADE} fill={D} />
      </G>
    </G>
  );
}

export function CardsShield({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox="0 0 200 250" accessibilityLabel="Scudo carte">
      <Path d="M5 5 L195 5 L195 123 Q195 203 100 245 Q5 203 5 123 Z" fill={D} />
      <Path d="M15 15 L185 15 L185 123 Q185 195 100 234 Q15 195 15 123 Z" fill="none" stroke={BRAND_COLORS.border} strokeWidth={3} />
      {/* carta di coppe, dietro */}
      <G transform="translate(88 186) rotate(-18)">
        <Rect x={-38} y={-116} width={76} height={116} rx={10} fill={W} stroke={D} strokeWidth={4} />
        <G transform="translate(0 -58)">
          <G transform="translate(0 5) scale(0.95)">
            <Ellipse cx={0} cy={-30} rx={22} ry={5} fill={D} />
            <Path d="M-22 -30 C -22 -8 -12 2 -4 5 L 4 5 C 12 2 22 -8 22 -30 Z" fill={D} />
            <Path d="M-18 -26 Q 0 -22 18 -26" stroke={W} strokeWidth={1.6} fill="none" />
            <Path d="M-20 -17 Q 0 -13 20 -17" stroke={W} strokeWidth={1.6} fill="none" />
            <Path d="M-19 -12 Q 0 -8 19 -12" stroke={W} strokeWidth={1.6} fill="none" />
            <Path d="M-10 -9 Q -9 -2 -5 2" stroke={W} strokeWidth={1.4} fill="none" />
            <Path d="M0 -8 L 0 3" stroke={W} strokeWidth={1.4} />
            <Path d="M10 -9 Q 9 -2 5 2" stroke={W} strokeWidth={1.4} fill="none" />
            <Circle cx={-10} cy={-21.5} r={1.6} fill={W} />
            <Circle cx={0} cy={-20.5} r={1.6} fill={W} />
            <Circle cx={10} cy={-21.5} r={1.6} fill={W} />
            <Rect x={-3.5} y={5} width={7} height={12} fill={D} />
            <Ellipse cx={0} cy={11} rx={7} ry={4} fill={D} />
            <Path d="M-5 11 L 5 11" stroke={W} strokeWidth={1.2} />
            <Path d="M-4 17 L 4 17 L 15 27 Q 0 31 -15 27 Z" fill={D} />
            <Path d="M-11 25 Q 0 28 11 25" stroke={W} strokeWidth={1.4} fill="none" />
          </G>
          <G transform="translate(-25 -38) scale(0.32)">
            <Path d={SMALL_CUP} fill={D} />
          </G>
        </G>
      </G>
      {/* asso di picche, davanti */}
      <G transform="translate(114 186) rotate(14)">
        <Rect x={-38} y={-116} width={76} height={116} rx={10} fill={W} stroke={D} strokeWidth={4} />
        <G transform="translate(0 -58)">
          <G transform="translate(0 -2) scale(0.85)">
            <Path d={SPADE} fill={D} />
          </G>
          <Corner />
          <G transform="rotate(180)">
            <Corner />
          </G>
        </G>
      </G>
    </Svg>
  );
}
