import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { EventCard } from '@/components/EventCard';
import { addDays, FilterChip, matchesQuery, SearchWithFilters, startOfDay } from '@/components/Filters';
import { Button, Card, Empty, Loading, Muted, Screen, Segmented, styles } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { supabase } from '@/lib/supabase';
import { AttendanceResponse, EventType, TeamEvent } from '@/lib/types';
import { eventLabel, eventTypesFor, useSportTerms } from '@/lib/sport';

type Filter = 'upcoming' | 'past';
type Period = 'all' | 'week' | 'month' | 'custom';

export default function CalendarScreen() {
  const { team, membership, perms } = useCurrentTeam();
  const [filter, setFilter] = useState<Filter>('upcoming');
  // filtri
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [type, setType] = useState<EventType | null>(null);
  const [author, setAuthor] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState(() => startOfDay(new Date()));
  const [to, setTo] = useState(() => addDays(startOfDay(new Date()), 30));

  const { data, loading, refreshing, reload } = useData(async () => {
    const now = new Date().toISOString();
    let q = supabase.from('events').select('*').eq('team_id', team.id);
    q = filter === 'upcoming' ? q.gte('starts_at', now).order('starts_at') : q.lt('starts_at', now).order('starts_at', { ascending: false }).limit(300);
    const events = unwrap(await q) as TeamEvent[];
    const ids = events.map((e) => e.id);
    const authorIds = [...new Set(events.map((e) => e.created_by).filter(Boolean))] as string[];
    const [att, people] = await Promise.all([
      ids.length
        ? supabase.from('event_attendance').select('event_id, response').eq('user_id', membership.user_id).in('event_id', ids)
        : Promise.resolve({ data: [], error: null }),
      authorIds.length ? supabase.from('profiles').select('id, username').in('id', authorIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const responses = (unwrap(att) as { event_id: string; response: AttendanceResponse }[]) ?? [];
    return {
      events,
      responses: Object.fromEntries(responses.map((a) => [a.event_id, a.response])) as Record<string, AttendanceResponse>,
      authors: new Map(((people.data as { id: string; username: string }[] | null) ?? []).map((p) => [p.id, p.username])),
    };
  }, [team.id, filter, membership.user_id]);

  function changeTab(f: Filter) {
    setFilter(f);
    // il periodo "scegli date" riparte da un intervallo sensato per la scheda
    const today = startOfDay(new Date());
    setFrom(f === 'upcoming' ? today : addDays(today, -30));
    setTo(f === 'upcoming' ? addDays(today, 30) : today);
  }

  const { family } = useSportTerms();
  const all = data?.events ?? [];
  const authorName = (id: string | null) => (id ? (data?.authors.get(id) ?? 'Ex membro') : 'Ex membro');
  const authors = [...new Map(all.map((e) => [e.created_by ?? 'ex', authorName(e.created_by)])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1], 'it', { sensitivity: 'base' }),
  );
  // tipi presenti nella scheda (piu' quello scelto, anche se qui non ce ne sono)
  const typesUsed = eventTypesFor(family).filter((t) => t === type || all.some((e) => (e.types?.length ? e.types : ['social']).includes(t)));

  const today = startOfDay(new Date());
  const range: [Date, Date] | null =
    period === 'week'
      ? filter === 'upcoming'
        ? [new Date(0), addDays(today, 8)]
        : [addDays(today, -7), new Date(8.64e15)]
      : period === 'month'
        ? filter === 'upcoming'
          ? [new Date(0), addDays(today, 31)]
          : [addDays(today, -30), new Date(8.64e15)]
        : period === 'custom'
          ? [startOfDay(from), addDays(startOfDay(to), 1)]
          : null;

  const visible = all.filter((e) => {
    if (type && !(e.types?.length ? e.types : ['social']).includes(type)) return false;
    if (author && (e.created_by ?? 'ex') !== author) return false;
    if (range) {
      const t = new Date(e.starts_at);
      if (t < range[0] || t >= range[1]) return false;
    }
    if (query.trim() && !matchesQuery(`${e.title} ${e.opponent ?? ''} ${e.location ?? ''} ${e.notes ?? ''}`, query)) return false;
    return true;
  });
  const filtersActive = !!type || !!author || period !== 'all';
  const anyFilter = filtersActive || !!query.trim();

  function resetFilters() {
    setQuery('');
    setType(null);
    setAuthor(null);
    setPeriod('all');
  }

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {perms.canManageTeam && <Button title="Nuovo allenamento / partita" icon="add" onPress={() => router.push('/event/new')} />}
      <Segmented
        options={[
          { value: 'upcoming', label: 'In programma' },
          { value: 'past', label: 'Passati' },
        ]}
        value={filter}
        onChange={changeTab}
      />

      <SearchWithFilters
        query={query}
        onQuery={setQuery}
        placeholder="Cerca eventi"
        filtersOpen={showFilters}
        onToggleFilters={() => setShowFilters(!showFilters)}
        filtersActive={filtersActive}
      />

      {showFilters && (
        <Card>
          <Text style={[styles.label, { marginBottom: 6 }]}>Tipo</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            <FilterChip label="Tutti" on={type === null} onPress={() => setType(null)} />
            {(typesUsed.length ? typesUsed : eventTypesFor(family)).map((t) => (
              <FilterChip key={t} label={eventLabel(t, family)} on={type === t} onPress={() => setType(t)} />
            ))}
          </View>
          {authors.length > 1 && (
            <>
              <Text style={[styles.label, { marginBottom: 6 }]}>Creato da</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} style={{ flexGrow: 0, marginBottom: 12 }}>
                <FilterChip label="Tutti" on={author === null} onPress={() => setAuthor(null)} />
                {authors.map(([id, name]) => (
                  <FilterChip key={id} label={name} on={author === id} onPress={() => setAuthor(id)} />
                ))}
              </ScrollView>
            </>
          )}
          <Text style={[styles.label, { marginBottom: 6 }]}>Periodo</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: period === 'custom' ? 10 : 0 }}>
            <FilterChip label="Sempre" on={period === 'all'} onPress={() => setPeriod('all')} />
            <FilterChip label={filter === 'upcoming' ? 'Prossima settimana' : 'Ultima settimana'} on={period === 'week'} onPress={() => setPeriod('week')} />
            <FilterChip label={filter === 'upcoming' ? 'Prossimo mese' : 'Ultimo mese'} on={period === 'month'} onPress={() => setPeriod('month')} />
            <FilterChip label="Scegli date" on={period === 'custom'} onPress={() => setPeriod('custom')} />
          </View>
          {period === 'custom' && (
            <View style={[styles.row, { gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <DateTimeField label="Dal" value={from} onChange={setFrom} mode="date" />
              </View>
              <View style={{ flex: 1 }}>
                <DateTimeField label="Al" value={to} onChange={setTo} mode="date" />
              </View>
            </View>
          )}
        </Card>
      )}

      {anyFilter && !loading && (
        <View style={[styles.between, { marginBottom: 8 }]}>
          <Muted>{visible.length === 1 ? '1 evento trovato' : `${visible.length} eventi trovati`}</Muted>
          <Button small title="Azzera filtri" variant="ghost" onPress={resetFilters} />
        </View>
      )}

      {loading ? (
        <Loading />
      ) : visible.length ? (
        visible.map((e) => <EventCard key={e.id} event={e} myResponse={data?.responses[e.id]} />)
      ) : (
        <Empty
          text={anyFilter ? 'Nessun evento con questi filtri' : filter === 'upcoming' ? 'Nessun evento in programma' : 'Nessun evento passato'}
          icon={anyFilter ? 'search-outline' : 'calendar-outline'}
        />
      )}
    </Screen>
  );
}
