// Scrive un file Excel (.xlsx) semplice con piu' tab, senza librerie esterne (solo fflate per lo zip).
import { strToU8, zipSync } from 'fflate';

export interface SheetSpec {
  name: string;
  rows: (string | number | null)[][];
  /** larghezza delle colonne (in caratteri) */
  widths?: number[];
  /** righe in grassetto (indice da 0) */
  boldRows?: number[];
  /** blocca le prime righe/colonne quando si scorre */
  freeze?: { rows: number; cols: number };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const colName = (i: number) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

function sheetXml(sh: SheetSpec): string {
  const bold = new Set(sh.boldRows ?? []);
  const rows = sh.rows
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          if (v === null || v === '') return '';
          const ref = `${colName(c)}${r + 1}`;
          const style = bold.has(r) ? ' s="1"' : ' s="2"';
          if (typeof v === 'number') return `<c r="${ref}"${style}><v>${v}</v></c>`;
          return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const cols = sh.widths?.length
    ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';
  const f = sh.freeze;
  const pane =
    f && (f.rows || f.cols)
      ? `<sheetViews><sheetView workbookViewId="0"><pane ${f.cols ? `xSplit="${f.cols}" ` : ''}${f.rows ? `ySplit="${f.rows}" ` : ''}topLeftCell="${colName(f.cols)}${f.rows + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
      : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

export function buildXlsx(sheets: SheetSpec[]): Uint8Array {
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
      .map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    // stile 0 normale, 1 grassetto con sfondo, 2 normale con testo a capo
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4EC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s));
  });
  return zipSync(files);
}

/** Modello della stagione di MambApp, con i nomi della squadra gia' inseriti */
export function seasonTemplate(teamName: string, names: string[], basket = false): Uint8Array {
  // per il basket: punti invece di gol, parole neutre
  const U = basket ? 'Punti' : 'Gol';
  const u = basket ? 'punti' : 'gol';
  const scorersTab = basket ? 'Punti' : 'Marcatrici';
  const playedTab = basket ? 'Convocati' : 'Convocate';
  const person = basket ? 'Giocatore' : 'Giocatrice';
  const people = names.length ? names : ['Nome Cognome'];
  const dateCols = 30;
  const placeholders = (n: number) => Array.from({ length: n }, () => 'gg/mm/aaaa');
  const grid = (title: string, first: string) => ({
    rows: [[first, ...placeholders(dateCols)], ...people.map((p) => [p])],
    widths: [24, ...Array(dateCols).fill(12)],
    boldRows: [0],
    freeze: { rows: 1, cols: 1 },
    name: title,
  });
  return buildXlsx([
    {
      name: 'Istruzioni',
      widths: [110],
      boldRows: [0, 2, 9, 15, 21, 27],
      rows: [
        [`Modello stagione MambApp - ${teamName}`],
        [''],
        ['Come funziona'],
        ['Compila le tab che ti servono (anche solo alcune), salva il file e caricalo in MambApp: Statistiche → «Importa da Excel».'],
        ['Puoi aggiungere persone in fondo agli elenchi. I nomi devono essere quelli delle persone in MambApp; se non coincidono te li fa abbinare l’app.'],
        ['Le date si scrivono gg/mm/aaaa (es. 15/09/2026) nella prima riga, una colonna per ogni allenamento o partita. Le colonne con «gg/mm/aaaa» si ignorano.'],
        ['Si importano solo i giorni già passati. Se un giorno c’è già l’evento in calendario, si aggiorna quello.'],
        ['Puoi ricaricare il file anche più volte durante la stagione: i dati si aggiornano, non si duplicano.'],
        [''],
        ['Tab «Allenamenti»'],
        ['Una colonna per allenamento. Nella cella metti 1 (o P) se la persona c’era.'],
        ['Cella vuota = assente (al caricamento scegli se contarla come assente giustificata o no).'],
        ['Puoi usare anche: AG = assente giustificato, A = assente non giustificato, R = ritiro all’ultimo.'],
        ['Le celle vuote prima della prima presenza di una persona non contano (non era ancora in squadra).'],
        [''],
        ['Tab «Partite»'],
        [`Una riga per partita o amichevole: Data, Tipo (Partita o Amichevole), Avversario, ${U} fatti, ${U} subiti, Titolo (facoltativo, es. 1ª giornata).`],
        [`${U} fatti = quelli della nostra squadra, ${U} subiti = quelli dell’avversario (non importa chi giocava in casa).`],
        [basket ? 'Esempio: 16/10/2026 | Partita | Virtus | 78 | 71 | 1ª giornata' : 'Esempio: 16/10/2026 | Partita | Marca | 1 | 7 | 1ª giornata'],
        [`Se non conosci il risultato lascia vuoti i ${u}.`],
        [''],
        [`Tab «${playedTab}»`],
        ['Come gli allenamenti: una colonna per partita con la stessa data della tab «Partite», 1 per chi ha giocato.'],
        [basket ? 'Qui la cella vuota significa «non convocato».' : 'Qui la cella vuota significa «non convocata».'],
        ['Puoi anche scrivere nella prima riga il tipo e l’avversario (es. «Amichevole Sporting») invece di usare la tab «Partite».'],
        [`I risultati e i ${basket ? 'punti delle persone' : 'marcatori'} si possono inserire o correggere anche dopo, dalla pagina della partita in MambApp.`],
        [''],
        [`Tab «${scorersTab}»`],
        [`Una colonna per partita (stessa data della tab «Partite»): nella cella i ${u} segnati da quella persona.`],
        [`Il totale di una partita non può superare i ${u} fatti; quelli di chi non è in app contano solo nel risultato.`],
      ],
    },
    {
      name: 'Partite',
      rows: [['Data', 'Tipo', 'Avversario', `${U} fatti`, `${U} subiti`, 'Titolo']],
      widths: [14, 14, 28, 11, 11, 22],
      boldRows: [0],
      freeze: { rows: 1, cols: 0 },
    },
    grid('Allenamenti', person),
    grid(playedTab, person),
    grid(scorersTab, person),
  ]);
}
