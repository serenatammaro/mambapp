// "App aggiornata, ecco le novità": elenco delle funzionalità nuove.
// Si aggiunge una voce IN CIMA solo quando esce una funzionalità nuova (non per le correzioni):
// chi apre l'app dopo quella data la vede una volta sola. Testi brevissimi: i dettagli stanno nella guida.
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
  /** giorno di uscita (AAAA-MM-GG, non mostrato): chi si e' registrato dopo non la vede, per lui e' tutto nuovo */
  date: string;
  items: WhatsNewItem[];
}

/** dalla piu' recente alla piu' vecchia */
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: '2026-12-biliardo',
    date: '2026-12-29',
    items: [
      {
        icon: 'ellipse-outline',
        title: 'Arriva il biliardo',
        text: 'Pool, all’italiana, goriziana e non solo: crea il tuo gruppo e sfida gli amici.',
      },
      {
        icon: 'layers-outline',
        title: 'C’è anche il burraco',
        text: 'Segna le partite a coppie e scopri chi arriva prima ai 2005.',
      },
    ],
  },
  {
    id: '2026-12-capodanno',
    date: '2026-12-29',
    items: [
      {
        icon: 'sparkles-outline',
        title: 'Arriva Capodanno',
        text: 'Scopri cosa ti riserva il 2027.',
      },
      {
        icon: 'list-outline',
        title: 'Giochi di carte',
        text: 'Abbiamo migliorato la sezione dei giochi di carte.',
      },
    ],
  },
  {
    id: '2026-12-giochi-senza-codice',
    date: '2026-12-28',
    items: [
      {
        icon: 'add-circle-outline',
        title: 'Crei la squadra senza codice',
        text: 'Subito e gratis, fino a 5 squadre o gruppi.',
      },
      {
        icon: 'layers-outline',
        title: 'Sport e Giochi',
        text: 'Squadre divise tra Sport e Giochi, con un gruppo per ogni gioco di carte.',
      },
    ],
  },
  {
    id: '2026-12-carte',
    date: '2026-12-27',
    items: [
      {
        icon: 'layers-outline',
        title: 'Arrivano le carte',
        text: 'Briscola, scopa e scala 40: partite segnate nelle serate e classifiche del gruppo.',
      },
      {
        icon: 'albums-outline',
        title: 'Squadre in sezioni separate',
        text: 'Se fai sport e giochi, li trovi divisi.',
      },
    ],
  },
  {
    id: '2026-12-cose-passate',
    date: '2026-12-26',
    items: [
      {
        icon: 'gift-outline',
        title: 'Ricordi',
        text: 'Dal Profilo riapri i Secret Santa degli anni scorsi.',
      },
    ],
  },
  {
    id: '2026-12-basket',
    date: '2026-12-22',
    items: [
      {
        icon: 'basketball-outline',
        title: 'Ora puoi scegliere lo sport',
        text: 'Calcio o basket (5 contro 5 e 3x3), con ruoli e punti del basket.',
      },
      {
        icon: 'swap-horizontal-outline',
        title: 'Cambia sport quando vuoi',
        text: 'Da Impostazioni squadra.',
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
