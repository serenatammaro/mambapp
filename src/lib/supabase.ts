import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { storage } from './storage';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase = createClient(
  supabaseUrl ?? 'https://placeholder.supabase.co',
  supabaseKey ?? 'placeholder',
  {
    auth: {
      storage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

// Rinnova il token solo quando l'app e' in primo piano (consigliato da Supabase)
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Traduce i messaggi di errore piu' comuni di Supabase in italiano */
export function errorMessage(error: unknown): string {
  const msg = (error as { message?: string })?.message ?? String(error);
  if (msg.includes('Invalid login credentials')) return 'Email o password errati';
  if (msg.includes('Email not confirmed')) return "Devi prima confermare l'email (controlla la posta)";
  if (msg.includes('User already registered')) return 'Esiste già un account con questa email';
  if (msg.includes('Password should be')) return 'La password deve avere almeno 6 caratteri';
  if (msg.includes('rate limit')) return 'Troppi tentativi, riprova tra qualche minuto';
  if (msg.includes('Network request failed') || msg.includes('Failed to fetch'))
    return 'Connessione assente o server non raggiungibile';
  if (msg.includes('row-level security')) return 'Non hai i permessi per questa operazione';
  return msg;
}
