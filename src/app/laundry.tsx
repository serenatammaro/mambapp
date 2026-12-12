// Lavandaia della squadra: chi e' di turno, il giro, e (per admin e mister) impostazioni ed esclusioni
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { FilterChip } from '@/components/Filters';
import { Badge, Button, Card, colors, confirmAction, Empty, Field, Loading, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { toDateOnly } from '@/lib/format';
import {
  currentDraw,
  dayName,
  formatLaundryDay,
  LAUNDRY_DEFAULT_NOTE,
  LAUNDRY_DEFAULTS,
  LaundryDraw,
  LaundryExclusion,
  LaundrySettings,
  showLaundryPopup,
  todayIso,
  WEEK_DAYS,
} from '@/lib/laundry';
import { errorMessage, supabase } from '@/lib/supabase';

interface Player {
  user_id: string;
  username: string;
}

function DayPicker({ label, value, onChange }: { label: string; value: number; onChange: (dow: number) => void }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {WEEK_DAYS.map((d) => (
          <FilterChip key={d.dow} label={d.short} on={value === d.dow} onPress={() => onChange(d.dow)} />
        ))}
      </View>
    </View>
  );
}

export default function LaundryScreen() {
  const theme = useTheme();
  const { team, membership, perms } = useCurrentTeam();
  const manager = perms.canManageTeam;
  const me = membership.user_id;

  const { data, loading, refreshing, reload } = useData(async () => {
    const [settings, draws, exclusions, members] = await Promise.all([
      supabase.from('laundry_settings').select('*').eq('team_id', team.id).maybeSingle(),
      supabase.from('laundry_draws').select('*').eq('team_id', team.id).order('created_at', { ascending: false }).limit(60),
      supabase.from('laundry_exclusions').select('*').eq('team_id', team.id),
      supabase.from('team_members').select('user_id, profile:profiles(username)').eq('team_id', team.id).eq('status', 'active').eq('is_player', true),
    ]);
    const players = ((unwrap(members) ?? []) as unknown as { user_id: string; profile: { username: string } | null }[])
      .map((m) => ({ user_id: m.user_id, username: m.profile?.username ?? '?' }))
      .sort((a, b) => a.username.localeCompare(b.username, 'it', { sensitivity: 'base' }));
    return {
      settings: unwrap(settings) as LaundrySettings | null,
      draws: unwrap(draws) as LaundryDraw[],
      exclusions: unwrap(exclusions) as LaundryExclusion[],
      players: players as Player[],
    };
  }, [team.id]);

  // modulo impostazioni (solo admin e mister): null = valori salvati
  const [form, setForm] = useState<Omit<LaundrySettings, 'team_id' | 'round'> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [untilFor, setUntilFor] = useState<string | null>(null);
  const [untilDate, setUntilDate] = useState<Date>(() => new Date(Date.now() + 7 * 86400000));

  if (loading || !data) return <Loading />;

  const saved = data.settings;
  const values = form ?? {
    enabled: saved?.enabled ?? false,
    draw_dow: saved?.draw_dow ?? LAUNDRY_DEFAULTS.draw_dow,
    pickup_dow: saved?.pickup_dow ?? LAUNDRY_DEFAULTS.pickup_dow,
    return_dow: saved?.return_dow ?? LAUNDRY_DEFAULTS.return_dow,
    note: saved?.note ?? null,
  };
  const set = (patch: Partial<typeof values>) => setForm({ ...values, ...patch });
  const nameOf = (id: string | null) => data.players.find((p) => p.user_id === id)?.username ?? 'Ex membro';

  const current = currentDraw(data.draws);
  const today = todayIso();
  const activeExclusions = data.exclusions.filter((e) => !e.until || e.until >= today);
  const isExcluded = (id: string) => activeExclusions.find((e) => e.user_id === id);
  const round = saved?.round ?? 1;
  const doneThisRound = new Set(data.draws.filter((d) => d.round === round && !d.canceled_at).map((d) => d.user_id));
  const valid = data.draws.filter((d) => !d.canceled_at);

  async function rpc(key: string, name: string, args: Record<string, unknown>) {
    setBusy(key);
    const { error } = await supabase.rpc(name, args);
    setBusy(null);
    if (error) {
      showMessage('Errore', errorMessage(error));
      return false;
    }
    await reload();
    return true;
  }

  async function save() {
    const ok = await rpc('save', 'laundry_save_settings', {
      p_team: team.id,
      p_enabled: values.enabled,
      p_draw_dow: values.draw_dow,
      p_pickup_dow: values.pickup_dow,
      p_return_dow: values.return_dow,
      p_note: values.note ?? '',
    });
    if (ok) {
      setForm(null);
      showMessage(
        'Salvato',
        values.enabled
          ? `Ogni ${dayName(values.draw_dow)} dalle 9 l’app estrae la lavandaia e le manda una notifica.`
          : 'La lavandaia è disattivata: nessuna estrazione automatica.',
      );
    }
  }

  async function drawNow() {
    const yes = await confirmAction(
      current ? 'Rifare l’estrazione?' : 'Estrarre adesso?',
      current
        ? `${nameOf(current.user_id)} non sarà più di turno (non perde il turno: verrà estratta più avanti) ed esce un’altra persona. Entrambe ricevono una notifica.`
        : 'Esce subito una persona, che riceve la notifica con i giorni di ritiro e riconsegna.',
      current ? 'Rifai' : 'Estrai',
    );
    if (yes) await rpc('draw', 'laundry_draw_now', { p_team: team.id });
  }

  async function exclude(p: Player, until: string | null) {
    if (await rpc('excl', 'laundry_set_exclusion', { p_team: team.id, p_user: p.user_id, p_excluded: true, p_until: until })) setUntilFor(null);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {/* chi e' di turno */}
      {current ? (
        <Card style={{ backgroundColor: '#E3F2FD', borderColor: '#1E88E5' }}>
          <View style={[styles.row, { gap: 12 }]}>
            <Ionicons name="water" size={32} color="#1E88E5" />
            <View style={{ flex: 1 }}>
              <Muted>Di turno per il bucato</Muted>
              <Text style={[styles.cardTitle, { fontSize: 20 }]}>{current.user_id === me ? 'Tu!' : nameOf(current.user_id)}</Text>
            </View>
          </View>
          <Text style={{ marginTop: 10, fontSize: 15 }}>
            Ritiro: <Text style={{ fontWeight: '700' }}>{formatLaundryDay(current.pickup_date)}</Text>
          </Text>
          <Text style={{ fontSize: 15 }}>
            Riconsegna: <Text style={{ fontWeight: '700' }}>{formatLaundryDay(current.return_date)}</Text>
          </Text>
          <Button
            small
            title="Vedi il messaggio"
            icon="sparkles-outline"
            variant="ghost"
            onPress={() =>
              showLaundryPopup({
                teamName: team.name,
                pickup: current.pickup_date,
                ret: current.return_date,
                note: saved?.note?.trim() || LAUNDRY_DEFAULT_NOTE,
                otherName: current.user_id === me ? undefined : nameOf(current.user_id),
              })
            }
          />
        </Card>
      ) : (
        <Card>
          <Muted>
            {saved?.enabled
              ? `Nessuno è di turno adesso. La prossima estrazione è ${dayName(saved.draw_dow)} dalle 9.`
              : manager
                ? 'La lavandaia non è attiva: attivala qui sotto, scegli i giorni e l’app estrarrà a turno chi fa il bucato delle divise.'
                : 'La lavandaia non è attiva in questa squadra.'}
          </Muted>
        </Card>
      )}

      {saved?.enabled && (
        <>
          <SectionTitle>Il giro</SectionTitle>
          <Card>
            <Muted>Si estrae a turno: ognuno una volta prima di ricominciare.</Muted>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {data.players.map((p) => (
                <Badge
                  key={p.user_id}
                  text={`${p.username}${isExcluded(p.user_id) ? ' · escluso' : doneThisRound.has(p.user_id) ? ' ✓' : ''}`}
                  tone={isExcluded(p.user_id) ? 'warning' : doneThisRound.has(p.user_id) ? 'success' : 'neutral'}
                />
              ))}
            </View>
            <Muted style={{ marginTop: 8, fontSize: 13 }}>✓ = ha già fatto il bucato in questo giro</Muted>
          </Card>
        </>
      )}

      {manager && (
        <>
          <SectionTitle>Impostazioni</SectionTitle>
          <Card>
            <View style={[styles.between, { marginBottom: 12 }]}>
              <Text style={[styles.cardTitle, { flex: 1 }]}>Lavandaia attiva</Text>
              <Switch value={values.enabled} onValueChange={(v) => set({ enabled: v })} trackColor={{ true: theme.primary, false: colors.border }} />
            </View>
            <DayPicker label="Giorno dell’estrazione (dalle 9)" value={values.draw_dow} onChange={(v) => set({ draw_dow: v })} />
            <DayPicker label="Giorno di ritiro delle divise" value={values.pickup_dow} onChange={(v) => set({ pickup_dow: v })} />
            <DayPicker label="Giorno di riconsegna" value={values.return_dow} onChange={(v) => set({ return_dow: v })} />
            <Field
              label="Promemoria nel messaggio"
              value={values.note ?? ''}
              onChangeText={(t) => set({ note: t })}
              placeholder={LAUNDRY_DEFAULT_NOTE}
              maxLength={200}
              multiline
            />
            <Muted style={{ fontSize: 13, marginBottom: 10 }}>
              Esempio: estrazione {dayName(values.draw_dow)}, ritiro {dayName(values.pickup_dow)}, riconsegna {dayName(values.return_dow)}{' '}
              successivo.
            </Muted>
            {form && <Button title="Salva" icon="checkmark" onPress={save} loading={busy === 'save'} />}
          </Card>

          {saved?.enabled && (
            <Button
              title={current ? 'Rifai l’estrazione' : 'Estrai adesso'}
              icon="shuffle"
              variant={current ? 'secondary' : 'primary'}
              onPress={drawNow}
              loading={busy === 'draw'}
            />
          )}

          <SectionTitle>Esclusioni</SectionTitle>
          <Muted style={{ marginBottom: 8 }}>
            Chi è escluso (infortunio, assenza…) viene saltato ma non perde il turno: quando rientra viene estratto per primo.
          </Muted>
          {data.players.length === 0 && <Empty text="Nessun giocatore in rosa" icon="people-outline" />}
          {data.players.map((p) => {
            const ex = isExcluded(p.user_id);
            return (
              <Card key={p.user_id}>
                <View style={styles.between}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{p.username}</Text>
                    {ex && <Muted>{ex.until ? `Escluso fino al ${formatLaundryDay(ex.until)}` : 'Escluso finché non lo togli'}</Muted>}
                  </View>
                  {ex ? (
                    <Button
                      small
                      title="Rimetti nel giro"
                      variant="ghost"
                      onPress={() => rpc('excl', 'laundry_set_exclusion', { p_team: team.id, p_user: p.user_id, p_excluded: false, p_until: null })}
                    />
                  ) : (
                    <Button small title={untilFor === p.user_id ? 'Chiudi' : 'Escludi'} variant="ghost" onPress={() => setUntilFor(untilFor === p.user_id ? null : p.user_id)} />
                  )}
                </View>
                {!ex && untilFor === p.user_id && (
                  <View style={{ marginTop: 10 }}>
                    <Button small title="Finché non lo tolgo" variant="secondary" onPress={() => exclude(p, null)} loading={busy === 'excl'} />
                    <View style={{ height: 10 }} />
                    <DateTimeField label="Oppure fino al giorno" mode="date" value={untilDate} onChange={setUntilDate} />
                    <Button small title={`Escludi fino al ${formatLaundryDay(toDateOnly(untilDate))}`} onPress={() => exclude(p, toDateOnly(untilDate))} loading={busy === 'excl'} />
                  </View>
                )}
              </Card>
            );
          })}
        </>
      )}

      {valid.length > 0 && (
        <>
          <SectionTitle>Ultimi turni</SectionTitle>
          {valid.slice(0, 10).map((d) => (
            <Card key={d.id}>
              <View style={styles.between}>
                <Text style={styles.cardTitle}>{d.user_id === me ? 'Tu' : nameOf(d.user_id)}</Text>
                {!d.auto && <Badge text="estratta a mano" />}
              </View>
              <Muted>
                Ritiro {formatLaundryDay(d.pickup_date)} · riconsegna {formatLaundryDay(d.return_date)}
              </Muted>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
