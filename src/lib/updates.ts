// Aggiornamenti "via internet" (EAS Update).
// - All'apertura dell'app: se c'e' una versione nuova la scarica e riparte subito da sola
//   (succede nei primi secondi, prima che si inizi a usarla).
// - Quando l'app torna in primo piano: scarica la novita' e chiede se riavviare ora.
import * as Updates from 'expo-updates';
import { Alert, AppState, Platform } from 'react-native';

let checking = false;
// app aperta toccando una notifica: non si riavvia da sola (si perderebbe la pagina della notifica)
let noAutoReload = false;
export function postponeAutoReload() {
  noAutoReload = true;
}
// oltre questo tempo dall'apertura non si riavvia piu' da soli: si chiede
const AUTO_RELOAD_MS = 15000;
const startedAt = Date.now();

async function checkForUpdate() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) return;
    await Updates.fetchUpdateAsync();
    if (!noAutoReload && Date.now() - startedAt < AUTO_RELOAD_MS) {
      await Updates.reloadAsync();
      return;
    }
    Alert.alert('Nuova versione disponibile', 'MambApp è stata aggiornata. Riavvia per usare le ultime novità.', [
      { text: 'Più tardi', style: 'cancel' },
      { text: 'Riavvia ora', onPress: () => Updates.reloadAsync() },
    ]);
  } catch {
    // nessuna connessione o servizio non raggiungibile: si riprova alla prossima apertura
  } finally {
    checking = false;
  }
}

/** Controlla all'avvio e ogni volta che l'app torna in primo piano. Restituisce la funzione per smettere. */
export function watchForUpdates(): () => void {
  checkForUpdate();
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') checkForUpdate();
  });
  return () => sub.remove();
}
