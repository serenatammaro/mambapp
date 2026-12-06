// Dati della vetrina pubblica: leggibili anche senza account, solo campi sicuri
// (le funzioni nel database non restituiscono mai codici, email, multe o foto)
import { supabase } from './supabase';
import { EventType, Position, Sport } from './types';

export interface PublicTeam {
  id: string;
  name: string;
  sport: Sport;
  logo_url: string | null;
  colors: string[];
  players: number;
  misters: string[];
}

export interface PublicMember {
  username: string;
  jersey_number: number | null;
  position: Position | null;
  is_player: boolean;
  is_mister: boolean;
}

export interface PublicEvent {
  id: string;
  title: string;
  types: EventType[];
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  opponent: string | null;
}

export async function listPublicTeams(): Promise<PublicTeam[]> {
  const { data, error } = await supabase.rpc('public_list_teams', { p_search: '' });
  if (error) throw error;
  return (data as PublicTeam[]) ?? [];
}

export async function getPublicTeam(teamId: string) {
  const [teams, roster, events] = await Promise.all([
    listPublicTeams(),
    supabase.rpc('public_team_roster', { p_team: teamId }),
    supabase.rpc('public_team_events', { p_team: teamId }),
  ]);
  if (roster.error) throw roster.error;
  if (events.error) throw events.error;
  return {
    team: teams.find((t) => t.id === teamId) ?? null,
    roster: (roster.data as PublicMember[]) ?? [],
    events: (events.data as PublicEvent[]) ?? [],
  };
}

/** "Mister: Rossi" oppure "Mister: da assegnare" */
export function mistersText(misters: string[]) {
  return `Mister: ${misters.length ? misters.join(', ') : 'da assegnare'}`;
}
