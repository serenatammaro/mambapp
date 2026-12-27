import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { allEventDates, RepeatDates } from '@/components/RepeatDates';
import { Button, colors, Field, Muted, Screen, SectionTitle, showMessage, styles } from '@/components/ui';
import { useCurrentTeam } from '@/hooks/useTeam';
import { useTheme } from '@/hooks/useTheme';
import { errorMessage, supabase } from '@/lib/supabase';
import { EventType, TeamMember } from '@/lib/types';
import { eventLabel, eventTypesFor, isGameFamily, useSportTerms } from '@/lib/sport';

function defaultStart() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(20, 30, 0, 0);
  return d;
}

/** Fine predefinita di un ritiro: due giorni dopo l'inizio, a mezzogiorno */
function defaultEnd(start: Date) {
  const d = new Date(start);
  d.setDate(d.getDate() + 2);
  d.setHours(12, 0, 0, 0);
  return d;
}

export default function NewEventScreen() {
  const theme = useTheme();
  const { family } = useSportTerms();
  const { team, membership, perms } = useCurrentTeam();
  // per le carte si parte dalla serata di gioco (allenamenti e ritiri non ci sono)
  const [types, setTypes] = useState<EventType[]>([isGameFamily(family) ? 'match' : 'training']);
  const [title, setTitle] = useState(isGameFamily(family) ? 'Serata di gioco' : 'Allenamento');
  const [titleTouched, setTitleTouched] = useState(false);
  const [startsAt, setStartsAt] = useState(defaultStart);
  const [endsAt, setEndsAt] = useState(() => defaultEnd(defaultStart()));
  const [isPublic, setIsPublic] = useState(false);
  // ripetizione: settimane consecutive e giorni aggiunti a mano
  const [weeks, setWeeks] = useState(1);
  const [extraDays, setExtraDays] = useState<Date[]>([]);
  const [location, setLocation] = useState('');
  const [opponent, setOpponent] = useState('');
  const [notes, setNotes] = useState('');
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const isMatch = types.includes('match');
  const hasOpponent = !isGameFamily(family) && (isMatch || types.includes('friendly'));
  const isRetreat = types.includes('retreat');
  const eventCount = isRetreat ? 1 : allEventDates(startsAt, weeks, extraDays).length;
  const canConvokeNow = perms.canConvoke && eventCount === 1;

  // carica la rosa e preseleziona i giocatori (il mister puo' aggiungere o togliere chiunque)
  useEffect(() => {
    supabase
      .from('team_members')
      .select('*, profile:profiles(id, username)')
      .eq('team_id', team.id)
      .eq('status', 'active')
      .then(({ data }) => {
        const list = ((data as TeamMember[]) ?? []).sort((a, b) =>
          (a.profile?.username ?? '').localeCompare(b.profile?.username ?? ''),
        );
        setMembers(list);
        setSelected(new Set(list.filter((m) => m.is_player).map((m) => m.user_id)));
      });
  }, [team.id]);

  function toggleType(t: EventType) {
    const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t];
    if (!next.length) return; // almeno un tipo
    setTypes(next);
    // titolo automatico finche' non viene scritto a mano
    if (!titleTouched) setTitle(next.map((x) => eventLabel(x, family)).join(' e '));
  }

  function changeStart(d: Date) {
    setStartsAt(d);
    if (endsAt <= d) setEndsAt(defaultEnd(d));
  }

  function toggleMember(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  }

  async function save() {
    if (title.trim().length < 2) return showMessage('Inserisci un titolo');
    if (isRetreat && endsAt <= startsAt) return showMessage('La fine del ritiro deve essere dopo l’inizio');
    const dates = isRetreat ? [startsAt] : allEventDates(startsAt, weeks, extraDays);
    setSaving(true);
    // un evento per ogni data, tutti uguali tranne il giorno
    const { data, error } = await supabase
      .from('events')
      .insert(
        dates.map((d) => ({
          team_id: team.id,
          type: types[0],
          types,
          title: title.trim(),
          starts_at: d.toISOString(),
          ends_at: isRetreat ? endsAt.toISOString() : null,
          is_public: isMatch || isPublic,
          location: location.trim() || null,
          opponent: hasOpponent ? opponent.trim() || null : null,
          notes: notes.trim() || null,
          created_by: membership.user_id,
        })),
      )
      .select('id');
    if (error || !data?.length) {
      setSaving(false);
      return showMessage('Errore', errorMessage(error));
    }
    if (canConvokeNow && selected.size) {
      const { error: convError } = await supabase
        .from('event_attendance')
        .insert([...selected].map((user_id) => ({ event_id: data[0].id, user_id })));
      if (convError) showMessage('Eventi creati, ma errore nelle convocazioni', errorMessage(convError));
    }
    setSaving(false);
    if (data.length === 1) {
      router.replace({ pathname: '/event/[id]', params: { id: data[0].id } });
    } else {
      showMessage(`Creati ${data.length} eventi`, 'Li trovi nel calendario. Le convocazioni si fanno per ogni evento, dal suo dettaglio.');
      router.replace('/(tabs)/calendar');
    }
  }

  return (
    <Screen>
      <Text style={styles.label}>Tipo di evento (anche più di uno)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {eventTypesFor(family).map((t) => {
          const on = types.includes(t);
          return (
            <Pressable
              key={t}
              onPress={() => toggleType(t)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[
                styles.row,
                {
                  gap: 6,
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 20,
                  borderWidth: 1.5,
                  borderColor: theme.primary,
                  backgroundColor: on ? theme.primary : colors.card,
                },
              ]}
            >
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? theme.onPrimary : theme.primary} />
              <Text style={{ color: on ? theme.onPrimary : theme.primary, fontWeight: '600' }}>{eventLabel(t, family)}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field
        label="Titolo"
        value={title}
        onChangeText={(v) => {
          setTitle(v);
          setTitleTouched(true);
        }}
      />
      {hasOpponent && <Field label="Avversario" value={opponent} onChangeText={setOpponent} placeholder="es. Atletico Bar" />}
      <DateTimeField label={isRetreat ? 'Inizio' : 'Data e ora'} value={startsAt} onChange={changeStart} />
      {isRetreat && <DateTimeField label="Fine" value={endsAt} onChange={setEndsAt} />}
      {!isRetreat && (
        <RepeatDates start={startsAt} weeks={weeks} onWeeksChange={setWeeks} extraDays={extraDays} onExtraDaysChange={setExtraDays} />
      )}
      <Field label="Luogo" value={location} onChangeText={setLocation} placeholder="es. Centro sportivo" />
      <Field label="Note (visibili solo alla squadra)" value={notes} onChangeText={setNotes} multiline placeholder="es. portare maglia scura" />

      <View style={[styles.card, styles.between]}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.cardTitle}>Evento pubblico</Text>
          <Muted>
            {isMatch
              ? 'Le partite sono sempre pubbliche: compaiono nella pagina pubblica della squadra.'
              : 'Se attivo, compare nella pagina pubblica della squadra (senza le note). Altrimenti resta solo per la squadra.'}
          </Muted>
        </View>
        <Switch
          value={isMatch || isPublic}
          onValueChange={setIsPublic}
          disabled={isMatch}
          trackColor={{ true: theme.primary, false: colors.border }}
          thumbColor="#FFFFFF"
        />
      </View>

      {canConvokeNow ? (
        <>
          <SectionTitle
            right={
              <Pressable onPress={() => setSelected(selected.size === members.length ? new Set() : new Set(members.map((m) => m.user_id)))}>
                <Text style={{ color: theme.primary, fontWeight: '600' }}>{selected.size === members.length ? 'Nessuno' : 'Tutti'}</Text>
              </Pressable>
            }
          >
            Convocati ({selected.size}/{members.length})
          </SectionTitle>
          <Muted style={{ marginBottom: 8 }}>I convocati riceveranno una notifica e potranno confermare la presenza.</Muted>
          {members.map((m) => {
            const on = selected.has(m.user_id);
            return (
              <Pressable key={m.user_id} onPress={() => toggleMember(m.user_id)} style={[styles.card, styles.row, { paddingVertical: 10 }]}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? theme.primary : colors.muted} />
                <Text style={[styles.cardTitle, { marginLeft: 10 }]}>{m.profile?.username}</Text>
              </Pressable>
            );
          })}
        </>
      ) : (
        <Muted style={{ marginBottom: 8 }}>
          {perms.canConvoke && eventCount > 1
            ? 'Con più date, le convocazioni si fanno evento per evento dal dettaglio di ciascuno (riceverai un promemoria 48 ore prima se mancano).'
            : 'Le convocazioni le farà il mister dal dettaglio dell’evento.'}
        </Muted>
      )}

      <View style={{ height: 10 }} />
      <Button
        title={eventCount === 1 ? (canConvokeNow && selected.size ? 'Crea e convoca' : 'Crea evento') : `Crea ${eventCount} eventi`}
        icon={canConvokeNow && selected.size ? 'send' : 'checkmark'}
        onPress={save}
        loading={saving}
      />
    </Screen>
  );
}
