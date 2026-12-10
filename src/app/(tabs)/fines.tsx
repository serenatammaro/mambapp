import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  colors,
  confirmAction,
  Empty,
  Loading,
  Muted,
  Screen,
  Segmented,
  showMessage,
  styles,
} from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { formatDate, formatEuro, isFineOverdue } from '@/lib/format';
import { errorMessage, supabase } from '@/lib/supabase';
import { Fine, FineCredit, FinePaymentClaim } from '@/lib/types';
import { CreditCard } from '@/components/FineCredit';
import { useTheme } from '@/hooks/useTheme';

type View_ = 'mine' | 'all' | 'late' | 'summary';

/** Chiave della persona multata (le multe di utenti eliminati sono "Ex membro") */
const personKey = (f: Fine) => f.user_id ?? 'ex';
const personName = (f: Fine) => f.profile?.username ?? 'Ex membro';
// quanto resta da pagare e quanto e' gia' entrato in cassa (anche la parte scalata dall'anticipo)
const dueOf = (f: Fine) => (f.paid ? 0 : Number(f.amount) - Number(f.prepaid_amount ?? 0));
const paidOf = (f: Fine) => (f.paid ? Number(f.amount) : Number(f.prepaid_amount ?? 0));
const sumDue = (fines: Fine[]) => fines.reduce((s, f) => s + dueOf(f), 0);
const sumPaid = (fines: Fine[]) => fines.reduce((s, f) => s + paidOf(f), 0);

export default function FinesScreen() {
  const theme = useTheme();
  const { team, membership, perms } = useCurrentTeam();
  const [view, setView] = useState<View_>('mine');
  // filtro per giocatore (Tutte, In ritardo, Riepilogo); null = tutti
  const [person, setPerson] = useState<string | null>(null);

  const { data, loading, refreshing, reload } = useData(async () => {
    const [fines, credits] = await Promise.all([
      supabase
        .from('fines')
        .select('*, profile:profiles!fines_user_id_fkey(username)')
        .eq('team_id', team.id)
        .order('fine_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.rpc('fine_credits', { p_team: team.id }),
    ]);
    // pagamenti "Ho pagato" in attesa: i miei, o di tutti per l'esattore (se la migrazione 029 manca, nessuno)
    const { data: claims } = await supabase
      .from('fine_payment_claims')
      .select('*, profile:profiles!fine_payment_claims_user_id_fkey(username)')
      .eq('team_id', team.id)
      .eq('status', 'pending')
      .order('created_at');
    // se la migrazione degli anticipi non c'e' ancora, si va avanti senza crediti
    return {
      fines: unwrap(fines) as Fine[],
      credits: (credits.data as FineCredit[] | null) ?? [],
      claims: (claims as FinePaymentClaim[] | null) ?? [],
    };
  }, [team.id]);

  const list = data?.fines ?? [];
  const claims = data?.claims ?? [];
  const myClaims = claims.filter((c) => c.user_id === membership.user_id);
  const toConfirm = perms.canManageFines ? claims : [];
  const myDue = sumDue(list.filter((f) => f.user_id === membership.user_id));
  const myPending = myClaims.reduce((s, c) => s + Number(c.amount), 0);
  const credits = data?.credits ?? [];
  const creditOf = (userId: string | null) => credits.find((c) => c.user_id === userId);
  const myCredit = creditOf(membership.user_id);
  const totalDue = sumDue(list);
  const overdue = list.filter(isFineOverdue);
  const totalOverdue = sumDue(overdue);
  const totalPaid = sumPaid(list);
  const totalCredit = credits.reduce((s, c) => s + Number(c.credit), 0);
  // persone con almeno una multa, in ordine alfabetico, per il filtro
  const people = [
    ...new Map([...list.map((f) => [personKey(f), personName(f)] as const), ...credits.map((c) => [c.user_id, c.username] as const)]).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const personCredit = view !== 'mine' && person ? creditOf(person) : undefined;
  const byPerson = (fines: Fine[]) => (person ? fines.filter((f) => personKey(f) === person) : fines);
  const visible =
    view === 'mine' ? list.filter((f) => f.user_id === membership.user_id) : view === 'late' ? byPerson(overdue) : byPerson(list);
  const visiblePaid = sumPaid(visible);
  const visibleDue = sumDue(visible);

  async function togglePaid(f: Fine) {
    const { error } = await supabase
      .from('fines')
      .update({ paid: !f.paid, paid_at: f.paid ? null : new Date().toISOString() })
      .eq('id', f.id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  async function resolveClaim(c: FinePaymentClaim, accept: boolean) {
    const who = c.profile?.username ?? 'questa persona';
    const ok = await confirmAction(
      accept ? 'Confermi di aver ricevuto i soldi?' : 'Pagamento non ricevuto?',
      accept
        ? `${formatEuro(c.amount)} da ${who} (${c.method}). Le sue multe da pagare si segnano pagate; quello che avanza resta come anticipo.`
        : `${formatEuro(c.amount)} da ${who} (${c.method}). Le multe restano da pagare e ${who} riceve una notifica.`,
      accept ? 'Conferma' : 'Non ricevuto',
    );
    if (!ok) return;
    const { error } = await supabase.rpc('fine_resolve_claim', { p_claim: c.id, p_accept: accept });
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  async function remove(f: Fine) {
    if (!(await confirmAction('Eliminare la multa?', `${f.reason} - ${formatEuro(f.amount)}`, 'Elimina'))) return;
    const { error } = await supabase.from('fines').delete().eq('id', f.id);
    if (error) return showMessage('Errore', errorMessage(error));
    reload();
  }

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <View style={[styles.row, { gap: 10, marginBottom: 12 }]}>
        <Card style={{ flex: 1, marginBottom: 0 }}>
          <Muted>Da incassare</Muted>
          <Text style={[styles.cardTitle, { color: colors.danger, fontSize: 20 }]}>{formatEuro(totalDue)}</Text>
          {totalOverdue > 0 && <Muted style={{ fontSize: 12 }}>di cui in ritardo {formatEuro(totalOverdue)}</Muted>}
        </Card>
        <Card style={{ flex: 1, marginBottom: 0 }}>
          <Muted>In cassa</Muted>
          <Text style={[styles.cardTitle, { color: theme.primary, fontSize: 20 }]}>{formatEuro(totalPaid)}</Text>
          {perms.canManageFines && totalCredit > 0 && (
            <Muted style={{ fontSize: 12 }}>+ anticipi da usare {formatEuro(totalCredit)}</Muted>
          )}
        </Card>
      </View>

      {perms.canManageFines && (
        <View style={[styles.row, { gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Button title="Nuova multa" icon="add" onPress={() => router.push('/fine/new')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Tariffario" icon="list" variant="secondary" onPress={() => router.push('/fine/rules')} />
          </View>
        </View>
      )}
      {perms.canManageFines && (
        <View style={[styles.row, { gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Button title="Anticipo" icon="wallet-outline" variant="secondary" onPress={() => router.push('/fine/advance')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="Pagamenti" icon="card-outline" variant="secondary" onPress={() => router.push('/fine/payment-settings')} />
          </View>
        </View>
      )}
      {!loading && (myDue > myPending || myClaims.length > 0) && (
        <Button
          title={myDue > myPending ? `Paga le tue multe (${formatEuro(myDue - myPending)})` : 'Pagamento in attesa di conferma'}
          icon="card-outline"
          variant={myDue > myPending ? 'primary' : 'ghost'}
          onPress={() => router.push('/fine/pay')}
        />
      )}
      {!loading && toConfirm.length > 0 && (
        <Card style={{ borderColor: colors.danger, borderWidth: 1.5 }}>
          <Text style={[styles.cardTitle, { marginBottom: 6 }]}>
            {toConfirm.length === 1 ? '1 pagamento da confermare' : `${toConfirm.length} pagamenti da confermare`}
          </Text>
          {toConfirm.map((c) => (
            <View key={c.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>
                {c.profile?.username ?? 'Ex membro'} · {formatEuro(c.amount)} · {c.method}
              </Text>
              <Muted style={{ fontSize: 12 }}>
                {`pagato il ${formatDate(c.paid_on ?? c.created_at)}`}
                {c.note ? ` · ${c.note}` : ''}
              </Muted>
              <View style={[styles.row, { gap: 8, marginTop: 6 }]}>
                <Button small title="Conferma" icon="checkmark" onPress={() => resolveClaim(c, true)} />
                <Button small title="Non ricevuto" variant="ghost" onPress={() => resolveClaim(c, false)} />
              </View>
            </View>
          ))}
        </Card>
      )}
      {!perms.canManageFines && (
        <Button title="Vedi tariffario" icon="list" variant="ghost" onPress={() => router.push('/fine/rules')} />
      )}

      <View style={{ height: 8 }} />
      <Segmented
        options={[
          { value: 'mine', label: 'Mie' },
          { value: 'all', label: 'Tutte' },
          { value: 'late', label: overdue.length ? `In ritardo (${overdue.length})` : 'In ritardo' },
          { value: 'summary', label: 'Riepilogo' },
        ]}
        value={view}
        onChange={setView}
      />

      {view !== 'mine' && people.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12, flexGrow: 0 }} contentContainerStyle={{ gap: 6, alignItems: 'flex-start' }}>
          {[[null, 'Tutti'] as [string | null, string], ...people].map(([key, label]) => {
            const on = person === key;
            return (
              <Pressable
                key={key ?? 'tutti'}
                onPress={() => setPerson(key)}
                style={{
                  paddingVertical: 6,
                  paddingHorizontal: 12,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: theme.primary,
                  backgroundColor: on ? theme.primary : colors.card,
                }}
              >
                <Text style={{ color: on ? theme.onPrimary : theme.primary, fontWeight: '600' }}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {!loading && view === 'mine' && myCredit && Number(myCredit.credit) > 0 && (
        <CreditCard credit={Number(myCredit.credit)} advanced={Number(myCredit.advanced)} />
      )}
      {!loading && personCredit && Number(personCredit.credit) > 0 && view !== 'summary' && (
        <CreditCard credit={Number(personCredit.credit)} advanced={Number(personCredit.advanced)} name={personCredit.username} />
      )}

      {loading ? (
        <Loading />
      ) : view === 'summary' ? (
        <Summary fines={visible} credits={person ? credits.filter((c) => c.user_id === person) : credits} />
      ) : visible.length === 0 ? (
        <Empty text="Nessuna multa" icon="happy-outline" />
      ) : (
        visible.map((f) => (
          <Card key={f.id}>
            <View style={styles.between}>
              <Text style={[styles.cardTitle, { flex: 1 }]}>{f.reason}</Text>
              <Text style={[styles.cardTitle, { color: f.paid ? theme.primary : colors.danger }]}>{formatEuro(f.amount)}</Text>
            </View>
            <View style={[styles.between, { marginTop: 6 }]}>
              <Muted style={{ flex: 1, marginRight: 8 }}>
                {view !== 'mine' ? `${personName(f)} · ` : ''}
                {formatDate(f.fine_date)}
                {!f.paid && f.due_date ? ` · scade il ${formatDate(f.due_date)}` : ''}
              </Muted>
              <Badge
                text={f.paid ? 'Pagata' : isFineOverdue(f) ? 'In ritardo' : 'Da pagare'}
                tone={f.paid ? 'success' : isFineOverdue(f) ? 'danger' : 'warning'}
              />
            </View>
            {Number(f.prepaid_amount) > 0 && (
              <Muted style={{ marginTop: 4, fontSize: 12 }}>
                {f.paid && Number(f.prepaid_amount) >= Number(f.amount)
                  ? 'Pagata con l’anticipo'
                  : `${formatEuro(f.prepaid_amount)} scalati dall’anticipo${f.paid ? '' : ` · restano ${formatEuro(dueOf(f))}`}`}
              </Muted>
            )}
            {perms.canManageFines && (
              <View style={[styles.row, { gap: 8, marginTop: 10 }]}>
                <Button small title={f.paid ? 'Segna da pagare' : 'Segna pagata'} variant="secondary" onPress={() => togglePaid(f)} />
                <Button small title="Elimina" variant="danger" onPress={() => remove(f)} />
              </View>
            )}
          </Card>
        ))
      )}

      {!loading && visible.length > 0 && (
        <Totals
          rows={
            view === 'mine'
              ? [
                  { label: 'Totale da pagare', amount: visibleDue, color: colors.danger },
                  { label: 'Totale multe pagate', amount: visiblePaid, color: theme.primary },
                  // soldi lasciati in anticipo e non ancora usati per le multe
                  ...(myCredit ? [{ label: 'Anticipo non ancora usato', amount: Number(myCredit.credit), color: colors.text }] : []),
                ]
              : view === 'late'
                ? [{ label: 'Totale da incassare (in ritardo)', amount: visibleDue, color: colors.danger }]
                : [
                    { label: 'Totale incassato', amount: visiblePaid, color: theme.primary },
                    { label: 'Totale da incassare', amount: visibleDue, color: colors.danger },
                    ...(person
                      ? personCredit
                        ? [{ label: 'Anticipo non ancora usato', amount: Number(personCredit.credit), color: colors.text }]
                        : []
                      : totalCredit > 0
                        ? [{ label: 'Anticipi non ancora usati', amount: totalCredit, color: colors.text }]
                        : []),
                  ]
          }
          person={view !== 'mine' && person ? people.find(([k]) => k === person)?.[1] : undefined}
        />
      )}
    </Screen>
  );
}

/** Riquadro dei totali in fondo alla sezione */
function Totals({ rows, person }: { rows: { label: string; amount: number; color: string }[]; person?: string }) {
  return (
    <Card style={{ marginTop: 6 }}>
      {person ? <Muted style={{ marginBottom: 4 }}>Solo {person}</Muted> : null}
      {rows.map((r) => (
        <View key={r.label} style={[styles.between, { marginVertical: 3 }]}>
          <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{r.label}</Text>
          <Text style={[styles.cardTitle, { color: r.color, fontSize: 18 }]}>{formatEuro(r.amount)}</Text>
        </View>
      ))}
    </Card>
  );
}

function Summary({ fines, credits }: { fines: Fine[]; credits: FineCredit[] }) {
  const theme = useTheme();
  const byUser = new Map<string, { name: string; due: number; paid: number; credit: number }>();
  for (const f of fines) {
    const row = byUser.get(personKey(f)) ?? { name: personName(f), due: 0, paid: 0, credit: 0 };
    row.due += dueOf(f);
    row.paid += paidOf(f);
    byUser.set(personKey(f), row);
  }
  for (const c of credits) {
    const row = byUser.get(c.user_id) ?? { name: c.username, due: 0, paid: 0, credit: 0 };
    row.credit = Number(c.credit);
    byUser.set(c.user_id, row);
  }
  const rows = [...byUser.values()].sort((a, b) => b.due - a.due);
  if (!rows.length) return <Empty text="Nessuna multa registrata" />;
  return (
    <>
      {rows.map((r) => (
        <Card key={r.name}>
          <View style={styles.between}>
            <Text style={[styles.cardTitle, { flex: 1, marginRight: 8 }]}>{r.name}</Text>
            <Text style={[styles.cardTitle, { color: r.due > 0 ? colors.danger : theme.primary }]}>{formatEuro(r.due)}</Text>
          </View>
          <Muted>
            Già pagato: {formatEuro(r.paid)}
            {r.credit > 0 ? ` · anticipo da usare: ${formatEuro(r.credit)}` : ''}
          </Muted>
        </Card>
      ))}
    </>
  );
}
