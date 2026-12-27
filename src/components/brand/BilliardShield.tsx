// Scudo dei gruppi di biliardo (provvisorio): palla 8, boccia bianca e stecca, in bianco sullo scudo scuro.
import Svg, { Circle, Path } from 'react-native-svg';
import { BRAND_COLORS } from './BrandLogo';

export function BilliardShield({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox="0 0 200 250" accessibilityLabel="Scudo biliardo">
      <Path d="M5 5 L195 5 L195 123 Q195 203 100 245 Q5 203 5 123 Z" fill={BRAND_COLORS.shield} />
      <Path d="M15 15 L185 15 L185 123 Q185 195 100 234 Q15 195 15 123 Z" fill="none" stroke={BRAND_COLORS.border} strokeWidth={3} />
      {/* palla 8 */}
      <Circle cx={110} cy={80} r={40} fill={BRAND_COLORS.figure} />
      <Circle cx={110} cy={80} r={18} fill={BRAND_COLORS.shield} />
      <Circle cx={110} cy={74} r={4.6} fill="none" stroke={BRAND_COLORS.figure} strokeWidth={3.4} />
      <Circle cx={110} cy={86} r={5.8} fill="none" stroke={BRAND_COLORS.figure} strokeWidth={3.4} />
      {/* boccia bianca e stecca */}
      <Circle cx={93} cy={144} r={12} fill={BRAND_COLORS.figure} />
      <Path d="M88.2 160.6 L90.4 161.2 L76.6 212.4 L70 210.6 Z" fill={BRAND_COLORS.figure} />
      <Path d="M79.6 201.3 L76.6 212.4 L70 210.6 L73 199.5 Z" fill={BRAND_COLORS.border} />
    </Svg>
  );
}
