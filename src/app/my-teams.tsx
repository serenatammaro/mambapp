// "Le tue squadre": la prima pagina dopo l'accesso. Si sceglie in quale squadra entrare
// e, sotto, si puo' creare una nuova squadra (con richiesta del codice) o entrare in un'altra.
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ContactTeam } from '@/components/ContactTeam';
import { CreateTeamForm, JoinTeamForm } from '@/components/TeamForms';
import { TeamLogo } from '@/components/TeamLogo';
import { Badge, Button, colors, HeaderIcon, Muted, Screen, SectionTitle, styles, Title } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { buildTheme } from '@/lib/theme';
import { groupBySport } from '@/lib/sport';
import { roleLabels, SPORT_LABELS, TeamMember } from '@/lib/types';

type Open = 'create' | 'join' | null;

export default function MyTeamsScreen() {
  const { profile } = useAuth();
  const { memberships, current, selectTeam, reload } = useTeam();
  const [open, setOpen] = useState<Open>(null);
  const [refreshing, setRefreshing] = useState(false);
  const list = memberships.filter((m) => m.team);

  function enter(m: TeamMember) {
    selectTeam(m.team_id);
    router.replace('/');
  }

  async function refresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Stack.Screen options={{ headerRight: () => <HeaderIcon name="person-circle-outline" onPress={() => router.push('/profile')} /> }} />
      <Title>Ciao {profile?.username ?? ''}!</Title>
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>
        {list.length > 1 ? 'Scegli la squadra in cui entrare.' : 'Tocca la squadra per entrare.'}
      </Muted>

      {/* squadre di sport diversi: una sezione per sport */}
      {groupBySport(list).map((g, _i, groups) => (
        <View key={g.family}>
          {groups.length > 1 && <SectionTitle>{g.label}</SectionTitle>}
          {g.items.map((m) => (
            <TeamCard key={m.team_id} m={m} selected={m.team_id === current?.team_id && list.length > 1} onPress={() => enter(m)} />
          ))}
        </View>
      ))}

      <SectionTitle>Vuoi creare una nuova squadra?</SectionTitle>
      <Muted style={{ marginBottom: 10 }}>
        Diventerai l’amministratore. Serve un codice di creazione: se non ce l’hai, puoi richiederlo qui sotto.
      </Muted>
      <Button
        title={open === 'create' ? 'Chiudi' : 'Crea una squadra o richiedi il codice'}
        icon={open === 'create' ? 'chevron-up' : 'add-circle-outline'}
        variant="secondary"
        onPress={() => setOpen(open === 'create' ? null : 'create')}
      />
      {open === 'create' && <CreateTeamForm onDone={() => router.replace('/')} />}

      <Button
        title={open === 'join' ? 'Chiudi' : 'Ho un codice invito per un’altra squadra'}
        icon={open === 'join' ? 'chevron-up' : 'enter-outline'}
        variant="ghost"
        onPress={() => setOpen(open === 'join' ? null : 'join')}
      />
      {open === 'join' && <JoinTeamForm onDone={() => setOpen(null)} />}

      <View style={{ marginTop: 'auto', paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'center' }}>
        <Muted style={{ marginTop: 10 }}>Qualcosa non è chiaro?</Muted>
        <Button small title="Come funziona MambApp" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        <Muted style={{ marginTop: 6 }}>Hai un problema o un suggerimento?</Muted>
        <ContactTeam context="Le tue squadre" />
      </View>
    </Screen>
  );
}

/** Scheda della squadra nei suoi colori: logo, nome, tipo di calcio e ruoli */
function TeamCard({ m, selected, onPress }: { m: TeamMember; selected: boolean; onPress: () => void }) {
  const team = m.team!;
  const t = buildTheme(team.colors);
  const pending = m.status === 'pending';
  const roles = roleLabels(m);
  return (
    <Pressable
      onPress={pending ? undefined : onPress}
      disabled={pending}
      accessibilityRole="button"
      accessibilityLabel={`Entra in ${team.name}`}
      style={({ pressed }) => [
        styles.card,
        { padding: 0, overflow: 'hidden', borderWidth: selected ? 2 : 1, borderColor: selected ? t.primary : colors.border, opacity: pressed ? 0.85 : pending ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.row, { gap: 12, padding: 14, backgroundColor: t.primary }]}>
        <TeamLogo uri={team.logo_url} name={team.name} teamColors={team.colors} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.onPrimary, fontSize: 18, fontWeight: '800' }}>{team.name}</Text>
          <Text style={{ color: t.onPrimary, opacity: 0.85, marginTop: 2 }}>{SPORT_LABELS[team.sport]}</Text>
        </View>
        {!pending && <Ionicons name="chevron-forward" size={22} color={t.onPrimary} />}
      </View>
      <View style={[styles.row, { gap: 6, padding: 12, flexWrap: 'wrap' }]}>
        {(team.colors ?? []).map((c) => (
          <View key={c} style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: c, borderWidth: 1, borderColor: colors.border }} />
        ))}
        <View style={{ flex: 1 }} />
        {pending ? <Badge text="In attesa di approvazione" tone="warning" /> : <Badge text={roles.join(' · ') || 'Membro'} tone="success" />}
      </View>
    </Pressable>
  );
}
