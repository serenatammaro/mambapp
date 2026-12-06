// Foto profilo rotonda; se manca, le iniziali nei colori della squadra
import { Image, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { colors } from './ui';

export function Avatar({ uri, name, size = 40 }: { uri?: string | null; name?: string | null; size?: number }) {
  const theme = useTheme();
  const frame = { width: size, height: size, borderRadius: size / 2 };
  if (uri) return <Image source={{ uri }} style={[frame, { backgroundColor: colors.border }]} resizeMode="cover" />;
  const initials = (name ?? '?').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  return (
    <View style={[frame, { backgroundColor: theme.secondary, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: theme.onSecondary, fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}
