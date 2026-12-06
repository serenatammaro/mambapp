// Super admin: elenco di tutte le squadre con i loro membri
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTeam } from '@/hooks/useTeam';
import { formatDate } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { roleLabels, SPORT_LABELS, squadSummaryText, Team, TeamMember } from '@/lib/types';
import { Avatar } from './Avatar';
import { TeamLogo } from './TeamLogo';
import { PLAN_DESCRIPTIONS, PLAN_LABELS, Plan } from '@/lib/plans';
import { Badge, Button, Card, colors, confirmAction, Empty, Muted, Segmented, showMessage, styles } from './ui';

export type AdminTeam = Team & { team_members: TeamMember[] };

/** Carica tutte le squadre con i membri (il super admin le vede tutte) */
export async function loadAdminTeams(): Promise<AdminTeam[]> {
  const { data, error } = await supabase
    .from('teams')
    .select('*, team_members(user_id, status, is_admin, is_mister, is_esattore, is_player, profile:profiles(id, username, avatar_url))')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as AdminTeam[]) ?? [];
}

/** Filtra per nome della squadra o username di un membro */
export function filterTeams(teams: AdminTeam[], filter: string): AdminTeam[] {
  const q = filter.trim().toLowerCase();
  if (!q) return teams;
  return teams.filter(
    (t) => t.name.toLowerCase().includes(q) || t.team_members.some((m) => m.profile?.username?.toLowerCase().includes(q)),
  );
}

export function AdminTeamsList({ teams, onChanged }: { teams: AdminTeam[]; onChanged?: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const { memberships, selectTeam } = useTeam();
  async function changePlan(t: AdminTeam, plan: Plan) {
    if (plan === t.plan) return;
    const ok = await confirmAction(`Piano «${PLAN_LABELS[plan]}» per ${t.name}?`, PLAN_DESCRIPTIONS[plan], 'Cambia');
    if (!ok) return;
    const { error } = await supabase.rpc('admin_set_team_plan', { p_team: t.id, p_plan: plan });
    if (error) return showMessage('Errore', errorMessage(error));
    onChanged?.();
  }

  if (!teams.length) return <Empty text="Nessuna squadra trovata" />;

  return (
    <>
      {teams.map((t) => {
        const open = openId === t.id;
        const active = t.team_members.filter((m) => m.status === 'active');
        const pending = t.team_members.length - active.length;
        const isMember = memberships.some((m) => m.team_id === t.id && m.status === 'active');
        return (
          <Card key={t.id}>
            <Pressable onPress={() => setOpenId(open ? null : t.id)} style={[styles.row, { gap: 12 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
              <TeamLogo uri={t.logo_url} name={t.name} teamColors={t.colors} size={40} />
              <View style={{ flex: 1 }}>
                <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
                  <Text style={styles.cardTitle}>{t.name}</Text>
                  <Badge text={PLAN_LABELS[t.plan ?? 'free']} tone={t.plan === 'founder' ? 'success' : t.plan === 'pro' ? 'warning' : 'neutral'} />
                </View>
                <Muted style={{ fontSize: 12 }}>
                  {SPORT_LABELS[t.sport]} · {squadSummaryText(t.team_members)}{pending ? ` · ${pending} in attesa` : ''} · dal {formatDate(t.created_at)}
                </Muted>
              </View>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
            </Pressable>

            {open && (
              <View style={{ marginTop: 10, gap: 8 }}>
                <Muted style={{ fontSize: 12 }}>Codice invito: {t.invite_code}</Muted>
                <Muted style={{ fontSize: 12 }}>Piano</Muted>
                <Segmented
                  options={(['free', 'pro', 'founder'] as Plan[]).map((p) => ({ value: p, label: PLAN_LABELS[p] }))}
                  value={t.plan ?? 'free'}
                  onChange={(p) => changePlan(t, p)}
                />
                {t.team_members
                  .slice()
                  .sort((a, b) => (a.profile?.username ?? '').localeCompare(b.profile?.username ?? ''))
                  .map((m) => (
                    <View key={m.user_id} style={[styles.row, { gap: 10 }]}>
                      <Avatar uri={m.profile?.avatar_url} name={m.profile?.username} size={28} />
                      <View style={{ flex: 1, alignItems: 'flex-start', gap: 4 }}>
                        <Text style={{ color: colors.text }}>{m.profile?.username}</Text>
                        <Badge
                          text={m.status === 'pending' ? 'In attesa' : roleLabels(m).join(' · ') || 'Membro'}
                          tone={m.status === 'pending' ? 'warning' : 'success'}
                        />
                      </View>
                    </View>
                  ))}
                {isMember && (
                  <View style={{ alignItems: 'flex-start' }}>
                    <Button small title="Apri squadra" variant="secondary" onPress={() => { selectTeam(t.id); router.replace('/'); }} />
                  </View>
                )}
              </View>
            )}
          </Card>
        );
      })}
    </>
  );
}
