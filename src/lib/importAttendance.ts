// Import delle presenze passate da file Excel (.xlsx) o CSV, senza librerie esterne.
// Una riga per persona per evento:  Data | Tipo | Giocatore | Presenza | Nota
import { plainText } from '@/components/Filters';
import type { PastStatus, PastType } from '@/components/PastAttendanceModal';

export const IMPORT_HEADER = ['Data', 'Tipo', 'Giocatore', 'Presenza', 'Nota'];

export interface ImportRow {
  line: number;
  date: string; // YYYY-MM-DD
  type: PastType;
  userId: string;
  username: string;
  status: PastStatus;
  note: string;
}

export interface ImportResult {
  rows: ImportRow[];
  errors: string[];
}

// ---------------------------------------------------------------------
// Lettura del file
// ---------------------------------------------------------------------

/** Legge un file .xlsx o .csv e restituisce le righe come tabella di testi */
export async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) return parseCsv(await file.text());
  if (name.endsWith('.xlsx')) return readXlsx(new Uint8Array(await file.arrayBuffer()));
  if (name.endsWith('.xls')) throw new Error('Il formato .xls (Excel vecchio) non è supportato: salva il file come .xlsx o .csv.');
  throw new Error('Scegli un file Excel (.xlsx) o CSV.');
}

/** CSV con separatore ; , o tab (rilevato dalla prima riga), virgolette come in Excel */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const first = clean.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** File dentro uno zip (un .xlsx e' uno zip di file XML) */
async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // fine della "central directory": firma 0x06054b50, cercata dal fondo
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Il file non sembra un Excel valido.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    // servono solo i fogli e i testi condivisi
    if (!/^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) files.set(name, data);
    else if (method === 8) {
      const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      files.set(name, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
  }
  return files;
}

/** Colonna di un riferimento di cella (es. "C12" -> 2) */
function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '');
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Primo foglio di un file .xlsx come tabella di testi (le date restano numeri seriali di Excel) */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes);
  const decoder = new TextDecoder();
  const xml = (name: string) => {
    const f = files.get(name);
    return f ? new DOMParser().parseFromString(decoder.decode(f), 'application/xml') : null;
  };
  // testi condivisi
  const shared: string[] = [];
  const ss = xml('xl/sharedStrings.xml');
  if (ss) for (const si of Array.from(ss.getElementsByTagName('si'))) shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
  // primo foglio secondo il workbook (se non si trova: sheet1.xml)
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = xml('xl/workbook.xml');
  const rels = xml('xl/_rels/workbook.xml.rels');
  const firstSheet = wb?.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  if (rid && rels) {
    const rel = Array.from(rels.getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid);
    const target = rel?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheet = xml(sheetPath) ?? xml('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('Nel file Excel non c’è nessun foglio.');
  const rows: string[][] = [];
  for (const r of Array.from(sheet.getElementsByTagName('row'))) {
    const line: string[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const value =
        t === 's' ? (shared[Number(v)] ?? '') : t === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('') : v;
      const ref = c.getAttribute('r');
      const idx = ref ? colIndex(ref) : line.length;
      while (line.length < idx) line.push('');
      line[idx] = value;
    }
    rows.push(line);
  }
  return rows;
}

// ---------------------------------------------------------------------
// Interpretazione delle righe
// ---------------------------------------------------------------------

const TYPE_WORDS: Record<string, PastType> = {
  allenamento: 'training',
  allenamenti: 'training',
  partita: 'match',
  partite: 'match',
  amichevole: 'friendly',
  amichevoli: 'friendly',
};

const STATUS_WORDS: Record<string, PastStatus> = {
  presente: 'present',
  p: 'present',
  si: 'present',
  x: 'present',
  'assente giustificato': 'declined',
  'assente giustificata': 'declined',
  giustificato: 'declined',
  giustificata: 'declined',
  ag: 'declined',
  'assente non giustificato': 'absent',
  'assente non giustificata': 'absent',
  'non giustificato': 'absent',
  'non giustificata': 'absent',
  assente: 'absent',
  ang: 'absent',
  a: 'absent',
  no: 'absent',
  'ritiro all ultimo': 'withdrew',
  'ritiro all’ultimo': 'withdrew',
  'ritirato all ultimo': 'withdrew',
  'ritirata all ultimo': 'withdrew',
  ritiro: 'withdrew',
  ritirato: 'withdrew',
  ritirata: 'withdrew',
  r: 'withdrew',
};

const norm = (s: string) => plainText(s).replace(/['’]/g, ' ').replace(/\s+/g, ' ').trim();

/** Data da testo (gg/mm/aaaa, gg-mm-aa, aaaa-mm-gg) o numero seriale di Excel; restituisce YYYY-MM-DD */
export function parseDay(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const make = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return make(+m[3], +m[2], +m[1]);
  if (/^\d+(\.\d+)?$/.test(s)) {
    // numero seriale di Excel (giorni dal 30/12/1899)
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return make(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  return null;
}

/** Controlla le righe del file e le abbina alle persone della squadra (per nome utente) */
export function interpretRows(table: string[][], members: { user_id: string; username: string }[], todayIso: string): ImportResult {
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const byName = new Map(members.map((m) => [norm(m.username), m]));
  // intestazione: se la prima riga contiene "data", la saltiamo e usiamo l'ordine delle sue colonne
  let cols = { date: 0, type: 1, name: 2, status: 3, note: 4 };
  let start = 0;
  const head = (table[0] ?? []).map(norm);
  if (head.includes('data')) {
    const find = (...words: string[]) => head.findIndex((h) => words.includes(h));
    cols = {
      date: find('data'),
      type: find('tipo', 'evento'),
      name: find('giocatore', 'giocatrice', 'nome', 'persona'),
      status: find('presenza', 'stato'),
      note: find('nota', 'note'),
    };
    start = 1;
    if (cols.type < 0 || cols.name < 0 || cols.status < 0) {
      return { rows, errors: ['Intestazione non riconosciuta: servono le colonne Data, Tipo, Giocatore, Presenza (e Nota facoltativa).'] };
    }
  }
  for (let i = start; i < table.length; i++) {
    const r = table[i];
    const cell = (idx: number) => (idx >= 0 ? (r[idx] ?? '').trim() : '');
    if (r.every((c) => !c?.trim())) continue;
    const line = i + 1;
    const date = parseDay(cell(cols.date));
    const type = TYPE_WORDS[norm(cell(cols.type))];
    const member = byName.get(norm(cell(cols.name)));
    const status = STATUS_WORDS[norm(cell(cols.status))];
    const problems = [
      !date && `data «${cell(cols.date)}» non valida`,
      date && date >= todayIso && 'la data deve essere passata',
      !type && `tipo «${cell(cols.type)}» sconosciuto (Allenamento, Partita o Amichevole)`,
      !member && `«${cell(cols.name)}» non è nella squadra`,
      !status && `presenza «${cell(cols.status)}» sconosciuta`,
    ].filter(Boolean);
    if (problems.length) {
      errors.push(`Riga ${line}: ${problems.join(', ')}`);
      continue;
    }
    rows.push({ line, date: date!, type: type!, userId: member!.user_id, username: member!.username, status: status!, note: cell(cols.note).slice(0, 200) });
  }
  return { rows, errors };
}

/** Raggruppa le righe per evento (giorno + tipo); se una persona compare due volte vale l'ultima riga */
export function groupByEvent(rows: ImportRow[]) {
  const groups = new Map<string, { date: string; type: PastType; entries: Map<string, ImportRow> }>();
  for (const r of rows) {
    const key = `${r.date}|${r.type}`;
    if (!groups.has(key)) groups.set(key, { date: r.date, type: r.type, entries: new Map() });
    groups.get(key)!.entries.set(r.userId, r);
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Modello CSV (si apre con Excel) con i nomi della squadra */
export function templateCsv(names: string[]): string {
  const example = names.slice(0, 3);
  const lines = [
    IMPORT_HEADER.join(';'),
    ...example.map((n, i) => ['15/09/2026', 'Allenamento', n, ['Presente', 'Assente giustificato', 'Ritiro all’ultimo'][i] ?? 'Presente', i === 1 ? 'Lavoro' : ''].join(';')),
    ...example.map((n) => ['20/09/2026', 'Partita', n, 'Presente', ''].join(';')),
  ];
  return '﻿' + lines.join('\r\n') + '\r\n';
}
