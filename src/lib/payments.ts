// Link e testi per pagare le multe all'esattore (i soldi non passano dall'app)
import { Platform, Share } from 'react-native';
import { showMessage } from '@/components/ui';
import { FinePaymentInfo } from './types';

/** "https://www.paypal.me/Nome/5" o "@Nome" -> "Nome" */
export function handleFrom(text: string, host: 'paypal.me' | 'revolut.me'): string {
  const t = text.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const rest = t.toLowerCase().startsWith(host) ? t.slice(host.length) : t;
  return rest.replace(/^\/+/, '').replace(/^@/, '').split(/[/?#]/)[0];
}

export const cleanIban = (text: string) => text.replace(/\s+/g, '').toUpperCase();
/** IT60 X054 2811 ... */
export const formatIban = (iban: string) => cleanIban(iban).replace(/(.{4})/g, '$1 ').trim();

/** PayPal.me con l'importo gia' inserito */
export const paypalUrl = (handle: string, amount: number) =>
  `https://paypal.me/${encodeURIComponent(handle)}${amount > 0 ? `/${amount.toFixed(2)}EUR` : ''}`;
/** Revolut.me non accetta l'importo nel link: si scrive a mano */
export const revolutUrl = (handle: string) => `https://revolut.me/${encodeURIComponent(handle)}`;

export const hasPaymentInfo = (p: FinePaymentInfo | null | undefined) =>
  !!(p && (p.paypal_me || p.revolut_me || p.iban || p.other_url));

/** Copia sul web; sul telefono apre la condivisione (che ha "Copia") */
export async function copyText(text: string, what: string) {
  if (Platform.OS === 'web') {
    try {
      await navigator.clipboard.writeText(text);
      return showMessage(`${what} copiato`, text);
    } catch {
      return showMessage('Copia non riuscita', `Selezionalo e copialo a mano: ${text}`);
    }
  }
  await Share.share({ message: text });
}
