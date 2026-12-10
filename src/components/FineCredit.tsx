import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { Card, Muted, styles } from '@/components/ui';
import { formatEuro } from '@/lib/format';
import { useTheme } from '@/hooks/useTheme';

/** Riquadro "Anticipo" con il credito di una persona */
export function CreditCard({ credit, advanced, name }: { credit: number; advanced: number; name?: string }) {
  const theme = useTheme();
  return (
    <Card style={{ backgroundColor: theme.primaryLight }}>
      <View style={styles.between}>
        <View style={[styles.row, { gap: 8, flex: 1 }]}>
          <Ionicons name="wallet-outline" size={20} color={theme.primary} />
          <Text style={[styles.cardTitle, { flex: 1 }]}>{name ? `Anticipo di ${name}` : 'Il tuo anticipo'}</Text>
        </View>
        <Text style={[styles.cardTitle, { color: theme.primary, fontSize: 18 }]}>{formatEuro(credit)}</Text>
      </View>
      <Muted style={{ marginTop: 4 }}>
        Credito ancora da usare. Versati in tutto {formatEuro(advanced)}: le multe vengono scalate da qui.
      </Muted>
    </Card>
  );
}
