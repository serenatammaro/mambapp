// Lavandaia della squadra: tipi, giorni della settimana e apertura della "lavatrice" (popup animato)
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';

export interface LaundrySettings {
  team_id: string;
  enabled: boolean;
  /** 0 = domenica ... 6 = sabato */
  draw_dow: number;
  pickup_dow: number;
  return_dow: number;
  note: string | null;
  round: number;
}

export interface LaundryDraw {
  id: string;
  team_id: string;
  user_id: string | null;
  round: number;
  draw_date: string;
  pickup_date: string;
  return_date: string;
  auto: boolean;
  canceled_at: string | null;
  created_at: string;
}

export interface LaundryExclusion {
  team_id: string;
  user_id: string;
  until: string | null;
}

/** promemoria fisso, sempre presente nel messaggio */
export const LAUNDRY_REMINDER = 'Ricordati l’ammorbidente al prezioso ibisco.';
export const LAUNDRY_DEFAULTS = { draw_dow: 4, pickup_dow: 5, return_dow: 2 };

const DAY_NAMES = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
/** giorni nell'ordine italiano (lunedi' per primo) per i selettori */
export const WEEK_DAYS: { dow: number; short: string }[] = [1, 2, 3, 4, 5, 6, 0].map((dow) => ({
  dow,
  short: DAY_NAMES[dow].slice(0, 3).replace(/^./, (c) => c.toUpperCase()),
}));

export const dayName = (dow: number) => DAY_NAMES[dow];

/** "2026-12-18" -> Date locale (senza passare dai fusi orari) */
const parseDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** "2026-12-18" -> "venerdì 18 dicembre" */
export function formatLaundryDay(day: string): string {
  const d = parseDay(day);
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${d.toLocaleDateString('it-IT', { month: 'long' })}`;
}

/** oggi come "AAAA-MM-GG" (ora locale) */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** la lavandaia in carica: ultima estrazione valida non ancora riconsegnata */
export function currentDraw(draws: LaundryDraw[]): LaundryDraw | null {
  const today = todayIso();
  return draws.find((d) => !d.canceled_at && d.return_date >= today) ?? null;
}

// ---------------------------------------------------------------------
// Popup della lavatrice: si apre da qualsiasi punto dell'app (notifica, Home, pagina Lavandaia)
// ---------------------------------------------------------------------
export interface LaundryPopupInfo {
  teamName: string;
  pickup: string;
  ret: string;
  /** note facoltative scritte da admin/mister (vuoto = nessuna) */
  note: string;
  /** chi e' di turno, se non sei tu (es. aperta da admin/mister) */
  otherName?: string;
}

let popup: LaundryPopupInfo | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showLaundryPopup(info: LaundryPopupInfo) {
  popup = info;
  emit();
}
export function hideLaundryPopup() {
  popup = null;
  emit();
}
export function useLaundryPopup() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => popup,
    () => popup,
  );
}

/** apre la lavatrice per un'estrazione (es. dalla notifica). false se l'estrazione non c'e' piu' */
export async function openLaundryDraw(drawId: string, myUserId?: string): Promise<boolean> {
  const { data: draw } = await supabase.from('laundry_draws').select('*').eq('id', drawId).maybeSingle();
  const d = draw as LaundryDraw | null;
  if (!d || d.canceled_at) return false;
  const [{ data: settings }, { data: team }, { data: profile }] = await Promise.all([
    supabase.from('laundry_settings').select('note').eq('team_id', d.team_id).maybeSingle(),
    supabase.from('teams').select('name').eq('id', d.team_id).maybeSingle(),
    d.user_id && d.user_id !== myUserId
      ? supabase.from('profiles').select('username').eq('id', d.user_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  showLaundryPopup({
    teamName: (team as { name: string } | null)?.name ?? 'la squadra',
    pickup: d.pickup_date,
    ret: d.return_date,
    note: (settings as { note: string | null } | null)?.note?.trim() || '',
    otherName: (profile as { username: string } | null)?.username,
  });
  return true;
}
