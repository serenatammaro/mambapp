// Scudo delle squadre di basket: la cestista che schiaccia, in bianco sullo scudo scuro (come la calciatrice).
// Disegno: store/bozze-basket/scudo-cestista.svg
import Svg, { G, Path } from 'react-native-svg';
import { BASKET_BOX, BASKET_PATH } from './basketSilhouette';
import { BRAND_COLORS } from './BrandLogo';

// la figura (con il canestro) è alta 148 unità e spostata un po' a destra, così le scarpe non toccano il bordo
const FIGURE_HEIGHT = 148;
const scale = FIGURE_HEIGHT / BASKET_BOX.height;

export function BasketShield({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox="0 0 200 250" accessibilityLabel="Scudo basket">
      <Path d="M5 5 L195 5 L195 123 Q195 203 100 245 Q5 203 5 123 Z" fill={BRAND_COLORS.shield} />
      <Path d="M15 15 L185 15 L185 123 Q185 195 100 234 Q15 195 15 123 Z" fill="none" stroke={BRAND_COLORS.border} strokeWidth={3} />
      <G transform={`translate(43 ${108 - FIGURE_HEIGHT / 2}) scale(${scale})`}>
        <Path d={BASKET_PATH} fill={BRAND_COLORS.figure} fillRule="evenodd" />
      </G>
    </Svg>
  );
}
