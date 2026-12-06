// Sul web usiamo il localStorage del browser
const memory = new Map<string, string>();

const fallback = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
} as Storage;

export const storage: Storage = typeof window !== 'undefined' && window.localStorage ? window.localStorage : fallback;
