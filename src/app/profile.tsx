import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Switch, Text, View } from 'react-native';
import { Badge, Button, Card, colors, confirmAction, Field, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { ContactTeam } from '@/components/ContactTeam';
import { TeamLogo } from '@/components/TeamLogo';
import { pickLogo, removeAvatar, uploadAvatar } from '@/lib/logo';
import { useAuth } from '@/hooks/useAuth';
import { useTeam } from '@/hooks/useTeam';
import { registerForPush, unregisterPush } from '@/lib/notifications';
import { errorMessage, supabase } from '@/lib/supabase';
import { roleLabels, SPORT_LABELS } from '@/lib/types';
import { useTheme } from '@/hooks/useTheme';
import { loadSantaArchive, SantaArchiveItem } from '@/lib/santa';
import { groupByCategory } from '@/lib/sport';

export default function ProfileScreen() {
  const theme = useTheme();
  const { session, profile, refreshProfile, signOut } = useAuth();
  const { memberships, current, selectTeam, perms, reload: reloadTeams } = useTeam();
  const [username, setUsername] = useState(profile?.username ?? '');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [past, setPast] = useState<SantaArchiveItem[]>([]);
  const [memoriesOpen, setMemoriesOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadSantaArchive().then((list) => alive && setPast(list));
    return () => {
      alive = false;
    };
  }, []);

  async function setPublicVisibility(teamId: string, show: boolean) {
    const { error } = await supabase.rpc('set_my_public_visibility', { p_team: teamId, p_hidden: !show });
    if (error) return showMessage('Errore', errorMessage(error));
    await reloadTeams();
  }

  async function changePhoto() {
    try {
      const picked = await pickLogo();
      if (!picked || !profile) return;
      setPhotoBusy(true);
      await uploadAvatar(profile.id, picked);
      await refreshProfile();
    } catch (e) {
      showMessage('Foto non caricata', errorMessage(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function deletePhoto() {
    if (!profile || !(await confirmAction('Rimuovere la foto?', 'Al suo posto verranno mostrate le iniziali.', 'Rimuovi'))) return;
    try {
      await removeAvatar(profile.id);
      await refreshProfile();
    } catch (e) {
      showMessage('Errore', errorMessage(e));
    }
  }

  async function saveUsername() {
    const name = username.trim();
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(name)) return showMessage('Username non valido', 'Da 3 a 20 caratteri: lettere, numeri, punto o underscore.');
    const { error } = await supabase.from('profiles').update({ username: name }).eq('id', profile!.id);
    if (error) return showMessage('Errore', error.message.includes('duplicate') ? 'Username già in uso' : errorMessage(error));
    await refreshProfile();
    showMessage('Username aggiornato');
  }

  async function testPush() {
    const reason = await registerForPush(session!.user.id);
    showMessage(reason ? 'Notifiche push non attive' : 'Notifiche push attive', reason ?? 'Questo dispositivo riceverà le notifiche.');
  }

  async function deleteMyAccount() {
    if (!profile) return;
    const ok = await confirmAction(
      'Eliminare il tuo account?',
      'Verranno cancellati definitivamente username, email, password, foto, appartenenza alle squadre, convocazioni e notifiche. Le multe già pagate restano nella cassa della squadra come “Ex membro”. Non si può annullare.',
      'Elimina account',
    );
    if (!ok) return;
    await supabase.storage.from('avatars').remove([`${profile.id}/avatar.jpg`]);
    let { error } = await supabase.rpc('delete_my_account', { p_delete_teams: false });
    // unico membro di qualche squadra: seconda conferma per eliminare anche la squadra
    if (error?.hint === 'CONFERMA_SQUADRE') {
      const alsoTeams = await confirmAction('Eliminare anche la squadra?', error.message, 'Elimina tutto');
      if (!alsoTeams) return;
      ({ error } = await supabase.rpc('delete_my_account', { p_delete_teams: true }));
    }
    if (error) return showMessage('Account non eliminato', errorMessage(error));
    await signOut();
    showMessage('Account eliminato', 'Tutti i tuoi dati sono stati cancellati. Grazie per aver usato MambApp!');
  }

  async function logout() {
    if (!(await confirmAction('Esci', 'Vuoi uscire dal tuo account?', 'Esci'))) return;
    await unregisterPush();
    await signOut();
  }

  return (
    <Screen>
      <Card>
        <View style={[styles.row, { gap: 14 }]}>
          <Avatar uri={profile?.avatar_url} name={profile?.username} size={72} />
          <View style={{ flex: 1 }}>
            <View style={styles.between}>
              <Text style={[styles.title, { marginBottom: 0, flex: 1 }]}>{profile?.username}</Text>
              {profile?.is_super_admin && <Badge text="Super Admin" tone="danger" />}
            </View>
            <Muted>{session?.user.email}</Muted>
          </View>
        </View>
        <View style={[styles.row, { gap: 8, marginTop: 12 }]}>
          <Button
            small
            title={profile?.avatar_url ? 'Cambia foto' : 'Aggiungi foto'}
            icon="camera-outline"
            variant="secondary"
            onPress={changePhoto}
            loading={photoBusy}
          />
          {profile?.avatar_url ? <Button small title="Rimuovi" variant="ghost" onPress={deletePhoto} /> : null}
        </View>
        <Muted style={{ fontSize: 12, marginTop: 6 }}>Facoltativa: la vedono solo i membri delle tue squadre.</Muted>
      </Card>

      <SectionTitle>Le mie squadre</SectionTitle>
      {groupByCategory(memberships).map((g, _i, groups) => (
        <View key={g.category}>
          {groups.length > 1 && <Text style={[styles.label, { marginTop: 4 }]}>{g.label}</Text>}
      {g.items.map((m) => {
            const active = m.status === 'active';
            const selected = current?.team_id === m.team_id;
            return (
              <Card
                key={m.team_id}
                onPress={active && !selected ? () => { selectTeam(m.team_id); router.replace('/'); } : undefined}
                style={selected ? { borderColor: theme.primary, borderWidth: 2 } : undefined}
              >
                <View style={styles.between}>
                  {m.team && <TeamLogo uri={m.team.logo_url} name={m.team.name} teamColors={m.team.colors} size={40} />}
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.cardTitle}>{m.team?.name}</Text>
                    <Muted>
                      {m.team ? SPORT_LABELS[m.team.sport] : ''} · {roleLabels(m).join(' · ') || 'Membro'}
                    </Muted>
                  </View>
                  {!active ? <Badge text="In attesa" tone="warning" /> : selected ? <Badge text="Attiva" tone="success" /> : <Muted>Tocca per passare</Muted>}
                </View>
                {active && (
                  <View style={[styles.between, { marginTop: 10 }]}>
                    <Muted style={{ flex: 1, marginRight: 10 }}>
                      Mostrami nella pagina pubblica{m.team?.is_public ? '' : ' (quando la squadra sarà pubblica)'}
                    </Muted>
                    <Switch
                      value={!m.hide_public}
                      onValueChange={(show) => setPublicVisibility(m.team_id, show)}
                      trackColor={{ true: theme.primary, false: colors.border }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                )}
              </Card>
            );
          })}
        </View>
      ))}
      {current && <Button title="Entra o crea un'altra squadra" icon="add" variant="secondary" onPress={() => router.push('/join')} />}
      {current && perms.isAdmin && <Button title="Impostazioni squadra" icon="settings-outline" variant="secondary" onPress={() => router.push('/team-settings')} />}

      {/* Ricordi: cose concluse, in sola lettura. Si apre a fisarmonica; dentro, una sezione per tipo
          (per ora il Secret Santa, solo per chi ne ha avuto uno) */}
      {past.length > 0 && (
        <Card style={{ marginTop: 18 }}>
          <Pressable
            onPress={() => setMemoriesOpen(!memoriesOpen)}
            style={[styles.row, { gap: 10 }]}
            accessibilityRole="button"
            accessibilityState={{ expanded: memoriesOpen }}
          >
            <Ionicons name="time-outline" size={22} color={theme.primary} />
            <Text style={[styles.cardTitle, { flex: 1 }]}>Ricordi</Text>
            <Ionicons name={memoriesOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
          </Pressable>
          {memoriesOpen && (
            <View style={{ marginTop: 12 }}>
              <View style={[styles.row, { gap: 6, marginBottom: 4 }]}>
                <Ionicons name="gift-outline" size={16} color={colors.muted} />
                <Text style={styles.label}>Secret Santa</Text>
              </View>
              {past.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => router.push({ pathname: '/secret-santa/past', params: { id: p.id } })}
                  style={({ pressed }) => [styles.row, { gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>Natale {p.season}</Text>
                    <Muted>
                      {p.team_name} · {p.participants} partecipanti
                    </Muted>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          )}
        </Card>
      )}

      <SectionTitle>Account</SectionTitle>
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
      <Button title="Salva username" variant="secondary" onPress={saveUsername} />
      <Button title="Cambia email" icon="mail-outline" variant="secondary" onPress={() => router.push('/account-email')} />
      {Platform.OS !== 'web' && <Button title="Verifica notifiche push" icon="notifications-outline" variant="secondary" onPress={testPush} />}
      {profile?.is_super_admin && <Button title="Pannello Super Admin" icon="shield-outline" variant="secondary" onPress={() => router.push('/superadmin')} />}
      <Button title="Esci" icon="log-out-outline" variant="danger" onPress={logout} />
      {!profile?.is_super_admin && (
        <Button title="Elimina il mio account" icon="trash-outline" variant="ghost" onPress={deleteMyAccount} />
      )}
      <View style={{ alignItems: 'center', marginTop: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
        <Muted>Qualcosa non è chiaro?</Muted>
        <Button small title="Come funziona MambApp" icon="help-circle-outline" variant="ghost" onPress={() => router.push('/guide')} />
        <Muted style={{ marginTop: 6 }}>Hai un problema o un suggerimento?</Muted>
        <ContactTeam context="Profilo" />
        <Button small title="Privacy" variant="ghost" onPress={() => router.push('/privacy')} />
      </View>
    </Screen>
  );
}
