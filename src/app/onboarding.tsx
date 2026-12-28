// Prima schermata per chi non ha ancora una squadra: 1) cosa fate insieme (Sport o Giochi, poi quale),
// 2) la squadra usa già MambApp? Entro con il codice invito, oppure la creo io (senza codice, fino a 5)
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
import { SportCategory } from '@/lib/sport';
import { Sport, SPORT_LABELS } from '@/lib/types';

type Choice = 'join' | 'create';
type Icon = keyof typeof Ionicons.glyphMap;

// cosa si può scegliere al primo passo (il formato, es. calcio a 5 o a 7, si sceglie dopo)
const OPTIONS: { category: SportCategory; title: string; subtitle: string; icon: Icon; items: { value: Sport; label: string; hint: string }[] }[] = [
  {
    category: 'sport',
    title: 'Sport',
    subtitle: 'Calcio, basket',
    icon: 'football-outline',
    items: [
      { value: 'calcio5', label: 'Calcio', hint: 'a 5, 7, 8 o 11' },
      { value: 'basket5', label: 'Basket', hint: '5 contro 5 o 3x3' },
    ],
  },
  {
    category: 'giochi',
    title: 'Giochi',
    subtitle: 'Carte, biliardo',
    icon: 'layers-outline',
    items: [
      { value: 'briscola', label: 'Briscola', hint: 'gruppo di briscola' },
      { value: 'scopa', label: 'Scopa', hint: 'gruppo di scopa' },
      { value: 'scala40', label: 'Scala 40', hint: 'gruppo di scala 40' },
      { value: 'burraco', label: 'Burraco', hint: 'gruppo di burraco' },
      { value: 'carte', label: 'Giochiamo un po’ a tutto', hint: 'briscola, scopa, scala 40 e burraco: il gioco si sceglie a ogni partita' },
      { value: 'biliardo', label: 'Biliardo', hint: 'pool, all’italiana, goriziana, carambola, snooker' },
    ],
  },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const { profile, signOut } = useAuth();
  const { memberships, reload } = useTeam();
  const pending = memberships.filter((m) => m.status === 'pending');
  // codice di creazione scelto dalle notifiche: compila il modulo "Crea"
  const [codeToUse, setCodeToUse] = useState<{ code: string; teamName: string | null } | null>(null);
  const [category, setCategory] = useState<SportCategory | null>(null);
  const [pick, setPick] = useState<Sport | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);

  async function logout() {
    if (!(await confirmAction('Esci', 'Vuoi uscire dal tuo account?', 'Esci'))) return;
    await signOut();
  }

  const pickLabel = pick ? (pick.startsWith('calcio') ? 'Calcio' : pick.startsWith('basket') ? 'Basket' : SPORT_LABELS[pick]) : '';
  const isGroup = !!pick && !pick.startsWith('calcio') && !pick.startsWith('basket');

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HeaderIcon name="log-out-outline" onPress={logout} /> }} />
      <Title>Ciao {profile?.username ?? ''}!</Title>
      <Text style={{ fontSize: 16, color: colors.text, marginTop: -8, marginBottom: 14 }}>Che bello averti a bordo di MambApp.</Text>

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

      {codeToUse ? (
        // arriva da una notifica con il codice di creazione
        <>
          <CreateTeamForm presetCode={codeToUse.code} presetName={codeToUse.teamName} />
          <Button title="Indietro" variant="ghost" onPress={() => setCodeToUse(null)} />
        </>
      ) : !pick && choice === 'join' ? (
        // ha già un codice invito: entra subito, senza scegliere lo sport
        <>
          <JoinTeamForm />
          <Button title="Indietro" variant="ghost" icon="arrow-back" onPress={() => setChoice(null)} />
        </>
      ) : !pick ? (
        <>
          <Muted style={{ marginBottom: 4 }}>Passo 1 di 2</Muted>
          <Text style={[styles.cardTitle, { fontSize: 18, marginBottom: 10 }]}>Cosa fate insieme?</Text>
          {OPTIONS.map((o) => (
            <View key={o.category}>
              <ChoiceCard
                icon={o.icon}
                title={o.title}
                subtitle={o.subtitle}
                selected={category === o.category}
                onPress={() => setCategory(category === o.category ? null : o.category)}
                color={theme.primary}
              />
              {category === o.category && (
                <View style={{ marginTop: -4, marginBottom: 12, gap: 8 }}>
                  {o.items.map((it) => (
                    <Pressable
                      key={it.value}
                      onPress={() => setPick(it.value)}
                      accessibilityRole="button"
                      style={({ pressed }) => [styles.card, { marginBottom: 0, marginLeft: 16, opacity: pressed ? 0.8 : 1 }]}
                    >
                      <View style={[styles.row, { gap: 10 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle}>{it.label}</Text>
                          <Muted>{it.hint}</Muted>
                        </View>
                        <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ))}
          <Button title="Hai già un codice invito? Entra nella tua squadra" icon="enter-outline" variant="ghost" onPress={() => setChoice('join')} />
        </>
      ) : (
        <>
          <View style={[styles.between, { marginBottom: 4 }]}>
            <Muted>Passo 2 di 2 · {pickLabel}</Muted>
            <Button
              small
              title="Cambia"
              variant="ghost"
              onPress={() => {
                setPick(null);
                setChoice(null);
              }}
            />
          </View>
          <Text style={[styles.cardTitle, { fontSize: 18, marginBottom: 10 }]}>
            {isGroup ? 'Il tuo gruppo usa già MambApp?' : 'La tua squadra usa già MambApp?'}
          </Text>
          <ChoiceCard
            icon="enter-outline"
            title="Sì, voglio entrare"
            subtitle="Chiedi il codice invito a chi gestisce il gruppo e inseriscilo qui."
            selected={choice === 'join'}
            onPress={() => setChoice(choice === 'join' ? null : 'join')}
            color={theme.primary}
          />
          {choice === 'join' && <JoinTeamForm />}
          <ChoiceCard
            icon="add-circle-outline"
            title={isGroup ? 'No, creo io il gruppo' : 'No, creo io la squadra'}
            subtitle="Diventi l’amministratore e inviti le altre persone. Subito, senza codici."
            selected={choice === 'create'}
            onPress={() => setChoice(choice === 'create' ? null : 'create')}
            color={theme.primary}
          />
          {choice === 'create' && <CreateTeamForm key={pick} initialSport={pick} />}
        </>
      )}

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
  icon: Icon;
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
