// Logo della squadra: scelta dalla galleria, riduzione a 512x512 e caricamento su Supabase Storage
import { decode } from 'base64-arraybuffer';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

const BUCKET = 'team-logos';
const LOGO_SIZE = 512;

export interface PreparedLogo {
  /** anteprima locale da mostrare subito */
  uri: string;
  /** contenuto JPEG in base64, pronto per il caricamento */
  base64: string;
}

/** Apre la galleria, fa ritagliare un quadrato e riduce l'immagine. null se annullato. */
export async function pickLogo(): Promise<PreparedLogo | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled) return null;

  const context = ImageManipulator.manipulate(result.assets[0].uri);
  context.resize({ width: LOGO_SIZE, height: LOGO_SIZE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Impossibile leggere l’immagine');
  return { uri: saved.uri, base64: saved.base64 };
}

/** Carica il logo e lo collega alla squadra. Restituisce l'indirizzo pubblico. */
export async function uploadTeamLogo(teamId: string, logo: PreparedLogo): Promise<string> {
  const path = `${teamId}/logo.jpg`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, decode(logo.base64), { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
  if (error) throw error;

  // il parametro v forza l'aggiornamento dell'immagine quando il logo viene sostituito
  const url = `${supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
  const { error: updateError } = await supabase.from('teams').update({ logo_url: url }).eq('id', teamId);
  if (updateError) throw updateError;
  return url;
}

/** Rimuove il logo dalla squadra (e il file dallo storage) */
export async function removeTeamLogo(teamId: string): Promise<void> {
  await supabase.storage.from(BUCKET).remove([`${teamId}/logo.jpg`]);
  const { error } = await supabase.from('teams').update({ logo_url: null }).eq('id', teamId);
  if (error) throw error;
}

// ---------------------------------------------------------------------
// Foto profilo (bucket "avatars", percorso <id utente>/avatar.jpg)
// ---------------------------------------------------------------------

/** Carica la foto profilo dell'utente e la salva nel profilo. Restituisce l'indirizzo pubblico. */
export async function uploadAvatar(userId: string, image: PreparedLogo): Promise<string> {
  const path = `${userId}/avatar.jpg`;
  const { error } = await supabase.storage
    .from('avatars')
    .upload(path, decode(image.base64), { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
  if (error) throw error;
  const url = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
  const { error: updateError } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId);
  if (updateError) throw updateError;
  return url;
}

/** Rimuove la foto profilo dell'utente */
export async function removeAvatar(userId: string): Promise<void> {
  await supabase.storage.from('avatars').remove([`${userId}/avatar.jpg`]);
  const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', userId);
  if (error) throw error;
}
