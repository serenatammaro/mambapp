// Secret Santa: funzione stagionale (dal 1° al 31 dicembre, migrazione 040). Tabelle in supabase/migrations/021_secret_santa.sql
import { errorMessage, supabase } from './supabase';

export interface SecretSanta {
  id: string;
  team_id: string;
  /** anno del dicembre in cui inizia (es. 2026 = dicembre 2026) */
  season: number;
  /** Babbo Natale: organizza e vede tutti gli abbinamenti */
  santa_user_id: string | null;
  budget: string | null;
  /** YYYY-MM-DD */
  exchange_date: string | null;
  notes: string | null;
  drawn_at: string | null;
}

export interface SantaParticipant {
  id: string;
  santa_id: string;
  /** null = persona senza app, aggiunta a mano */
  user_id: string | null;
  display_name: string;
}

export interface SantaAssignment {
  giver_id: string;
  receiver_id: string;
}

export interface SantaWish {
  participant_id: string;
  wishlist: string;
}

export interface SantaExclusion {
  a: string;
  b: string;
}

/** Stagione del Secret Santa per una data (ora locale), null fuori stagione */
export function santaSeason(d = new Date()): number | null {
  if (d.getMonth() === 11) return d.getFullYear();
  return null;
}

export const isSantaSeason = (d = new Date()) => santaSeason(d) !== null;

/** Feste: dal 1° dicembre al 6 gennaio (neve in tutta l'app e visite in fondo allo schermo) */
export const isWinterSeason = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);

/**
 * Chi passa in fondo allo schermo durante le feste:
 * fino al 26 dicembre Babbo Natale e la renna, dal 27 dicembre al 2 gennaio Capodanno
 * (fuochi d'artificio e oroscopo), dal 3 al 6 gennaio la Befana. Fuori dalle feste null.
 */
export type FestivePeriod = 'christmas' | 'newyear' | 'epiphany';
export function festivePeriod(d = new Date()): FestivePeriod | null {
  const m = d.getMonth(), day = d.getDate();
  if (m === 11) return day <= 26 ? 'christmas' : 'newyear';
  if (m === 0 && day <= 2) return 'newyear';
  if (m === 0 && day <= 6) return 'epiphany';
  return null;
}

/** L'anno che arriva (a dicembre è il prossimo) */
export const comingYear = (d = new Date()) => (d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear());

/** "2026-12-20" -> "20/12/2026" (senza passare dai fusi orari) */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

/** Ordine alfabetico italiano, senza distinguere maiuscole/minuscole e accenti */
export const compareNames = (a: string, b: string) => a.localeCompare(b, 'it', { sensitivity: 'base' });

export function sortByName<T extends { display_name: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => compareNames(a.display_name, b.display_name));
}

/** Chiama una funzione del database; restituisce il messaggio d'errore o null */
export async function santaRpc(name: string, args: Record<string, unknown>): Promise<string | null> {
  const { error } = await supabase.rpc(name, args);
  return error ? errorMessage(error) : null;
}

/** Colori natalizi (fissi, indipendenti dai colori della squadra) */
export const SANTA_COLORS = {
  red: '#B3261E',
  redLight: '#FCEDEC',
  green: '#1B5E20',
  greenLight: '#E8F3E9',
  gold: '#C9A227',
  snow: '#A9CCE3',
};

/** Edizione passata nell'elenco "Ricordi" (funzione santa_archive, migrazione 040) */
export interface SantaArchiveItem {
  id: string;
  team_id: string;
  team_name: string;
  season: number;
  participants: number;
}

/** Edizione passata aperta in sola lettura (funzione santa_archive_detail) */
export interface SantaArchiveDetail {
  id: string;
  team_id: string;
  team_name: string;
  season: number;
  budget: string | null;
  exchange_date: string | null;
  notes: string | null;
  organizer: string | null;
  my_participant: string | null;
  participants: { id: string; name: string; wishlist: string | null }[];
  /** il proprio abbinamento; chi ha organizzato li vede tutti */
  assignments: { giver: string; receiver: string }[];
}

/** Edizioni passate (vuoto se il database non e' ancora aggiornato) */
export async function loadSantaArchive(): Promise<SantaArchiveItem[]> {
  const { data, error } = await supabase.rpc('santa_archive');
  if (error) return [];
  return (data ?? []) as SantaArchiveItem[];
}
