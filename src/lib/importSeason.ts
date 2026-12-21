// Import di una stagione intera da un file Excel con piu' tab:
//   * griglie "persone sulle righe, date sulle colonne" (allenamenti, convocate/presenze alle partite, marcatrici)
//   * elenco delle partite (Data | Tipo | Avversario | Gol fatti | Gol subiti | Titolo), come nel modello di MambApp
//   * calendario a blocchi (data, poi "casa | gol | gol | trasferta"), come nei file delle societa'
// Funziona sia con il modello scaricabile sia con file fatti a mano (es. quello del mister).
import type { PastStatus } from '@/components/PastAttendanceModal';
import { norm, parseDay, STATUS_WORDS } from '@/lib/importAttendance';

export type SheetKind = 'training' | 'matchAttendance' | 'goals' | 'matchList' | 'calendar' | 'ignore';

export const SHEET_KIND_LABELS: Record<SheetKind, string> = {
  training: 'Presenze allenamenti',
  matchAttendance: 'Convocate / presenze partite',
  goals: 'Marcatori (gol o punti)',
  matchList: 'Elenco partite e risultati',
  calendar: 'Calendario con risultati',
  ignore: 'Non importare',
};

export type GameType = 'match' | 'friendly';
export type BlankRule = 'declined' | 'absent' | 'skip';

interface GridColumn {
  col: number;
  /** YYYY-MM-DD (eventualmente corretta) */
  date: string | null;
  label: string;
}

interface Grid {
  columns: GridColumn[];
  people: { name: string; key: string; cells: string[] }[];
}

interface CalendarEntry {
  date: string;
  home: string;
  away: string;
  hg: number | null;
  ag: number | null;
  label: string;
}

interface ListRow {
  date: string;
  type: GameType;
  opponent: string;
  gf: number | null;
  ga: number | null;
  title: string;
}

export interface AnalyzedSheet {
  name: string;
  guess: SheetKind;
  /** tipi possibili per questa tab (per la scelta manuale) */
  options: SheetKind[];
  grid?: Grid;
  list?: ListRow[];
  calendar?: CalendarEntry[];
  /** cosa c'e' dentro, in breve */
  summary: string;
  warnings: string[];
}

export interface SeasonTraining {
  date: string;
  /** chiave persona del file -> stato */
  entries: Map<string, PastStatus>;
}

export interface SeasonMatch {
  key: string;
  date: string;
  type: GameType;
  title: string;
  opponent: string;
  gf: number | null;
  ga: number | null;
  /** risultato letto dall'intestazione senza sapere chi giocava in casa */
  scoreGuessed: boolean;
  entries: Map<string, PastStatus>;
  scorers: Map<string, number>;
}

export interface SeasonData {
  trainings: SeasonTraining[];
  matches: SeasonMatch[];
  /** persone trovate nel file: chiave -> nome da mostrare */
  people: Map<string, string>;
  warnings: string[];
  skippedFuture: number;
}

// ---------------------------------------------------------------------
// Utilita'
// ---------------------------------------------------------------------

const NAME_HEADERS = ['cognome', 'nome', 'giocatrice', 'giocatore', 'giocatrici', 'giocatori', 'atleta', 'nome e cognome', 'cognome e nome', 'nominativo'];
const NOT_EVENT = /^(tot|totale|media|pres|presenze|ruolo|data di nascita|nr|n|numero|maglia|n\. matricola|matricola|note?)\b/;

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\bC(\d)\b/gi, 'C$1');

/** Cella che contiene una data (testo gg/mm/aaaa o numero seriale di Excel plausibile) */
function cellDate(raw: string | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n < 36526 || n > 73051) return null; // tra il 2000 e il 2100
    return parseDay(s);
  }
  const m = s.match(/^(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/);
  return m ? parseDay(m[1]) : null;
}

const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const formatIso = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

/** Risultato "3-1" nel testo (l'ultimo trovato) */
function scoreIn(text: string): [number, number] | null {
  const all = [...text.matchAll(/(?:^|[^\d/])(\d{1,3})\s*[-–:]\s*(\d{1,3})(?![\d/])/g)];
  const m = all[all.length - 1];
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Tipo, titolo e avversario da un'intestazione di colonna (es. "1^ giorn.\nMARCA\n1-7") */
function parseLabel(label: string): { type: GameType | null; title: string; opponent: string; score: [number, number] | null } {
  const plain = norm(label);
  const type: GameType | null = /amichev/.test(plain) ? 'friendly' : /giorn|campionato|coppa|torneo|partita|gara/.test(plain) ? 'match' : null;
  const g = plain.match(/(\d{1,2})\s*[°ªa^]*\s*\.?\s*giorn/);
  const title = g ? `${g[1]}ª giornata` : /coppa/.test(plain) ? 'Coppa' : '';
  const score = scoreIn(label);
  const opponent = titleCase(
    label
      .replace(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/g, ' ')
      .replace(/\d{1,2}\s*[°ªa^]*\s*\.?\s*giorn(ata|\.)?/gi, ' ')
      .replace(/amichevole|campionato|partita|andata|ritorno|vs\.?/gi, ' ')
      .replace(/[\n\r]+/g, ' ')
      .replace(/[^\p{L}\d'’ .-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return { type, title, opponent, score };
}

const labelKey = (label: string) => {
  const p = parseLabel(label);
  return p.opponent || p.title ? norm(`${p.title} ${p.opponent}`) : '';
};

// ---------------------------------------------------------------------
// Analisi delle tab
// ---------------------------------------------------------------------

function findHeaderRow(rows: string[][]): number {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    if ((rows[r] ?? []).some((c) => NAME_HEADERS.includes(norm(c ?? '')))) return r;
  }
  return -1;
}

function readGrid(rows: string[][], todayIso: string, warnings: string[], sheet: string): Grid | null {
  const h = findHeaderRow(rows);
  if (h < 0) return null;
  const head = (rows[h] ?? []).map((c) => norm(c ?? ''));
  const first = head.findIndex((c) => c === 'nome');
  const last = head.findIndex((c) => c === 'cognome');
  const full = head.findIndex((c) => NAME_HEADERS.includes(c) && c !== 'nome' && c !== 'cognome');
  const nameCols = [first, last, full].filter((i) => i >= 0);
  const maxNameCol = Math.max(...nameCols);
  const width = Math.max(...rows.map((r) => r?.length ?? 0));

  const columns: GridColumn[] = [];
  for (let c = maxNameCol + 1; c < width; c++) {
    const label = (rows[h]?.[c] ?? '').trim();
    if (label && NOT_EVENT.test(norm(label))) continue;
    const date = cellDate(label) ?? cellDate(rows[h - 1]?.[c]) ?? cellDate(rows[h - 2]?.[c]);
    const eventLabel = label && !cellDate(label) ? label : '';
    if (!date && !(eventLabel && (parseLabel(eventLabel).type || scoreIn(eventLabel)))) continue;
    columns.push({ col: c, date, label: eventLabel });
  }
  fixDates(columns, todayIso, warnings, sheet);

  const people: Grid['people'] = [];
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const parts =
      full >= 0 && first < 0 && last < 0
        ? [row[full] ?? '']
        : [first >= 0 ? (row[first] ?? '') : '', last >= 0 ? (row[last] ?? '') : '', full >= 0 ? (row[full] ?? '') : ''];
    const name = parts.map((p) => p.trim()).filter(Boolean).join(' ');
    if (!name || /^(tot|totale|media)/.test(norm(name))) continue;
    people.push({ name: titleCase(name), key: norm(name), cells: row });
  }
  return { columns, people };
}

/** Date sbagliate di anno (es. 2023 al posto del 2026): se lo stesso giorno sta tra le colonne vicine, si corregge */
function fixDates(columns: GridColumn[], todayIso: string, warnings: string[], sheet: string) {
  const minIso = addDaysIso(todayIso, -730);
  const maxIso = addDaysIso(todayIso, 400);
  const inRange = (d: string) => d >= minIso && d <= maxIso;
  const neighbours = (i: number) => {
    const ok = (c: GridColumn) => !!c.date && inRange(c.date);
    return [columns.slice(0, i).reverse().find(ok)?.date ?? null, columns.slice(i + 1).find(ok)?.date ?? null] as const;
  };
  const tryFix = (i: number) => {
    const d = columns[i].date!;
    const [prev, next] = neighbours(i);
    const years = new Set([prev, next].filter(Boolean).map((x) => x!.slice(0, 4)));
    const fixed = [...years].map((y) => `${y}${d.slice(4)}`).find((x) => (!prev || prev <= x) && (!next || x <= next) && !!parseDay(x));
    if (!fixed || fixed === d) return false;
    warnings.push(`Tab «${sheet}»: la data ${formatIso(d)} sembra un errore, uso ${formatIso(fixed)}.`);
    columns[i].date = fixed;
    return true;
  };
  // 1) date fuori stagione (anno sbagliato)
  columns.forEach((c, i) => {
    if (!c.date || inRange(c.date) || tryFix(i)) return;
    warnings.push(`Tab «${sheet}»: data ${formatIso(c.date)} fuori stagione${c.label ? '' : ', colonna ignorata'}.`);
    if (!c.label) c.date = null;
  });
  // 2) date fuori ordine rispetto alle vicine
  columns.forEach((c, i) => {
    if (!c.date) return;
    const [prev, next] = neighbours(i);
    if ((!prev || prev <= c.date) && (!next || c.date <= next)) return;
    if (!tryFix(i) && !c.label) warnings.push(`Tab «${sheet}»: la data ${formatIso(c.date)} è fuori ordine rispetto alle colonne vicine, controllala.`);
  });
}

function readList(rows: string[][]): ListRow[] | null {
  for (let h = 0; h < Math.min(rows.length, 10); h++) {
    const head = (rows[h] ?? []).map((c) => norm(c ?? ''));
    const iDate = head.indexOf('data');
    const iOpp = head.findIndex((c) => ['avversario', 'avversaria', 'avversari', 'squadra avversaria'].includes(c));
    const iGf = head.findIndex((c) => ['gol fatti', 'gol nostri', 'fatti', 'reti fatte', 'punti fatti', 'punti nostri'].includes(c));
    const iGa = head.findIndex((c) => ['gol subiti', 'gol loro', 'subiti', 'reti subite', 'punti subiti', 'punti loro'].includes(c));
    if (iDate < 0 || (iOpp < 0 && iGf < 0)) continue;
    const iType = head.findIndex((c) => ['tipo', 'evento'].includes(c));
    const iTitle = head.findIndex((c) => ['titolo', 'competizione', 'giornata', 'nome'].includes(c));
    const out: ListRow[] = [];
    for (let r = h + 1; r < rows.length; r++) {
      const row = rows[r] ?? [];
      const date = cellDate(row[iDate]) ?? parseDay(row[iDate] ?? '');
      if (!date) continue;
      const t = norm(row[iType] ?? '');
      const num = (i: number) => (i >= 0 && /^\d{1,3}$/.test((row[i] ?? '').trim()) ? Number(row[i]) : null);
      const gf = num(iGf);
      const ga = num(iGa);
      out.push({
        date,
        type: /amichev/.test(t) ? 'friendly' : 'match',
        opponent: titleCase(row[iOpp] ?? ''),
        gf: gf !== null && ga !== null ? gf : null,
        ga: gf !== null && ga !== null ? ga : null,
        title: (row[iTitle] ?? '').trim(),
      });
    }
    return out;
  }
  return null;
}

function readCalendar(rows: string[][]): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  for (let r = 0; r < rows.length - 1; r++) {
    const row = rows[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const date = cellDate(row[c]);
      if (!date) continue;
      const next = rows[r + 1] ?? [];
      const home = (next[c] ?? '').trim();
      // la squadra in trasferta e' la prima cella di testo dopo i due gol
      let away = '';
      for (let k = c + 3; k <= c + 4 && !away; k++) if ((next[k] ?? '').trim() && !/^\d+$/.test(next[k].trim())) away = next[k].trim();
      if (!home || !away) continue;
      const n = (v: string | undefined) => (/^\d{1,3}$/.test((v ?? '').trim()) ? Number(v) : null);
      out.push({ date, home, away, hg: n(next[c + 1]), ag: n(next[c + 2]), label: (rows[r - 1]?.[c] ?? '').trim() });
    }
  }
  return out;
}

export function analyzeWorkbook(sheets: { name: string; rows: string[][] }[], todayIso: string): AnalyzedSheet[] {
  return sheets.map(({ name, rows }) => {
    const warnings: string[] = [];
    const n = norm(name);
    const list = readList(rows);
    if (list && list.length) {
      return { name, guess: 'matchList', options: ['matchList', 'ignore'], list, summary: `${list.length} partite in elenco`, warnings };
    }
    if (/calendar/.test(n)) {
      const calendar = readCalendar(rows);
      const played = calendar.filter((e) => e.hg !== null && e.ag !== null).length;
      return {
        name,
        guess: calendar.length ? 'calendar' : 'ignore',
        options: ['calendar', 'ignore'],
        calendar,
        summary: calendar.length ? `${calendar.length} partite in calendario, ${played} con risultato` : 'nessuna partita riconosciuta',
        warnings,
      };
    }
    const grid = readGrid(rows, todayIso, warnings, name);
    if (!grid || !grid.columns.length || !grid.people.length) {
      return { name, guess: 'ignore', options: ['ignore'], summary: 'niente da importare', warnings: [] };
    }
    const marks = grid.people.reduce((s, p) => s + grid.columns.filter((c) => (p.cells[c.col] ?? '').trim() && p.cells[c.col].trim() !== '0').length, 0);
    const labelled = grid.columns.some((c) => c.label && (parseLabel(c.label).type || scoreIn(c.label)));
    const guess: SheetKind = !marks
      ? 'ignore'
      : /marcat|gol|reti|cannonier|punti|realizzat|tabellin/.test(n)
        ? 'goals'
        : /allen/.test(n)
          ? 'training'
          : /partit|convoc|amichev|gare|match/.test(n) || labelled
            ? 'matchAttendance'
            : 'training';
    return {
      name,
      guess,
      options: ['training', 'matchAttendance', 'goals', 'ignore'],
      grid,
      summary: marks ? `${grid.people.length} persone, ${grid.columns.length} date` : 'tab vuota',
      warnings: marks ? warnings : [],
    };
  });
}

// ---------------------------------------------------------------------
// Dalla scelta delle tab ai dati da importare
// ---------------------------------------------------------------------

function attendanceOf(raw: string | undefined): PastStatus | null {
  const v = norm(raw ?? '');
  if (!v || v === '0') return null;
  if (/^\d+$/.test(v) || ['x', 'v', 'ok', 'si', 'sì', '✓', '✔'].includes(v)) return 'present';
  return STATUS_WORDS[v] ?? 'present';
}

export function buildSeason(
  analyzed: AnalyzedSheet[],
  kinds: Record<string, SheetKind>,
  opts: { todayIso: string; teamName: string; blankRule: BlankRule },
): SeasonData {
  const warnings: string[] = [];
  const people = new Map<string, string>();
  const trainings = new Map<string, SeasonTraining>();
  const matches: SeasonMatch[] = [];
  let skippedFuture = 0;
  const futureDates = new Set<string>();
  const isPast = (d: string) => {
    if (d < opts.todayIso) return true;
    if (!futureDates.has(d)) {
      futureDates.add(d);
      skippedFuture++;
    }
    return false;
  };

  const sheetsOf = (k: SheetKind) => analyzed.filter((s) => (kinds[s.name] ?? s.guess) === k);
  for (const s of analyzed) if ((kinds[s.name] ?? s.guess) !== 'ignore') warnings.push(...s.warnings);

  // --- allenamenti ---
  for (const s of sheetsOf('training')) {
    const g = s.grid;
    if (!g) continue;
    // colonne con almeno una presenza, in ordine di data
    const cols = g.columns
      .filter((c) => c.date && g.people.some((p) => attendanceOf(p.cells[c.col])))
      .sort((a, b) => a.date!.localeCompare(b.date!));
    for (const p of g.people) {
      const firstIdx = cols.findIndex((c) => attendanceOf(p.cells[c.col]));
      if (firstIdx < 0) continue;
      people.set(p.key, p.name);
      cols.forEach((c, i) => {
        if (!isPast(c.date!)) return;
        let st = attendanceOf(p.cells[c.col]);
        // prima della prima presenza: non era ancora in squadra
        if (!st) {
          if (i < firstIdx || opts.blankRule === 'skip') return;
          st = opts.blankRule;
        }
        if (!trainings.has(c.date!)) trainings.set(c.date!, { date: c.date!, entries: new Map() });
        trainings.get(c.date!)!.entries.set(p.key, st);
      });
    }
  }

  // --- partite: elenco, poi griglie delle presenze, poi marcatrici ---
  const findMatch = (date: string | null, label: string, type: GameType | null) => {
    const lk = label ? labelKey(label) : '';
    const sameLabel = (m: SeasonMatch) => !!lk && labelKey(`${m.title} ${m.opponent}`) === lk;
    return (
      (lk && matches.find((m) => sameLabel(m) && (!date || Math.abs(Date.parse(m.date) - Date.parse(date)) < 7 * 86400000))) ||
      (lk && matches.find(sameLabel)) ||
      (date && matches.find((m) => m.date === date && (!type || m.type === type))) ||
      null
    );
  };
  const newMatch = (date: string, type: GameType, title: string, opponent: string): SeasonMatch => {
    const m: SeasonMatch = { key: `${date}|${matches.length}`, date, type, title, opponent, gf: null, ga: null, scoreGuessed: false, entries: new Map(), scorers: new Map() };
    matches.push(m);
    return m;
  };
  const headerScores = new Map<SeasonMatch, [number, number]>();

  for (const s of sheetsOf('matchList')) {
    for (const r of s.list ?? []) {
      const m = findMatch(r.date, '', r.type) ?? newMatch(r.date, r.type, r.title, r.opponent);
      if (r.gf !== null) {
        m.gf = r.gf;
        m.ga = r.ga;
      }
      if (!m.opponent) m.opponent = r.opponent;
      if (!m.title) m.title = r.title;
    }
  }

  const gridMatchColumns = (g: Grid, sheet: string) =>
    g.columns.map((c) => {
      const info = parseLabel(c.label);
      let m = findMatch(c.date, c.label, info.type);
      if (!m && c.date) m = newMatch(c.date, info.type ?? 'match', info.title, info.opponent);
      if (!m) warnings.push(`Tab «${sheet}»: colonna «${c.label.replace(/\s+/g, ' ')}» senza data, ignorata.`);
      if (m) {
        if (!m.opponent && info.opponent) m.opponent = info.opponent;
        if (!m.title && info.title) m.title = info.title;
        if (info.score && !headerScores.has(m)) headerScores.set(m, info.score);
      }
      return { c, m };
    });

  for (const s of sheetsOf('matchAttendance')) {
    if (!s.grid) continue;
    for (const { c, m } of gridMatchColumns(s.grid, s.name)) {
      if (!m) continue;
      for (const p of s.grid.people) {
        const st = attendanceOf(p.cells[c.col]);
        if (!st) continue;
        people.set(p.key, p.name);
        m.entries.set(p.key, st);
      }
    }
  }
  for (const s of sheetsOf('goals')) {
    if (!s.grid) continue;
    for (const { c, m } of gridMatchColumns(s.grid, s.name)) {
      if (!m) continue;
      for (const p of s.grid.people) {
        const v = (p.cells[c.col] ?? '').trim();
        if (!/^\d{1,2}$/.test(v) || v === '0') continue;
        people.set(p.key, p.name);
        m.scorers.set(p.key, Number(v));
      }
    }
  }

  // --- risultati: calendario (sa chi gioca in casa), poi intestazioni delle colonne ---
  const cal = sheetsOf('calendar').flatMap((s) => s.calendar ?? []);
  const teamTokens = norm(opts.teamName).split(' ').filter((t) => t.length > 2);
  const isUs = (name: string) => teamTokens.length > 0 && teamTokens.every((t) => norm(name).includes(t));
  const looksLike = (a: string, b: string) => {
    const ta = norm(a).split(' ').filter((t) => t.length > 2);
    const tb = norm(b);
    return ta.some((t) => tb.includes(t));
  };
  for (const m of matches) {
    if (m.gf !== null) continue;
    const e = cal.find((x) => x.date === m.date);
    const head = headerScores.get(m);
    if (e) {
      const weAreHome = isUs(e.home) || (!isUs(e.away) && !!m.opponent && looksLike(m.opponent, e.away));
      const other = weAreHome ? e.away : e.home;
      if (!m.opponent || m.opponent.length < other.length) m.opponent = titleCase(other);
      const hg = e.hg ?? head?.[0] ?? null;
      const ag = e.ag ?? head?.[1] ?? null;
      if (hg !== null && ag !== null) {
        m.gf = weAreHome ? hg : ag;
        m.ga = weAreHome ? ag : hg;
      }
      if (!m.title && e.label) m.title = titleCase(e.label).replace(/(\d+)\^ ?/, '$1ª ');
      continue;
    }
    if (head) {
      // senza calendario: se i gol delle marcatrici tornano con uno dei due numeri, quello e' il nostro
      const sum = [...m.scorers.values()].reduce((a, b) => a + b, 0);
      const [a, b] = head;
      const swap = sum > 0 && sum === b && sum !== a;
      m.gf = swap ? b : a;
      m.ga = swap ? a : b;
      m.scoreGuessed = !(sum > 0 && (sum === a) !== (sum === b));
    }
  }

  // partite future o senza niente da salvare
  const useful = matches.filter((m) => {
    if (!isPast(m.date)) return false;
    return m.entries.size > 0 || m.gf !== null;
  });
  const empty = matches.filter((m) => m.date < opts.todayIso && !m.entries.size && m.gf === null);
  if (empty.length) warnings.push(`${empty.length} ${empty.length === 1 ? 'partita senza presenze né risultato ignorata' : 'partite senza presenze né risultato ignorate'}.`);
  for (const m of useful) {
    if (!m.title) m.title = m.type === 'friendly' ? 'Amichevole' : 'Partita';
    const sum = [...m.scorers.values()].reduce((a, b) => a + b, 0);
    if (m.gf === null && sum) warnings.push(`${formatIso(m.date)} ${m.opponent}: ci sono marcatrici ma manca il risultato, i gol non vengono importati.`);
  }

  return {
    trainings: [...trainings.values()].filter((t) => t.entries.size).sort((a, b) => a.date.localeCompare(b.date)),
    matches: useful.sort((a, b) => a.date.localeCompare(b.date)),
    people,
    warnings,
    skippedFuture,
  };
}

// ---------------------------------------------------------------------
// Abbinamento dei nomi del file alle persone della squadra
// ---------------------------------------------------------------------

/** Prova ad abbinare ogni nome del file a una persona della squadra (null = non trovata) */
export function matchPeople(people: Map<string, string>, members: { user_id: string; username: string }[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const used = new Set<string>();
  const mem = members.map((m) => ({ ...m, n: norm(m.username), tokens: norm(m.username).split(' ').filter(Boolean) }));
  const keys = [...people.keys()];
  const score = (fileKey: string, m: (typeof mem)[number]) => {
    const ft = fileKey.split(' ').filter(Boolean);
    if (m.n === fileKey || m.n === [...ft].reverse().join(' ')) return 4;
    if (m.tokens.length > 1 && m.tokens.every((t) => ft.includes(t))) return 3;
    if (m.tokens.length === 1 && ft.includes(m.tokens[0])) return 2;
    // es. "Sere" per Serena, "Fede B" per Federica Bisetto
    if (m.tokens.every((t) => ft.some((f) => f.startsWith(t))) && m.tokens.some((t) => t.length >= 3)) return 1;
    return 0;
  };
  // per ogni livello di sicurezza, dal piu' alto: abbinamento solo se unico da entrambe le parti
  for (const level of [4, 3, 2, 1]) {
    for (const k of keys) {
      if (out[k]) continue;
      const cands = mem.filter((m) => !used.has(m.user_id) && score(k, m) === level);
      if (cands.length !== 1) continue;
      const rivals = keys.filter((o) => !out[o] && score(o, cands[0]) === level);
      if (rivals.length !== 1) continue;
      out[k] = cands[0].user_id;
      used.add(cands[0].user_id);
    }
  }
  for (const k of keys) if (!(k in out)) out[k] = null;
  return out;
}
