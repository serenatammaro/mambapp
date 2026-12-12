import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Button, Card, colors, Empty, Loading, Muted, Screen, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { formatDateTime } from '@/lib/format';
import { openLaundryDraw } from '@/lib/laundry';
import { supabase } from '@/lib/supabase';
import { AppNotification } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';
import { useTeam } from '@/hooks/useTeam';

const ICONS = {
  fine: 'cash-outline',
  announcement: 'megaphone-outline',
  event: 'calendar-outline',
  membership: 'people-outline',
  support: 'chatbubble-ellipses-outline',
  santa: 'gift-outline',
  laundry: 'water-outline',
} as const;

export default function NotificationsScreen() {
  const theme = useTheme();
  const { memberships, current, selectTeam, reload: reloadTeams } = useTeam();
  const { data, loading, refreshing, reload } = useData(
    async () =>
      unwrap(await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100)) as AppNotification[],
    [],
  );

  const teamName = (id: string | null) => memberships.find((m) => m.team_id === id)?.team?.name;
  const multiTeam = memberships.length > 1;

  async function open(n: AppNotification) {
    if (!n.read_at) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
    // la notifica riguarda un'altra squadra: prima si passa a quella squadra
    if (n.team_id && n.team_id !== current?.team_id) {
      let target = memberships.find((m) => m.team_id === n.team_id && m.status === 'active');
      if (!target) {
        // l'elenco delle squadre sul telefono puo' essere vecchio (es. richiesta appena approvata): si ricontrolla
        const { data: fresh } = await supabase
          .from('team_members')
          .select('team_id')
          .eq('team_id', n.team_id)
          .eq('user_id', n.user_id)
          .eq('status', 'active')
          .maybeSingle();
        if (fresh) {
          await reloadTeams();
          target = { team_id: n.team_id } as (typeof memberships)[number];
        }
      }
      if (!target) {
        reload();
        return showMessage(n.title, n.body);
      }
      selectTeam(n.team_id);
    }
    // richiesta di ingresso approvata: si apre la Home della nuova squadra
    if (n.type === 'membership' && n.title === 'Richiesta approvata') return router.navigate('/(tabs)');
    if (n.data?.request_id) router.push({ pathname: '/superadmin', params: { tab: 'codes' } });
    else if (n.type === 'support') {
      // messaggio all'assistenza: il super admin lo apre nel pannello; la risposta per l'utente e' gia' nel testo
      if (n.title.startsWith('Messaggio')) router.push({ pathname: '/superadmin', params: { tab: 'support' } });
      return;
    }
    else if (n.data?.creation_code) return; // il codice e' gia' inserito nel modulo: niente da aprire
    else if (n.data?.event_id) router.push({ pathname: '/event/[id]', params: { id: n.data.event_id } });
    else if (n.type === 'santa') router.push('/secret-santa');
    else if (n.type === 'laundry') {
      // invece di una pagina compare la lavatrice; se l'estrazione e' stata rifatta si va alla pagina
      const id = (n.data as { laundry_id?: string } | null)?.laundry_id;
      if (!id || !(await openLaundryDraw(id, n.user_id))) router.push('/laundry');
    }
    else if (n.type === 'fine') router.push('/(tabs)/fines');
    else if (n.type === 'announcement') router.push('/(tabs)/board');
    else if (n.type === 'membership') router.push('/(tabs)/roster');
  }

  async function markAllRead() {
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    reload();
  }

  if (loading) return <Loading />;

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {data?.some((n) => !n.read_at) && <Button title="Segna tutte come lette" variant="ghost" icon="checkmark-done" onPress={markAllRead} />}
      {!data?.length && <Empty text="Nessuna notifica" icon="notifications-off-outline" />}
      {data?.map((n) => (
        <Card key={n.id} onPress={() => open(n)} style={n.read_at ? undefined : { borderColor: theme.primary, backgroundColor: theme.primaryLight }}>
          <View style={[styles.row, { alignItems: 'flex-start' }]}>
            <Ionicons name={ICONS[n.type]} size={22} color={theme.primary} style={{ marginRight: 10, marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{n.title}</Text>
              <Text selectable style={{ color: colors.text, marginTop: 2 }}>{n.body}</Text>
              <Muted style={{ marginTop: 4, fontSize: 12 }}>
                {multiTeam && teamName(n.team_id) ? `${teamName(n.team_id)} · ` : ''}
                {formatDateTime(n.created_at)}
              </Muted>
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
