// Registrazione del dispositivo per le notifiche push (Expo Push Service, gratuito)
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export function configureNotificationHandler() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Chiede il permesso e salva il token push dell'utente.
 * Restituisce un messaggio se le push non sono disponibili (es. Expo Go su Android).
 */
export async function registerForPush(userId: string): Promise<string | null> {
  try {
    return await doRegisterForPush(userId);
  } catch (e) {
    // le notifiche push non devono mai bloccare l'app
    return `Notifiche push non disponibili: ${(e as Error).message}`;
  }
}

async function doRegisterForPush(userId: string): Promise<string | null> {
  if (Platform.OS === 'web') return 'Le notifiche push non sono disponibili sul web';
  if (!Device.isDevice) return 'Le notifiche push richiedono un telefono reale';
  if (Platform.OS === 'android' && isRunningInExpoGo()) {
    return 'Su Android le push richiedono la build di sviluppo (non Expo Go)';
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Notifiche squadra',
      // eslint-disable-next-line import/namespace -- falso positivo, l'enum esiste
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#0B6E4F',
    });
  }

  const current = await Notifications.getPermissionsAsync();
  let granted = current.granted;
  if (!granted) granted = (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) return 'Permesso notifiche negato';

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return 'Progetto EAS non configurato (serve per le push)';

  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await supabase
      .from('push_tokens')
      .upsert({ token, user_id: userId, platform: Platform.OS, updated_at: new Date().toISOString() });
    return null;
  } catch (e) {
    return `Registrazione push non riuscita: ${(e as Error).message}`;
  }
}

/** Da chiamare al logout per non ricevere piu' notifiche su questo dispositivo */
export async function unregisterPush() {
  if (Platform.OS === 'web') return;
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await supabase.from('push_tokens').delete().eq('token', token);
  } catch {
    // ignorato: push non disponibili su questo dispositivo
  }
}
