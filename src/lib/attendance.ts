import { Attendance, AttendanceOutcome } from '@/lib/types';

type Tone = 'success' | 'danger' | 'warning' | 'neutral';

/** Presenza effettiva segnata da mister/admin */
export const OUTCOME_LABELS: Record<AttendanceOutcome, { text: string; tone: Tone; icon: 'checkmark-circle' | 'close-circle' | 'exit' }> = {
  present: { text: 'Presente', tone: 'success', icon: 'checkmark-circle' },
  absent: { text: 'Assente', tone: 'danger', icon: 'close-circle' },
  withdrew: { text: 'Ritiro all’ultimo', tone: 'danger', icon: 'exit' },
};

export const OUTCOMES = Object.keys(OUTCOME_LABELS) as AttendanceOutcome[];

/** La presenza si puo' segnare dal giorno prima dell'evento in poi (come sul server) */
export function canSetOutcome(startsAt: string): boolean {
  return new Date(startsAt).getTime() <= Date.now() + 24 * 60 * 60 * 1000;
}

/** Voce delle statistiche in cui finisce una convocazione */
export type StatKey = 'present' | 'declined' | 'absent' | 'withdrew' | 'no_answer';

export function statusOf(a: Pick<Attendance, 'response' | 'outcome'>): StatKey {
  if (a.outcome) return a.outcome;
  if (a.response === 'yes') return 'present';
  if (a.response === 'no') return 'declined';
  return 'no_answer';
}

/** Voci delle statistiche: etichetta e colore (anche per il grafico) */
export const STAT_ITEMS: { key: StatKey; label: string; color: string; hint: string }[] = [
  { key: 'present', label: 'Presenze', color: '#2E7D32', hint: 'c’era' },
  { key: 'declined', label: 'Non disponibile', color: '#F9A825', hint: 'aveva detto “non ci sono”' },
  { key: 'absent', label: 'Assenze segnate', color: '#C62828', hint: 'segnato assente da mister o admin' },
  { key: 'withdrew', label: 'Ritiri all’ultimo', color: '#6A1B9A', hint: 'si è ritirato all’ultimo momento' },
  { key: 'no_answer', label: 'Senza risposta', color: '#90A4AE', hint: 'non ha mai risposto' },
];
