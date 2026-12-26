// "App aggiornata, ecco le novità": elenco delle funzionalità nuove.
// Si aggiunge una voce IN CIMA solo quando esce una funzionalità nuova (non per le correzioni):
// chi apre l'app dopo quella data la vede una volta sola.
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

export interface WhatsNewItem {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  text: string;
}

export interface WhatsNewEntry {
  /** identificativo unico, non va mai cambiato */
  id: string;
  /** giorno di uscita (AAAA-MM-GG): chi si e' registrato dopo non la vede, per lui e' tutto nuovo */
  date: string;
  items: WhatsNewItem[];
}

/** dalla piu' recente alla piu' vecchia */
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: '2026-12-basket',
    date: '2026-12-22',
    items: [
      {
        icon: 'basketball-outline',
        title: 'Ora puoi scegliere lo sport',
        text: 'Oltre al calcio c’è il basket, a 5 contro 5 o 3x3. Ruoli, punti, risultati e classifiche usano le parole del basket.',
      },
      {
        icon: 'swap-horizontal-outline',
        title: 'Cambia sport quando vuoi',
        text: 'Chi gestisce la squadra lo sceglie in Impostazioni squadra, alla voce Sport.',
      },
    ],
  },
];

const SEEN_KEY = 'mambapp.whatsNewSeen';

/**
 * Novità da mostrare: quelle uscite dopo l'ultima vista.
 * La prima volta (nessuna vista salvata) solo quelle uscite dopo la registrazione dell'account:
 * chi si e' appena registrato non deve vedere "novità" di cose che per lui ci sono sempre state.
 */
export function unseenWhatsNew(seen: string | null, accountCreatedAt: string | undefined): WhatsNewEntry[] {
  if (seen) {
    const index = WHATS_NEW.findIndex((e) => e.id === seen);
    return index === -1 ? [] : WHATS_NEW.slice(0, index);
  }
  const since = accountCreatedAt?.slice(0, 10) ?? '9999';
  return WHATS_NEW.filter((e) => e.date > since);
}

export { SEEN_KEY as WHATS_NEW_SEEN_KEY };
