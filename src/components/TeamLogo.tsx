// Logo della squadra (immagine o iniziali) e selettore per caricarlo
import { Image, Text, View } from 'react-native';
import { buildTheme } from '@/lib/theme';
import { Button, colors, Muted, styles } from './ui';

/** Mostra il logo; se manca, un cerchio con le iniziali nei colori della squadra */
export function TeamLogo({
  uri,
  name,
  teamColors,
  size = 56,
}: {
  uri?: string | null;
  name: string;
  teamColors?: string[];
  size?: number;
}) {
  const t = buildTheme(teamColors);
  const frame = { width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: colors.card };
  if (uri) return <Image source={{ uri }} style={[frame, { backgroundColor: colors.card }]} resizeMode="cover" />;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <View style={[frame, { backgroundColor: t.secondary, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: t.onSecondary, fontWeight: '800', fontSize: size * 0.36 }}>{initials || '?'}</Text>
    </View>
  );
}

/** Riquadro per scegliere/cambiare/rimuovere il logo */
export function LogoField({
  uri,
  name,
  teamColors,
  busy,
  onPick,
  onRemove,
}: {
  uri?: string | null;
  name: string;
  teamColors: string[];
  busy?: boolean;
  onPick: () => void;
  onRemove?: () => void;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>Logo della squadra (facoltativo)</Text>
      <View style={[styles.row, { gap: 14 }]}>
        <TeamLogo uri={uri} name={name || '?'} teamColors={teamColors} size={72} />
        <View style={{ flex: 1, gap: 6 }}>
          <Button small title={uri ? 'Cambia logo' : 'Carica logo'} icon="image-outline" variant="secondary" onPress={onPick} loading={busy} />
          {uri && onRemove ? <Button small title="Rimuovi" variant="ghost" onPress={onRemove} /> : null}
        </View>
      </View>
      <Muted style={{ marginTop: 6, fontSize: 12 }}>Immagine quadrata, verrà ridotta automaticamente.</Muted>
    </View>
  );
}
