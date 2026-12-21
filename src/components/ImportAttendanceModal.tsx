import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { FilterChip } from '@/components/Filters';
import { isoDay, PAST_STATUSES, PAST_TYPE_LABELS, PastStatus } from '@/components/PastAttendanceModal';
import { Button, colors, Muted, Segmented, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { groupByEvent, ImportResult, interpretRows, parseCsv, readXlsxSheets } from '@/lib/importAttendance';
import {
  AnalyzedSheet,
  analyzeWorkbook,
  BlankRule,
  buildSeason,
  formatIso,
  matchPeople,
  SeasonMatch,
  SHEET_KIND_LABELS,
  SheetKind,
} from '@/lib/importSeason';
import { errorMessage, supabase } from '@/lib/supabase';
import { seasonTemplate } from '@/lib/xlsxWrite';
import { openStore } from '@/lib/appUpdate';
import { useSportTerms } from '@/lib/sport';

const SITE = 'mambapp.expo.app';

/**
 * La scelta dei file sul telefono richiede componenti nativi arrivati con la versione 1.1.0 degli store.
 * Le app installate prima ricevono comunque questo codice (aggiornamento automatico): li controlliamo
 * prima di usarli, cosi' su quelle app compare solo il messaggio "usa il sito o aggiorna l'app".
 */
const canPickFiles =
  Platform.OS === 'web' || (!!requireOptionalNativeModule('ExpoDocumentPicker') && !!requireOptionalNativeModule('FileSystem'));

/** Apre la scelta del file e ne legge i byte (telefono e web) */
async function pickFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  // caricati solo qui: sulle app vecchie questi moduli non esistono
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const DocumentPicker = require('expo-document-picker') as typeof import('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({
    type:
      Platform.OS === 'web'
        ? ['.xlsx', '.csv', 'text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
        : '*/*',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0];
  if (asset.file) return { name: asset.name, bytes: new Uint8Array(await asset.file.arrayBuffer()) };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return { name: asset.name, bytes: new Uint8Array(await new File(asset.uri).arrayBuffer()) };
}

/** Admin/mister: presenze, partite, risultati e marcatrici passati da un file Excel (o CSV) */
export function ImportAttendanceModal({
  visible,
  teamId,
  teamName,
  onClose,
  onSaved,
}: {
  visible: boolean;
  teamId: string;
  teamName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && <ImportForm teamId={teamId} teamName={teamName} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

interface Member {
  user_id: string;
  username: string;
}

type Loaded =
  | { kind: 'season'; sheets: AnalyzedSheet[] }
  | { kind: 'rows'; result: ImportResult };

function ImportForm({ teamId, teamName, onClose, onSaved }: { teamId: string; teamName: string; onClose: () => void; onSaved: () => void }) {
  const theme = useTheme();
  const terms = useSportTerms();
  const basket = terms.family === 'basket';
  const isWeb = Platform.OS === 'web';
  const todayIso = isoDay(new Date());
  const [members, setMembers] = useState<Member[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [finished, setFinished] = useState<string | null>(null);
  // scelte sull'import della stagione
  const [kinds, setKinds] = useState<Record<string, SheetKind>>({});
  const [blankRule, setBlankRule] = useState<BlankRule>('declined');
  const [mapping, setMapping] = useState<Record<string, string | null>>({});
  const [picking, setPicking] = useState<string | null>(null);
  const [swapped, setSwapped] = useState<Set<string>>(new Set());

  useEffect(() => {
    let alive = true;
    supabase
      .from('team_members')
      .select('user_id, profile:profiles(username)')
      .eq('team_id', teamId)
      .eq('status', 'active')
      .then(({ data }) => {
        if (!alive) return;
        setMembers(
          ((data ?? []) as unknown as { user_id: string; profile: { username: string } | null }[])
            .map((m) => ({ user_id: m.user_id, username: m.profile?.username ?? '' }))
            .filter((m) => m.username)
            .sort((a, b) => a.username.localeCompare(b.username, 'it', { sensitivity: 'base' })),
        );
      });
    return () => {
      alive = false;
    };
  }, [teamId]);

  function downloadTemplate() {
    const bytes = seasonTemplate(teamName, members.map((m) => m.username), terms.family === 'basket');
    const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stagione-${teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-mambapp.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function chooseFile() {
    try {
      const file = await pickFile();
      if (!file) return;
      setFileName(file.name);
      setLoaded(null);
      setReadError(null);
      setFinished(null);
      setKinds({});
      setSwapped(new Set());
      setMapping({});
      const name = file.name.toLowerCase();
      if (name.endsWith('.xls')) throw new Error('Il formato .xls (Excel vecchio) non è supportato: salva il file come .xlsx.');
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const { strFromU8 } = await import('fflate');
        setLoaded({ kind: 'rows', result: interpretRows(parseCsv(strFromU8(file.bytes)), members, todayIso) });
        return;
      }
      if (!name.endsWith('.xlsx')) throw new Error('Scegli un file Excel (.xlsx).');
      const sheets = readXlsxSheets(file.bytes);
      // vecchio formato "una riga per persona per evento" sulla prima tab
      const head = (sheets[0]?.rows[0] ?? []).map((c) => c.trim().toLowerCase());
      if (head.includes('data') && head.includes('presenza')) {
        setLoaded({ kind: 'rows', result: interpretRows(sheets[0].rows, members, todayIso) });
        return;
      }
      const analyzed = analyzeWorkbook(sheets, todayIso);
      if (!analyzed.some((s) => s.guess !== 'ignore')) throw new Error('Nel file non ho trovato presenze, partite o gol da importare. Prova con il modello di MambApp.');
      setLoaded({ kind: 'season', sheets: analyzed });
    } catch (e) {
      setReadError((e as Error).message);
    }
  }

  const season = useMemo(
    () => (loaded?.kind === 'season' ? buildSeason(loaded.sheets, kinds, { todayIso, teamName, blankRule }) : null),
    [loaded, kinds, todayIso, teamName, blankRule],
  );
  // abbinamento automatico dei nomi, poi le scelte fatte a mano
  const autoMap = useMemo(() => (season ? matchPeople(season.people, members) : {}), [season, members]);
  const who = (key: string) => (key in mapping ? mapping[key] : autoMap[key]) ?? null;
  const memberName = (id: string | null) => members.find((m) => m.user_id === id)?.username ?? null;
  const score = (m: SeasonMatch) => (swapped.has(m.key) ? { gf: m.ga, ga: m.gf } : { gf: m.gf, ga: m.ga });
  const scorersOf = (m: SeasonMatch) => {
    const out = new Map<string, number>();
    m.scorers.forEach((n, k) => {
      const id = who(k);
      if (id) out.set(id, (out.get(id) ?? 0) + n);
    });
    return out;
  };
  const entriesOf = (entries: Map<string, PastStatus>) => {
    const out = new Map<string, PastStatus>();
    entries.forEach((st, k) => {
      const id = who(k);
      if (id) out.set(id, st);
    });
    return out;
  };

  const groups = loaded?.kind === 'rows' ? groupByEvent(loaded.result.rows) : [];
  const total = loaded?.kind === 'rows' ? groups.length : season ? season.trainings.length + season.matches.length : 0;

  async function runImport() {
    if (!total) return;
    setFinished(null);
    setProgress({ done: 0, total });
    const failed: string[] = [];
    let done = 0;
    const step = () => setProgress({ done: ++done, total });
    if (loaded?.kind === 'rows') {
      for (const g of groups) {
        const { error } = await supabase.rpc('record_past_attendance', {
          p_team: teamId,
          p_type: g.type,
          p_date: g.date,
          p_entries: [...g.entries.values()].map((r) => ({ user_id: r.userId, status: r.status, note: r.note || null })),
        });
        if (error) failed.push(`${PAST_TYPE_LABELS[g.type]} del ${formatIso(g.date)}: ${errorMessage(error)}`);
        step();
      }
    } else if (season) {
      for (const t of season.trainings) {
        const entries = entriesOf(t.entries);
        if (entries.size) {
          const { error } = await supabase.rpc('record_past_attendance', {
            p_team: teamId,
            p_type: 'training',
            p_date: t.date,
            p_entries: [...entries].map(([user_id, status]) => ({ user_id, status })),
          });
          if (error) failed.push(`Allenamento del ${formatIso(t.date)}: ${errorMessage(error)}`);
        }
        step();
      }
      for (const m of season.matches) {
        const { gf, ga } = score(m);
        const { error } = await supabase.rpc('record_past_match', {
          p_team: teamId,
          p_type: m.type,
          p_date: m.date,
          p_title: m.title,
          p_opponent: m.opponent || null,
          p_for: gf,
          p_against: ga,
          p_entries: [...entriesOf(m.entries)].map(([user_id, status]) => ({ user_id, status })),
          p_scorers: [...scorersOf(m)].map(([user_id, goals]) => ({ user_id, goals })),
        });
        if (error) failed.push(`${m.type === 'friendly' ? 'Amichevole' : 'Partita'} del ${formatIso(m.date)}: ${errorMessage(error)}`);
        step();
      }
    }
    setProgress(null);
    const ok = total - failed.length;
    setFinished(
      failed.length
        ? `Importati ${ok} eventi su ${total}. Non importati:\n${failed.join('\n')}`
        : `Fatto! Importati ${ok} ${ok === 1 ? 'evento' : 'eventi'}.`,
    );
    if (ok) onSaved();
  }

  const people = season ? [...season.people.entries()].sort((a, b) => a[1].localeCompare(b[1], 'it')) : [];
  const unmatched = people.filter(([k]) => !who(k)).length;
  const friendlies = season?.matches.filter((m) => m.type === 'friendly').length ?? 0;
  const hasTraining = !!loaded && loaded.kind === 'season' && loaded.sheets.some((s) => (kinds[s.name] ?? s.guess) === 'training');

  return (
    <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
      <Pressable onPress={() => {}} style={[styles.card, { padding: 0, maxWidth: 640, width: '100%', maxHeight: '92%', alignSelf: 'center' }]}>
        <View style={[styles.row, { gap: 8, padding: 16, paddingBottom: 8 }]}>
          <Ionicons name="document-text-outline" size={22} color={theme.primary} />
          <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Importa da Excel</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }}>
          {!canPickFiles ? (
            <>
              <Muted>
                Per importare un file dal telefono aggiorna MambApp dall’{Platform.OS === 'ios' ? 'App Store' : 'Google Play'}. Intanto puoi farlo dal
                computer: apri {SITE} nel browser, entra con il tuo account e vai in Statistiche → «Importa da Excel».
              </Muted>
              <View style={{ marginTop: 12 }}>
                <Button title="Aggiorna l’app" icon="download-outline" onPress={openStore} />
              </View>
            </>
          ) : (
            <>
              <Text style={{ color: colors.text, marginBottom: 6 }}>
                Carica la stagione: <Text style={{ fontWeight: '700' }}>presenze agli allenamenti, partite e amichevoli con risultato, {basket ? 'convocati e punti' : 'convocate e marcatrici'}</Text>.
              </Text>
              <Muted style={{ fontSize: 13 }}>• Va bene il tuo file così com’è: le tab con le persone sulle righe e le date sulle colonne vengono riconosciute da sole.</Muted>
              <Muted style={{ fontSize: 13 }}>• Oppure scarica il modello di MambApp, con le tab Partite, Allenamenti, {basket ? 'Convocati e Punti' : 'Convocate e Marcatrici'} già pronte.</Muted>
              <Muted style={{ fontSize: 13, marginBottom: 10 }}>• Prima di importare vedi tutto in anteprima e puoi correggere.</Muted>
              {isWeb ? (
                <Button title="Scarica il modello Excel" icon="download-outline" variant="secondary" onPress={downloadTemplate} />
              ) : (
                <Muted style={{ fontSize: 13, marginBottom: 6 }}>Il modello già pronto si scarica dal sito {SITE}.</Muted>
              )}
              <Button title={fileName ? 'Scegli un altro file' : 'Scegli il file (.xlsx)'} icon="folder-open-outline" onPress={chooseFile} />
              {fileName ? <Muted style={{ marginTop: 4 }}>File: {fileName}</Muted> : null}
              {readError ? <Text style={[styles.error, { marginTop: 8 }]}>{readError}</Text> : null}

              {loaded?.kind === 'rows' && <RowsPreview result={loaded.result} groups={groups} />}

              {loaded?.kind === 'season' && season && (
                <View style={{ marginTop: 14 }}>
                  <Text style={[styles.cardTitle, { marginBottom: 6 }]}>Tab del file</Text>
                  {loaded.sheets.map((sh) => {
                    const k = kinds[sh.name] ?? sh.guess;
                    return (
                      <View key={sh.name} style={{ marginBottom: 10 }}>
                        <Text style={{ color: colors.text, fontWeight: '600' }}>
                          «{sh.name}» <Muted style={{ fontSize: 12 }}>· {sh.summary}</Muted>
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                          {sh.options.map((o) => (
                            <FilterChip key={o} label={SHEET_KIND_LABELS[o]} on={k === o} onPress={() => setKinds((x) => ({ ...x, [sh.name]: o }))} />
                          ))}
                        </View>
                      </View>
                    );
                  })}

                  {hasTraining && (
                    <>
                      <Text style={[styles.label, { marginTop: 4, marginBottom: 6 }]}>Celle vuote negli allenamenti</Text>
                      <Segmented<BlankRule>
                        options={[
                          { value: 'declined', label: 'Assente giustificata' },
                          { value: 'absent', label: 'Non giustificata' },
                          { value: 'skip', label: 'Non contare' },
                        ]}
                        value={blankRule}
                        onChange={setBlankRule}
                      />
                      <Muted style={{ fontSize: 12, marginTop: -4, marginBottom: 10 }}>
                        Prima della prima presenza di una persona le celle vuote non contano (non era ancora in squadra).
                      </Muted>
                    </>
                  )}

                  {people.length > 0 && (
                    <>
                      <Text style={[styles.cardTitle, { marginTop: 4 }]}>Persone ({people.length})</Text>
                      <Muted style={{ fontSize: 13, marginBottom: 6 }}>
                        {unmatched
                          ? `${unmatched} non ${unmatched === 1 ? 'abbinata' : 'abbinate'}: tocca un nome per scegliere chi è in MambApp. Chi resta «non in app» viene saltato (i suoi gol contano solo nel risultato).`
                          : 'Tutte abbinate. Tocca un nome per cambiare.'}
                      </Muted>
                      {people.map(([key, name]) => {
                        const id = who(key);
                        return (
                          <View key={key}>
                            <Pressable
                              onPress={() => setPicking(picking === key ? null : key)}
                              style={[styles.between, { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }]}
                            >
                              <Text style={{ flex: 1, color: colors.text }}>{name}</Text>
                              <Text style={{ color: id ? '#2E7D32' : colors.danger, fontWeight: '600', marginRight: 6 }}>
                                {id ? `→ ${memberName(id)}` : 'non in app'}
                              </Text>
                              <Ionicons name={picking === key ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
                            </Pressable>
                            {picking === key && (
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 8 }}>
                                <FilterChip
                                  label="Non in app (salta)"
                                  on={!id}
                                  onPress={() => {
                                    setMapping((m) => ({ ...m, [key]: null }));
                                    setPicking(null);
                                  }}
                                />
                                {members.map((m) => (
                                  <FilterChip
                                    key={m.user_id}
                                    label={m.username}
                                    on={id === m.user_id}
                                    onPress={() => {
                                      setMapping((x) => ({ ...x, [key]: m.user_id }));
                                      setPicking(null);
                                    }}
                                  />
                                ))}
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </>
                  )}

                  <Text style={[styles.cardTitle, { marginTop: 14 }]}>
                    {season.trainings.length} allenamenti · {season.matches.length - friendlies} partite · {friendlies} amichevoli
                  </Text>
                  {season.matches.map((m) => {
                    const { gf, ga } = score(m);
                    const goals = [...scorersOf(m).values()].reduce((a, b) => a + b, 0);
                    const fileGoals = [...m.scorers.values()].reduce((a, b) => a + b, 0);
                    const tooMany = gf !== null && goals > gf;
                    return (
                      <View key={m.key} style={[styles.row, { gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
                            {m.opponent ? `vs ${m.opponent}` : m.title}
                          </Text>
                          <Muted style={{ fontSize: 12 }}>
                            {formatIso(m.date)} · {m.type === 'friendly' ? 'Amichevole' : m.title || 'Partita'} · {m.entries.size} {basket ? 'convocati' : 'convocate'}
                            {fileGoals ? ` · ${fileGoals} ${terms.unit(fileGoals)} delle persone` : ''}
                          </Muted>
                          {tooMany && <Text style={{ color: colors.danger, fontSize: 12 }}>Le persone hanno più {terms.Unit.toLowerCase()} del risultato: inverti il punteggio?</Text>}
                          {m.scoreGuessed && gf !== null && !tooMany && (
                            <Text style={{ color: '#B26A00', fontSize: 12 }}>Controlla: non so se il primo numero è il nostro punteggio.</Text>
                          )}
                        </View>
                        {gf !== null ? (
                          <>
                            <Text style={{ fontWeight: '800', fontSize: 16, color: gf > ga! ? '#2E7D32' : gf < ga! ? colors.danger : '#B26A00' }}>
                              {gf}–{ga}
                            </Text>
                            <Pressable
                              onPress={() =>
                                setSwapped((x) => {
                                  const n = new Set(x);
                                  if (n.has(m.key)) n.delete(m.key);
                                  else n.add(m.key);
                                  return n;
                                })
                              }
                              hitSlop={8}
                              accessibilityLabel="Inverti il punteggio"
                            >
                              <Ionicons name="swap-horizontal" size={20} color={theme.primary} />
                            </Pressable>
                          </>
                        ) : (
                          <Muted style={{ fontSize: 12 }}>senza risultato</Muted>
                        )}
                      </View>
                    );
                  })}
                  {season.skippedFuture > 0 && (
                    <Muted style={{ fontSize: 12, marginTop: 6 }}>
                      {season.skippedFuture} {season.skippedFuture === 1 ? 'data futura (o di oggi) ignorata' : 'date future (o di oggi) ignorate'}.
                    </Muted>
                  )}
                  {season.warnings.length > 0 && (
                    <View style={{ marginTop: 10 }}>
                      <Text style={{ color: '#B26A00', fontWeight: '700' }}>Da controllare</Text>
                      {season.warnings.map((w) => (
                        <Text key={w} style={{ color: colors.text, fontSize: 13 }}>
                          • {w}
                        </Text>
                      ))}
                    </View>
                  )}
                  <Muted style={{ fontSize: 12, marginTop: 8 }}>
                    Per ogni giorno si usa l’evento già in calendario (se c’è), altrimenti viene creato. Ricaricando il file i dati si aggiornano, non
                    si duplicano.
                  </Muted>
                </View>
              )}
            </>
          )}
        </ScrollView>
        {canPickFiles && (
          <View style={{ padding: 16, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
            {finished ? (
              <Text style={{ color: finished.startsWith('Fatto') ? '#2E7D32' : colors.danger, marginBottom: 6, fontWeight: '600' }}>{finished}</Text>
            ) : null}
            <Button
              title={progress ? `Importo… ${progress.done}/${progress.total}` : `Importa ${total} ${total === 1 ? 'evento' : 'eventi'}`}
              icon="cloud-upload-outline"
              onPress={runImport}
              loading={!!progress}
              disabled={!total || !!progress}
            />
          </View>
        )}
      </Pressable>
    </Pressable>
  );
}

/** Anteprima del vecchio formato: una riga per persona per evento */
function RowsPreview({ result, groups }: { result: ImportResult; groups: ReturnType<typeof groupByEvent> }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={styles.cardTitle}>
        {result.rows.length} {result.rows.length === 1 ? 'riga valida' : 'righe valide'} · {groups.length} {groups.length === 1 ? 'evento' : 'eventi'}
      </Text>
      {groups.slice(0, 30).map((g) => (
        <Muted key={`${g.date}|${g.type}`} style={{ fontSize: 13 }}>
          {formatIso(g.date)} · {PAST_TYPE_LABELS[g.type]} · {g.entries.size} {g.entries.size === 1 ? 'persona' : 'persone'}
        </Muted>
      ))}
      {groups.length > 30 ? <Muted style={{ fontSize: 13 }}>… e altri {groups.length - 30}</Muted> : null}
      {result.errors.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            {result.errors.length} {result.errors.length === 1 ? 'riga scartata' : 'righe scartate'}:
          </Text>
          {result.errors.slice(0, 20).map((e) => (
            <Text key={e} style={{ color: colors.danger, fontSize: 13 }}>
              {e}
            </Text>
          ))}
          {result.errors.length > 20 ? <Muted style={{ fontSize: 13 }}>… e altre {result.errors.length - 20}</Muted> : null}
        </View>
      )}
      <Muted style={{ fontSize: 12, marginTop: 6 }}>Stati accettati: {PAST_STATUSES.map((s) => s.label).join(', ')}.</Muted>
    </View>
  );
}
