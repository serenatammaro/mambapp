// Squadre dell'utente e squadra attualmente selezionata (con il ruolo dell'utente)
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { Permissions, permissionsFor, TeamMember } from '@/lib/types';
import { useAuth } from './useAuth';

const ACTIVE_TEAM_KEY = 'mambapp.activeTeamId';

interface TeamState {
  memberships: TeamMember[];
  /** Membership attiva nella squadra selezionata (null se nessuna) */
  current: TeamMember | null;
  /** Ultima squadra valida: evita crash durante l'uscita da una squadra */
  lastCurrent: TeamMember | null;
  /** Permessi nella squadra corrente */
  perms: Permissions;
  loading: boolean;
  selectTeam: (teamId: string) => void;
  reload: () => Promise<void>;
}

const TeamContext = createContext<TeamState | null>(null);

async function fetchMemberships(userId: string): Promise<TeamMember[]> {
  const { data } = await supabase
    .from('team_members')
    .select('*, team:teams(*)')
    .eq('user_id', userId)
    .order('joined_at');
  return (data as TeamMember[]) ?? [];
}

export function TeamProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [loadedMemberships, setMemberships] = useState<TeamMember[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => storage.getItem(ACTIVE_TEAM_KEY));
  // utente per cui sono state caricate le squadre: se diverso, stiamo caricando
  const [loadedFor, setLoadedFor] = useState<string | undefined | null>(null);
  const loading = !!userId && loadedFor !== userId;

  const reload = useCallback(async () => {
    if (!userId) return;
    setMemberships(await fetchMemberships(userId));
    setLoadedFor(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchMemberships(userId).then((list) => {
      if (cancelled) return;
      setMemberships(list);
      setLoadedFor(userId);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const memberships = userId ? loadedMemberships : [];
  const active = memberships.filter((m) => m.status === 'active');
  const current = active.find((m) => m.team_id === activeId) ?? active[0] ?? null;

  // Ultima squadra valida (pattern "aggiorna lo stato durante il render" di React)
  const [lastCurrent, setLastCurrent] = useState<TeamMember | null>(null);
  if (current && current !== lastCurrent) setLastCurrent(current);
  if (!userId && lastCurrent) setLastCurrent(null);

  const selectTeam = (teamId: string) => {
    storage.setItem(ACTIVE_TEAM_KEY, teamId);
    setActiveId(teamId);
  };

  const value: TeamState = {
    memberships,
    current,
    lastCurrent,
    perms: permissionsFor(current, !!profile?.is_super_admin),
    loading,
    selectTeam,
    reload,
  };

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam() {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error('useTeam deve essere usato dentro TeamProvider');
  return ctx;
}

/** Restituisce la squadra corrente: da usare solo nelle schermate dove esiste sicuramente */
export function useCurrentTeam() {
  const { current: cur, lastCurrent } = useTeam();
  const { profile } = useAuth();
  const current = cur ?? lastCurrent;
  if (!current?.team) throw new Error('Nessuna squadra selezionata');
  return { team: current.team, membership: current, perms: permissionsFor(current, !!profile?.is_super_admin) };
}
