// Avviso "È disponibile una nuova versione" per chi ha l'app degli store non aggiornata.
// Gli aggiornamenti via internet (EAS Update) arrivano anche alle app vecchie, ma le parti native
// (suoni, scelta dei file) arrivano solo aggiornando dallo store: qui si capisce chi ne ha bisogno.
//
// La versione installata non si puo' leggere sulle app gia' uscite (manca il modulo apposta):
// la si ricava dai moduli nativi presenti, aggiunti versione per versione.
//
// Quando Google approva una nuova versione nel canale Android, alzare ANDROID_LATEST (con un aggiornamento OTA).
// Su iPhone l'ultima versione pubblicata si chiede all'App Store, quindi non serve toccare niente.
import { requireOptionalNativeModule } from 'expo';
import { Linking, Platform } from 'react-native';

/** Ultima versione disponibile per i tester Android (test chiuso). */
export const ANDROID_LATEST = '1.2.0';

const APP_STORE_ID = '6843831095';
export const STORE_URL = Platform.select({
  ios: `https://apps.apple.com/it/app/mambapp/id${APP_STORE_ID}`,
  // finche' l'app e' in test chiuso: link del test (porta a Google Play con "Aggiorna")
  android: 'https://play.google.com/apps/testing/com.mambapp.app',
  default: '',
});

/** Versione nativa installata, dedotta dai moduli presenti */
export function installedVersion(): string | null {
  if (Platform.OS === 'web') return null;
  if (requireOptionalNativeModule('ExpoAudio')) return '1.2.0';
  if (requireOptionalNativeModule('ExpoDocumentPicker')) return '1.1.0';
  return '1.0.0';
}

/** -1, 0, 1 confrontando "1.2.0" e "1.10.0" numero per numero */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Ultima versione pubblicata sullo store per questa piattaforma (null se non si sa) */
export async function latestVersion(): Promise<string | null> {
  if (Platform.OS === 'android') return ANDROID_LATEST;
  if (Platform.OS !== 'ios') return null;
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${APP_STORE_ID}&country=it&t=${Date.now()}`);
    const json = (await res.json()) as { results?: { version?: string }[] };
    return json.results?.[0]?.version ?? null;
  } catch {
    return null;
  }
}

/** Versione nuova da proporre (null = l'app e' aggiornata o non si sa) */
export async function availableUpdate(): Promise<string | null> {
  const installed = installedVersion();
  if (!installed) return null;
  const latest = await latestVersion();
  return latest && compareVersions(latest, installed) > 0 ? latest : null;
}

export function openStore() {
  if (STORE_URL) Linking.openURL(STORE_URL);
}
