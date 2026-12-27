import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, colors, confirmAction, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { Avatar } from '@/components/Avatar';
import { useCurrentTeam, useTeam } from '@/hooks/useTeam';
import { isGameFamily, POSITIONS_BY_FAMILY, useSportTerms } from '@/lib/sport';
import { formatDate, formatEuro } from '@/lib/format';
import { useFeature } from '@/lib/plans';
import { errorMessage, supabase } from '@/lib/supabase';
import { Fine, Position, POSITION_LABELS, roleLabels, TeamMember } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';


export default function MemberScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { team, membership, perms } = useCurrentTeam();
  const { reload: reloadTeams } = useTeam();
  const isMe = id === membership.user_id;
  const hasStats = useFeature('stats');
  const { family: memberFamily } = useSportTerms();

  const { data, loading, reload } = useData(async () => {
    const [m, f] = await Promise.all([
      supabase.from('team_members').select('*, profile:profiles(id, username, avatar_url)').eq('team_id', team.id).eq('user_id', id).maybeSingle(),
      supabase.from('fines').select('*').eq('team_id', team.id).eq('user_id', id).order('fine_date', { ascending: false }),
    ]);
    return { member: unwrap(m) as TeamMember | null, fines: unwrap(f) as Fine[] };
  }, [id, team.id]);

  if (loading) return <Loading />;
  if (!data?.member) return <Muted style={{ padding: 20 }}>Giocatore non trovato</Muted>;
  const m = data.member;
  const due = data.fines.filter((f) => !f.paid).reduce((s, f) => s + Number(f.amount) - Number(f.prepaid_amount ?? 0), 0);

  async function removeFromTeam() {
    const msg = isMe ? 'Uscirai dalla squadra.' : `${m.profile?.username} verrà rimosso dalla squadra.`;
    if (!(await confirmAction('Confermi?', msg, isMe ? 'Esci' : 'Rimuovi'))) return;
    const { error } = await supabase.from('team_members').delete().eq('team_id', team.id).eq('user_id', id);
    if (error) return showMessage('Errore', errorMessage(error));
    if (isMe) await reloadTeams();
    else router.back();
  }

  return (
    <Screen>
      <Card>
        <View style={styles.between}>
          <Avatar uri={m.profile?.avatar_url} name={m.profile?.username} size={64} />
          <Text style={[styles.title, { marginBottom: 0, marginLeft: 12, flex: 1 }]}>
            {m.jersey_number != null ? `${m.jersey_number} · ` : ''}
            {m.profile?.username}
          </Text>
          <View style={{ gap: 4, alignItems: 'flex-end' }}>
            {roleLabels(m).map((r) => (
              <Badge key={r} text={r} tone="success" />
            ))}
          </View>
        </View>
        {!isGameFamily(memberFamily) && <Muted>{m.position ? POSITION_LABELS[m.position] : 'Ruolo non indicato'}</Muted>}
      </Card>

      {hasStats && !isGameFamily(memberFamily) && (perms.canManageTeam || isMe) && (
        <Button
          title={isMe ? 'Le mie statistiche' : 'Statistiche'}
          icon="stats-chart-outline"
          variant="secondary"
          onPress={() => router.push({ pathname: '/stats', params: { user: id } })}
        />
      )}

      <SectionTitle>Multe</SectionTitle>
      <Card>
        <View style={styles.between}>
          <Muted>Da pagare</Muted>
          <Text style={[styles.cardTitle, { color: due > 0 ? colors.danger : theme.primary }]}>{formatEuro(due)}</Text>
        </View>
        {data.fines.slice(0, 10).map((f) => (
          <View key={f.id} style={[styles.between, { marginTop: 8 }]}>
            <Muted style={{ flex: 1 }}>
              {formatDate(f.fine_date)} · {f.reason}
            </Muted>
            <Text style={{ color: f.paid ? theme.primary : colors.danger, fontWeight: '600' }}>{formatEuro(f.amount)}</Text>
          </View>
        ))}
      </Card>

      {perms.canManageTeam && (
        <MemberEditor
          key={JSON.stringify(m)}
          member={m}
          canAssignRoles={perms.isAdmin}
          onSaved={() => {
            reload();
            if (isMe) reloadTeams();
          }}
        />
      )}

      {(perms.canManageTeam || isMe) && (
        <Button title={isMe ? 'Esci dalla squadra' : 'Rimuovi dalla squadra'} variant="danger" onPress={removeFromTeam} />
      )}
    </Screen>
  );
}

const ROLE_OPTIONS = [
  { key: 'is_player', label: 'Giocatore', hint: 'fa parte della rosa che gioca' },
  { key: 'is_admin', label: 'Admin', hint: 'squadra, ruoli, rosa e calendario' },
  { key: 'is_mister', label: 'Mister', hint: 'rosa, calendario e convocazioni' },
  { key: 'is_esattore', label: 'Esattore', hint: 'multe e tariffario' },
] as const;
type RoleKey = (typeof ROLE_OPTIONS)[number]['key'];

/** Modulo di modifica per admin e mister (i ruoli li assegna solo l'admin) */
function MemberEditor({
  member,
  canAssignRoles,
  onSaved,
}: {
  member: TeamMember;
  canAssignRoles: boolean;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const { family } = useSportTerms();
  // ruoli dello sport della squadra (piu' quello gia' scelto, se la squadra ha cambiato sport)
  const positions = [...POSITIONS_BY_FAMILY[family], ...(member.position && !POSITIONS_BY_FAMILY[family].includes(member.position) ? [member.position] : [])];
  const [number, setNumber] = useState(member.jersey_number?.toString() ?? '');
  const [position, setPosition] = useState<Position | null>(member.position);
  const [roles, setRoles] = useState<Record<RoleKey, boolean>>({
    is_admin: member.is_admin,
    is_mister: member.is_mister,
    is_esattore: member.is_esattore,
    is_player: member.is_player,
  });

  async function save() {
    const n = number.trim() === '' ? null : parseInt(number, 10);
    if (n !== null && (isNaN(n) || n < 0 || n > 99)) return showMessage('Numero di maglia tra 0 e 99');
    const { error } = await supabase
      .from('team_members')
      .update({ jersey_number: n, position, ...(canAssignRoles ? roles : { is_player: roles.is_player }) })
      .eq('team_id', member.team_id)
      .eq('user_id', member.user_id);
    if (error) return showMessage('Errore', errorMessage(error));
    showMessage('Salvato');
    onSaved();
  }

  return (
    <>
      <SectionTitle>Modifica</SectionTitle>
      {/* carte: niente numero di maglia e ruolo in campo */}
      {!isGameFamily(family) && (
        <>
      <Field label="Numero di maglia" value={number} onChangeText={setNumber} keyboardType="number-pad" maxLength={2} />
      <Muted style={{ marginBottom: 6 }}>{family === 'basket' ? 'Ruolo' : 'Ruolo in campo'}</Muted>
        </>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: positions.length ? 14 : 0 }}>
        {positions.map((p) => (
          <Button
            key={p}
            small
            title={POSITION_LABELS[p]}
            variant={position === p ? 'primary' : 'secondary'}
            onPress={() => setPosition(position === p ? null : p)}
          />
        ))}
      </View>
      {(

        <>
          <Muted style={{ marginBottom: 6 }}>Ruoli nell’app (combinabili)</Muted>
          {ROLE_OPTIONS.filter((r) => canAssignRoles || r.key === 'is_player').map((r) => {
            const on = roles[r.key];
            return (
              <Pressable
                key={r.key}
                onPress={() => setRoles({ ...roles, [r.key]: !on })}
                style={[styles.card, styles.row, { paddingVertical: 10 }]}
              >
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? theme.primary : colors.muted} />
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.label}</Text>
                  <Muted>{r.hint}</Muted>
                </View>
              </Pressable>
            );
          })}
        </>
      )}
      <Button title="Salva" icon="save-outline" onPress={save} />
    </>
  );
}
