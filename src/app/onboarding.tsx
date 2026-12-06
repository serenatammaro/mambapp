// Prima schermata per chi non ha ancora una squadra: benvenuto e due scelte chiare
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ContactTeam } from '@/components/ContactTeam';
import { OnboardingNotices } from '@/components/OnboardingNotices';
import { CreateTeamForm, JoinTeamForm } from '@/components/TeamForms';
import { Badge, Button, Card, colors, confirmAction, HeaderIcon, Muted, Screen, styles, Title } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';

type Choice = 'join' | 'create';

export default function OnboardingScreen() {
  const theme = useTheme();
  const { profile, signOut } = useAuth();
  const { memberships, reload } = useTeam();
  const pending = memberships.filter((m) => m.status === 'pending');
  // codice di creazione scelto dalle notifiche: compila il modulo "Crea una nuova squadra"
  const [codeToUse, setCodeToUse] = useState<{ code: string; teamName: string | null } | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const shown: Choice | null = codeToUse ? 'create' : choice;

  async function logout() {
    if (!(await confirmAction('Esci', 'Vuoi uscire dal tuo account?', 'Esci'))) return;
    await signOut();
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HeaderIcon name="log-out-outline" onPress={logout} /> }} />
      <Title>Ciao {profile?.username ?? ''}! ⚽</Title>
      <Text style={{ fontSize: 16, color: colors.text, marginTop: -8, marginBottom: 4 }}>Che bello averti a bordo di MambApp.</Text>
      <Muted style={{ marginBottom: 14 }}>Da qui scegli cosa vuoi fare: entrare nella tua squadra o crearne una nuova.</Muted>

      <OnboardingNotices onUseCode={(code, teamName) => setCodeToUse({ code, teamName })} />

      {pending.length > 0 && (
        <Card>
          <Text style={[styles.cardTitle, { marginBottom: 4 }]}>Richieste in attesa</Text>
          <Muted style={{ marginBottom: 8 }}>Appena l’admin o il mister ti approva, entri nella squadra.</Muted>
          {pending.map((m) => (
            <View key={m.team_id} style={[styles.between, { marginBottom: 10 }]}>
              <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{m.team?.name}</Text>
              <Badge text="In attesa" tone="warning" />
            </View>
          ))}
          <Button title="Aggiorna" variant="secondary" icon="refresh" onPress={reload} small />
        </Card>
      )}

      <Text style={[styles.cardTitle, { marginTop: 6, marginBottom: 8 }]}>Cosa vuoi fare?</Text>
      <ChoiceCard
        icon="people-outline"
        title="Voglio entrare in una squadra"
        subtitle="La tua squadra usa già MambApp? Chiedi il codice invito al tuo amministratore e inseriscilo qui."
        selected={shown === 'join'}
        onPress={() => {
          setCodeToUse(null);
          setChoice(shown === 'join' ? null : 'join');
        }}
        color={theme.primary}
      />
      {shown === 'join' && <JoinTeamForm />}

      <ChoiceCard
        icon="shield-outline"
        title="Voglio creare una nuova squadra"
        subtitle="Diventerai l’amministratore e potrai invitare le altre persone. Serve un codice di creazione: puoi richiederlo qui."
        selected={shown === 'create'}
        onPress={() => {
          if (shown === 'create') {
            setCodeToUse(null);
            setChoice(null);
          } else setChoice('create');
        }}
        color={theme.primary}
      />
      {shown === 'create' && <CreateTeamForm presetCode={codeToUse?.code} presetName={codeToUse?.teamName} />}

      <View style={{ marginTop: 'auto', paddingTop: 24, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'center' }}>
        <Muted style={{ marginTop: 10 }}>Qualcosa non è chiaro?</Muted>
        <Button small title="Come funziona MambApp" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        <Muted style={{ marginTop: 6 }}>Hai un problema?</Muted>
        <ContactTeam context="La tua squadra" />
      </View>
    </Screen>
  );
}

function ChoiceCard({
  icon,
  title,
  subtitle,
  selected,
  onPress,
  color,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  selected: boolean;
  onPress: () => void;
  color: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: selected }}
      style={({ pressed }) => [
        styles.card,
        { borderWidth: selected ? 2 : 1, borderColor: selected ? color : colors.border, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={[styles.row, { gap: 12 }]}>
        <Ionicons name={icon} size={28} color={color} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Muted style={{ marginTop: 2 }}>{subtitle}</Muted>
        </View>
        <Ionicons name={selected ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </View>
    </Pressable>
  );
}
