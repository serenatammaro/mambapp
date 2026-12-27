// Fino al 26 dicembre: Babbo Natale o una renna che ogni tanto si affacciano dal bordo dello schermo.
// Toccandoli raccontano una battuta di Natale, come quelle dei "cracker": prima la domanda, poi la risposta.
// Dal 27 dicembre al 2 gennaio: mini fuochi d'artificio che si alternano a un segno zodiacale
// con un oroscopo (inventato) per il nuovo anno. Dal 3 al 6 gennaio: la Befana, con le sue battute.
// Non compaiono se il telefono ha attivo "Riduci movimento".
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect, Text as SvgText } from 'react-native-svg';
import { comingYear, festivePeriod, isWinterSeason, SANTA_COLORS } from '@/lib/santa';
import { playSound } from '@/lib/sounds';

const SIZE = 92;
const native = Platform.OS !== 'web';
/** prima visita dopo 20–60 s, poi una ogni 3–6 minuti */
const firstDelay = () => 20_000 + Math.random() * 40_000;
const nextDelay = () => 180_000 + Math.random() * 180_000;
/** quanto resta affacciato se nessuno lo tocca */
const STAY = 9_000;

type Who = 'santa' | 'reindeer' | 'zodiac' | 'fireworks' | 'befana';

const NIGHT = '#1B2A4A';
const GOLD = '#E0B43A';
/** quanto durano i fuochi d'artificio */
const FIREWORKS_MS = 3_800;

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

/** Battute della Befana (dal 3 al 6 gennaio) */
export const BEFANA_JOKES: { q: string; a: string }[] = [
  { q: 'Perché la Befana non gioca mai in porta?', a: 'Preferisce volare sulla fascia… con la scopa.' },
  { q: 'Cosa mette la Befana nella calza del mister?', a: 'Un fischietto nuovo e tanta pazienza.' },
  { q: 'Perché la Befana arriva sempre puntuale?', a: 'Con la scopa non trova mai traffico.' },
  { q: 'Che voto dà la Befana a chi salta gli allenamenti?', a: 'Carbone. Tanto carbone.' },
  { q: 'Qual è lo sport preferito della Befana?', a: 'Il volo… e la pulizia dei camini.' },
  { q: 'Perché la Befana ha le scarpe rotte?', a: 'Troppe corse per consegnare tutte le calze in una notte.' },
  { q: 'Cosa dice la Befana a fine giro?', a: '“L’Epifania tutte le feste porta via: ci vediamo al prossimo allenamento!”' },
  { q: 'Perché la Befana non perde mai a scopa?', a: 'Con la scopa ci è nata.' },
  { q: 'Cosa mette la Befana nella calza di chi paga le multe in tempo?', a: 'Cioccolatini. E un applauso dall’esattore.' },
  { q: 'Perché la Befana porta il fazzoletto in testa?', a: 'Per non spettinarsi a tutta velocità.' },
];

/** Befana (disegno originale): cappello a punta, fazzoletto, naso lungo e sorriso */
function BefanaFace({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* scopa dietro */}
      <Path d="M14 92 L84 20" stroke="#8D6E63" strokeWidth={4} strokeLinecap="round" />
      <Path d="M8 98 L22 84 M4 92 L18 80 M12 100 L26 88" stroke="#C8A165" strokeWidth={3} strokeLinecap="round" />
      {/* cappello a punta */}
      <Path d="M30 40 L54 4 L68 40 Z" fill="#3E2C5A" />
      <Rect x="22" y="37" width="56" height="8" rx="4" fill="#3E2C5A" />
      <Circle cx="54" cy="6" r="3" fill={GOLD} />
      {/* fazzoletto */}
      <Path d="M26 46 Q50 38 74 46 L72 60 Q50 54 28 60 Z" fill="#C0392B" />
      <Circle cx="40" cy="50" r="1.6" fill="#FFFFFF" />
      <Circle cx="58" cy="49" r="1.6" fill="#FFFFFF" />
      {/* viso */}
      <Ellipse cx="50" cy="66" rx="19" ry="18" fill="#F5CBA7" />
      {/* capelli grigi ai lati */}
      <Path d="M30 58 Q24 72 30 82 L34 70 Z" fill="#B0BEC5" />
      <Path d="M70 58 Q76 72 70 82 L66 70 Z" fill="#B0BEC5" />
      {/* occhi, naso lungo, guance e sorriso */}
      <Circle cx="43" cy="62" r="2.4" fill="#2B2F36" />
      <Circle cx="57" cy="62" r="2.4" fill="#2B2F36" />
      <Path d="M50 63 Q53 70 58 74 Q52 74 49 70 Z" fill="#E59866" />
      <Circle cx="38" cy="70" r="3.5" fill="#F1948A" opacity={0.7} />
      <Circle cx="62" cy="70" r="3.5" fill="#F1948A" opacity={0.7} />
      <Path d="M42 78 Q50 83 58 78" stroke="#B03A2E" strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

/** Oroscopo inventato per il nuovo anno: un segno a caso a ogni visita ({y} = l'anno che arriva) */
export const HOROSCOPE: { sign: string; symbol: string; text: string }[] = [
  { sign: 'Ariete', symbol: '♈', text: 'Nel {y} partirai in quarta: ricordati però di riscaldarti prima.' },
  { sign: 'Toro', symbol: '♉', text: 'Testardaggine da vendere: nel {y} non mollerai nemmeno un pallone.' },
  { sign: 'Gemelli', symbol: '♊', text: 'Due idee per volta, come sempre: nel {y} almeno una sarà geniale.' },
  { sign: 'Cancro', symbol: '♋', text: 'Nel {y} la squadra sarà la tua seconda famiglia. Forse anche la prima.' },
  { sign: 'Leone', symbol: '♌', text: 'Il {y} ti vuole al centro della scena: occhio a non dimenticare il passaggio.' },
  { sign: 'Vergine', symbol: '♍', text: 'Nel {y} metterai in ordine tutto, anche la borsa da allenamento. Forse.' },
  { sign: 'Bilancia', symbol: '♎', text: 'Equilibrio perfetto nel {y}: tante vittorie e solo qualche multa.' },
  { sign: 'Scorpione', symbol: '♏', text: 'Nel {y} colpirai quando nessuno se lo aspetta. Gli avversari sono avvisati.' },
  { sign: 'Sagittario', symbol: '♐', text: 'Mira infallibile nel {y}: dal tiro libero alla briscola, non ne sbagli una.' },
  { sign: 'Capricorno', symbol: '♑', text: 'Il {y} premia chi non salta mai un allenamento. Cioè proprio tu.' },
  { sign: 'Acquario', symbol: '♒', text: 'Nel {y} avrai l’idea che cambia la squadra. Scrivila in bacheca!' },
  { sign: 'Pesci', symbol: '♓', text: 'Nel {y} nuoterai controcorrente e arriverai prima di tutti al terzo tempo.' },
];

/** Segno zodiacale in un medaglione notturno con le stelline (disegno originale) */
function ZodiacFace({ size, symbol }: { size: number; symbol: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx="50" cy="50" r="40" fill={NIGHT} stroke={GOLD} strokeWidth={4} />
      <Circle cx="27" cy="30" r="2" fill={GOLD} />
      <Circle cx="74" cy="26" r="1.6" fill="#FFFFFF" />
      <Circle cx="78" cy="70" r="2" fill={GOLD} />
      <Circle cx="24" cy="72" r="1.5" fill="#FFFFFF" />
      {/* \uFE0E: il simbolo come testo, non come emoji colorata */}
      <SvgText x="50" y="64" fontSize="40" fontWeight="700" fill={GOLD} textAnchor="middle">
        {symbol + '\uFE0E'}
      </SvgText>
    </Svg>
  );
}

const SPARK_COLORS = ['#F9D648', '#FF6B6B', '#5BC0EB', '#9BE564', '#E36BFF'];

/** Un fuoco d'artificio: raggi che si aprono e svaniscono */
function Burst({ x, y, color, delay, size }: { x: number; y: number; color: string; delay: number; size: number }) {
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.sequence([Animated.delay(delay), Animated.timing(p, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: native })]);
    anim.start();
    return () => anim.stop();
  }, [p, delay]);
  const scale = p.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] });
  const opacity = p.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const rays = Array.from({ length: 12 }, (_, i) => (i * Math.PI * 2) / 12);
  return (
    <Animated.View style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, opacity, transform: [{ scale }] }}>
      <Svg width={size} height={size} viewBox="-50 -50 100 100">
        {rays.map((a, i) => (
          <Path
            key={i}
            d={`M${Math.cos(a) * 14} ${Math.sin(a) * 14} L${Math.cos(a) * 40} ${Math.sin(a) * 40}`}
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
          />
        ))}
        {rays.map((a, i) => (
          <Circle key={`d${i}`} cx={Math.cos(a + 0.26) * 46} cy={Math.sin(a + 0.26) * 46} r={2.5} fill={color} />
        ))}
        <Circle cx={0} cy={0} r={5} fill="#FFFFFF" />
      </Svg>
    </Animated.View>
  );
}

/** Mini fuochi d'artificio sopra la barra in basso (decorazione, non intercetta i tocchi) */
function Fireworks({ bottom, width, seed }: { bottom: number; width: number; seed: number }) {
  const bursts = Array.from({ length: 5 }, (_, i) => {
    const r = (k: number) => {
      const v = Math.sin(seed * 0.001 + i * 12.9898 + k * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    return { x: 30 + r(1) * (width - 60), y: r(2) * 170, color: SPARK_COLORS[i % SPARK_COLORS.length], delay: i * 450 + r(3) * 250, size: 70 + r(4) * 50 };
  });
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: bottom + 10, height: 240 }}>
      {bursts.map((b, i) => (
        <Burst key={i} {...b} />
      ))}
    </View>
  );
}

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

/**
 * `active` = le schede principali sono in primo piano. Se sopra c'e' un'altra pagina (es. "Le tue squadre")
 * la visita si rimanda: prima le campanelle suonavano ma Babbo Natale restava nascosto sotto la pagina.
 */
export function XmasVisitor({ bottom = 70, active = true }: { bottom?: number; active?: boolean }) {
  const { width } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [visit, setVisit] = useState<{ who: Who; side: 'left' | 'right'; key: number; sign: number } | null>(null);
  const [joke, setJoke] = useState<{ q: string; a: string; open: boolean } | null>(null);
  const [slide] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastJoke = useRef(-1);
  // a Capodanno la prima visita è un segno zodiacale, poi si alternano
  const lastWho = useRef<Who | null>('fireworks');
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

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
    const wait = (ms: number) => {
      timer.current = setTimeout(() => {
        if (!isWinterSeason()) return;
        // pagina coperta o app in background: si riprova fra poco, senza suonare
        if (!activeRef.current || AppState.currentState !== 'active') return wait(15_000);
        setJoke(null);
        // a Capodanno si alternano fuochi d'artificio e segni zodiacali
        const period = festivePeriod();
        const who: Who =
          period === 'newyear'
            ? lastWho.current === 'fireworks'
              ? 'zodiac'
              : 'fireworks'
            : period === 'epiphany'
              ? 'befana'
              : Math.random() < 0.5
                ? 'santa'
                : 'reindeer';
        lastWho.current = who;
        const sign = Math.floor(Math.random() * HOROSCOPE.length);
        setVisit({ who, side: Math.random() < 0.5 ? 'left' : 'right', key: Date.now(), sign });
      }, ms);
    };
    wait(delay);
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
    if (reduceMotion !== false || !isWinterSeason()) return;
    schedule(firstDelay());
    return clear;
  }, [reduceMotion, schedule]);

  // entrata, dondolio e uscita automatica
  useEffect(() => {
    if (!visit) return;
    if (visit.who === 'fireworks') {
      // i fuochi si accendono (pum!) e spariscono da soli, poi la prossima visita
      playSound('fireworks', 0.5);
      clear();
      timer.current = setTimeout(() => {
        setVisit(null);
        schedule(nextDelay());
      }, FIREWORKS_MS);
      return;
    }
    slide.setValue(0);
    playSound(visit.who === 'zodiac' ? 'sparkle' : 'bells');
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
  }, [visit, slide, bob, leave, schedule]);

  // se sopra si apre un'altra pagina mentre e' affacciato non si vede (se ne va da solo poco dopo)
  if (!visit || !active) return null;
  if (visit.who === 'fireworks') return <Fireworks bottom={bottom} width={width} seed={visit.key} />;

  const left = visit.side === 'left';
  const hidden = left ? -SIZE - 10 : SIZE + 10;
  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [hidden, 0] });
  const rotate = bob.interpolate({ inputRange: [0, 1], outputRange: left ? ['8deg', '18deg'] : ['-8deg', '-18deg'] });
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });

  function tap() {
    // se lo lasciano li', dopo un po' se ne va da solo
    clear();
    timer.current = setTimeout(leave, 45_000);
    if (visit!.who === 'zodiac') {
      // primo tocco: l'oroscopo del segno affacciato; poi "Un altro segno"
      let sign = visit!.sign;
      if (joke) {
        sign = (sign + 1 + Math.floor(Math.random() * (HOROSCOPE.length - 1))) % HOROSCOPE.length;
        setVisit({ ...visit!, sign });
      }
      const h = HOROSCOPE[sign];
      return setJoke({ q: `${h.symbol}\uFE0E ${h.sign}`, a: h.text.replace('{y}', String(comingYear())), open: true });
    }
    if (joke && !joke.open) return setJoke({ ...joke, open: true });
    const list = visit!.who === 'befana' ? BEFANA_JOKES : JOKES;
    let i = Math.floor(Math.random() * list.length);
    if (i === lastJoke.current) i = (i + 1) % list.length;
    lastJoke.current = i;
    setJoke({ ...list[i], open: false });
  }

  const zodiac = visit.who === 'zodiac';
  const befana = visit.who === 'befana';
  const name = visit.who === 'santa' ? 'Babbo Natale' : zodiac ? HOROSCOPE[visit.sign].sign : befana ? 'La Befana' : 'La renna';
  const accent = zodiac ? NIGHT : befana ? '#3E2C5A' : SANTA_COLORS.red;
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
          accessibilityLabel={zodiac ? `${name}: tocca per l’oroscopo del ${comingYear()}` : `${name}: tocca per una battuta${befana ? '' : ' di Natale'}`}
          hitSlop={8}
        >
          {zodiac ? (
            <ZodiacFace size={SIZE} symbol={HOROSCOPE[visit.sign].symbol} />
          ) : befana ? (
            <BefanaFace size={SIZE} />
          ) : visit.who === 'santa' ? (
            <SantaFace size={SIZE} />
          ) : (
            <ReindeerFace size={SIZE} />
          )}
        </Pressable>
      </Animated.View>

      {joke && (
        <View
          style={[
            styles.bubble,
            { width: bubbleWidth, bottom: bottom + SIZE - 8, [left ? 'left' : 'right']: SIZE * 0.55, borderColor: accent },
            left ? { borderBottomLeftRadius: 4 } : { borderBottomRightRadius: 4 },
          ]}
        >
          <Pressable onPress={leave} hitSlop={10} style={styles.close} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={18} color="#7A7F87" />
          </Pressable>
          <Text style={[styles.who, { color: accent }]}>{zodiac ? `Oroscopo (inventato) del ${comingYear()}` : `${name} dice:`}</Text>
          <Text style={styles.q}>{joke.q}</Text>
          {joke.open ? (
            <>
              <Text style={[styles.a, zodiac && { color: '#8A6D1A' }]}>{joke.a}</Text>
              <Pressable onPress={tap} style={[styles.more, { backgroundColor: accent }]}>
                <Text style={styles.moreText}>{zodiac ? 'Un altro segno' : 'Un’altra!'}</Text>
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
