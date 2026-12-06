// Pagina pubblica con link corto per scaricare l'app Android (APK di prova)
// Indirizzo: https://mambapp.expo.app/android
import { Linking, Text, View } from 'react-native';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { Button, Muted, Screen, styles } from '@/components/ui';

/** Aggiornare questo indirizzo quando si pubblica un nuovo APK (pagina della build su expo.dev) */
export const ANDROID_APK_URL = 'https://expo.dev/artifacts/eas/QkPu4Bfjiu6KydyTUqKSE2cbOOMkKgTw_jfcE_Q9auI.apk';

export default function AndroidDownloadScreen() {
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginVertical: 20 }}>
        <BrandLogo size={110} />
        <Text style={[styles.title, { marginTop: 12, marginBottom: 4 }]}>MambApp per Android</Text>
        <Muted style={{ textAlign: 'center' }}>Versione di prova (circa 110 MB)</Muted>
      </View>
      <Button title="Scarica l’app" icon="download-outline" onPress={() => Linking.openURL(ANDROID_APK_URL)} />
      <View style={{ marginTop: 16, gap: 8 }}>
        <Muted>1. Tocca “Scarica l’app” una sola volta e aspetta che il download finisca, poi apri il file.</Muted>
        <Muted>2. Se il telefono lo chiede, consenti “Installa app sconosciute” per il browser.</Muted>
        <Muted>3. Apri MambApp: al primo avvio scarica gli ultimi aggiornamenti (se serve, chiudila e riaprila).</Muted>
        <Muted>Hai un iPhone? Usa la versione web: mambapp.expo.app, poi Condividi → Aggiungi alla schermata Home.</Muted>
      </View>
    </Screen>
  );
}
