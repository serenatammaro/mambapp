import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { EventCard } from '@/components/EventCard';
import { TeamStripe } from '@/components/TeamColors';
import { TeamLogo } from '@/components/TeamLogo';
import { UpdateBanner } from '@/components/UpdateBanner';
import { WhatsNewModal } from '@/components/WhatsNewModal';
import { Button, Card, colors, Empty, Muted, Screen, SectionTitle, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam, useTeam } from '@/hooks/useTeam';
import { formatDateTime, formatEuro, isFineOverdue } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useFeature } from '@/lib/plans';
import { gameLabel } from '@/lib/cards';
import { cardGameOf, isGameFamily, sportFamily, sportTerms } from '@/lib/sport';
import { currentDraw, dayName, formatLaundryDay, LaundryDraw } from '@/lib/laundry';
import { isSantaSeason, SANTA_COLORS } from '@/lib/santa';
import { Announcement, Attendance, Fine, roleLabels, SPORT_LABELS, squadSummaryText, TeamEvent, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';

export default function HomeScreen() {
  const theme = useTheme();
  const { team, membership, perms } = useCurrentTeam();
  const { memberships, selectTeam } = useTeam();
  const otherTeams = memberships.filter((m) => m.status === 'active' && m.team_id !== team.id);
  const userId = membership.user_id;
  const hasStats = useFeature('stats');

  const { data, refreshing, reload } = useData(async () => {
    const now = new Date().toISOString();
    const [events, fines, news, pending, squad, laundrySet, laundryDraws] = await Promise.all([
      supabase.from('events').select('*').eq('team_id', team.id).gte('starts_at', now).order('starts_at').limit(3),
      supabase.from('fines').select('amount, paid, due_date, prepaid_amount').eq('team_id', team.id).eq('user_id', userId),
      supabase.from('announcements').select('*, profile:profiles!announcements_created_by_fkey(username)').eq('team_id', team.id).order('created_at', { ascending: false }).limit(1),
      perms.canManageTeam
        ? supabase.from('team_members').select('user_id', { count: 'exact', head: true }).eq('team_id', team.id).eq('status', 'pending')
        : Promise.resolve({ count: 0 }),
      supabase.from('team_members').select('status, is_mister, is_player, profile:profiles(username)').eq('team_id', team.id).eq('status', 'active'),
      supabase.from('laundry_settings').select('enabled, draw_dow').eq('team_id', team.id).maybeSingle(),
      supabase.from('laundry_draws').select('*, profile:profiles(username)').eq('team_id', team.id).is('canceled_at', null).order('created_at', { ascending: false }).limit(1),
    ]);
    const evs = unwrap(events) as TeamEvent[];
    const att = evs.length
      ? (unwrap(
          await supabase.from('event_attendance').select('event_id, response').eq('user_id', userId).in('event_id', evs.map((e) => e.id)),
        ) as Pick<Attendance, 'event_id' | 'response'>[])
      : [];
    const myFines = unwrap(fines) as Pick<Fine, 'amount' | 'paid' | 'due_date' | 'prepaid_amount'>[];
    return {
      events: evs,
      responses: Object.fromEntries(att.map((a) => [a.event_id, a.response])),
      due: myFines.filter((f) => !f.paid).reduce((s, f) => s + Number(f.amount) - Number(f.prepaid_amount ?? 0), 0),
      overdue: myFines.filter(isFineOverdue).length,
      lastNews: (unwrap(news) as Announcement[])[0],
      pendingCount: pending.count ?? 0,
      squadText: squadSummaryText((unwrap(squad) ?? []) as unknown as TeamMember[]),
      // tabella nuova: se la migrazione non c'e' ancora la card resta nascosta (nessun errore)
      laundryOn: laundrySet.error ? undefined : !!(laundrySet.data as { enabled: boolean } | null)?.enabled,
      laundryDrawDow: (laundrySet.data as { draw_dow: number } | null)?.draw_dow ?? 4,
      laundry: laundryDraws.error ? null : currentDraw((laundryDraws.data ?? []) as LaundryDraw[]) as (LaundryDraw & { profile?: { username: string } | null }) | null,
    };
  }, [team.id, userId, perms.canManageTeam]);

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <UpdateBanner />
      <WhatsNewModal />
      <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: theme.primary, marginBottom: 4 }}>
        <View style={[styles.row, { padding: 14, gap: 14 }]}>
          <TeamLogo uri={team.logo_url} name={team.name} teamColors={team.colors} size={64} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.onPrimary, fontSize: 22, fontWeight: '800' }} numberOfLines={2}>
              {team.name}
            </Text>
            <Text style={{ color: theme.onPrimary, opacity: 0.85, marginTop: 2 }}>
              {SPORT_LABELS[team.sport]} · {roleLabels(membership).join(' · ') || 'Membro'}
            </Text>
            {data?.squadText ? (
              <Text style={{ color: theme.onPrimary, opacity: 0.85, marginTop: 2, fontSize: 13 }}>{data.squadText}</Text>
            ) : null}
          </View>
        </View>
        <TeamStripe colors={theme.teamColors} />
      </View>

      {otherTeams.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <Muted style={{ alignSelf: 'center' }}>Cambia squadra:</Muted>
          {otherTeams.map((m) => (
            <Pressable
              key={m.team_id}
              onPress={() => selectTeam(m.team_id)}
              style={[styles.row, { gap: 6, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 20, paddingVertical: 4, paddingLeft: 4, paddingRight: 10 }]}
            >
              <TeamLogo uri={m.team?.logo_url} name={m.team?.name ?? '?'} teamColors={m.team?.colors} size={24} />
              <Text style={{ fontWeight: '600', color: colors.text }}>{m.team?.name}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {perms.canManageTeam && (data?.pendingCount ?? 0) > 0 && (
        <Card onPress={() => router.push('/(tabs)/roster')} style={{ marginTop: 12, backgroundColor: colors.warningLight }}>
          <Text style={styles.cardTitle}>{data?.pendingCount} richieste di ingresso da approvare</Text>
          <Muted>Vai alla Rosa per approvarle</Muted>
        </Card>
      )}

      {isSantaSeason() && (
        <Card onPress={() => router.push('/secret-santa')} style={{ marginTop: 12, backgroundColor: SANTA_COLORS.red, borderColor: SANTA_COLORS.red }}>
          <View style={[styles.row, { gap: 12 }]}>
            <Ionicons name="gift" size={30} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: '#FFFFFF', fontSize: 17 }]}>Secret Santa</Text>
              <Text style={{ color: '#FFFFFF', opacity: 0.9 }}>Scopri a chi fai il regalo di Natale</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </View>
        </Card>
      )}

      {(data?.laundryOn || (perms.canManageTeam && data?.laundryOn === false)) && (
        <Card onPress={() => router.push('/laundry')} style={{ marginTop: 12, backgroundColor: '#E3F2FD', borderColor: '#1E88E5' }}>
          {data.laundry ? (
            // banner per tutta la squadra: chi e' di turno, ritiro e riconsegna
            <View style={[styles.row, { gap: 12 }]}>
              <Ionicons name="water" size={30} color="#1E88E5" />
              <View style={{ flex: 1 }}>
                <Muted style={{ fontSize: 13 }}>La lavandaia di questa settimana è</Muted>
                <Text style={[styles.cardTitle, { fontSize: 20, color: '#0D47A1' }]}>
                  {data.laundry.user_id === userId ? 'Tu! Tocca a te' : (data.laundry.profile?.username ?? 'Ex membro')}
                </Text>
                <Text style={{ marginTop: 4, fontSize: 14, color: colors.text }}>
                  Ritiro divise: <Text style={{ fontWeight: '700' }}>{formatLaundryDay(data.laundry.pickup_date)}</Text>
                </Text>
                <Text style={{ fontSize: 14, color: colors.text }}>
                  Riconsegna: <Text style={{ fontWeight: '700' }}>{formatLaundryDay(data.laundry.return_date)}</Text>
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </View>
          ) : (
            <View style={[styles.row, { gap: 12 }]}>
              <Ionicons name="water" size={28} color="#1E88E5" />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Lavandaia</Text>
                <Muted>
                  {data.laundryOn
                    ? `Prossima estrazione ${dayName(data.laundryDrawDow)} dalle 9`
                    : 'Attivala per estrarre a turno chi lava le divise'}
                </Muted>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.muted} />
            </View>
          )}
        </Card>
      )}

      <SectionTitle>Le mie multe</SectionTitle>
      <Card onPress={() => router.push('/(tabs)/fines')}>
        <View style={styles.between}>
          <Muted>Da pagare</Muted>
          <Text style={[styles.cardTitle, { color: (data?.due ?? 0) > 0 ? colors.danger : theme.primary, fontSize: 22 }]}>
            {formatEuro(data?.due ?? 0)}
          </Text>
        </View>
        {data?.overdue ? (
          <Text style={{ color: colors.danger, marginTop: 4, fontWeight: '600' }}>
            {data.overdue === 1 ? '1 multa in ritardo' : `${data.overdue} multe in ritardo`}
          </Text>
        ) : null}
      </Card>

      {/* carte e biliardo: classifiche del gruppo (sempre disponibili) */}
      {isGameFamily(sportFamily(team.sport)) && (
        <Card onPress={() => router.push('/cards')} style={{ marginTop: 12 }}>
          <View style={[styles.row, { gap: 12 }]}>
            <Text style={{ fontSize: 24 }}>{sportTerms(team.sport).ball}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Classifiche</Text>
              <Muted>
                {cardGameOf(team.sport) ? gameLabel(cardGameOf(team.sport)!) : sportFamily(team.sport) === 'biliardo' ? 'Tutti i tipi di biliardo' : 'Briscola, scopa, scala 40 e burraco'}: chi vince di più nelle serate e nei tornei
              </Muted>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </View>
        </Card>
      )}

      {hasStats && !isGameFamily(sportFamily(team.sport)) && (
        <Card onPress={() => router.push('/stats')} style={{ marginTop: 12 }}>
          <View style={[styles.row, { gap: 12 }]}>
            <Ionicons name="stats-chart" size={24} color={theme.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{perms.canManageTeam ? 'Statistiche' : 'Le mie statistiche'}</Text>
              <Muted>Presenze, risultati e {sportTerms(team.sport).Unit.toLowerCase()} di allenamenti, partite e amichevoli</Muted>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </View>
        </Card>
      )}

      <SectionTitle>Prossimi impegni</SectionTitle>
      {data?.events.length ? (
        data.events.map((e) => <EventCard key={e.id} event={e} myResponse={data.responses[e.id]} />)
      ) : (
        <Empty text="Nessun impegno in programma" icon="calendar-outline" />
      )}
      {perms.canManageTeam && <Button title="Nuovo evento" icon="add" variant="secondary" onPress={() => router.push('/event/new')} />}

      <SectionTitle>Ultima comunicazione</SectionTitle>
      {data?.lastNews ? (
        <Card onPress={() => router.push('/(tabs)/board')}>
          <Text style={styles.cardTitle}>{data.lastNews.title}</Text>
          <Text style={{ marginTop: 6, color: colors.text }} numberOfLines={3}>
            {data.lastNews.body}
          </Text>
          <Muted style={{ marginTop: 8, fontSize: 12 }}>
            {data.lastNews.profile?.username ?? 'Squadra'} · {formatDateTime(data.lastNews.created_at)}
          </Muted>
        </Card>
      ) : (
        <Empty text="Nessuna comunicazione" icon="megaphone-outline" />
      )}
      {/* piè di pagina: sempre in fondo allo schermo, anche quando la pagina è corta */}
      <View style={{ marginTop: 'auto', paddingTop: 24 }}>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button small title="Guarda le altre squadre" icon="shield-outline" variant="ghost" onPress={() => router.push('/teams')} />
          <Button small title="Come funziona" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        </View>
      </View>
    </Screen>
  );
}
