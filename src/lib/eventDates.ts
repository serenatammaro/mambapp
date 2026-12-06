// Calcolo delle date di un evento ripetuto (stessa ora su piu' giorni)

/** Stessa ora, N giorni dopo (rispetta il cambio dell'ora legale) */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Stessa data, con l'ora e i minuti di "time" */
export function withTimeOf(date: Date, time: Date): Date {
  const d = new Date(date);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
}

/** Tutte le date dell'evento: la principale, le ripetizioni settimanali e i giorni aggiunti (senza doppioni) */
export function allEventDates(start: Date, weeks: number, extraDays: Date[]): Date[] {
  const list = [start];
  for (let i = 1; i < weeks; i++) list.push(addDays(start, i * 7));
  for (const d of extraDays) list.push(withTimeOf(d, start));
  const unique = new Map(list.map((d) => [d.toDateString(), d]));
  return [...unique.values()].sort((a, b) => a.getTime() - b.getTime());
}
