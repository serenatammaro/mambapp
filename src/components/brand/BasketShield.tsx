// Scudo delle squadre di basket: cestista che schiaccia (provvisorio, finché non arriva il disegno definitivo).
// Disegno originale: store/bozze-basket/scudo-basket.svg
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { BRAND_COLORS } from './BrandLogo';

const D = BRAND_COLORS.shield;
const W = '#FFFFFF';
const limb = (d: string, w: number) => <Path d={d} stroke={W} strokeWidth={w} strokeLinecap="round" />;

export function BasketShield({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox="0 0 200 250" accessibilityLabel="Scudo basket">
      <Path d="M5 5 L195 5 L195 123 Q195 203 100 245 Q5 203 5 123 Z" fill={D} />
      <Path d="M15 15 L185 15 L185 123 Q185 195 100 234 Q15 195 15 123 Z" fill="none" stroke={BRAND_COLORS.border} strokeWidth={3} />
      {/* canestro */}
      <G fill="none" stroke={W} strokeLinecap="round" strokeLinejoin="round">
        <Rect x={168} y={26} width={7} height={44} rx={1.5} fill={W} stroke="none" />
        <Path d="M168 58 L162 58" strokeWidth={3} />
        <Path d="M140 58 L163 58" strokeWidth={3.4} />
        <Path d="M141 59 L145 80 M147 59 L148 80 M153 59 L152 80 M159 59 L156 80 M162 59 L159 80" strokeWidth={1.3} />
        <Path d="M142 65 L161 65 M144 72 L159 72 M145 79 L157 79" strokeWidth={1.3} />
      </G>
      {/* cestista */}
      <G fill={W}>
        <Path d="M77 70 C66 64 54 68 47 80 C53 77 58 77 61 79 C53 84 49 93 50 102 C56 92 63 87 70 85 C66 91 66 97 68 101 C71 91 77 84 84 80 Z" />
        <Ellipse cx={86} cy={76} rx={11.5} ry={12.5} transform="rotate(-18 86 76)" />
        <Path d="M86 86 L92 98 L84 99 Z" />
        <Path d="M80 97 C87 92 99 92 106 97 C108 108 106 118 103 126 L105 137 C96 141 85 141 78 137 L81 126 C77 116 77 106 80 97 Z" />
        <Path d="M78 134 C88 139 98 139 106 134 L113 158 C107 161 100 161 96 159 L92 148 L89 160 C83 162 76 161 71 158 Z" />
      </G>
      {limb('M101 99 L110 76', 9)}
      {limb('M110 76 L118 55', 7)}
      {limb('M85 99 L97 74', 9)}
      {limb('M97 74 L110 56', 7)}
      <Circle cx={119} cy={53} r={4.2} fill={W} />
      <Circle cx={111} cy={54} r={4} fill={W} />
      {limb('M104 154 L117 176', 13)}
      {limb('M117 176 L107 199', 9.5)}
      <Path d="M101 198 C104 205 114 206 118 202 L114 196 Z" fill={W} />
      {limb('M83 155 L81 184', 13)}
      {limb('M81 184 L73 212', 9.5)}
      <Path d="M66 210 C67 218 79 219 82 214 L79 207 Z" fill={W} />
      <G fill="none" stroke={D} strokeLinecap="round" strokeWidth={1.8}>
        <Path d="M86 95 Q92 101 99 95" />
        <Path d="M101 99 Q99 106 103 112" />
        <Path d="M85 99 Q87 106 82 112" />
        <Path d="M79 135 Q92 140 105 135" />
        <Path d="M90 151 L92 159" />
        <Path d="M104 193 L112 195" />
        <Path d="M74 204 L82 206" />
      </G>
      <SvgText x={93} y={124} fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontSize={15} fill={D} textAnchor="middle">
        7
      </SvgText>
      {/* pallone */}
      <Circle cx={133} cy={36} r={12} fill={W} />
      <G fill="none" stroke={D} strokeWidth={1.6} strokeLinecap="round">
        <Path d="M121 37 Q133 34 145 37" />
        <Path d="M134 24 Q131 36 134 48" />
        <Path d="M125.56 26.64 Q132.4 36 125.56 45.36" />
        <Path d="M140.44 26.64 Q133.6 36 140.44 45.36" />
      </G>
    </Svg>
  );
}
