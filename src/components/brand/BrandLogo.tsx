// Logo di MambApp: scudo neutro con la sagoma della giocatrice (variante "C · scudo")
import Svg, { G, Path } from 'react-native-svg';
import { SILHOUETTE_BOX, SILHOUETTE_PATH } from './silhouette';

export const BRAND_COLORS = {
  shield: '#2B2F36',
  border: '#C9CDD3',
  figure: '#FFFFFF',
};

const SHIELD_OUTER = 'M5 5 L195 5 L195 123 Q195 203 100 245 Q5 203 5 123 Z';
const SHIELD_INNER = 'M15 15 L185 15 L185 123 Q185 195 100 234 Q15 195 15 123 Z';

// la sagoma occupa 150 unita' di altezza, centrata nello scudo (largo 200, alto 250)
const FIGURE_HEIGHT = 150;
const scale = FIGURE_HEIGHT / SILHOUETTE_BOX.height;
const figureWidth = SILHOUETTE_BOX.width * scale;
const figureX = 100 - figureWidth / 2;
const figureY = 108 - FIGURE_HEIGHT / 2;

export function BrandLogo({ size = 120 }: { size?: number }) {
  return (
    <Svg width={size * 0.8} height={size} viewBox="0 0 200 250" accessibilityLabel="Logo MambApp">
      <Path d={SHIELD_OUTER} fill={BRAND_COLORS.shield} />
      <Path d={SHIELD_INNER} fill="none" stroke={BRAND_COLORS.border} strokeWidth={3} />
      <G transform={`translate(${figureX} ${figureY}) scale(${scale}) translate(${-SILHOUETTE_BOX.x} ${-SILHOUETTE_BOX.y})`}>
        <Path d={SILHOUETTE_PATH} fill={BRAND_COLORS.figure} fillRule="evenodd" />
      </G>
    </Svg>
  );
}
