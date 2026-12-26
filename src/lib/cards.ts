// Carte: partite segnate nelle serate e nei tornei (migrazione 041) e classifiche.
import { supabase } from './supabase';
import type { EventType } from './types';

export type CardGame = 'briscola' | 'scopa' | 'scala40';

export const CARD_GAMES: { value: CardGame; label: string; hint: string }[] = [
  { value: 'briscola', label: 'Briscola', hint: 'Punti della partita: in una mano ce ne sono 120 in tutto (60 a 60 è pareggio).' },
  { value: 'scopa', label: 'Scopa', hint: 'Punti finali di ognuno (es. partita a 11, 21 o 31): vince chi ne ha di più.' },
  { value: 'scala40', label: 'Scala 40', hint: 'Punti di penalità di ognuno (chi arriva a 101 è fuori): vince chi ne ha meno.' },
];

export const gameLabel = (g: CardGame) => CARD_GAMES.find((x) => x.value === g)?.label ?? g;

export interface CardPlayer {
  id: string;
  match_id: string;
  side: number;
  user_id: string | null;
  display_name: string;
  points: number;
  winner: boolean;
}

export interface CardMatch {
  id: string;
  team_id: string;
  event_id: string;
  game: CardGame;
  created_by: string | null;
  created_at: string;
  players: CardPlayer[];
  /** dati dell'evento (per le classifiche) */
  event?: { title: string; starts_at: string; types: EventType[] | null } | null;
}

/** Partite di una serata, o di tutta la squadra se eventId manca */
export async function loadCardMatches(teamId: string, eventId?: string): Promise<CardMatch[]> {
  let q = supabase
    .from('card_matches')
    .select('*, players:card_match_players(*), event:events(title, starts_at, types)')
    .eq('team_id', teamId)
    .order('created_at', { ascending: true });
  if (eventId) q = q.eq('event_id', eventId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CardMatch[];
}

/** Squadre/persone al tavolo, ordinate: prima chi vince, poi per punti */
export function sidesOf(m: CardMatch): { side: number; names: string[]; points: number; winner: boolean }[] {
  const by = new Map<number, { side: number; names: string[]; points: number; winner: boolean }>();
  for (const p of m.players) {
    const s = by.get(p.side) ?? { side: p.side, names: [], points: p.points, winner: p.winner };
    s.names.push(p.display_name);
    by.set(p.side, s);
  }
  const list = [...by.values()].sort((a, b) => a.side - b.side);
  if (m.game === 'scala40') list.sort((a, b) => a.points - b.points);
  return list;
}

export interface StandingRow {
  key: string;
  name: string;
  played: number;
  won: number;
  drawn: number;
  /** punti in classifica: 3 per vittoria, 1 per pareggio */
  score: number;
}

/** Classifica: 3 punti a vittoria, 1 a pareggio (briscola e scopa a pari punti) */
export function standings(matches: CardMatch[]): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const m of matches) {
    const draw = !m.players.some((p) => p.winner);
    for (const p of m.players) {
      const key = p.user_id ?? `name:${p.display_name.toLowerCase()}`;
      const r = rows.get(key) ?? { key, name: p.display_name, played: 0, won: 0, drawn: 0, score: 0 };
      r.played += 1;
      if (p.winner) r.won += 1;
      else if (draw && m.game !== 'scala40') r.drawn += 1;
      r.score = r.won * 3 + r.drawn;
      rows.set(key, r);
    }
  }
  return [...rows.values()].sort((a, b) => b.score - a.score || b.won - a.won || a.played - b.played || a.name.localeCompare(b.name));
}
