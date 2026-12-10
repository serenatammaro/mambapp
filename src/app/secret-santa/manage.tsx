// Pannello di Babbo Natale: dettagli, partecipanti, esclusioni, sorteggio e abbinamenti
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Chip, ChipRow } from '@/components/SantaParts';
import { Snowfall } from '@/components/Snowfall';
import { Badge, Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { toDateOnly } from '@/lib/format';
import {
  SANTA_COLORS,
  santaRpc,
  SantaAssignment,
  SantaExclusion,
  SantaParticipant,
  SantaWish,
  SecretSanta,
  compareNames,
  sortByName,
} from '@/lib/santa';
import { errorMessage, supabase } from '@/lib/supabase';
import { TeamMember } from '@/lib/types';

type Member = Pick<TeamMember, 'user_id' | 'is_admin' | 'is_mister'> & { profile?: { username: string } };

// torna indietro; se si e' arrivati qui direttamente (link, ricarica sul web) apre la pagina del Secret Santa
const goBack = () => (router.canGoBack() ? router.back() : router.replace('/secret-santa'));

export default function SantaManageScreen() {
  const { team, membership } = useCurrentTeam();
  const userId = membership.user_id;

  const { data, loading, refreshing, reload } = useData(async () => {
    const santa = unwrap(await supabase.from('secret_santas').select('*').eq('team_id', team.id).maybeSingle()) as SecretSanta | null;
    if (!santa) return null;
    const [parts, assigns, wishes, excl, members] = await Promise.all([
      supabase.from('secret_santa_participants').select('*').eq('santa_id', santa.id).order('display_name'),
      supabase.from('secret_santa_assignments').select('giver_id, receiver_id').eq('santa_id', santa.id),
      supabase.from('secret_santa_wishes').select('participant_id, wishlist'),
      supabase.from('secret_santa_exclusions').select('a, b').eq('santa_id', santa.id),
      supabase.from('team_members').select('user_id, is_admin, is_mister, profile:profiles(username)').eq('team_id', team.id).eq('status', 'active'),
    ]);
    return {
      santa,
      participants: sortByName(unwrap(parts) as SantaParticipant[]),
      assignments: unwrap(assigns) as SantaAssignment[],
      wishes: unwrap(wishes) as SantaWish[],
      exclusions: unwrap(excl) as SantaExclusion[],
      members: (unwrap(members) as unknown as Member[]).sort((a, b) => compareNames(a.profile?.username ?? '', b.profile?.username ?? '')),
    };
  }, [team.id]);

  // dettagli
  const [budget, setBudget] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [date, setDate] = useState<Date | null | undefined>(undefined);
  // persone
  const [newName, setNewName] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [manualWish, setManualWish] = useState<string | null>(null);
  // esclusioni
  const [pair, setPair] = useState<string[]>([]);
  // abbinamenti
  const [showAll, setShowAll] = useState(false);
  const [changing, setChanging] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (loading) return <Loading />;
  if (!data) {
    return (
      <Screen>
        <Empty text="Nessun Secret Santa in corso" icon="gift-outline" />
      </Screen>
    );
  }
  const { santa, participants, assignments, wishes, exclusions, members } = data;
  if (santa.santa_user_id !== userId) {
    return (
      <Screen>
        <Empty text="Questo pannello è solo per Babbo Natale" icon="lock-closed-outline" />
      </Screen>
    );
  }

  const nameOf = (id: string) => participants.find((p) => p.id === id)?.display_name ?? '?';
  const wishOf = (id: string) => wishes.find((w) => w.participant_id === id)?.wishlist;
  const drawn = !!santa.drawn_at && assignments.length > 0;
  const outside = members.filter((m) => !participants.some((p) => p.user_id === m.user_id));
  const babboCandidates = members.filter((m) => (m.is_admin || m.is_mister) && m.user_id !== userId);
  const curDate = date === undefined ? (santa.exchange_date ? new Date(`${santa.exchange_date}T12:00:00`) : null) : date;

  /** esegue una funzione del database, mostra l'errore e ricarica */
  async function run(key: string, name: string, args: Record<string, unknown>) {
    setBusy(key);
    const err = await santaRpc(name, args);
    setBusy(null);
    if (err) {
      showMessage('Errore', err);
      return false;
    }
    await reload();
    return true;
  }

  /** chiede conferma se la modifica cancella un sorteggio gia' fatto */
  async function okToReset() {
    if (!drawn) return true;
    return confirmAction(
      'Il sorteggio andrà rifatto',
      'Modificando partecipanti o esclusioni gli abbinamenti attuali vengono cancellati. Dovrai rifare il sorteggio e tutti riceveranno il nuovo abbinamento.',
      'Continua',
    );
  }

  async function saveDetails() {
    const ok = await run('details', 'santa_update', {
      p_santa: santa.id,
      p_budget: budget ?? santa.budget ?? '',
      p_exchange_date: curDate ? toDateOnly(curDate) : null,
      p_notes: notes ?? santa.notes ?? '',
    });
    if (ok) {
      setBudget(null);
      setNotes(null);
      setDate(undefined);
      showMessage('Salvato');
    }
  }
  const detailsChanged = budget !== null || notes !== null || date !== undefined;

  async function addMember(m: Member) {
    if (!(await okToReset())) return;
    run('add', 'santa_add_participant', { p_santa: santa.id, p_user: m.user_id, p_name: null });
  }

  async function addManual() {
    if (!newName.trim()) return showMessage('Scrivi il nome della persona');
    if (!(await okToReset())) return;
    if (await run('add', 'santa_add_participant', { p_santa: santa.id, p_user: null, p_name: newName.trim() })) setNewName('');
  }

  async function remove(p: SantaParticipant) {
    const yes = await confirmAction(
      `Togliere ${p.display_name}?`,
      drawn
        ? `Chi faceva il regalo a ${p.display_name} lo farà a un’altra persona e riceverà una notifica: gli altri abbinamenti restano uguali.`
        : 'Non parteciperà al Secret Santa.',
      'Togli',
    );
    if (!yes) return;
    setBusy('remove');
    const { data, error } = await supabase.rpc('santa_remove_participant', { p_participant: p.id });
    setBusy(null);
    if (error) return showMessage('Errore', errorMessage(error));
    setOpenId(null);
    await reload();
    if (data === 'kept') showMessage(`${p.display_name} non partecipa più`, 'Gli abbinamenti sono stati sistemati: solo chi cambia ha ricevuto una notifica.');
    else if (data === 'reset')
      showMessage(`${p.display_name} non partecipa più`, 'Con chi è rimasto non si potevano sistemare gli abbinamenti: rifai il sorteggio.');
  }

  async function link(p: SantaParticipant, m: Member) {
    const yes = await confirmAction(
      `Collegare ${p.display_name} a ${m.profile?.username}?`,
      'Da ora vedrà il suo abbinamento nell’app (e riceverà una notifica se il sorteggio è già fatto).',
      'Collega',
    );
    if (yes && (await run('link', 'santa_link_participant', { p_participant: p.id, p_user: m.user_id }))) setOpenId(null);
  }

  async function saveManualWish(p: SantaParticipant) {
    if (await run('wish', 'santa_set_wishlist', { p_participant: p.id, p_wishlist: manualWish ?? '' })) setManualWish(null);
  }

  function togglePair(id: string) {
    setPair((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.slice(-1), id]));
  }

  async function exclude(excluded: boolean, a: string, b: string) {
    if (!(await okToReset())) return;
    if (await run('excl', 'santa_set_exclusion', { p_a: a, p_b: b, p_excluded: excluded })) setPair([]);
  }

  async function draw() {
    if (participants.length < 3) return showMessage('Servono almeno 3 partecipanti');
    const yes = await confirmAction(
      drawn ? 'Rifare il sorteggio?' : 'Fare il sorteggio?',
      drawn
        ? 'Tutti gli abbinamenti cambieranno e chi ha l’app riceverà una notifica con quello nuovo.'
        : `Partecipanti: ${participants.length}. Chi ha l’app riceverà una notifica; a chi non ce l’ha lo comunichi tu.`,
      drawn ? 'Rifai' : 'Sorteggia',
    );
    if (yes && (await run('draw', 'santa_draw', { p_santa: santa.id }))) {
      setShowAll(false);
      showMessage('Sorteggio fatto!', 'Gli abbinamenti sono pronti.');
    }
  }

  async function revealAll() {
    const yes = await confirmAction(
      'Vedere tutti gli abbinamenti?',
      'Scoprirai anche chi ti fa il regalo. Serve solo in caso di emergenza (es. modificare un abbinamento).',
      'Mostra tutti',
    );
    if (yes) setShowAll(true);
  }

  async function changeTo(giver: string, receiver: string) {
    const yes = await confirmAction(
      'Cambiare abbinamento?',
      `${nameOf(giver)} farà il regalo a ${nameOf(receiver)}. Chi lo faceva prima a ${nameOf(receiver)} prenderà il vecchio destinatario di ${nameOf(giver)}. Chi ha l’app riceverà una notifica.`,
      'Cambia',
    );
    if (yes && (await run('change', 'santa_set_assignment', { p_giver: giver, p_receiver: receiver }))) setChanging(null);
  }

  async function passBabbo(m: Member) {
    const yes = await confirmAction(
      `Passare il ruolo a ${m.profile?.username}?`,
      'Sarà lei/lui a gestire il Secret Santa e vedere gli abbinamenti; tu non potrai più gestirlo.',
      'Passa il ruolo',
    );
    if (yes && (await run('babbo', 'santa_set_babbo', { p_santa: santa.id, p_user: m.user_id }))) goBack();
  }

  async function cancelSanta() {
    const yes = await confirmAction(
      'Annullare il Secret Santa?',
      'Verranno cancellati partecipanti, liste dei desideri e abbinamenti di quest’anno. Non si può tornare indietro.',
      'Annulla Secret Santa',
    );
    if (yes && (await run('delete', 'santa_delete', { p_santa: santa.id }))) goBack();
  }

  const visibleAssignments = assignments
    .filter((a) => showAll || !participants.find((p) => p.id === a.giver_id)?.user_id)
    .sort((a, b) => compareNames(nameOf(a.giver_id), nameOf(b.giver_id)));

  return (
    <View style={{ flex: 1 }}>
      <Screen refreshing={refreshing} onRefresh={reload}>
        {/* ---------------- sorteggio e abbinamenti ---------------- */}
        <SectionTitle>Sorteggio</SectionTitle>
        <Card style={{ backgroundColor: drawn ? SANTA_COLORS.greenLight : SANTA_COLORS.redLight }}>
          <Text style={styles.cardTitle}>{drawn ? 'Sorteggio fatto' : 'Sorteggio da fare'}</Text>
          <Muted style={{ marginTop: 4 }}>
            {drawn
              ? 'Chi ha l’app vede il suo abbinamento. Qui sotto trovi quelli da comunicare tu a chi non ha l’app.'
              : 'Controlla partecipanti ed esclusioni, poi fai il sorteggio. Nessuno pesca se stesso e, se possibile, non si ripetono gli abbinamenti dell’anno scorso.'}
          </Muted>
          <Button title={drawn ? 'Rifai il sorteggio' : 'Fai il sorteggio'} icon="shuffle" onPress={draw} loading={busy === 'draw'} variant={drawn ? 'secondary' : 'primary'} />
        </Card>

        {drawn && (
          <>
            <SectionTitle
              right={!showAll ? <Button small title="Mostra tutti" icon="eye-outline" variant="ghost" onPress={revealAll} /> : undefined}
            >
              {showAll ? 'Tutti gli abbinamenti' : 'Da comunicare'}
            </SectionTitle>
            {!visibleAssignments.length && <Muted style={{ marginBottom: 10 }}>Hanno tutti l’app: non devi comunicare niente.</Muted>}
            {visibleAssignments.map((a) => (
              <Card key={a.giver_id}>
                <View style={styles.between}>
                  <Text style={[styles.cardTitle, { flex: 1 }]}>
                    {nameOf(a.giver_id)} <Text style={{ color: colors.muted }}>→</Text> {nameOf(a.receiver_id)}
                  </Text>
                  <Button small title={changing === a.giver_id ? 'Chiudi' : 'Cambia'} variant="ghost" onPress={() => setChanging(changing === a.giver_id ? null : a.giver_id)} />
                </View>
                {wishOf(a.receiver_id) ? <Muted style={{ marginTop: 4 }}>Desideri di {nameOf(a.receiver_id)}: {wishOf(a.receiver_id)}</Muted> : null}
                {changing === a.giver_id && (
                  <View style={{ marginTop: 10 }}>
                    <Muted style={{ marginBottom: 8 }}>{nameOf(a.giver_id)} farà il regalo a:</Muted>
                    <ChipRow>
                      {participants
                        .filter((p) => p.id !== a.giver_id && p.id !== a.receiver_id)
                        .map((p) => (
                          <Chip key={p.id} label={p.display_name} onPress={() => changeTo(a.giver_id, p.id)} />
                        ))}
                    </ChipRow>
                  </View>
                )}
              </Card>
            ))}
            {showAll && <Button small title="Nascondi" icon="eye-off-outline" variant="ghost" onPress={() => setShowAll(false)} />}
          </>
        )}

        {/* ---------------- dettagli ---------------- */}
        <SectionTitle>Dettagli</SectionTitle>
        <Field label="Budget" value={budget ?? santa.budget ?? ''} onChangeText={setBudget} placeholder="es. 15 €" maxLength={60} />
        <View style={[styles.between, { marginBottom: 10 }]}>
          <Text style={styles.label}>Data dello scambio</Text>
          <Switch
            value={!!curDate}
            onValueChange={(on) => setDate(on ? new Date(new Date().getFullYear(), 11, 20, 12) : null)}
            trackColor={{ true: SANTA_COLORS.green }}
          />
        </View>
        {curDate && <DateTimeField label="Giorno" mode="date" value={curDate} onChange={setDate} />}
        <Field
          label="Note per tutti"
          value={notes ?? santa.notes ?? ''}
          onChangeText={setNotes}
          multiline
          maxLength={500}
          placeholder="es. scambio dei regali dopo l’allenamento del 20, pacchetto con il nome sopra"
        />
        {detailsChanged && <Button title="Salva i dettagli" icon="checkmark" onPress={saveDetails} loading={busy === 'details'} />}

        {/* ---------------- partecipanti ---------------- */}
        <SectionTitle>Partecipanti ({participants.length})</SectionTitle>
        {participants.map((p) => {
          const open = openId === p.id;
          return (
            <Card
              key={p.id}
              onPress={() => {
                setOpenId(open ? null : p.id);
                setManualWish(null);
              }}
            >
              <View style={styles.between}>
                <Text style={styles.cardTitle}>{p.display_name}</Text>
                {!p.user_id && <Badge text="senza app" tone="warning" />}
              </View>
              {open && (
                <View style={{ marginTop: 10 }}>
                  {!p.user_id && (
                    <>
                      <Field
                        label="Lista dei desideri (la scrivi tu per lei/lui)"
                        value={manualWish ?? wishOf(p.id) ?? ''}
                        onChangeText={setManualWish}
                        multiline
                        maxLength={500}
                      />
                      {manualWish !== null && <Button small title="Salva la lista" icon="checkmark" onPress={() => saveManualWish(p)} loading={busy === 'wish'} />}
                      {outside.length > 0 && (
                        <>
                          <Muted style={{ marginTop: 10, marginBottom: 8 }}>Si è iscritta/o all’app? Collegala al suo account:</Muted>
                          <ChipRow>
                            {outside.map((m) => (
                              <Chip key={m.user_id} label={m.profile?.username ?? '?'} icon="link-outline" onPress={() => link(p, m)} />
                            ))}
                          </ChipRow>
                        </>
                      )}
                    </>
                  )}
                  <Button small title="Togli dal Secret Santa" icon="person-remove-outline" variant="danger" onPress={() => remove(p)} loading={busy === 'remove'} />
                </View>
              )}
            </Card>
          );
        })}

        {outside.length > 0 && (
          <>
            <Muted style={{ marginTop: 6, marginBottom: 8 }}>Membri della squadra che non partecipano (tocca per aggiungere):</Muted>
            <ChipRow>
              {outside.map((m) => (
                <Chip key={m.user_id} label={m.profile?.username ?? '?'} icon="add" onPress={() => addMember(m)} />
              ))}
            </ChipRow>
          </>
        )}
        <Field label="Aggiungi una persona senza app" value={newName} onChangeText={setNewName} placeholder="Nome (es. Giulia R.)" maxLength={60} />
        <Button small title="Aggiungi" icon="person-add-outline" variant="secondary" onPress={addManual} loading={busy === 'add'} />

        {/* ---------------- esclusioni ---------------- */}
        <SectionTitle>Esclusioni</SectionTitle>
        <Muted style={{ marginBottom: 8 }}>Coppie che non devono pescarsi a vicenda (es. sorelle, fidanzate). Scegli due persone:</Muted>
        <ChipRow>
          {participants.map((p) => (
            <Chip key={p.id} label={p.display_name} selected={pair.includes(p.id)} onPress={() => togglePair(p.id)} />
          ))}
        </ChipRow>
        {pair.length === 2 && (
          <Button
            small
            title={`Escludi ${nameOf(pair[0])} e ${nameOf(pair[1])}`}
            icon="close-circle-outline"
            variant="secondary"
            onPress={() => exclude(true, pair[0], pair[1])}
            loading={busy === 'excl'}
          />
        )}
        {exclusions.map((e) => (
          <Card key={`${e.a}-${e.b}`}>
            <View style={styles.between}>
              <Text style={{ color: colors.text, flex: 1 }}>
                {nameOf(e.a)} e {nameOf(e.b)} <Text style={{ color: colors.muted }}>non si pescano</Text>
              </Text>
              <Button small title="Togli" variant="ghost" onPress={() => exclude(false, e.a, e.b)} />
            </View>
          </Card>
        ))}

        {/* ---------------- ruolo e annullamento ---------------- */}
        {babboCandidates.length > 0 && (
          <>
            <SectionTitle>Passa il ruolo di Babbo Natale</SectionTitle>
            <ChipRow>
              {babboCandidates.map((m) => (
                <Chip key={m.user_id} label={m.profile?.username ?? '?'} icon="swap-horizontal" onPress={() => passBabbo(m)} />
              ))}
            </ChipRow>
          </>
        )}
        <View style={{ marginTop: 20 }}>
          <Button title="Annulla il Secret Santa" icon="trash-outline" variant="danger" onPress={cancelSanta} loading={busy === 'delete'} />
        </View>
      </Screen>
      <Snowfall />
    </View>
  );
}
