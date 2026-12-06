const pad = (n: number) => String(n).padStart(2, '0');
const DAYS = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/** 12,50 € */
export function formatEuro(amount: number): string {
  return `${Number(amount).toFixed(2).replace('.', ',')} €`;
}

/** Lun 3 mar, 20:30 */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 03/03/2026 */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** YYYY-MM-DD in ora locale (per colonne di tipo date) */
export function toDateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Converte "12,5" o "12.5" in numero; NaN se non valido */
export function parseAmount(text: string): number {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() === '' ? NaN : n;
}

/** Data/ora di un evento, anche su più giorni: "Ven 5 giu, 18:00 → Dom 7 giu, 12:00" */
export function formatEventWhen(startsAt: string, endsAt?: string | null): string {
  if (!endsAt) return formatDateTime(startsAt);
  return `${formatDateTime(startsAt)} → ${formatDateTime(endsAt)}`;
}

/** Oggi nel formato YYYY-MM-DD (ora locale) */
export function todayDateOnly(): string {
  return toDateOnly(new Date());
}

/** Una multa e' in ritardo se non e' pagata e la scadenza e' passata */
export function isFineOverdue(f: { paid: boolean; due_date?: string | null }): boolean {
  return !f.paid && !!f.due_date && f.due_date < todayDateOnly();
}

/** Stessa data, N mesi dopo */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}
