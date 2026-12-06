// Tema grafico calcolato dai colori della squadra, con controllo automatico della leggibilita'
// (rapporto di contrasto WCAG: https://www.w3.org/TR/WCAG21/#contrast-minimum)

export interface Theme {
  /** pulsanti, barra in alto, icone, link */
  primary: string;
  /** testo sopra il colore principale (bianco o nero) */
  onPrimary: string;
  /** versione molto chiara del principale, per sfondi evidenziati */
  primaryLight: string;
  /** colore per dettagli (es. numeri di maglia) */
  secondary: string;
  onSecondary: string;
  /** colori originali della squadra (per la striscia nei titoli) */
  teamColors: string[];
}

export const DEFAULT_TEAM_COLORS = ['#0B6E4F'];

/** Colori proposti nel selettore (i piu' comuni nelle maglie di calcio) */
export const COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: 'Nero', hex: '#111111' },
  { name: 'Bianco', hex: '#FFFFFF' },
  { name: 'Grigio', hex: '#757575' },
  { name: 'Rosso', hex: '#D32F2F' },
  { name: 'Granata', hex: '#7B1F2B' },
  { name: 'Arancione', hex: '#F57C00' },
  { name: 'Giallo', hex: '#FDD835' },
  { name: 'Oro', hex: '#C9A227' },
  { name: 'Verde', hex: '#2E7D32' },
  { name: 'Verde scuro', hex: '#0B6E4F' },
  { name: 'Azzurro', hex: '#29B6F6' },
  { name: 'Blu', hex: '#1565C0' },
  { name: 'Blu notte', hex: '#0D1B4C' },
  { name: 'Viola', hex: '#6A1B9A' },
  { name: 'Rosa', hex: '#EC407A' },
  { name: 'Celeste', hex: '#90CAF9' },
];

const BACKGROUND = '#F5F6F8';
const WHITE = '#FFFFFF';
const BLACK = '#111111';
/** contrasto minimo perche' un pulsante/icona si distingua dallo sfondo chiaro */
const MIN_CONTRAST_ON_BACKGROUND = 3;

function toRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex([r, g, b]: number[]): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Luminanza relativa (0 = nero, 1 = bianco) */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Rapporto di contrasto tra due colori (da 1 a 21) */
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Mescola due colori: amount 0 = solo a, 1 = solo b */
export function mix(a: string, b: string, amount: number): string {
  const ca = toRgb(a), cb = toRgb(b);
  return toHex(ca.map((v, i) => v + (cb[i] - v) * amount));
}

/** Testo leggibile (bianco o nero) sopra un colore */
export function readableOn(bg: string): string {
  return contrast(bg, WHITE) >= contrast(bg, BLACK) ? WHITE : BLACK;
}

/** Scurisce un colore finche' non ha abbastanza contrasto con lo sfondo chiaro */
function ensureVisible(hex: string): string {
  let c = hex;
  for (let i = 0; i < 20 && contrast(c, BACKGROUND) < MIN_CONTRAST_ON_BACKGROUND; i++) c = mix(c, BLACK, 0.12);
  return c;
}

export function isValidHex(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}

export function buildTheme(teamColors?: string[] | null): Theme {
  const list = (teamColors ?? []).filter(isValidHex).map((c) => c.toUpperCase());
  const palette = list.length ? list : DEFAULT_TEAM_COLORS;

  // principale: il primo colore abbastanza visibile su sfondo chiaro; altrimenti il primo scurito
  const visible = palette.find((c) => contrast(c, BACKGROUND) >= MIN_CONTRAST_ON_BACKGROUND);
  const primary = visible ?? ensureVisible(palette[0]);

  // secondario: il primo colore diverso dal principale (puo' essere chiaro: ha il suo testo leggibile)
  const secondary = palette.find((c) => c !== primary && c !== WHITE) ?? primary;

  return {
    primary,
    onPrimary: readableOn(primary),
    primaryLight: mix(primary, WHITE, 0.88),
    secondary,
    onSecondary: readableOn(secondary),
    teamColors: palette,
  };
}
