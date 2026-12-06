// Super admin: elenco di tutti gli utenti, con squadre e correzione dell'email di accesso
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { formatDate } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { roleLabels } from '@/lib/types';
import { Avatar } from './Avatar';
import { Badge, Button, Card, colors, confirmAction, Empty, Field, Muted, showMessage, styles } from './ui';

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  avatar_url: string | null;
  is_super_admin: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  teams: { team_id: string; name: string; status: 'active' | 'pending'; is_admin: boolean; is_mister: boolean; is_esattore: boolean }[];
}

/** Carica tutti gli utenti (solo super admin) */
export async function loadAdminUsers(): Promise<AdminUser[]> {
  const { data, error } = await supabase.rpc('admin_find_users', { p_search: '' });
  if (error) throw error;
  return (data as AdminUser[]) ?? [];
}

/** Richieste di codice creazione in attesa: id utente -> nome della squadra richiesta */
export async function loadOpenCodeRequests(): Promise<Record<string, string>> {
  const { data } = await supabase.from('team_creation_requests').select('user_id, team_name').is('handled_at', null);
  return Object.fromEntries(((data as { user_id: string; team_name: string }[]) ?? []).map((r) => [r.user_id, r.team_name]));
}

/** Filtra per username, email o nome della squadra */
export function filterUsers(users: AdminUser[], filter: string): AdminUser[] {
  const q = filter.trim().toLowerCase();
  if (!q) return users;
  return users.filter(
    (u) =>
      u.username.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.teams.some((t) => t.name.toLowerCase().includes(q)),
  );
}

export function AdminUsersList({
  users,
  requests = {},
  onChanged,
}: {
  users: AdminUser[];
  requests?: Record<string, string>;
  onChanged: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!users.length) return <Empty text="Nessun utente trovato" icon="person-outline" />;
  return (
    <>
      {users.map((u) => (
        <UserCard
          key={u.id}
          user={u}
          requestedTeam={requests[u.id]}
          open={openId === u.id}
          onToggle={() => setOpenId(openId === u.id ? null : u.id)}
          onChanged={onChanged}
        />
      ))}
    </>
  );
}

function UserCard({
  user: u,
  requestedTeam,
  open,
  onToggle,
  onChanged,
}: {
  user: AdminUser;
  requestedTeam?: string;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const { session } = useAuth();
  const isMe = session?.user.id === u.id;
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState(u.email);
  const [deleting, setDeleting] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);

  async function deleteUser() {
    if (confirmName.trim() !== u.username) return showMessage('Lo username non corrisponde', `Scrivi esattamente: ${u.username}`);
    setBusy(true);
    // prima la foto (dallo storage), poi account e dati collegati
    await supabase.storage.from('avatars').remove([`${u.id}/avatar.jpg`]);
    let { error } = await supabase.rpc('admin_delete_user', { p_user: u.id, p_delete_teams: false });
    // e' l'unico admin di qualche squadra: seconda conferma per eliminare anche le squadre
    if (error?.hint === 'CONFERMA_SQUADRE') {
      const alsoTeams = await confirmAction('Eliminare anche le squadre?', error.message, 'Elimina tutto');
      if (!alsoTeams) {
        setBusy(false);
        return;
      }
      ({ error } = await supabase.rpc('admin_delete_user', { p_user: u.id, p_delete_teams: true }));
    }
    setBusy(false);
    if (error) return showMessage('Utente non eliminato', errorMessage(error));
    setDeleting(false);
    const send = await confirmAction(
      'Utente eliminato',
      `${u.username} e tutti i suoi dati sono stati cancellati. Vuoi inviargli un messaggio di conferma?`,
      'Invia conferma',
    );
    if (send) {
      Share.share({
        message:
          `Ciao ${u.username}, come richiesto il tuo account MambApp è stato eliminato definitivamente.\n` +
          `Sono stati cancellati: username, email (${u.email}), password, foto profilo, appartenenza alle squadre, convocazioni e notifiche.\n` +
          `Grazie per aver usato MambApp!`,
      });
    }
    onChanged();
  }
  const activeTeams = u.teams.filter((t) => t.status === 'active');

  async function saveEmail() {
    const email = newEmail.trim().toLowerCase();
    if (!email.includes('@')) return showMessage('Email non valida');
    const ok = await confirmAction(
      'Cambiare email?',
      `${u.username}\nda: ${u.email}\na: ${email}\n\nDa ora dovrà accedere con la nuova email (la password non cambia).`,
      'Cambia',
    );
    if (!ok) return;
    const { error } = await supabase.rpc('admin_update_user_email', { p_user: u.id, p_email: email });
    if (error) return showMessage('Email non cambiata', errorMessage(error));
    setEditing(false);
    showMessage('Email aggiornata', `${u.username} ora accede con ${email}`);
    onChanged();
  }

  return (
    <Card>
      <Pressable onPress={onToggle} style={[styles.row, { gap: 12 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Avatar uri={u.avatar_url} name={u.username} size={40} />
        <View style={{ flex: 1 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <Text style={styles.cardTitle}>{u.username}</Text>
            {u.is_super_admin && <Badge text="Super Admin" tone="danger" />}
          </View>
          <Muted>{u.email}</Muted>
          <Muted style={{ fontSize: 12 }}>
            {activeTeams.length ? activeTeams.map((t) => t.name).join(', ') : 'Nessuna squadra'}
            {u.teams.length > activeTeams.length ? ' · richieste in attesa' : ''}
          </Muted>
          {requestedTeam ? (
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '600' }}>
              Ha chiesto un codice per «{requestedTeam}» (vedi Codici)
            </Text>
          ) : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>

      {open && (
        <View style={{ marginTop: 10, gap: 6 }}>
          <Muted style={{ fontSize: 12 }}>
            Registrato il {formatDate(u.created_at)}
            {u.last_sign_in_at ? ` · ultimo accesso ${formatDate(u.last_sign_in_at)}` : ' · mai entrato'}
          </Muted>
          {u.teams.map((t) => (
            <View key={t.team_id} style={styles.between}>
              <Text style={{ color: colors.text, flex: 1 }}>{t.name}</Text>
              <Badge
                text={t.status === 'pending' ? 'In attesa' : roleLabels(t).join(' · ') || 'Membro'}
                tone={t.status === 'pending' ? 'warning' : 'success'}
              />
            </View>
          ))}
          {editing ? (
            <View style={{ marginTop: 6 }}>
              <Field
                label="Nuova email"
                value={newEmail}
                onChangeText={setNewEmail}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                keyboardType="email-address"
              />
              <View style={[styles.row, { gap: 8 }]}>
                <Button small title="Salva" icon="checkmark" onPress={saveEmail} />
                <Button small title="Annulla" variant="ghost" onPress={() => setEditing(false)} />
              </View>
            </View>
          ) : (
            <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
              <Button small title="Cambia email" icon="mail-outline" variant="secondary" onPress={() => setEditing(true)} />
            </View>
          )}
          {!isMe &&
            (deleting ? (
              <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: colors.dangerLight }}>
                <Text style={{ color: colors.danger, fontWeight: '700', marginBottom: 4 }}>Eliminazione definitiva</Text>
                <Muted style={{ marginBottom: 8 }}>
                  Verranno cancellati account (username, email, password), foto, appartenenza alle squadre, multe non pagate,
                  convocazioni e notifiche. Le multe pagate restano in cassa come “Ex membro”; i messaggi in bacheca restano senza
                  autore. Non si può annullare.
                </Muted>
                <Field
                  label={`Scrivi “${u.username}” per confermare`}
                  value={confirmName}
                  onChangeText={setConfirmName}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <View style={[styles.row, { gap: 8 }]}>
                  <Button small title="Elimina definitivamente" icon="trash-outline" variant="danger" onPress={deleteUser} loading={busy} />
                  <Button small title="Annulla" variant="ghost" onPress={() => { setDeleting(false); setConfirmName(''); }} />
                </View>
              </View>
            ) : (
              <View style={{ alignItems: 'flex-start', marginTop: 4 }}>
                <Button small title="Elimina utente" icon="trash-outline" variant="danger" onPress={() => setDeleting(true)} />
              </View>
            ))}
        </View>
      )}
    </Card>
  );
}
