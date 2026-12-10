// Link e testi per pagare le multe all'esattore (i soldi non passano dall'app)
import { Platform, Share } from 'react-native';
import { showMessage } from '@/components/ui';
import { FinePaymentInfo } from './types';

/**
 * Il nome del link, da qualsiasi forma lo si incolli:
 * "paypal.me/Nome", "https://www.paypal.com/paypalme/Nome", "paypal.com/it/paypalme/Nome/5",
 * "revolut.me/nome", "https://revolut.com/pay/nome", "@Nome" -> "Nome"
 */
export function handleFrom(text: string): string {
  const parts = text
    .trim()
    .replace(/^https?:\/\//i, '')
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean);
  if (!parts.length) return '';
  // senza dominio davanti: e' gia' il nome
  if (!/\.(me|com|it)$/i.test(parts[0])) return parts[0].replace(/^@/, '');
  // paypal.com/paypalme/Nome (anche con il paese in mezzo), revolut.com/pay/nome
  const marker = parts.findIndex((p) => /^(paypalme|pay)$/i.test(p));
  const name = marker >= 0 ? parts[marker + 1] : parts[1];
  return (name ?? '').replace(/^@/, '');
}

/** vero se sembra un nome valido (non un dominio o un'email) */
export const isValidHandle = (h: string) => /^[A-Za-z0-9._-]{1,64}$/.test(h) && !/\.(me|com|it)$/i.test(h);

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
