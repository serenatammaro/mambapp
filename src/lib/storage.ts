// Storage persistente su Android/iOS (localStorage basato su SQLite, incluso in Expo Go)
import 'expo-sqlite/localStorage/install';

export const storage: Storage = globalThis.localStorage;
