// Componenti grafici di base riutilizzati in tutta l'app
import { Ionicons } from '@expo/vector-icons';
import { ComponentRef, createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';

/** Colori neutri fissi. I colori della squadra arrivano da useTheme() */
export const colors = {
  danger: '#C62828',
  dangerLight: '#FDECEC',
  warning: '#B26A00',
  warningLight: '#FFF4E0',
  text: '#1A1A1A',
  muted: '#6B7280',
  border: '#E5E7EB',
  background: '#F5F6F8',
  card: '#FFFFFF',
};

type IconName = keyof typeof Ionicons.glyphMap;

/** Spazio da lasciare visibile sotto il campo attivo (es. per il pulsante Salva) */
const SPACE_BELOW_FOCUSED_INPUT = 70;

/** Qualsiasi elemento nativo di cui si puo' misurare la posizione sullo schermo */
type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };
type RevealInput = (input: Measurable | null | undefined) => void;
/** Permette ai campi di testo di chiedere alla pagina di scorrere sopra la tastiera */
const RevealInputContext = createContext<RevealInput>(() => {});

/**
 * Pagina scorrevole standard. Quando si apre la tastiera aggiunge spazio in fondo
 * e scorre in modo che il campo in cui si scrive resti visibile.
 */
export function Screen({
  children,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  // spazio occupato dalla barra di sistema in basso (tasti Home/Indietro o barra dei gesti)
  const { bottom: systemBarHeight } = useSafeAreaInsets();

  const reveal = useCallback<RevealInput>((input) => {
    // sul web ci pensa il browser (e Keyboard.metrics non esiste)
    if (Platform.OS === 'web' || typeof Keyboard.metrics !== 'function') return;
    const keyboard = Keyboard.metrics();
    if (!input || !keyboard || !scrollRef.current) return;
    input.measureInWindow((_x, y, _w, h) => {
      const overlap = y + h + SPACE_BELOW_FOCUSED_INPUT - keyboard.screenY;
      if (overlap > 0) scrollRef.current?.scrollTo({ y: scrollY.current + overlap, animated: true });
    });
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      // aspetta che lo spazio in fondo sia stato aggiunto, poi scorre fino al campo attivo
      setTimeout(() => reveal(TextInput.State.currentlyFocusedInput() as unknown as Measurable | null), 60);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [reveal]);

  return (
    <RevealInputContext.Provider value={reveal}>
      <ScrollView
        ref={scrollRef}
        style={styles.screen}
        contentContainerStyle={[styles.screenContent, { paddingBottom: 40 + Math.max(keyboardHeight, systemBarHeight) }]}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        refreshControl={
          onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined
        }
      >
        {children}
      </ScrollView>
    </RevealInputContext.Provider>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {right}
    </View>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  small,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  small?: boolean;
}) {
  const t = useTheme();
  const v = {
    primary: { bg: t.primary, fg: t.onPrimary, border: t.primary },
    secondary: { bg: colors.card, fg: t.primary, border: t.primary },
    danger: { bg: colors.card, fg: colors.danger, border: colors.danger },
    ghost: { bg: 'transparent', fg: t.primary, border: 'transparent' },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: v.bg, borderColor: v.border },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon && <Ionicons name={icon} size={small ? 16 : 18} color={v.fg} style={{ marginRight: 6 }} />}
          <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: v.fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const reveal = useContext(RevealInputContext);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={inputRef}
        placeholderTextColor={colors.muted}
        {...props}
        onFocus={(e) => {
          props.onFocus?.(e);
          // se la tastiera e' gia' aperta (passaggio tra campi) scorre subito
          setTimeout(() => reveal(inputRef.current as unknown as Measurable | null), 250);
        }}
        style={[styles.input, props.multiline && { minHeight: 90, textAlignVertical: 'top' }, props.style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Card({
  children,
  onPress,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  );
}

export function Badge({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'success' | 'danger' | 'warning' }) {
  const theme = useTheme();
  const t = {
    neutral: { bg: colors.border, fg: colors.text },
    success: { bg: theme.primaryLight, fg: theme.primary },
    danger: { bg: colors.dangerLight, fg: colors.danger },
    warning: { bg: colors.warningLight, fg: colors.warning },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Text style={[styles.badgeText, { color: t.fg }]}>{text}</Text>
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useTheme();
  return (
    <View style={styles.segmented}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          style={[styles.segment, value === o.value && { backgroundColor: t.primary }]}
        >
          <Text style={[styles.segmentText, value === o.value && { color: t.onPrimary }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Empty({ text, icon = 'file-tray-outline' }: { text: string; icon?: IconName }) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={36} color={colors.muted} />
      <Muted style={{ marginTop: 8, textAlign: 'center' }}>{text}</Muted>
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator size="large" color={t.primary} />
    </View>
  );
}

export function HeaderIcon({ name, onPress, badge }: { name: IconName; onPress: () => void; badge?: number }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={10} style={{ paddingHorizontal: 8 }}>
      <Ionicons name={name} size={24} color={t.onPrimary} />
      {badge ? (
        <View style={styles.dot}>
          <Text style={styles.dotText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Messaggio di avviso compatibile con web e mobile */
export function showMessage(title: string, message?: string) {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

/** Richiesta di conferma compatibile con web e mobile */
export function confirmAction(title: string, message: string, confirmText = 'Conferma'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: { flexGrow: 1, padding: 16, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' },
  title: { fontSize: 26, fontWeight: '700', color: colors.text, marginBottom: 16 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, marginBottom: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { borderRadius: 10, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center', borderWidth: 1.5, marginVertical: 5 },
  buttonSmall: { paddingVertical: 7, paddingHorizontal: 12, marginVertical: 0 },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: colors.text,
  },
  error: { color: colors.danger, fontSize: 13, marginTop: 4 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  badge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  segmented: { flexDirection: 'row', backgroundColor: colors.border, borderRadius: 10, padding: 3, marginBottom: 14 },
  segment: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  segmentText: { fontWeight: '600', color: colors.text, fontSize: 14 },
  empty: { alignItems: 'center', padding: 30 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  dot: {
    position: 'absolute',
    right: 2,
    top: -4,
    backgroundColor: colors.danger,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  dotText: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
