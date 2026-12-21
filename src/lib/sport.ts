// Sport della squadra: famiglie (calcio, basket), formati, ruoli e parole giuste per ognuno.
// Nel database le colonne restano "goals" / "goals_for": per il basket contengono i punti.
import { useTeam } from '@/hooks/useTeam';
import { Position, Sport, SPORT_LABELS } from './types';

export type SportFamily = 'calcio' | 'basket';

export const SPORT_FAMILIES: { value: SportFamily; label: string; formats: { value: Sport; label: string }[] }[] = [
  {
    value: 'calcio',
    label: 'Calcio',
    formats: [
      { value: 'calcio5', label: 'a 5' },
      { value: 'calcio7', label: 'a 7' },
      { value: 'calcio8', label: 'a 8' },
      { value: 'calcio11', label: 'a 11' },
    ],
  },
  {
    value: 'basket',
    label: 'Basket',
    formats: [
      { value: 'basket5', label: '5 contro 5' },
      { value: 'basket3', label: '3x3' },
    ],
  },
];

export function sportFamily(sport: Sport | null | undefined): SportFamily {
  return sport?.startsWith('basket') ? 'basket' : 'calcio';
}

export function sportLabel(sport: Sport | null | undefined): string {
  return (sport && SPORT_LABELS[sport]) || 'Calcio';
}

export const POSITIONS_BY_FAMILY: Record<SportFamily, Position[]> = {
  calcio: ['portiere', 'difensore', 'centrocampista', 'attaccante', 'universale'],
  basket: ['playmaker', 'guardia', 'ala', 'ala_grande', 'centro'],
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

export function sportTerms(sport: Sport | null | undefined): SportTerms {
  return sportFamily(sport) === 'basket' ? BASKET : CALCIO;
}

/** Parole dello sport della squadra scelta (calcio se non c'e' una squadra) */
export function useSportTerms(): SportTerms {
  const { current, lastCurrent } = useTeam();
  return sportTerms((current ?? lastCurrent)?.team?.sport);
}
