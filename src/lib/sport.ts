// Sport della squadra: famiglie (calcio, basket, carte, biliardo), formati, ruoli e parole giuste per ognuno.
// Nel database le colonne restano "goals" / "goals_for": per il basket contengono i punti.
import { useTeam } from '@/hooks/useTeam';
import type { CardGame } from './cards';
import { EVENT_LABELS, EVENT_TYPES, EventType, Position, Sport, SPORT_LABELS } from './types';

export type SportFamily = 'calcio' | 'basket' | 'carte' | 'biliardo';

/** Giochi (carte e biliardo): serate di gioco, partite segnate e classifiche al posto di risultati e statistiche */
export const isGameFamily = (f: SportFamily): f is 'carte' | 'biliardo' => f === 'carte' || f === 'biliardo';

export const SPORT_FAMILIES: { value: SportFamily; label: string; formats: { value: Sport; label: string; hint?: string }[] }[] = [
  {
    value: 'calcio',
    label: 'Calcio',
    formats: [
      { value: 'calcio5', label: 'Calcio a 5', hint: 'Calcetto' },
      { value: 'calcio7', label: 'Calcio a 7' },
      { value: 'calcio8', label: 'Calcio a 8' },
      { value: 'calcio11', label: 'Calcio a 11' },
    ],
  },
  {
    value: 'basket',
    label: 'Basket',
    formats: [
      { value: 'basket5', label: '5 contro 5' },
      { value: 'basket3', label: '3x3', hint: 'Su mezzo campo, un canestro' },
    ],
  },
  {
    // giochi di carte: un gruppo per gioco, oppure "un po' a tutto" (il gioco si sceglie per ogni partita)
    value: 'carte',
    label: 'Carte',
    formats: [
      { value: 'briscola', label: 'Briscola' },
      { value: 'scopa', label: 'Scopa' },
      { value: 'scala40', label: 'Scala 40' },
      { value: 'burraco', label: 'Burraco' },
      { value: 'carte', label: 'Giochiamo un po’ a tutto', hint: 'Briscola, scopa, scala 40 e burraco: il gioco si sceglie a ogni partita' },
    ],
  },
  {
    // biliardo: come le carte, un gruppo per tipo oppure "un po' a tutto"
    value: 'biliardo',
    label: 'Biliardo',
    formats: [
      { value: 'pool', label: 'Pool', hint: 'Palla 8, palla 9' },
      { value: 'birilli5', label: 'All’italiana', hint: '5 birilli' },
      { value: 'goriziana', label: 'Goriziana', hint: '9 birilli' },
      { value: 'carambola', label: 'Carambola', hint: '3 sponde, libera' },
      { value: 'snooker', label: 'Snooker' },
      { value: 'biliardo', label: 'Giochiamo un po’ a tutto', hint: 'Il tipo di biliardo si sceglie a ogni partita' },
    ],
  },
];

/** Le grandi sezioni: Sport (calcio, basket...) e Giochi (carte, biliardo...) */
export type SportCategory = 'sport' | 'giochi';
export const SPORT_CATEGORIES: { value: SportCategory; label: string; families: SportFamily[] }[] = [
  { value: 'sport', label: 'Sport', families: ['calcio', 'basket'] },
  { value: 'giochi', label: 'Giochi', families: ['carte', 'biliardo'] },
];
export const categoryOf = (family: SportFamily): SportCategory => (isGameFamily(family) ? 'giochi' : 'sport');

const SINGLE_GAMES: Sport[] = ['briscola', 'scopa', 'scala40', 'burraco', 'pool', 'birilli5', 'goriziana', 'carambola', 'snooker'];

/** Gioco del gruppo, se il gruppo è di un gioco solo (es. briscola, pool) */
export function cardGameOf(sport: Sport | null | undefined): CardGame | null {
  return sport && SINGLE_GAMES.includes(sport) ? (sport as CardGame) : null;
}

export function sportFamily(sport: Sport | null | undefined): SportFamily {
  if (sport === 'carte' || sport === 'briscola' || sport === 'scopa' || sport === 'scala40' || sport === 'burraco') return 'carte';
  if (sport === 'biliardo' || cardGameOf(sport)) return 'biliardo';
  return sport?.startsWith('basket') ? 'basket' : 'calcio';
}

export function sportLabel(sport: Sport | null | undefined): string {
  return (sport && SPORT_LABELS[sport]) || 'Calcio';
}

export const POSITIONS_BY_FAMILY: Record<SportFamily, Position[]> = {
  calcio: ['portiere', 'difensore', 'centrocampista', 'attaccante', 'universale'],
  basket: ['playmaker', 'guardia', 'ala', 'ala_grande', 'centro'],
  carte: [],
  biliardo: [],
};

/** Parole che cambiano con lo sport (gol / punti, marcatrici / chi ha segnato...) */
export interface SportTerms {
  family: SportFamily;
  /** emoji della palla */
  ball: string;
  /** "gol" / "punti" (anche al singolare per il basket si usa "punti": "1 punto" lo gestisce unit()) */
  unit: (n: number) => string;
  /** "Gol" / "Punti" come titolo di colonna */
  Unit: string;
  /** "gol fatti" / "punti fatti" */
  scored: string;
  /** "gol subiti" / "punti subiti" */
  conceded: string;
  /** "Marcatrici e marcatori" / "Punti per persona" */
  scorersTitle: string;
  /** "Classifica marcatrici" / "Classifica punti" */
  ranking: string;
  /** "marcatori" / "punti delle persone", nei testi */
  scorersWord: string;
  /** "Risultati e gol" / "Risultati e punti" */
  resultsTitle: string;
  /** "Inserisci risultato e marcatori" */
  enterResult: string;
  editResult: string;
  /** "gol di altre persone o autogol" / "punti di altre persone" */
  others: string;
  /** limite del punteggio della squadra e dei gol/punti di una persona */
  maxScore: number;
  maxPerPerson: number;
  /** nel basket non c'e' il pareggio */
  draws: boolean;
}

const CALCIO: SportTerms = {
  family: 'calcio',
  ball: '⚽',
  unit: () => 'gol',
  Unit: 'Gol',
  scored: 'gol fatti',
  conceded: 'gol subiti',
  scorersTitle: 'Marcatrici e marcatori',
  ranking: 'Classifica marcatrici',
  scorersWord: 'marcatori',
  resultsTitle: 'Risultati e gol',
  enterResult: 'Inserisci risultato e marcatori',
  editResult: 'Modifica risultato e marcatori',
  others: 'gol di altre persone o autogol',
  maxScore: 99,
  maxPerPerson: 30,
  draws: true,
};

const BASKET: SportTerms = {
  family: 'basket',
  ball: '🏀',
  unit: (n) => (n === 1 ? 'punto' : 'punti'),
  Unit: 'Punti',
  scored: 'punti fatti',
  conceded: 'punti subiti',
  scorersTitle: 'Punti per persona',
  ranking: 'Classifica punti',
  scorersWord: 'punti delle persone',
  resultsTitle: 'Risultati e punti',
  enterResult: 'Inserisci risultato e punti',
  editResult: 'Modifica risultato e punti',
  others: 'punti di persone non in app',
  maxScore: 250,
  maxPerPerson: 100,
  draws: false,
};

// carte: risultato e punti per persona non si usano (ci sono le partite della serata), restano per sicurezza
const CARTE: SportTerms = {
  ...BASKET,
  family: 'carte',
  ball: '🃏',
  scorersTitle: 'Punti',
  ranking: 'Classifica',
  resultsTitle: 'Partite e classifiche',
  enterResult: 'Segna una partita',
  editResult: 'Segna una partita',
  draws: true,
};

const BILIARDO: SportTerms = { ...CARTE, family: 'biliardo', ball: '🎱' };

export function sportTerms(sport: Sport | null | undefined): SportTerms {
  const family = sportFamily(sport);
  return family === 'basket' ? BASKET : family === 'carte' ? CARTE : family === 'biliardo' ? BILIARDO : CALCIO;
}

/** Nomi dei tipi di evento: per i giochi la "partita" e' la serata di gioco e l'"amichevole" il torneo */
export function eventLabel(type: EventType, family: SportFamily): string {
  if (isGameFamily(family)) {
    if (type === 'match') return 'Serata di gioco';
    if (type === 'friendly') return 'Torneo';
  }
  return EVENT_LABELS[type] ?? type;
}

/** Tipi di evento che si possono scegliere: per i giochi niente allenamenti e ritiri */
export function eventTypesFor(family: SportFamily): EventType[] {
  return isGameFamily(family) ? ['match', 'friendly', 'social'] : EVENT_TYPES;
}

/** Es. "Amichevole · Sociale" (con i nomi giusti per lo sport) */
export function eventTypesText(types: EventType[] | null | undefined, family: SportFamily): string {
  return (types?.length ? types : (['social'] as EventType[])).map((t) => eventLabel(t, family)).join(' · ');
}

/** Parole dello sport della squadra scelta (calcio se non c'e' una squadra) */
export function useSportTerms(): SportTerms {
  const { current, lastCurrent } = useTeam();
  return sportTerms((current ?? lastCurrent)?.team?.sport);
}

/** Squadre divise in Sport e Giochi; serve quando se ne hanno di tutte e due */
export function groupByCategory<T extends { team?: { sport: Sport } | null }>(list: T[]): { category: SportCategory; label: string; items: T[] }[] {
  return SPORT_CATEGORIES.map((c) => ({
    category: c.value,
    label: c.label,
    items: list.filter((m) => categoryOf(sportFamily(m.team?.sport)) === c.value),
  })).filter((g) => g.items.length > 0);
}
