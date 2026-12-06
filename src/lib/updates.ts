// Aggiornamenti "via internet" (EAS Update): quando una nuova versione e' pronta,
// chiede se riavviare subito invece di aspettare il prossimo avvio dell'app
import * as Updates from 'expo-updates';
import { Alert, AppState, Platform } from 'react-native';

let checking = false;

async function checkForUpdate() {
  if (checking || Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return;
  checking = true;
  try {
    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) return;
    await Updates.fetchUpdateAsync();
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
