// Babbo Natale o una renna che ogni tanto si affacciano dal bordo dello schermo
// (solo dal 1° dicembre al 6 gennaio). Toccandoli raccontano una battuta di Natale,
// come quelle dei "cracker": prima la domanda, poi la risposta.
// Non compaiono se il telefono ha attivo "Riduci movimento".
import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';
import { isSantaSeason, SANTA_COLORS } from '@/lib/santa';

const SIZE = 92;
const native = Platform.OS !== 'web';
/** prima visita dopo 20–60 s, poi una ogni 3–6 minuti */
const firstDelay = () => 20_000 + Math.random() * 40_000;
const nextDelay = () => 180_000 + Math.random() * 180_000;
/**
 * Campanelline all'arrivo. Il componente audio c'e' sul web e nelle app dalla 1.2.0:
 * le app installate prima ricevono questo codice con l'aggiornamento automatico, quindi
 * controlliamo che ci sia prima di caricarlo (altrimenti niente suono, nessun errore).
 * Sull'iPhone con il silenzioso attivo non suona (comportamento predefinito).
 */
const canPlaySound = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoAudio');
function playJingle() {
  if (!canPlaySound) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createAudioPlayer } = require('expo-audio') as typeof import('expo-audio');
    const player = createAudioPlayer(require('../../assets/sounds/campanelline.wav'));
    player.volume = 0.6;
    player.play();
    // liberato a suono finito
    setTimeout(() => player.remove(), 4000);
  } catch {
    // sul web il browser puo' bloccare l'audio finche' non si tocca la pagina: pazienza
  }
}

/** quanto resta affacciato se nessuno lo tocca */
const STAY = 9_000;

type Who = 'santa' | 'reindeer';

export const JOKES: { q: string; a: string }[] = [
  { q: 'Cosa dice una renna quando dà un appuntamento?', a: 'Ci vediamo al renne-dez-vous!' },
  { q: 'Come si chiama un pupazzo di neve in vacanza ai Caraibi?', a: 'Una pozzanghera.' },
  { q: 'Perché l’albero di Natale non impara mai a cucire?', a: 'Perché perde sempre gli aghi.' },
  { q: 'Perché Babbo Natale ride sempre?', a: 'Perché è un tipo ho-ho-ottimista!' },
  { q: 'Perché Babbo Natale consegna i regali di notte?', a: 'Perché di giorno ha allenamento.' },
  { q: 'Cosa scrive un attaccante nella letterina?', a: '“Caro Babbo Natale, vorrei un gol. Anche uno solo, va bene lo stesso.”' },
  { q: 'Qual è il dolce preferito del mister?', a: 'Il torrone: duro come i suoi allenamenti.' },
  { q: 'Perché la stella sta sempre in cima all’albero?', a: 'È l’unica che non soffre di vertigini.' },
  { q: 'Come saluta un pinguino a fine dicembre?', a: '“Buon Natale e felice Pinguino Nuovo!”' },
  { q: 'Cosa regala Babbo Natale all’arbitro?', a: 'Un fischietto nuovo. E un paio di occhiali, per sicurezza.' },
  { q: 'Perché il pupazzo di neve non vuole andare in panchina?', a: 'Ha paura di sciogliersi dall’emozione.' },
  { q: 'Perché Babbo Natale non usa il navigatore?', a: 'Conosce tutti i camini a memoria.' },
  { q: 'Perché i regali sono così timidi?', a: 'Perché si fanno sempre incartare.' },
  { q: 'Qual è il colmo per un elfo?', a: 'Essere alto un metro e novanta.' },
  { q: 'Perché il mister adora il cenone?', a: 'È l’unica volta che arrivano tutti puntuali.' },
  { q: 'Perché il panettone non gioca a calcio?', a: 'Ha paura di essere tagliato… a fette!' },
  { q: 'Cosa dice il pandoro al panettone?', a: '“Tu hai l’uvetta, io lo zucchero a velo: pace fatta a tavola!”' },
  { q: 'Qual è il colmo per un portiere a Natale?', a: 'Non riuscire a parare nemmeno i regali.' },
  { q: 'Cosa fanno i fiocchi di neve quando segnano?', a: 'Esultano tutti insieme: è una valanga di gioia!' },
  { q: 'Perché le renne non si perdono mai?', a: 'Seguono sempre la stella… polare.' },
  { q: 'Cosa mangia a colazione un pupazzo di neve?', a: 'I fiocchi. Di neve, ovviamente.' },
  { q: 'Perché Babbo Natale ha la barba così lunga?', a: 'Dal 26 dicembre al 24 dicembre non ha mai tempo per il barbiere.' },
  { q: 'Che cosa dice la Befana a Babbo Natale il 7 gennaio?', a: '“Tutto consegnato: ci vediamo l’anno prossimo!”' },
  { q: 'Perché le palline dell’albero sono sempre allegre?', a: 'Perché passano le feste appese a far niente.' },
  { q: 'Qual è il colmo per una renna?', a: 'Tirare la slitta e poi lamentarsi del traffico.' },
  { q: 'Perché il portiere ama il Natale?', a: 'Finalmente qualcuno gli porta qualcosa invece di tirargliela addosso.' },
];

/** Babbo Natale (disegno originale) */
function SantaFace({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* cappello */}
      <Path d="M22 44 Q30 10 62 12 Q80 14 86 34 L76 40 Q70 26 58 26 Q40 28 34 44 Z" fill={SANTA_COLORS.red} />
      <Circle cx="86" cy="36" r="7" fill="#FFFFFF" />
      {/* viso */}
      <Ellipse cx="50" cy="56" rx="22" ry="20" fill="#F5CBA7" />
      {/* bordo del cappello */}
      <Rect x="20" y="38" width="60" height="11" rx="5.5" fill="#FFFFFF" />
      {/* barba */}
      <Path d="M28 58 Q30 92 50 94 Q70 92 72 58 Q66 70 50 70 Q34 70 28 58 Z" fill="#FFFFFF" />
      {/* occhi e guance */}
      <Circle cx="42" cy="55" r="2.6" fill="#2B2F36" />
      <Circle cx="58" cy="55" r="2.6" fill="#2B2F36" />
      <Circle cx="36" cy="62" r="4" fill="#F1948A" opacity={0.7} />
      <Circle cx="64" cy="62" r="4" fill="#F1948A" opacity={0.7} />
      {/* naso e baffi */}
      <Circle cx="50" cy="61" r="3.6" fill="#E59866" />
      <Path d="M50 65 Q42 60 35 66 Q42 70 50 66 Q58 70 65 66 Q58 60 50 65 Z" fill="#FFFFFF" />
      {/* bocca */}
      <Path d="M45 73 Q50 78 55 73" stroke="#B03A2E" strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Renna (disegno originale) */
function ReindeerFace({ size }: { size: number }) {
  const antler = '#8D6E63';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* corna */}
      <Path d="M36 30 L30 10 M33 20 L22 16 M31 14 L36 6" stroke={antler} strokeWidth={4} strokeLinecap="round" fill="none" />
      <Path d="M64 30 L70 10 M67 20 L78 16 M69 14 L64 6" stroke={antler} strokeWidth={4} strokeLinecap="round" fill="none" />
      {/* orecchie */}
      <Ellipse cx="24" cy="40" rx="10" ry="5" fill="#A1887F" transform="rotate(-25 24 40)" />
      <Ellipse cx="76" cy="40" rx="10" ry="5" fill="#A1887F" transform="rotate(25 76 40)" />
      {/* testa */}
      <Ellipse cx="50" cy="52" rx="24" ry="26" fill="#A1887F" />
      {/* muso */}
      <Ellipse cx="50" cy="68" rx="16" ry="12" fill="#D7CCC8" />
      {/* occhi */}
      <Circle cx="41" cy="48" r="3" fill="#2B2F36" />
      <Circle cx="59" cy="48" r="3" fill="#2B2F36" />
      <Circle cx="42" cy="47" r="1" fill="#FFFFFF" />
      <Circle cx="60" cy="47" r="1" fill="#FFFFFF" />
      {/* naso rosso e sorriso */}
      <Circle cx="50" cy="63" r="6" fill={SANTA_COLORS.red} />
      <Circle cx="48" cy="61" r="1.6" fill="#FFFFFF" opacity={0.7} />
      <Path d="M44 72 Q50 77 56 72" stroke="#5D4037" strokeWidth={2} fill="none" strokeLinecap="round" />
      {/* sciarpa */}
      <Path d="M30 76 Q50 86 70 76 L70 82 Q50 92 30 82 Z" fill={SANTA_COLORS.green} />
    </Svg>
  );
}

export function XmasVisitor({ bottom = 70 }: { bottom?: number }) {
  const { width } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [visit, setVisit] = useState<{ who: Who; side: 'left' | 'right'; key: number } | null>(null);
  const [joke, setJoke] = useState<{ q: string; a: string; open: boolean } | null>(null);
  const [slide] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastJoke = useRef(-1);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => setReduceMotion(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  /** prossima visita fra un po' */
  const schedule = useCallback((delay: number) => {
    clear();
    timer.current = setTimeout(() => {
      if (!isSantaSeason()) return;
      setJoke(null);
      setVisit({ who: Math.random() < 0.5 ? 'santa' : 'reindeer', side: Math.random() < 0.5 ? 'left' : 'right', key: Date.now() });
    }, delay);
  }, []);

  /** se ne va (scivolando fuori) e programma la prossima visita */
  const leave = useCallback(() => {
    clear();
    setJoke(null);
    Animated.timing(slide, { toValue: 0, duration: 500, easing: Easing.in(Easing.back(1.5)), useNativeDriver: native }).start(() => {
      setVisit(null);
      schedule(nextDelay());
    });
  }, [slide, schedule]);

  // avvio: solo in stagione e senza "Riduci movimento"
  useEffect(() => {
    if (reduceMotion !== false || !isSantaSeason()) return;
    schedule(firstDelay());
    return clear;
  }, [reduceMotion, schedule]);

  // entrata, dondolio e uscita automatica
  useEffect(() => {
    if (!visit) return;
    slide.setValue(0);
    playJingle();
    Animated.spring(slide, { toValue: 1, friction: 6, tension: 50, useNativeDriver: native }).start();
    const wobble = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(bob, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    wobble.start();
    clear();
    timer.current = setTimeout(leave, STAY);
    return () => wobble.stop();
  }, [visit, slide, bob, leave]);

  if (!visit) return null;

  const left = visit.side === 'left';
  const hidden = left ? -SIZE - 10 : SIZE + 10;
  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [hidden, 0] });
  const rotate = bob.interpolate({ inputRange: [0, 1], outputRange: left ? ['8deg', '18deg'] : ['-8deg', '-18deg'] });
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  function tap() {
    // se lo lasciano li', dopo un po' se ne va da solo
    clear();
    timer.current = setTimeout(leave, 45_000);
    if (joke && !joke.open) return setJoke({ ...joke, open: true });
    let i = Math.floor(Math.random() * JOKES.length);
    if (i === lastJoke.current) i = (i + 1) % JOKES.length;
    lastJoke.current = i;
    setJoke({ ...JOKES[i], open: false });
  }

  const name = visit.who === 'santa' ? 'Babbo Natale' : 'La renna';
  const bubbleWidth = Math.min(280, width - SIZE - 24);

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <Animated.View
        style={{
          position: 'absolute',
          bottom,
          [left ? 'left' : 'right']: -SIZE * 0.22,
          transform: [{ translateX }, { translateY }, { rotate }],
        }}
      >
        <Pressable
          onPress={tap}
          accessibilityRole="button"
          accessibilityLabel={`${name}: tocca per una battuta di Natale`}
          hitSlop={8}
        >
          {visit.who === 'santa' ? <SantaFace size={SIZE} /> : <ReindeerFace size={SIZE} />}
        </Pressable>
      </Animated.View>

      {joke && (
        <View
          style={[
            styles.bubble,
            { width: bubbleWidth, bottom: bottom + SIZE - 8, [left ? 'left' : 'right']: SIZE * 0.55 },
            left ? { borderBottomLeftRadius: 4 } : { borderBottomRightRadius: 4 },
          ]}
        >
          <Pressable onPress={leave} hitSlop={10} style={styles.close} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={18} color="#7A7F87" />
          </Pressable>
          <Text style={styles.who}>{name} dice:</Text>
          <Text style={styles.q}>{joke.q}</Text>
          {joke.open ? (
            <>
              <Text style={styles.a}>{joke.a}</Text>
              <Pressable onPress={tap} style={styles.more}>
                <Text style={styles.moreText}>Un’altra!</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={tap} style={styles.more}>
              <Text style={styles.moreText}>Scopri la risposta</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    paddingRight: 30,
    borderWidth: 2,
    borderColor: SANTA_COLORS.red,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  close: { position: 'absolute', top: 8, right: 8 },
  who: { fontSize: 12, fontWeight: '700', color: SANTA_COLORS.red, marginBottom: 4 },
  q: { fontSize: 15, fontWeight: '600', color: '#2B2F36' },
  a: { fontSize: 15, color: SANTA_COLORS.green, marginTop: 8, fontWeight: '700' },
  more: { alignSelf: 'flex-start', marginTop: 10, backgroundColor: SANTA_COLORS.red, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  moreText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
});
