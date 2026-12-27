// Suonini dell'app (campanelline di Natale, lavatrice).
// Il componente audio c'e' sul web e nelle app dalla 1.2.0: le app installate prima ricevono
// questo codice con l'aggiornamento automatico, quindi controlliamo che ci sia prima di
// caricarlo (altrimenti niente suono e nessun errore). Sull'iPhone con il silenzioso non suona.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

const canPlaySound = Platform.OS === 'web' || !!requireOptionalNativeModule('ExpoAudio');

export const SOUNDS = {
  bells: () => require('../../assets/sounds/campanelline.wav'),
  washer: () => require('../../assets/sounds/lavatrice.wav'),
  // Capodanno: tre "pum" con lo scoppiettio, e un luccichio per i segni zodiacali
  fireworks: () => require('../../assets/sounds/fuochi.wav'),
  sparkle: () => require('../../assets/sounds/oroscopo.wav'),
};

export function playSound(name: keyof typeof SOUNDS, volume = 0.6) {
  if (!canPlaySound) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createAudioPlayer } = require('expo-audio') as typeof import('expo-audio');
    const player = createAudioPlayer(SOUNDS[name]());
    player.volume = volume;
    player.play();
    // liberato a suono finito
    setTimeout(() => player.remove(), 5000);
  } catch {
    // sul web il browser puo' bloccare l'audio finche' non si tocca la pagina: pazienza
  }
}
