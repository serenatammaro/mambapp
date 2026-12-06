// Pannello tecnico riservato al super admin: utenti, squadre e codici di creazione
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AdminSupportList, loadSupportMessages } from '@/components/AdminSupport';
import { AdminTeamCodes } from '@/components/AdminTeamCodes';
import { AdminTeamsList, filterTeams, loadAdminTeams } from '@/components/AdminTeams';
import { AdminUsersList, filterUsers, loadAdminUsers, loadOpenCodeRequests } from '@/components/AdminUsers';
import { Field, Loading, Muted, Screen, Segmented } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/hooks/useData';

type Tab = 'users' | 'teams' | 'codes' | 'support';

export default function SuperAdminScreen() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [chosenTab, setTab] = useState<Tab | null>(params.tab ?? null);
  const [filter, setFilter] = useState('');

  const { data, loading, refreshing, reload, error } = useData(async () => {
    const [users, teams, requests, support] = await Promise.all([
      loadAdminUsers(),
      loadAdminTeams(),
      loadOpenCodeRequests(),
      loadSupportMessages(),
    ]);
    return { users, teams, requests, support };
  }, []);

  if (!profile?.is_super_admin) return <Muted style={{ padding: 20 }}>Accesso riservato.</Muted>;
  if (loading) return <Loading />;

  const requests = data?.requests ?? {};
  const support = data?.support ?? [];
  const openSupport = support.filter((m) => !m.resolved_at).length;
  const openRequests = Object.keys(requests).length;
  // si apre dove c'e' qualcosa da fare: richieste di codice, poi messaggi all'assistenza
  const tab: Tab = chosenTab ?? (openRequests ? 'codes' : openSupport ? 'support' : 'users');
  const users = data?.users ?? [];
  const teams = data?.teams ?? [];

  return (
    <Screen refreshing={refreshing} onRefresh={reload}>
      <Segmented
        options={[
          { value: 'users', label: `Utenti (${users.length})` },
          { value: 'teams', label: `Squadre (${teams.length})` },
          { value: 'codes', label: openRequests ? `Codici (${openRequests})` : 'Codici' },
          { value: 'support', label: openSupport ? `Aiuto (${openSupport})` : 'Aiuto' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {error ? <Muted style={{ marginBottom: 10 }}>Errore nel caricamento: {error}</Muted> : null}

      {(tab === 'users' || tab === 'teams') && (
        <Field
          label={tab === 'users' ? 'Filtra per username, email o squadra' : 'Filtra per squadra o username di un membro'}
          value={filter}
          onChangeText={setFilter}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Scrivi per filtrare…"
          clearButtonMode="while-editing"
        />
      )}

      {tab === 'users' && <AdminUsersList users={filterUsers(users, filter)} requests={requests} onChanged={reload} />}
      {tab === 'teams' && <AdminTeamsList teams={filterTeams(teams, filter)} onChanged={reload} />}
      {tab === 'codes' && <AdminTeamCodes />}
      {tab === 'support' && <AdminSupportList messages={support} onChanged={reload} />}
    </Screen>
  );
}
