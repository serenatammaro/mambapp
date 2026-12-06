import { router } from 'expo-router';
import { useState } from 'react';
import { EventCard } from '@/components/EventCard';
import { Button, Empty, Loading, Screen, Segmented } from '@/components/ui';
import { unwrap, useData } from '@/hooks/useData';
import { useCurrentTeam } from '@/hooks/useTeam';
import { supabase } from '@/lib/supabase';
import { AttendanceResponse, TeamEvent } from '@/lib/types';

type Filter = 'upcoming' | 'past';

export default function CalendarScreen() {
  const { team, membership, perms } = useCurrentTeam();
  const [filter, setFilter] = useState<Filter>('upcoming');

  const { data, loading, refreshing, reload } = useData(async () => {
    const now = new Date().toISOString();
    let q = supabase.from('events').select('*').eq('team_id', team.id);
    q = filter === 'upcoming' ? q.gte('starts_at', now).order('starts_at') : q.lt('starts_at', now).order('starts_at', { ascending: false }).limit(50);
    const events = unwrap(await q) as TeamEvent[];
    const att = events.length
      ? (unwrap(
          await supabase.from('event_attendance').select('event_id, response').eq('user_id', membership.user_id).in('event_id', events.map((e) => e.id)),
        ) as { event_id: string; response: AttendanceResponse }[])
      : [];
    return { events, responses: Object.fromEntries(att.map((a) => [a.event_id, a.response])) as Record<string, AttendanceResponse> };
  }, [team.id, filter, membership.user_id]);

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      {perms.canManageTeam && <Button title="Nuovo allenamento / partita" icon="add" onPress={() => router.push('/event/new')} />}
      <Segmented
        options={[
          { value: 'upcoming', label: 'In programma' },
          { value: 'past', label: 'Passati' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {loading ? (
        <Loading />
      ) : data?.events.length ? (
        data.events.map((e) => <EventCard key={e.id} event={e} myResponse={data.responses[e.id]} />)
      ) : (
        <Empty text={filter === 'upcoming' ? 'Nessun evento in programma' : 'Nessun evento passato'} icon="calendar-outline" />
      )}
    </Screen>
  );
}
