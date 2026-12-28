// Fiocchi di neve che scendono sopra la schermata (decorazione, non intercetta i tocchi).
// Si spengono se il telefono ha attivo "Riduci movimento".
// SnowPile: mucchietto di neve fermo in fondo allo schermo, più alto agli angoli e basso al centro.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { SANTA_COLORS } from '@/lib/santa';

const FLAKES = 26;

/** Numero "casuale" ma sempre uguale per lo stesso fiocco (0..1): niente Math.random durante il render */
const rnd = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface Flake {
  x: number;
  size: number;
  duration: number;
  delay: number;
  sway: number;
  opacity: number;
}

function FallingFlake({ flake, height }: { flake: Flake; height: number }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: flake.duration,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    const timer = setTimeout(() => anim.start(), flake.delay);
    return () => {
      clearTimeout(timer);
      anim.stop();
    };
  }, [progress, flake.duration, flake.delay]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-30, height + 30] });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, flake.sway, 0, -flake.sway, 0],
  });
  const rotate = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });

  return (
    <Animated.View
      style={{ position: 'absolute', top: 0, left: flake.x, opacity: flake.opacity, transform: [{ translateY }, { translateX }, { rotate }] }}
    >
      <Ionicons name="snow" size={flake.size} color={SANTA_COLORS.snow} />
    </Animated.View>
  );
}

export function Snowfall({ count = FLAKES }: { count?: number } = {}) {
  const { width, height } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => setReduceMotion(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  // posizioni sparse calcolate una volta sola per larghezza dello schermo
  const flakes = useMemo<Flake[]>(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: rnd(i, 1) * (width - 20),
        size: 10 + rnd(i, 2) * 14,
        duration: 7000 + rnd(i, 3) * 7000,
        // i primi partono subito, gli altri un po' dopo: la neve "arriva" piano piano
        delay: i < 8 ? rnd(i, 4) * 600 : rnd(i, 4) * 9000,
        sway: 10 + rnd(i, 5) * 25,
        opacity: 0.45 + rnd(i, 6) * 0.5,
      })),
    [width, count],
  );

  if (reduceMotion !== false) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flakes.map((f, i) => (
        <FallingFlake key={i} flake={f} height={height} />
      ))}
    </View>
  );
}

/** Profilo del mucchietto: altezza (dal basso) in un punto 0..1 della larghezza */
function pileHeight(t: number, max: number, k: number) {
  // alto agli angoli, basso al centro (per non coprire la barra in basso), con qualche gobbetta
  const edge = Math.pow(Math.abs(t - 0.5) * 2, 2.2);
  const bumps = Math.sin(t * Math.PI * 7 + k) * 0.1 + Math.sin(t * Math.PI * 13 + k * 2) * 0.04;
  return max * (0.3 + 0.7 * edge + bumps * (0.5 + edge));
}

function pilePath(width: number, height: number, max: number, k: number) {
  const steps = 80;
  let d = `M0 ${height}`;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    d += ` L${(t * width).toFixed(1)} ${(height - pileHeight(t, max, k)).toFixed(1)}`;
  }
  return `${d} L${width} ${height} Z`;
}

/**
 * bottom: da che altezza parte (es. sopra la barra delle schede, come neve su un tetto).
 * Se manca, poggia appena sopra i pulsanti di sistema del telefono (Home, Indietro di Android, barretta dell'iPhone).
 */
export function SnowPile({ max = 28, bottom }: { max?: number; bottom?: number } = {}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const base = bottom ?? insets.bottom;
  const h = max + 6;
  const back = useMemo(() => pilePath(width, h, max + 4, 1.7), [width, h, max]);
  const front = useMemo(() => pilePath(width, h, max, 0), [width, h, max]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: base, height: h }}>
      <Svg width={width} height={h}>
        <Path d={back} fill="#C9DDEC" />
        <Path d={front} fill="#FFFFFF" stroke="#8FB8D6" strokeWidth={1.5} />
      </Svg>
    </View>
  );
}
