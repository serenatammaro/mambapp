import { Ionicons } from '@expo/vector-icons';
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { isoDay, PAST_STATUSES, PAST_TYPE_LABELS } from '@/components/PastAttendanceModal';
import { Button, colors, Muted, styles } from '@/components/ui';
import { useTheme } from '@/hooks/useTheme';
import { groupByEvent, ImportResult, interpretRows, readTableFromBytes, templateCsv } from '@/lib/importAttendance';
import { errorMessage, supabase } from '@/lib/supabase';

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

/** Admin/mister: presenze passate da un file Excel o CSV (solo dalla versione web) */
export function ImportAttendanceModal({
  visible,
  teamId,
  onClose,
  onSaved,
}: {
  visible: boolean;
  teamId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible && <ImportForm teamId={teamId} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

interface Member {
  user_id: string;
  username: string;
}

function ImportForm({ teamId, onClose, onSaved }: { teamId: string; onClose: () => void; onSaved: () => void }) {
  const theme = useTheme();
  const isWeb = Platform.OS === 'web';
  const [members, setMembers] = useState<Member[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [finished, setFinished] = useState<string | null>(null);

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
    const blob = new Blob([templateCsv(members.map((m) => m.username))], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'presenze-mambapp.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function chooseFile() {
    try {
      const file = await pickFile();
      if (!file) return;
      setFileName(file.name);
      setResult(null);
      setReadError(null);
      setFinished(null);
      setResult(interpretRows(readTableFromBytes(file.name, file.bytes), members, isoDay(new Date())));
    } catch (e) {
      setReadError((e as Error).message);
    }
  }

  const groups = result ? groupByEvent(result.rows) : [];

  async function runImport() {
    if (!groups.length) return;
    setFinished(null);
    setProgress({ done: 0, total: groups.length });
    const failed: string[] = [];
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const { error } = await supabase.rpc('record_past_attendance', {
        p_team: teamId,
        p_type: g.type,
        p_date: g.date,
        p_entries: [...g.entries.values()].map((r) => ({ user_id: r.userId, status: r.status, note: r.note || null })),
      });
      if (error) failed.push(`${PAST_TYPE_LABELS[g.type]} del ${formatDay(g.date)}: ${errorMessage(error)}`);
      setProgress({ done: i + 1, total: groups.length });
    }
    setProgress(null);
    const ok = groups.length - failed.length;
    setFinished(
      failed.length
        ? `Importati ${ok} eventi su ${groups.length}. Non importati:\n${failed.join('\n')}`
        : `Fatto! Importati ${ok} ${ok === 1 ? 'evento' : 'eventi'} (${result?.rows.length} presenze).`,
    );
    if (ok) onSaved();
  }

  return (
    <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
      <Pressable onPress={() => {}} style={[styles.card, { padding: 0, maxWidth: 600, width: '100%', maxHeight: '92%', alignSelf: 'center' }]}>
        <View style={[styles.row, { gap: 8, padding: 16, paddingBottom: 8 }]}>
          <Ionicons name="document-text-outline" size={22} color={theme.primary} />
          <Text style={[styles.cardTitle, { fontSize: 18, flex: 1 }]}>Importa presenze da Excel</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Chiudi">
            <Ionicons name="close" size={22} color={colors.muted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }}>
          {!canPickFiles ? (
            <Muted>
              Per importare un file dal telefono aggiorna MambApp dall’App Store o da Google Play. Intanto puoi farlo dal computer: apri {SITE} nel
              browser, entra con il tuo account e vai in Statistiche presenze → «Importa da Excel».
            </Muted>
          ) : (
            <>
              <Text style={{ color: colors.text, marginBottom: 6 }}>
                Una riga per persona per evento, con le colonne <Text style={{ fontWeight: '700' }}>Data · Tipo · Giocatore · Presenza · Nota</Text>.
              </Text>
              <Muted style={{ fontSize: 13 }}>• Data: es. 15/09/2026 (solo giorni passati)</Muted>
              <Muted style={{ fontSize: 13 }}>• Tipo: Allenamento, Partita o Amichevole</Muted>
              <Muted style={{ fontSize: 13 }}>• Giocatore: il nome utente in MambApp, scritto uguale</Muted>
              <Muted style={{ fontSize: 13, marginBottom: 10 }}>
                • Presenza: {PAST_STATUSES.map((s) => s.label).join(', ')} (anche P, AG, A, R)
              </Muted>
              {isWeb ? (
                <Button title="Scarica il modello" icon="download-outline" variant="secondary" onPress={downloadTemplate} />
              ) : (
                <Muted style={{ fontSize: 13, marginBottom: 6 }}>Il modello già pronto si scarica dal sito {SITE}.</Muted>
              )}
              <Button title={fileName ? 'Scegli un altro file' : 'Scegli il file (.xlsx o .csv)'} icon="folder-open-outline" onPress={chooseFile} />
              {fileName ? <Muted style={{ marginTop: 4 }}>File: {fileName}</Muted> : null}
              {readError ? <Text style={[styles.error, { marginTop: 8 }]}>{readError}</Text> : null}

              {result && (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.cardTitle}>
                    {result.rows.length} {result.rows.length === 1 ? 'riga valida' : 'righe valide'} · {groups.length}{' '}
                    {groups.length === 1 ? 'evento' : 'eventi'}
                  </Text>
                  {groups.slice(0, 30).map((g) => (
                    <Muted key={`${g.date}|${g.type}`} style={{ fontSize: 13 }}>
                      {formatDay(g.date)} · {PAST_TYPE_LABELS[g.type]} · {g.entries.size} {g.entries.size === 1 ? 'persona' : 'persone'}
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
                  <Muted style={{ fontSize: 12, marginTop: 8 }}>
                    Per ogni giorno si usa l’evento già in calendario (se c’è), altrimenti viene creato. Chi è già segnato e non compare nel file
                    resta com’è.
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
              title={progress ? `Importo… ${progress.done}/${progress.total}` : `Importa ${groups.length} ${groups.length === 1 ? 'evento' : 'eventi'}`}
              icon="cloud-upload-outline"
              onPress={runImport}
              loading={!!progress}
              disabled={!groups.length || !!progress}
            />
          </View>
        )}
      </Pressable>
    </Pressable>
  );
}

const formatDay = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
