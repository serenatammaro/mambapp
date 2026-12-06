import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Badge, Button, Card, Empty, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { errorMessage, supabase } from '@/lib/supabase';
import { POSITION_LABELS, roleLabels, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';
import { Avatar } from '@/components/Avatar';
import { TeamInvites } from '@/components/TeamInvites';

export default function RosterScreen() {
  const theme = useTheme();
  const { team, perms } = useCurrentTeam();

  const { data, loading, refreshing, reload } = useData(
    async () =>
      unwrap(
        await supabase.from('team_members').select('*, profile:profiles(id, username, avatar_url)').eq('team_id', team.id),
      ) as TeamMember[],
    [team.id],
  );

  const members = (data ?? [])
    .filter((m) => m.status === 'active')
    .sort((a, b) => (a.jersey_number ?? 999) - (b.jersey_number ?? 999) || (a.profile?.username ?? '').localeCompare(b.profile?.username ?? ''));
  const pending = (data ?? []).filter((m) => m.status === 'pending');

  async function approve(m: TeamMember) {
    const { error } = await supabase.from('team_members').update({ status: 'active' }).eq('team_id', m.team_id).eq('user_id', m.user_id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  async function reject(m: TeamMember) {
    const { error } = await supabase.from('team_members').delete().eq('team_id', m.team_id).eq('user_id', m.user_id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  if (loading) return <Loading />;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {perms.canManageTeam && (
        <Card onPress={perms.isAdmin ? () => router.push('/team-settings') : undefined} style={{ backgroundColor: theme.primaryLight }}>
          <Muted>Codice squadra (uguale per tutti): per entrare in questa squadra. Per sapere chi entra, usa gli inviti personali in fondo.</Muted>
          <Text style={[styles.title, { marginBottom: 0, letterSpacing: 3, color: theme.primary }]} selectable>
            {team.invite_code}
          </Text>
        </Card>
      )}

      {perms.canManageTeam && pending.length > 0 && (
        <>
          <SectionTitle>Richieste di ingresso ({pending.length})</SectionTitle>
          {pending.map((m) => (
            <Card key={m.user_id}>
              <Text style={styles.cardTitle}>{m.profile?.username}</Text>
              <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
                <Button small title="Approva" icon="checkmark" onPress={() => approve(m)} />
                <Button small title="Rifiuta" variant="danger" onPress={() => reject(m)} />
              </View>
            </Card>
          ))}
        </>
      )}

      <SectionTitle>Rosa ({members.length})</SectionTitle>
      {members.length === 0 ? (
        <Empty text="Nessun giocatore" />
      ) : (
        members.map((m) => (
          <Card key={m.user_id} onPress={() => router.push({ pathname: '/member/[id]', params: { id: m.user_id } })}>
            <View style={styles.between}>
              <View style={[styles.row, { gap: 12, flex: 1 }]}>
                <View>
                  <Avatar uri={m.profile?.avatar_url} name={m.profile?.username} size={44} />
                  {m.jersey_number != null && (
                    <View style={[rosterStyles.number, { backgroundColor: theme.secondary }]}>
                      <Text style={[rosterStyles.numberText, { color: theme.onSecondary }]}>{m.jersey_number}</Text>
                    </View>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{m.profile?.username}</Text>
                  <Muted>{m.position ? POSITION_LABELS[m.position] : 'Ruolo non indicato'}</Muted>
                </View>
              </View>
              <View style={{ gap: 4, alignItems: 'flex-end' }}>
                {roleLabels(m, { includePlayer: false }).map((r) => (
                  <Badge key={r} text={r} tone="success" />
                ))}
              </View>
            </View>
          </Card>
        ))
      )}

      {perms.canManageTeam && <TeamInvites teamId={team.id} teamName={team.name} />}
    </Screen>
  );
}

const rosterStyles = {
  // bollino con il numero di maglia, in basso a destra sulla foto
  number: {
    position: 'absolute' as const,
    right: -4,
    bottom: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  numberText: { fontWeight: '700' as const, fontSize: 11 },
};
