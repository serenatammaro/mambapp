import { Text, View } from 'react-native';
import { BrandLogo } from './brand/BrandLogo';
import { colors, Muted, styles } from './ui';

/** Logo, nome e sottotitolo delle schermate di accesso; il motto compare solo dove serve (es. login) */
export function AuthHeader({ subtitle, showMotto = false }: { subtitle: string; showMotto?: boolean }) {
  return (
    <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 28 }}>
      <BrandLogo size={130} />
      <Text style={[styles.title, { marginTop: 14, marginBottom: 4 }]}>MambApp</Text>
      {showMotto && (
        <Text style={{ color: colors.muted, fontStyle: 'italic', textAlign: 'center', marginBottom: 10, lineHeight: 20 }}>
          Inspired by women’s sport.{'\n'}Built by players, for players.
        </Text>
      )}
      <Muted>{subtitle}</Muted>
    </View>
  );
}
