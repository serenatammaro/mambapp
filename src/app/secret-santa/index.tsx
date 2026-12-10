// Secret Santa della squadra: il proprio abbinamento, la lista dei desideri e i partecipanti
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { SantaHero } from '@/components/SantaParts';
import { Snowfall } from '@/components/Snowfall';
import { Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import {
  isSantaSeason,
  SANTA_COLORS,
  santaRpc,
  SantaAssignment,
  SantaParticipant,
  SantaWish,
  SecretSanta,
  sortByName,
} from '@/lib/santa';
import { supabase } from '@/lib/supabase';

export default function SecretSantaScreen() {
  const { team, membership, perms } = useCurrentTeam();
  const userId = membership.user_id;
  const [revealed, setRevealed] = useState(false);
  const [wish, setWish] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // partecipante di cui si sta guardando la lista dei desideri
  const [viewing, setViewing] = useState<SantaParticipant | null>(null);

  const { data, loading, refreshing, reload } = useData(async () => {
    const santa = unwrap(await supabase.from('secret_santas').select('*').eq('team_id', team.id).maybeSingle()) as SecretSanta | null;
    if (!santa) return { santa: null, babboName: null, participants: [], assignments: [], wishes: [] };
    const [parts, assigns, wishes] = await Promise.all([
      supabase.from('secret_santa_participants').select('*').eq('santa_id', santa.id).order('display_name'),
      supabase.from('secret_santa_assignments').select('giver_id, receiver_id').eq('santa_id', santa.id),
      supabase.from('secret_santa_wishes').select('participant_id, wishlist'),
    ]);
    const participants = sortByName(unwrap(parts) as SantaParticipant[]);
    let babboName = participants.find((p) => p.user_id && p.user_id === santa.santa_user_id)?.display_name ?? null;
    if (!babboName && santa.santa_user_id) {
      const { data: prof } = await supabase.from('profiles').select('username').eq('id', santa.santa_user_id).maybeSingle();
      babboName = prof?.username ?? null;
    }
    return {
      santa,
      babboName,
      participants,
      assignments: unwrap(assigns) as SantaAssignment[],
      wishes: unwrap(wishes) as SantaWish[],
    };
  }, [team.id]);

  if (loading) return <Loading />;

  const santa = data?.santa ?? null;
  const isBabbo = !!santa && santa.santa_user_id === userId;

  async function create() {
    const yes = await confirmAction(
      'Organizzare il Secret Santa?',
      'Diventerai Babbo Natale: partecipano subito tutti i membri della squadra e potrai aggiungere o togliere persone prima del sorteggio.',
      'Organizza',
    );
    if (!yes) return;
    setBusy(true);
    const err = await santaRpc('santa_create', { p_team: team.id });
    setBusy(false);
    if (err) return showMessage('Errore', err);
    router.push('/secret-santa/manage');
  }

  async function becomeBabbo() {
    if (!santa) return;
    const yes = await confirmAction(
      'Diventare Babbo Natale?',
      'Organizzerai tu il Secret Santa e potrai vedere tutti gli abbinamenti (compreso chi fa il regalo a te).',
      'Diventa Babbo Natale',
    );
    if (!yes) return;
    const err = await santaRpc('santa_set_babbo', { p_santa: santa.id, p_user: userId });
    if (err) return showMessage('Errore', err);
    reload();
  }

  if (!isSantaSeason() && !santa) {
    return (
      <View style={{ flex: 1 }}>
        <Screen>
          <Empty text="Il Secret Santa torna a dicembre!" icon="snow-outline" />
        </Screen>
      </View>
    );
  }

  if (!santa) {
    return (
      <View style={{ flex: 1 }}>
        <Screen refreshing={refreshing} onRefresh={reload}>
          <SantaHero santa={null} />
          <Card>
            <Text style={styles.cardTitle}>Come funziona</Text>
            <Muted style={{ marginTop: 6 }}>
              Babbo Natale (un admin o il mister) sceglie chi partecipa, anche persone che non hanno l’app, e fa il sorteggio. Ognuno
              scopre in privato a chi deve fare il regalo; a chi non ha l’app lo comunica Babbo Natale.
            </Muted>
          </Card>
          {perms.isAdmin && membership.is_admin ? (
            <Button title="Organizza il Secret Santa" icon="gift-outline" onPress={create} loading={busy} />
          ) : (
            <Empty text="La squadra non ha ancora organizzato il Secret Santa: chiedi a un admin!" icon="gift-outline" />
          )}
        </Screen>
        <Snowfall />
      </View>
    );
  }

  const participants = data?.participants ?? [];
  const me = participants.find((p) => p.user_id === userId) ?? null;
  const myAssignment = me ? data?.assignments.find((a) => a.giver_id === me.id) : undefined;
  const receiver = myAssignment ? participants.find((p) => p.id === myAssignment.receiver_id) : undefined;
  const receiverWish = receiver ? data?.wishes.find((w) => w.participant_id === receiver.id)?.wishlist : undefined;
  const myWish = me ? (data?.wishes.find((w) => w.participant_id === me.id)?.wishlist ?? '') : '';
  const wishText = wish ?? myWish;
  const wishOf = (id: string) => data?.wishes.find((w) => w.participant_id === id)?.wishlist;

  async function saveWish() {
    if (!me) return;
    setBusy(true);
    const err = await santaRpc('santa_set_wishlist', { p_participant: me.id, p_wishlist: wishText });
    setBusy(false);
    if (err) return showMessage('Errore', err);
    setWish(null);
    showMessage('Lista salvata', 'La vedranno gli altri partecipanti.');
    reload();
  }

  return (
    <View style={{ flex: 1 }}>
      <Screen refreshing={refreshing} onRefresh={reload}>
        <SantaHero santa={santa} babboName={data?.babboName} />

        {isBabbo && (
          <Button title="Gestisci il Secret Santa" icon="settings-outline" onPress={() => router.push('/secret-santa/manage')} />
        )}

        {me ? (
          <>
            <SectionTitle>Il tuo abbinamento</SectionTitle>
            {!santa.drawn_at || !receiver ? (
              <Card>
                <Muted>Babbo Natale non ha ancora fatto il sorteggio. Riceverai una notifica appena è pronto.</Muted>
              </Card>
            ) : revealed ? (
              <Card style={{ backgroundColor: SANTA_COLORS.greenLight, borderColor: SANTA_COLORS.green }}>
                <Muted>Fai il regalo a</Muted>
                <Text style={{ fontSize: 28, fontWeight: '800', color: SANTA_COLORS.green, marginTop: 2 }}>{receiver.display_name}</Text>
                <Text style={[styles.label, { marginTop: 12, marginBottom: 2 }]}>La sua lista dei desideri</Text>
                <Text style={{ color: receiverWish ? colors.text : colors.muted }}>
                  {receiverWish || 'Non ha ancora scritto niente: puoi riguardare più avanti.'}
                </Text>
                <Button small title="Nascondi" icon="eye-off-outline" variant="ghost" onPress={() => setRevealed(false)} />
              </Card>
            ) : (
              <Pressable onPress={() => setRevealed(true)}>
                <View
                  style={[
                    styles.card,
                    { alignItems: 'center', paddingVertical: 26, borderStyle: 'dashed', borderWidth: 2, borderColor: SANTA_COLORS.red, backgroundColor: SANTA_COLORS.redLight },
                  ]}
                >
                  <Ionicons name="gift" size={40} color={SANTA_COLORS.red} />
                  <Text style={{ fontSize: 17, fontWeight: '700', color: SANTA_COLORS.red, marginTop: 8 }}>Tocca per scoprire a chi fai il regalo</Text>
                  <Muted style={{ marginTop: 4 }}>Occhio a chi ti guarda il telefono!</Muted>
                </View>
              </Pressable>
            )}
          </>
        ) : (
          <Card style={{ marginTop: 10 }}>
            <Muted>Non partecipi a questo Secret Santa. Se vuoi entrare, chiedi a Babbo Natale.</Muted>
          </Card>
        )}

        <SectionTitle>Partecipanti ({participants.length})</SectionTitle>
        <Card>
          {/* elenco in ordine alfabetico su due colonne: prima si legge la sinistra, poi la destra */}
          {participants.length ? (
            <View style={{ flexDirection: 'row' }}>
              {[participants.slice(0, Math.ceil(participants.length / 2)), participants.slice(Math.ceil(participants.length / 2))].map((col, c) => (
                <View key={c} style={{ flex: 1, paddingRight: c === 0 ? 8 : 0 }}>
                  {col.map((p) => {
                    const hasWish = !!wishOf(p.id);
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setViewing(p)}
                        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}
                      >
                        {/* regalo pieno = ha scritto la lista dei desideri */}
                        <Ionicons name={hasWish ? 'gift' : 'gift-outline'} size={16} color={SANTA_COLORS.red} />
                        <Text style={{ color: colors.text, flexShrink: 1 }} numberOfLines={1}>
                          {p.display_name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <Muted>Nessuno</Muted>
          )}
          {participants.length > 0 && (
            <Muted style={{ marginTop: 6, fontSize: 12 }}>Tocca un nome per vedere la sua lista dei desideri.</Muted>
          )}
        </Card>

        {me && (
          <>
            <SectionTitle>La mia lista dei desideri</SectionTitle>
            <Field
              label="Idee regalo (le vedono gli altri partecipanti)"
              value={wishText}
              onChangeText={setWish}
              multiline
              maxLength={500}
              placeholder="es. calzettoni rosa, una borraccia, cioccolato fondente…"
            />
            {/* sempre visibile: la pagina non "salta" mentre si scrive */}
            <Button title="Salva la lista" icon="checkmark" onPress={saveWish} loading={busy} disabled={wish === null || wish === myWish} />
          </>
        )}

        {!isBabbo && membership.is_admin && (
          <Button small title="Diventa Babbo Natale" icon="swap-horizontal" variant="ghost" onPress={becomeBabbo} />
        )}
      </Screen>
      <Snowfall />
      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable
          onPress={() => setViewing(null)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}
        >
          {/* il tocco dentro la scheda non la chiude */}
          <Pressable onPress={() => {}} style={[styles.card, { padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <Ionicons name="gift" size={22} color={SANTA_COLORS.red} />
              <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]} numberOfLines={2}>
                {viewing?.display_name}
              </Text>
            </View>
            <Text style={[styles.label, { marginTop: 14, marginBottom: 4 }]}>Lista dei desideri</Text>
            <Text selectable style={{ color: viewing && wishOf(viewing.id) ? colors.text : colors.muted, lineHeight: 21 }}>
              {(viewing && wishOf(viewing.id)) || 'Non ha ancora scritto niente.'}
            </Text>
            <Button title="Chiudi" variant="secondary" onPress={() => setViewing(null)} />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
