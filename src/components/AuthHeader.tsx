import { Text, View } from 'react-native';
import { BrandLogo } from './brand/BrandLogo';
import { Muted, styles } from './ui';

export function AuthHeader({ subtitle }: { subtitle: string }) {
  return (
    <View style={{ alignItems: 'center', marginTop: 40, marginBottom: 28 }}>
      <BrandLogo size={130} />
      <Text style={[styles.title, { marginTop: 14, marginBottom: 4 }]}>MambApp</Text>
      <Muted>{subtitle}</Muted>
    </View>
  );
}
