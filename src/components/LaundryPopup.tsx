// La "lavatrice": compare sopra lo schermo quando si apre la notifica della lavandaia.
// Disegno originale animato (cestello che gira, bolle), messaggio con i giorni e un suonino.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { formatLaundryDay, hideLaundryPopup, LAUNDRY_REMINDER, LaundryPopupInfo, useLaundryPopup } from '@/lib/laundry';
import { playSound } from '@/lib/sounds';

const native = Platform.OS !== 'web';
const BLUE = '#1E88E5';
const BLUE_LIGHT = '#E3F2FD';
const MACHINE = 160;
/** cestello: centro e raggio dentro il disegno da 160 */
const DRUM = { x: 80, y: 92, r: 38 };

/** corpo della lavatrice con faccina (fermo) */
function MachineBody() {
  return (
    <Svg width={MACHINE} height={MACHINE} viewBox="0 0 160 160">
      {/* piedini */}
      <Rect x="28" y="148" width="18" height="8" rx="3" fill="#90A4AE" />
      <Rect x="114" y="148" width="18" height="8" rx="3" fill="#90A4AE" />
      {/* corpo */}
      <Rect x="18" y="8" width="124" height="144" rx="18" fill="#FFFFFF" stroke="#B0BEC5" strokeWidth={3} />
      {/* pannello comandi */}
      <Rect x="18" y="8" width="124" height="34" rx="18" fill="#ECEFF1" />
      <Rect x="18" y="26" width="124" height="16" fill="#ECEFF1" />
      <Circle cx="118" cy="25" r="9" fill={BLUE} />
      <Circle cx="118" cy="25" r="3" fill="#FFFFFF" />
      <Rect x="34" y="20" width="40" height="10" rx="5" fill="#CFD8DC" />
      {/* occhietti e sorriso sul pannello */}
      <Circle cx="88" cy="22" r="2.6" fill="#37474F" />
      <Circle cx="98" cy="22" r="2.6" fill="#37474F" />
      <Path d="M87 29 Q93 34 99 29" stroke="#37474F" strokeWidth={2} fill="none" strokeLinecap="round" />
      {/* oblò */}
      <Circle cx={DRUM.x} cy={DRUM.y} r={DRUM.r + 10} fill="#CFD8DC" />
      <Circle cx={DRUM.x} cy={DRUM.y} r={DRUM.r + 3} fill="#FFFFFF" />
    </Svg>
  );
}

/** cestello con divise e schiuma (gira) */
function Drum() {
  const d = DRUM.r * 2;
  return (
    <Svg width={d} height={d} viewBox="0 0 76 76">
      <Circle cx="38" cy="38" r="38" fill="#BBDEFB" />
      {/* acqua e schiuma */}
      <Path d="M0 44 Q10 38 19 44 T38 44 T57 44 T76 44 L76 76 L0 76 Z" fill="#64B5F6" />
      <Circle cx="14" cy="42" r="6" fill="#FFFFFF" />
      <Circle cx="26" cy="40" r="5" fill="#FFFFFF" />
      <Circle cx="50" cy="41" r="6" fill="#FFFFFF" />
      {/* una maglietta */}
      <Path d="M24 18 L32 14 Q38 18 44 14 L52 18 L48 26 L45 24 L45 36 L31 36 L31 24 L28 26 Z" fill="#E53935" />
      {/* un calzettone */}
      <Path d="M54 48 L60 48 L60 62 Q60 68 54 68 L46 68 Q44 64 48 62 L54 62 Z" fill="#FDD835" />
      {/* riflesso del vetro */}
      <Path d="M14 18 Q22 8 34 6" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.7} />
    </Svg>
  );
}

function Bubble({ delay, x, size }: { delay: number; x: number; size: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(t, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: native }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [t, delay]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        top: 60,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: '#90CAF9',
        backgroundColor: 'rgba(227,242,253,0.7)',
        opacity: t.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -90] }) }],
      }}
    />
  );
}

function WashingMachine({ still }: { still: boolean }) {
  const [spin] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: native }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: native }),
        Animated.timing(shake, { toValue: -1, duration: 180, useNativeDriver: native }),
        Animated.timing(shake, { toValue: 0, duration: 90, useNativeDriver: native }),
        Animated.delay(500),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [spin, shake, still]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const rock = shake.interpolate({ inputRange: [-1, 1], outputRange: ['-2deg', '2deg'] });
  return (
    <View style={{ width: MACHINE + 60, height: MACHINE, alignItems: 'center' }}>
      {!still && (
        <>
          <Bubble delay={0} x={20} size={16} />
          <Bubble delay={700} x={186} size={12} />
          <Bubble delay={1300} x={36} size={10} />
          <Bubble delay={400} x={168} size={18} />
        </>
      )}
      <Animated.View style={{ width: MACHINE, height: MACHINE, transform: [{ rotate: rock }] }}>
        <MachineBody />
        <Animated.View
          style={{ position: 'absolute', left: DRUM.x - DRUM.r, top: DRUM.y - DRUM.r, borderRadius: DRUM.r, overflow: 'hidden', transform: [{ rotate }] }}
        >
          <Drum />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function PopupCard({ info }: { info: LaundryPopupInfo }) {
  const [pop] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion, () => undefined);
    Animated.spring(pop, { toValue: 1, friction: 6, tension: 60, useNativeDriver: native }).start();
    playSound('washer');
  }, [pop]);
  const mine = !info.otherName;
  return (
    <Animated.View
      style={[styles.card, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}
    >
      <Pressable onPress={hideLaundryPopup} hitSlop={10} style={styles.close} accessibilityLabel="Chiudi">
        <Ionicons name="close" size={22} color="#78909C" />
      </Pressable>
      <WashingMachine still={reduceMotion} />
      <Text style={styles.kicker}>Lavandaia · {info.teamName}</Text>
      <Text style={styles.title}>{mine ? 'Tocca a te!' : `Tocca a ${info.otherName}!`}</Text>
      <Text style={styles.text}>
        {mine ? 'Sei di turno per il bucato della squadra.' : `${info.otherName} è di turno per il bucato della squadra.`}
      </Text>
      <View style={[styles.note, { marginTop: 14 }]}>
        <Ionicons name="flower-outline" size={20} color="#AD1457" />
        <Text style={styles.noteText}>{LAUNDRY_REMINDER}</Text>
      </View>
      {!!info.note && (
        <View style={styles.extra}>
          <Ionicons name="chatbubble-ellipses-outline" size={18} color="#5D4037" />
          <Text style={styles.extraText}>{info.note}</Text>
        </View>
      )}
      <View style={[styles.box, { marginTop: 10 }]}>
        <View style={styles.line}>
          <Ionicons name="basket-outline" size={20} color={BLUE} />
          <Text style={styles.lineText}>
            Ritiro delle divise: <Text style={styles.bold}>{formatLaundryDay(info.pickup)}</Text>
          </Text>
        </View>
        <View style={styles.line}>
          <Ionicons name="shirt-outline" size={20} color={BLUE} />
          <Text style={styles.lineText}>
            Riconsegna pulite: <Text style={styles.bold}>{formatLaundryDay(info.ret)}</Text>
          </Text>
        </View>
      </View>
      <Pressable onPress={hideLaundryPopup} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>{mine ? 'Ci penso io!' : 'Ok'}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** da mettere una volta nel layout principale */
export function LaundryPopupHost() {
  const info = useLaundryPopup();
  return (
    <Modal visible={!!info} transparent animationType="fade" onRequestClose={hideLaundryPopup}>
      <View style={styles.backdrop}>{info && <PopupCard info={info} />}</View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(16,24,40,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    paddingTop: 16,
    alignItems: 'center',
    borderWidth: 3,
    borderColor: BLUE,
  },
  close: { position: 'absolute', top: 12, right: 12, zIndex: 2 },
  kicker: { marginTop: 8, color: BLUE, fontWeight: '700', fontSize: 13 },
  title: { fontSize: 26, fontWeight: '800', color: '#263238', marginTop: 2 },
  text: { fontSize: 16, color: '#455A64', textAlign: 'center', marginTop: 4 },
  box: { alignSelf: 'stretch', backgroundColor: BLUE_LIGHT, borderRadius: 14, padding: 12, marginTop: 14, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lineText: { flex: 1, fontSize: 15, color: '#263238' },
  bold: { fontWeight: '800' },
  note: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FCE4EC', borderRadius: 14, padding: 12, marginTop: 10 },
  extra: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF8E1', borderRadius: 14, padding: 12, marginTop: 8 },
  extraText: { flex: 1, fontSize: 15, color: '#4E342E' },
  noteText: { flex: 1, fontSize: 15, color: '#880E4F', fontStyle: 'italic', fontWeight: '600' },
  button: { marginTop: 16, backgroundColor: BLUE, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 28 },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
